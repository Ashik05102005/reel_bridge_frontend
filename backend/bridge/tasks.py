import logging

from celery import shared_task
from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from .auto_worker import poll_config
from .models import AutoSyncConfig, BulkJobStatus, BulkMigrationJob, ConnectedAccount, MigrationItem, MigrationSource, Platform, UploadStatus
from .platform_clients import sync_instagram_media
from .staging import library_video, stage_video
from .worker import cleanup_finished_uploads, flag_stale_uploads, platform_client, process_upload, reconcile_job, refresh_upload

logger = logging.getLogger(__name__)


@shared_task(name='bridge.tasks.process_migration')
def process_migration(item_id):
    return process_upload(item_id)


@shared_task(name='bridge.tasks.check_migration')
def check_migration(item_id):
    refresh_upload(item_id)


@shared_task(name='bridge.tasks.dispatch_migrations')
def dispatch_migrations():
    flag_stale_uploads()
    cleanup_finished_uploads()
    for job_id in BulkMigrationJob.objects.filter(status=BulkJobStatus.RUNNING).values_list('pk', flat=True):
        reconcile_job(job_id)
    if not settings.REELBRIDGE_YOUTUBE_CLIENT_FACTORY:
        return
    due = MigrationItem.objects.filter(
        status=UploadStatus.PENDING,
        youtube_account__connected=True, video__account__connected=True,
    ).filter(Q(scheduled_at__isnull=True) | Q(scheduled_at__lte=timezone.now())).filter(
        Q(bulk_job__isnull=True) | Q(bulk_job__status=BulkJobStatus.RUNNING),
    )
    for item in due.select_related('video__account', 'youtube_account'):
        if item.source == MigrationSource.AUTO_SYNC and not AutoSyncConfig.objects.filter(
            instagram_account=item.video.account, youtube_account=item.youtube_account, enabled=True,
        ).exists():
            continue
        if not item.staged_at and settings.REELBRIDGE_LOCAL_VIDEO_LIBRARY:
            try:
                source = library_video(item.video.external_id)
                if source:
                    stage_video(item.pk, source)
                    item.staged_at = timezone.now()
            except (ValueError, OSError) as exc:
                logger.warning('Could not stage migration %s (%s).', item.pk, type(exc).__name__)
        if item.staged_at or settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY:
            process_migration.delay(str(item.pk))
    waiting = MigrationItem.objects.filter(status=UploadStatus.PROCESSING).exclude(youtube_video_id='')
    for item_id in waiting.values_list('pk', flat=True):
        check_migration.delay(str(item_id))


@shared_task(name='bridge.tasks.poll_auto_sync')
def poll_auto_sync():
    if not settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY:
        return
    for config_id in AutoSyncConfig.objects.filter(enabled=True).values_list('pk', flat=True):
        try:
            poll_config(config_id)
        except Exception as exc:
            logger.warning('Auto Sync check failed for %s (%s).', config_id, type(exc).__name__)


@shared_task(name='bridge.tasks.sync_media')
def sync_media(account_id):
    account = ConnectedAccount.objects.filter(pk=account_id, platform=Platform.INSTAGRAM, connected=True).first()
    if not account:
        return
    client = platform_client(settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY, account)
    return sync_instagram_media(account, client)


@shared_task(name='bridge.tasks.run_auto_sync')
def run_auto_sync(config_id):
    return poll_config(config_id, force=True)

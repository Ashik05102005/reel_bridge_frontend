import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.module_loading import import_string

from .models import AutoSyncConfig, BulkJobStatus, BulkMigrationJob, MigrationItem, MigrationSource, UploadStatus
from .platform_clients import download_instagram_media, upload_youtube_file
from .platform_data import youtube_resource
from .staging import cleanup_staged_video, staged_file, staging_directory

logger = logging.getLogger(__name__)


def platform_client(factory_path, account):
    if not factory_path:
        raise ValueError('Platform client factory is not configured.')
    return import_string(factory_path)(account)


@transaction.atomic
def claim_upload(item_id, allow_remote_fetch=False):
    info = MigrationItem.objects.filter(pk=item_id).values('bulk_job_id').first()
    if not info:
        return None
    job = BulkMigrationJob.objects.select_for_update().filter(pk=info['bulk_job_id']).first() if info['bulk_job_id'] else None
    item = MigrationItem.objects.select_for_update().select_related('video__account', 'youtube_account').get(pk=item_id)
    now = timezone.now()
    has_staged_file = bool(item.staged_at and staged_file(item.pk))
    if (item.status != UploadStatus.PENDING or (not has_staged_file and not allow_remote_fetch) or
            (item.scheduled_at and item.scheduled_at > now) or not item.youtube_account.connected or
            not item.video.account.connected or (job and job.status != BulkJobStatus.RUNNING)):
        return None
    if item.source == MigrationSource.AUTO_SYNC and not AutoSyncConfig.objects.filter(
        instagram_account=item.video.account, youtube_account=item.youtube_account, enabled=True,
    ).exists():
        return None
    if job:
        zone = ZoneInfo(job.timezone)
        day = now.astimezone(zone).date()
        start = datetime.combine(day, datetime.min.time(), tzinfo=zone)
        end = datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=zone)
        started = job.items.filter(upload_started_at__gte=start, upload_started_at__lt=end).exclude(pk=item.pk).count()
        if started >= job.daily_limit:
            return None
    item.status = UploadStatus.PROCESSING
    item.attempts += 1
    item.progress = 0
    item.error = ''
    item.worker_heartbeat_at = now
    item.upload_started_at = now
    item.save(update_fields=['status', 'attempts', 'progress', 'error', 'worker_heartbeat_at', 'upload_started_at', 'updated_at'])
    return item


def reconcile_job(job_id):
    if not job_id:
        return
    with transaction.atomic():
        job = BulkMigrationJob.objects.select_for_update().get(pk=job_id)
        if job.status == BulkJobStatus.RUNNING and not job.items.filter(
            status__in=[UploadStatus.PENDING, UploadStatus.PROCESSING],
        ).exists():
            job.status = BulkJobStatus.COMPLETED
            job.save(update_fields=['status', 'updated_at'])


def mark_processing_result(item_id, status, error=''):
    item = MigrationItem.objects.filter(pk=item_id).first()
    if not item:
        return
    changed = MigrationItem.objects.filter(pk=item_id, status=UploadStatus.PROCESSING).update(
        status=status, error=error, worker_heartbeat_at=timezone.now(), updated_at=timezone.now(),
    )
    if changed:
        reconcile_job(item.bulk_job_id)


def process_upload(item_id):
    if not settings.REELBRIDGE_YOUTUBE_CLIENT_FACTORY:
        return 'not_configured'
    allow_remote = bool(settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY)
    item = claim_upload(item_id, allow_remote_fetch=allow_remote)
    if not item:
        return 'skipped'
    path = staged_file(item.pk)
    if not path and allow_remote:
        try:
            ig_client = platform_client(settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY, item.video.account)
            path = download_instagram_media(
                item.video.account,
                ig_client,
                item.video.external_id,
                staging_directory(item.pk),
            )
            MigrationItem.objects.filter(pk=item.pk, status=UploadStatus.PROCESSING).update(
                staged_at=timezone.now(),
                progress=10,
                worker_heartbeat_at=timezone.now(),
                updated_at=timezone.now(),
            )
        except Exception as exc:
            logger.warning('Could not fetch Instagram media for %s (%s): %s', item.pk, type(exc).__name__, exc)
            mark_processing_result(
                item.pk,
                UploadStatus.FAILED,
                f'Could not fetch video from Instagram API ({str(exc)[:180]}). You can upload the .mp4 manually in Migration History.',
            )
            return 'failed'
    try:
        client = platform_client(settings.REELBRIDGE_YOUTUBE_CLIENT_FACTORY, item.youtube_account)
        resource = youtube_resource(item.title, item.description, item.tags, item.privacy)
        if not path:
            raise ValueError('The staged file is missing.')
    except Exception as exc:
        mark_processing_result(item.pk, UploadStatus.FAILED, f'Upload preparation failed ({type(exc).__name__}).')
        return 'failed'

    def heartbeat(progress):
        MigrationItem.objects.filter(pk=item.pk, status=UploadStatus.PROCESSING).update(
            progress=max(0, min(99, int(progress * 100))), worker_heartbeat_at=timezone.now(), updated_at=timezone.now(),
        )

    def can_continue():
        current = MigrationItem.objects.filter(pk=item.pk).values('status', 'bulk_job__status').first()
        if current and current['status'] == UploadStatus.PROCESSING and current['bulk_job__status'] != BulkJobStatus.CANCELLED:
            MigrationItem.objects.filter(pk=item.pk).update(worker_heartbeat_at=timezone.now())
            return True
        return False

    try:
        response = upload_youtube_file(client, path, resource, heartbeat, can_continue)
        MigrationItem.objects.filter(pk=item.pk, status=UploadStatus.PROCESSING).update(
            youtube_video_id=response['id'], progress=99, worker_heartbeat_at=timezone.now(), updated_at=timezone.now(),
        )
    except Exception as exc:
        logger.warning('YouTube upload interrupted or failed for %s (%s): %s', item.pk, type(exc).__name__, exc)
        mark_processing_result(item.pk, UploadStatus.REVIEW,
                               f'Upload outcome needs review ({type(exc).__name__}). Check YouTube before retrying.')
        return 'review'
    refresh_upload(item.pk, client)
    return 'submitted'


def refresh_upload(item_id, client=None):
    item = MigrationItem.objects.select_related('youtube_account').filter(
        pk=item_id, status=UploadStatus.PROCESSING,
    ).first()
    if not item or not item.youtube_video_id:
        return
    try:
        client = client or platform_client(settings.REELBRIDGE_YOUTUBE_CLIENT_FACTORY, item.youtube_account)
        response = client.videos().list(part='status,processingDetails', id=item.youtube_video_id).execute()
        videos = response.get('items', [])
        if not videos:
            return
        status = videos[0].get('status', {}).get('uploadStatus')
        processing = videos[0].get('processingDetails', {}).get('processingStatus')
    except Exception as exc:
        logger.warning('Could not check upload %s (%s).', item.pk, type(exc).__name__)
        return
    if status in ('failed', 'rejected', 'deleted') or processing in ('failed', 'terminated'):
        mark_processing_result(item.pk, UploadStatus.REVIEW, 'YouTube processing failed. Review the video before retrying.')
    elif processing == 'succeeded' or status == 'processed':
        changed = MigrationItem.objects.filter(pk=item.pk, status=UploadStatus.PROCESSING).update(
            status=UploadStatus.UPLOADED, progress=100, error='', uploaded_at=timezone.now(),
            worker_heartbeat_at=timezone.now(), updated_at=timezone.now(),
        )
        if changed:
            try:
                cleanup_staged_video(item.pk)
            except OSError as exc:
                logger.warning('Could not remove staged file for %s (%s).', item.pk, type(exc).__name__)
            finally:
                reconcile_job(item.bulk_job_id)


def flag_stale_uploads():
    cutoff = timezone.now() - timedelta(hours=2)
    stale = MigrationItem.objects.filter(status=UploadStatus.PROCESSING, youtube_video_id='').filter(
        Q(worker_heartbeat_at__lt=cutoff) | Q(worker_heartbeat_at__isnull=True),
    )
    for item_id in list(stale.values_list('pk', flat=True)):
        changed = stale.filter(pk=item_id).update(status=UploadStatus.REVIEW,
            error='Worker stopped before the upload outcome was recorded. Check YouTube before retrying.', updated_at=timezone.now())
        if changed:
            item = MigrationItem.objects.get(pk=item_id)
            reconcile_job(item.bulk_job_id)


def cleanup_finished_uploads():
    for item_id in MigrationItem.objects.filter(
        status__in=[UploadStatus.UPLOADED, UploadStatus.CANCELLED], staged_at__isnull=False,
    ).values_list('pk', flat=True):
        try:
            cleanup_staged_video(item_id)
        except OSError as exc:
            logger.warning('Could not remove staged file for %s (%s).', item_id, type(exc).__name__)

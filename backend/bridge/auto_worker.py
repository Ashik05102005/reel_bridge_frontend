from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import AutoSyncConfig, InstagramVideo, MigrationItem, MigrationSource
from .platform_clients import sync_instagram_media
from .services import upload_metadata
from .worker import platform_client


def next_upload_time(config, now):
    if not config.scheduled:
        return now
    zone = ZoneInfo(config.timezone)
    local = now.astimezone(zone)
    candidate = datetime.combine(local.date(), config.schedule_time, tzinfo=zone)
    return candidate if candidate > local else datetime.combine(local.date() + timedelta(days=1), config.schedule_time, tzinfo=zone)


def poll_config(config_id, now=None, force=False):
    now = now or timezone.now()
    config = AutoSyncConfig.objects.select_related('instagram_account', 'youtube_account').filter(pk=config_id).first()
    if not config or not config.enabled or not config.instagram_account.connected or not config.youtube_account.connected:
        return 0
    previous = config.last_checked_at
    if not force and previous and now < previous + timedelta(minutes=config.interval_minutes):
        return 0
    if previous is None:
        AutoSyncConfig.objects.filter(pk=config.pk, last_checked_at__isnull=True).update(last_checked_at=now)
        return 0
    client = platform_client(settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY, config.instagram_account)
    sync_instagram_media(config.instagram_account, client)
    with transaction.atomic():
        current = AutoSyncConfig.objects.select_for_update().select_related('instagram_account', 'youtube_account').get(pk=config.pk)
        if (not current.enabled or current.last_checked_at != previous or
                not current.instagram_account.connected or not current.youtube_account.connected):
            return 0
        count = 0
        videos = InstagramVideo.objects.filter(account=current.instagram_account, published_at__gt=previous, published_at__lte=now)
        for video in videos:
            metadata = upload_metadata(video)
            _, created = MigrationItem.objects.get_or_create(
                video=video, youtube_account=current.youtube_account,
                defaults={'source': MigrationSource.AUTO_SYNC, 'privacy': current.privacy,
                          'scheduled_at': next_upload_time(current, now), **metadata},
            )
            count += int(created)
        current.last_checked_at = now
        current.save(update_fields=['last_checked_at', 'updated_at'])
    return count

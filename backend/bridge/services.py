import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import (
    BulkJobStatus, BulkMigrationJob, InstagramVideo, MigrationItem, MigrationSource, UploadStatus,
)


def upload_metadata(video):
    hashtags = re.findall(r'#(\w+)', video.caption or '', flags=re.UNICODE)
    tags = list(dict.fromkeys(hashtags))
    title = (video.title or re.sub(r'#\w+', '', video.caption or '').strip() or 'Instagram video')[:100]
    return {'title': title, 'description': video.caption, 'tags': tags}


def bulk_schedule(data):
    zone = ZoneInfo(data['timezone'])
    start = data['starts_at'].astimezone(zone)
    videos = {video.pk: video for video in InstagramVideo.objects.filter(pk__in=data['video_ids'])}
    result = []
    for index, video_id in enumerate(data['video_ids']):
        day = index // data['daily_limit']
        date = start.date() + timedelta(days=day)
        scheduled = datetime.combine(date, start.timetz().replace(tzinfo=None), tzinfo=zone)
        result.append({'video_id': video_id, 'day': day + 1, 'scheduled_at': scheduled, **upload_metadata(videos[video_id])})
    return result


@transaction.atomic
def create_bulk_job(data):
    # Serialize creation for the selected videos before checking for existing queue entries.
    list(InstagramVideo.objects.select_for_update().filter(pk__in=data['video_ids']).order_by('pk'))
    if MigrationItem.objects.filter(video_id__in=data['video_ids'], youtube_account=data['youtube_account']).exists():
        raise ValidationError({'video_ids': 'One or more videos already have a migration for this destination.'})
    schedule = bulk_schedule(data)
    job = BulkMigrationJob.objects.create(
        instagram_account=data['instagram_account'], youtube_account=data['youtube_account'],
        daily_limit=data['daily_limit'], starts_at=data['starts_at'], timezone=data['timezone'],
        privacy=data['privacy'], status=BulkJobStatus.RUNNING,
    )
    MigrationItem.objects.bulk_create([
        MigrationItem(video_id=row['video_id'], youtube_account=data['youtube_account'], bulk_job=job,
                      source=MigrationSource.BULK, scheduled_at=row['scheduled_at'], privacy=data['privacy'],
                      title=row['title'], description=row['description'], tags=row['tags'])
        for row in schedule
    ])
    return job


@transaction.atomic
def change_bulk_status(job, action):
    job = BulkMigrationJob.objects.select_for_update().get(pk=job.pk)
    allowed = {
        'pause': ({BulkJobStatus.RUNNING, BulkJobStatus.PENDING}, BulkJobStatus.PAUSED),
        'resume': ({BulkJobStatus.PAUSED}, BulkJobStatus.RUNNING),
        'cancel': ({BulkJobStatus.RUNNING, BulkJobStatus.PENDING, BulkJobStatus.PAUSED}, BulkJobStatus.CANCELLED),
    }
    previous, target = allowed[action]
    if job.status not in previous:
        raise ValidationError({'status': f'Cannot {action} a job in its current state.'})
    job.status = target
    job.save(update_fields=['status', 'updated_at'])
    if action == 'cancel':
        job.items.filter(status__in=[UploadStatus.PENDING, UploadStatus.FAILED]).update(
            status=UploadStatus.CANCELLED, progress=0, updated_at=timezone.now(),
        )
    return job


@transaction.atomic
def retry_item(item):
    job = BulkMigrationJob.objects.select_for_update().filter(pk=item.bulk_job_id).first() if item.bulk_job_id else None
    item = MigrationItem.objects.select_for_update().get(pk=item.pk)
    if item.status != UploadStatus.FAILED:
        raise ValidationError({'status': 'Only failed uploads can be retried.'})
    if item.youtube_video_id:
        raise ValidationError({'status': 'This upload already has a YouTube video ID and needs review.'})
    if job and job.status == BulkJobStatus.CANCELLED:
        raise ValidationError({'status': 'A cancelled job cannot be retried.'})
    if job and job.status == BulkJobStatus.COMPLETED:
        job.status = BulkJobStatus.RUNNING
        job.save(update_fields=['status', 'updated_at'])
    item.status = UploadStatus.PENDING
    item.progress = 0
    item.error = ''
    item.scheduled_at = timezone.now()
    item.save(update_fields=['status', 'progress', 'error', 'scheduled_at', 'updated_at'])
    return item

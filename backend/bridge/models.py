import uuid
from datetime import time

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class TimestampedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Platform(models.TextChoices):
    INSTAGRAM = 'instagram', 'Instagram'
    YOUTUBE = 'youtube', 'YouTube'


class ConnectedAccount(TimestampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='connected_accounts')
    platform = models.CharField(max_length=20, choices=Platform.choices)
    external_id = models.CharField(max_length=255)
    display_name = models.CharField(max_length=255, blank=True)
    connected = models.BooleanField(default=True)
    access_token_encrypted = models.TextField(blank=True)
    refresh_token_encrypted = models.TextField(blank=True)
    token_expires_at = models.DateTimeField(null=True, blank=True)
    scopes = models.JSONField(default=list, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['user', 'platform', 'external_id'], name='unique_user_platform_account'),
        ]

    def clear_tokens(self):
        self.access_token_encrypted = ''
        self.refresh_token_encrypted = ''
        self.token_expires_at = None
        self.scopes = []


def account_for(account_id, platform, field, errors):
    account = ConnectedAccount.objects.filter(pk=account_id).first() if account_id else None
    if account and account.platform != platform:
        errors[field] = f'Expected a {platform} account.'
    return account


class InstagramVideo(TimestampedModel):
    account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='instagram_videos')
    external_id = models.CharField(max_length=255)
    title = models.CharField(max_length=255, blank=True)
    caption = models.TextField(blank=True)
    thumbnail_url = models.URLField(max_length=2000, blank=True)
    permalink = models.URLField(max_length=2000, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    duration_seconds = models.PositiveIntegerField(null=True, blank=True)
    media_type = models.CharField(max_length=30, default='reel')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['account', 'external_id'], name='unique_instagram_media'),
        ]

    def clean(self):
        super().clean()
        errors = {}
        account_for(self.account_id, Platform.INSTAGRAM, 'account', errors)
        if errors:
            raise ValidationError(errors)


class Privacy(models.TextChoices):
    PUBLIC = 'public', 'Public'
    UNLISTED = 'unlisted', 'Unlisted'
    PRIVATE = 'private', 'Private'


class AutoSyncConfig(TimestampedModel):
    instagram_account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='auto_sync_sources')
    youtube_account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='auto_sync_destinations')
    enabled = models.BooleanField(default=False)
    interval_minutes = models.PositiveIntegerField(default=60)
    scheduled = models.BooleanField(default=False)
    schedule_time = models.TimeField(default=time(9, 0))
    timezone = models.CharField(max_length=100, default='UTC')
    privacy = models.CharField(max_length=20, choices=Privacy.choices, default=Privacy.PRIVATE)
    last_checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['instagram_account', 'youtube_account'], name='unique_auto_sync_pair'),
            models.CheckConstraint(condition=Q(interval_minutes__gt=0), name='auto_sync_positive_interval'),
        ]

    def clean(self):
        super().clean()
        errors = {}
        source = account_for(self.instagram_account_id, Platform.INSTAGRAM, 'instagram_account', errors)
        destination = account_for(self.youtube_account_id, Platform.YOUTUBE, 'youtube_account', errors)
        if source and destination and source.user_id != destination.user_id:
            errors['youtube_account'] = 'Accounts must belong to the same user.'
        if errors:
            raise ValidationError(errors)


class BulkJobStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    RUNNING = 'running', 'Running'
    PAUSED = 'paused', 'Paused'
    COMPLETED = 'completed', 'Completed'
    CANCELLED = 'cancelled', 'Cancelled'


class BulkMigrationJob(TimestampedModel):
    instagram_account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='bulk_sources')
    youtube_account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='bulk_destinations')
    status = models.CharField(max_length=20, choices=BulkJobStatus.choices, default=BulkJobStatus.PENDING)
    daily_limit = models.PositiveIntegerField(default=10)
    starts_at = models.DateTimeField()
    timezone = models.CharField(max_length=100, default='UTC')
    privacy = models.CharField(max_length=20, choices=Privacy.choices, default=Privacy.PRIVATE)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(daily_limit__gt=0), name='bulk_positive_daily_limit'),
        ]

    def clean(self):
        super().clean()
        errors = {}
        source = account_for(self.instagram_account_id, Platform.INSTAGRAM, 'instagram_account', errors)
        destination = account_for(self.youtube_account_id, Platform.YOUTUBE, 'youtube_account', errors)
        if source and destination and source.user_id != destination.user_id:
            errors['youtube_account'] = 'Accounts must belong to the same user.'
        if errors:
            raise ValidationError(errors)


class UploadStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    PROCESSING = 'processing', 'Processing'
    UPLOADED = 'uploaded', 'Uploaded'
    FAILED = 'failed', 'Failed'
    CANCELLED = 'cancelled', 'Cancelled'
    REVIEW = 'review', 'Needs review'


class MigrationSource(models.TextChoices):
    AUTO_SYNC = 'auto_sync', 'Auto Sync'
    BULK = 'bulk', 'Bulk Migration'


class SyncMode(models.TextChoices):
    IMMEDIATE = 'immediate', 'Immediate'
    SCHEDULED = 'scheduled', 'Scheduled'


class UserSettings(TimestampedModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='reelbridge_settings',
    )
    default_privacy = models.CharField(max_length=20, choices=Privacy.choices, default=Privacy.UNLISTED)
    preserve_caption = models.BooleanField(default=True)
    auto_extract_hashtags = models.BooleanField(default=True)
    append_shorts_tag = models.BooleanField(default=True)
    require_rights_confirmation = models.BooleanField(default=True)
    sync_interval_minutes = models.PositiveIntegerField(default=60)
    default_sync_mode = models.CharField(max_length=20, choices=SyncMode.choices, default=SyncMode.SCHEDULED)
    timezone = models.CharField(max_length=100, default='UTC')
    notify_on_failure = models.BooleanField(default=True)
    notify_on_batch_complete = models.BooleanField(default=True)


class MigrationItem(TimestampedModel):
    video = models.ForeignKey(InstagramVideo, on_delete=models.PROTECT, related_name='migrations')
    youtube_account = models.ForeignKey(ConnectedAccount, on_delete=models.PROTECT, related_name='uploads')
    bulk_job = models.ForeignKey(BulkMigrationJob, on_delete=models.PROTECT, null=True, blank=True, related_name='items')
    source = models.CharField(max_length=20, choices=MigrationSource.choices)
    status = models.CharField(max_length=20, choices=UploadStatus.choices, default=UploadStatus.PENDING)
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    tags = models.JSONField(default=list, blank=True)
    privacy = models.CharField(max_length=20, choices=Privacy.choices, default=Privacy.PRIVATE)
    scheduled_at = models.DateTimeField(null=True, blank=True)
    progress = models.PositiveSmallIntegerField(default=0)
    attempts = models.PositiveIntegerField(default=0)
    youtube_video_id = models.CharField(max_length=255, blank=True)
    error = models.TextField(blank=True)
    uploaded_at = models.DateTimeField(null=True, blank=True)
    staged_at = models.DateTimeField(null=True, blank=True)
    upload_started_at = models.DateTimeField(null=True, blank=True)
    worker_heartbeat_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['video', 'youtube_account'], name='unique_video_destination'),
            models.CheckConstraint(condition=Q(progress__gte=0, progress__lte=100), name='upload_progress_range'),
            models.CheckConstraint(
                condition=(Q(source=MigrationSource.BULK, bulk_job__isnull=False) |
                           Q(source=MigrationSource.AUTO_SYNC, bulk_job__isnull=True)),
                name='migration_source_job_match',
            ),
        ]
        indexes = [models.Index(fields=['status', 'scheduled_at'], name='upload_status_schedule_idx')]

    def clean(self):
        super().clean()
        errors = {}
        destination = account_for(self.youtube_account_id, Platform.YOUTUBE, 'youtube_account', errors)
        video = InstagramVideo.objects.select_related('account').filter(pk=self.video_id).first() if self.video_id else None
        job = BulkMigrationJob.objects.filter(pk=self.bulk_job_id).first() if self.bulk_job_id else None
        if video and destination and video.account.user_id != destination.user_id:
            errors['youtube_account'] = 'The video and destination must belong to the same user.'
        if job and video and job.instagram_account_id != video.account_id:
            errors['bulk_job'] = 'The job source must match the video account.'
        if job and destination and job.youtube_account_id != destination.pk:
            errors['bulk_job'] = 'The job destination must match the upload destination.'
        if errors:
            raise ValidationError(errors)

from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.utils import timezone
from rest_framework import serializers

from .models import (
    AutoSyncConfig, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, Platform, Privacy, UploadStatus, UserSettings,
)


class AccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConnectedAccount
        fields = ['id', 'platform', 'external_id', 'display_name', 'connected', 'created_at', 'updated_at']
        read_only_fields = fields


class VideoSerializer(serializers.ModelSerializer):
    class Meta:
        model = InstagramVideo
        fields = ['id', 'account', 'external_id', 'title', 'caption', 'thumbnail_url', 'permalink',
                  'published_at', 'duration_seconds', 'media_type', 'created_at', 'updated_at']
        read_only_fields = fields


def account_queryset(user, platform):
    if not user.is_authenticated:
        return ConnectedAccount.objects.none()
    return ConnectedAccount.objects.filter(user=user, platform=platform, connected=True)


def validate_timezone(value):
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise serializers.ValidationError('Enter a valid IANA time zone.')
    return value


class AccountPairMixin:
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is not None:
            self.fields['instagram_account'].queryset = account_queryset(user, Platform.INSTAGRAM)
            self.fields['youtube_account'].queryset = account_queryset(user, Platform.YOUTUBE)


class AutoSyncSerializer(AccountPairMixin, serializers.ModelSerializer):
    timezone = serializers.CharField(validators=[validate_timezone], required=False)

    class Meta:
        model = AutoSyncConfig
        fields = ['id', 'instagram_account', 'youtube_account', 'enabled', 'interval_minutes',
                  'scheduled', 'schedule_time', 'timezone', 'privacy', 'last_checked_at', 'created_at', 'updated_at']
        read_only_fields = ['id', 'last_checked_at', 'created_at', 'updated_at']
        validators = []

    def validate_interval_minutes(self, value):
        if value < 1:
            raise serializers.ValidationError('The interval must be at least one minute.')
        return value

    def create(self, validated_data):
        if validated_data.get('enabled'):
            validated_data['last_checked_at'] = timezone.now()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if validated_data.get('enabled') and not instance.enabled:
            validated_data['last_checked_at'] = timezone.now()
        return super().update(instance, validated_data)

    def validate(self, attrs):
        source = attrs.get('instagram_account', getattr(self.instance, 'instagram_account', None))
        destination = attrs.get('youtube_account', getattr(self.instance, 'youtube_account', None))
        if source and destination:
            if not source.connected or not destination.connected:
                raise serializers.ValidationError('Both accounts must be connected.')
            if source.user_id != destination.user_id:
                raise serializers.ValidationError('Both accounts must belong to the same user.')
            existing = AutoSyncConfig.objects.filter(instagram_account=source, youtube_account=destination)
            if self.instance:
                existing = existing.exclude(pk=self.instance.pk)
            if existing.exists():
                raise serializers.ValidationError('An Auto Sync configuration already exists for this account pair.')
        return attrs


class BulkJobSerializer(serializers.ModelSerializer):
    total_videos = serializers.SerializerMethodField()
    uploaded_count = serializers.SerializerMethodField()
    failed_count = serializers.SerializerMethodField()
    pending_count = serializers.SerializerMethodField()

    class Meta:
        model = BulkMigrationJob
        fields = [
            'id', 'instagram_account', 'youtube_account', 'status', 'daily_limit', 'starts_at',
            'timezone', 'privacy', 'total_videos', 'uploaded_count', 'failed_count', 'pending_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields

    def get_total_videos(self, obj) -> int:
        return obj.items.count()

    def get_uploaded_count(self, obj) -> int:
        return obj.items.filter(status=UploadStatus.UPLOADED).count()

    def get_failed_count(self, obj) -> int:
        return obj.items.filter(status__in=[UploadStatus.FAILED, UploadStatus.REVIEW]).count()

    def get_pending_count(self, obj) -> int:
        return obj.items.filter(status__in=[UploadStatus.PENDING, UploadStatus.PROCESSING]).count()


class UserSettingsSerializer(serializers.ModelSerializer):
    timezone = serializers.CharField(validators=[validate_timezone], required=False)

    class Meta:
        model = UserSettings
        fields = [
            'default_privacy', 'preserve_caption', 'auto_extract_hashtags', 'append_shorts_tag',
            'require_rights_confirmation', 'sync_interval_minutes', 'default_sync_mode',
            'timezone', 'notify_on_failure', 'notify_on_batch_complete', 'updated_at',
        ]
        read_only_fields = ['updated_at']

    def validate_sync_interval_minutes(self, value):
        if value < 1:
            raise serializers.ValidationError('The interval must be at least one minute.')
        return value


class BulkRequestSerializer(AccountPairMixin, serializers.Serializer):
    instagram_account = serializers.PrimaryKeyRelatedField(queryset=ConnectedAccount.objects.none())
    youtube_account = serializers.PrimaryKeyRelatedField(queryset=ConnectedAccount.objects.none())
    video_ids = serializers.ListField(child=serializers.UUIDField(), allow_empty=False)
    daily_limit = serializers.IntegerField(min_value=1)
    starts_at = serializers.DateTimeField()
    timezone = serializers.CharField(default='UTC', validators=[validate_timezone])
    privacy = serializers.ChoiceField(choices=Privacy.choices, default=Privacy.PRIVATE)

    def validate_video_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError('Video IDs must be unique.')
        return value

    def validate(self, attrs):
        ids = attrs['video_ids']
        videos = InstagramVideo.objects.filter(account=attrs['instagram_account'], pk__in=ids)
        if videos.count() != len(ids):
            raise serializers.ValidationError({'video_ids': 'All videos must belong to the selected Instagram account.'})
        if MigrationItem.objects.filter(video_id__in=ids, youtube_account=attrs['youtube_account']).exists():
            raise serializers.ValidationError({'video_ids': 'One or more videos already have a migration for this destination.'})
        return attrs


class MigrationItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = MigrationItem
        fields = ['id', 'video', 'youtube_account', 'bulk_job', 'source', 'status', 'title', 'description',
                  'tags', 'privacy', 'scheduled_at', 'progress', 'attempts', 'youtube_video_id',
                  'error', 'uploaded_at', 'staged_at', 'upload_started_at', 'created_at', 'updated_at']
        read_only_fields = fields

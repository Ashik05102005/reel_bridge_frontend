from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from .models import (
    AutoSyncConfig, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, MigrationSource, Platform, UploadStatus,
)


class ModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username='creator')
        cls.other_user = get_user_model().objects.create_user(username='other')
        cls.instagram = ConnectedAccount.objects.create(user=cls.user, platform=Platform.INSTAGRAM, external_id='ig-1')
        cls.youtube = ConnectedAccount.objects.create(user=cls.user, platform=Platform.YOUTUBE, external_id='yt-1')
        cls.other_youtube = ConnectedAccount.objects.create(user=cls.other_user, platform=Platform.YOUTUBE, external_id='yt-2')
        cls.video = InstagramVideo.objects.create(account=cls.instagram, external_id='media-1', thumbnail_url='https://example.com/thumb.jpg')

    def test_video_metadata_and_duplicate_media(self):
        self.video.full_clean()
        with self.assertRaises(IntegrityError), transaction.atomic():
            InstagramVideo.objects.create(account=self.instagram, external_id='media-1')
        self.assertNotIn('video_file', {field.name for field in InstagramVideo._meta.fields})

    def test_video_requires_instagram_account(self):
        with self.assertRaises(ValidationError):
            InstagramVideo(account=self.youtube, external_id='wrong').full_clean()

    def test_auto_sync_requires_matching_accounts_and_positive_interval(self):
        config = AutoSyncConfig(instagram_account=self.instagram, youtube_account=self.youtube)
        config.full_clean()
        config.save()
        with self.assertRaises(ValidationError):
            AutoSyncConfig(instagram_account=self.instagram, youtube_account=self.other_youtube).full_clean()
        with self.assertRaises(ValidationError):
            AutoSyncConfig(instagram_account=self.instagram, youtube_account=self.youtube, interval_minutes=0).full_clean()

    def test_bulk_job_and_upload_relationships(self):
        job = BulkMigrationJob(instagram_account=self.instagram, youtube_account=self.youtube, starts_at=timezone.now())
        job.full_clean()
        job.save()
        item = MigrationItem(video=self.video, youtube_account=self.youtube, bulk_job=job, source=MigrationSource.BULK)
        item.full_clean()
        item.save()
        item.status = UploadStatus.UPLOADED
        item.progress = 100
        item.youtube_video_id = 'yt-video-1'
        item.uploaded_at = timezone.now()
        item.full_clean()
        item.save()
        self.assertEqual(MigrationItem.objects.get(pk=item.pk).youtube_video_id, 'yt-video-1')
        with self.assertRaises(IntegrityError), transaction.atomic():
            MigrationItem.objects.create(video=self.video, youtube_account=self.youtube, source=MigrationSource.AUTO_SYNC)

    def test_cross_user_upload_and_invalid_source_are_rejected(self):
        with self.assertRaises(ValidationError):
            MigrationItem(video=self.video, youtube_account=self.other_youtube, source=MigrationSource.AUTO_SYNC).full_clean()
        with self.assertRaises(IntegrityError), transaction.atomic():
            MigrationItem.objects.create(video=self.video, youtube_account=self.youtube, source=MigrationSource.BULK)

    def test_progress_is_bounded(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            MigrationItem.objects.create(video=self.video, youtube_account=self.youtube, source=MigrationSource.AUTO_SYNC, progress=101)

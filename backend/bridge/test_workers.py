from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from .auto_worker import poll_config
from .models import (
    AutoSyncConfig, BulkJobStatus, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, MigrationSource, Platform, UploadStatus,
)
from .platform_clients import UploadInterrupted
from .services import change_bulk_status
from .staging import cleanup_staged_video, library_video, stage_video, staged_file
from .tasks import dispatch_migrations
from .worker import claim_upload, flag_stale_uploads, process_upload, refresh_upload


class WorkerTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user(username='creator')
        cls.ig = ConnectedAccount.objects.create(user=user, platform=Platform.INSTAGRAM, external_id='ig')
        cls.yt = ConnectedAccount.objects.create(user=user, platform=Platform.YOUTUBE, external_id='yt')
        cls.video = InstagramVideo.objects.create(account=cls.ig, external_id='video', title='Forest', caption='Walk #trees')
        cls.job = BulkMigrationJob.objects.create(instagram_account=cls.ig, youtube_account=cls.yt,
            starts_at=timezone.now(), status=BulkJobStatus.RUNNING)
        cls.item = MigrationItem.objects.create(video=cls.video, youtube_account=cls.yt, bulk_job=cls.job,
            source=MigrationSource.BULK, title='Forest', description='Walk #trees', tags=['trees'])

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.enterContext(self.settings(REELBRIDGE_TEMP_VIDEO_DIR=self.directory / 'staging',
                                       REELBRIDGE_YOUTUBE_CLIENT_FACTORY='configured',
                                       REELBRIDGE_INSTAGRAM_CLIENT_FACTORY='configured'))
        self.source = self.directory / 'original.mp4'
        self.source.write_bytes(b'local test fixture')

    def stage(self):
        stage_video(self.item.pk, self.source)

    @patch('bridge.worker.upload_youtube_file', return_value={'id': 'yt-id'})
    @patch('bridge.worker.platform_client')
    def test_confirmed_upload_cleans_only_temporary_copy(self, factory, upload):
        self.stage()
        client = factory.return_value
        client.videos.return_value.list.return_value.execute.return_value = {
            'items': [{'processingDetails': {'processingStatus': 'processing'}}]}
        self.assertEqual(process_upload(self.item.pk), 'submitted')
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.PROCESSING)
        self.assertTrue(staged_file(self.item.pk).exists())
        client.videos.return_value.list.return_value.execute.return_value = {
            'items': [{'processingDetails': {'processingStatus': 'succeeded'}}]}
        refresh_upload(self.item.pk, client)
        self.item.refresh_from_db()
        self.job.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.UPLOADED)
        self.assertEqual(self.job.status, BulkJobStatus.COMPLETED)
        self.assertIsNone(staged_file(self.item.pk))
        self.assertTrue(self.source.exists())
        self.assertIsNone(self.item.staged_at)

    def test_paused_future_and_duplicate_claims(self):
        self.stage()
        change_bulk_status(self.job, 'pause')
        self.assertIsNone(claim_upload(self.item.pk))
        change_bulk_status(self.job, 'resume')
        self.item.scheduled_at = timezone.now() + timedelta(hours=1)
        self.item.save(update_fields=['scheduled_at'])
        self.assertIsNone(claim_upload(self.item.pk))
        self.item.scheduled_at = None
        self.item.save(update_fields=['scheduled_at'])
        self.assertIsNotNone(claim_upload(self.item.pk))
        self.assertIsNone(claim_upload(self.item.pk))

    @patch('bridge.worker.platform_client')
    @patch('bridge.worker.upload_youtube_file', side_effect=RuntimeError('uncertain'))
    def test_uncertain_upload_retains_file_for_review(self, upload, factory):
        self.stage()
        self.assertEqual(process_upload(self.item.pk), 'review')
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.REVIEW)
        self.assertTrue(staged_file(self.item.pk).exists())
        self.assertFalse(cleanup_staged_video(self.item.pk))

    @patch('bridge.worker.platform_client', side_effect=ValueError('unavailable'))
    def test_preparation_failure_is_retryable_and_keeps_file(self, factory):
        self.stage()
        self.assertEqual(process_upload(self.item.pk), 'failed')
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.FAILED)
        self.assertTrue(staged_file(self.item.pk).exists())

    @patch('bridge.worker.platform_client')
    @patch('bridge.worker.upload_youtube_file')
    def test_cancel_during_upload_requires_review(self, upload, factory):
        self.stage()
        def cancel_then_check(client, path, resource, heartbeat, should_continue):
            change_bulk_status(self.job, 'cancel')
            self.assertFalse(should_continue())
            raise UploadInterrupted()
        upload.side_effect = cancel_then_check
        self.assertEqual(process_upload(self.item.pk), 'review')
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.REVIEW)
        self.assertTrue(staged_file(self.item.pk).exists())

    def test_cancel_pending_cleans_staging_and_stale_upload_is_reviewed(self):
        self.stage()
        claim_upload(self.item.pk)
        MigrationItem.objects.filter(pk=self.item.pk).update(worker_heartbeat_at=timezone.now() - timedelta(hours=3))
        flag_stale_uploads()
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.REVIEW)
        self.assertTrue(staged_file(self.item.pk).exists())

    def test_cancel_pending_cleanup(self):
        self.stage()
        change_bulk_status(self.job, 'cancel')
        self.assertTrue(cleanup_staged_video(self.item.pk))
        self.assertTrue(self.source.exists())
        self.assertIsNone(staged_file(self.item.pk))

    def test_daily_limit_applies_to_late_backlog(self):
        self.job.daily_limit = 1
        self.job.save(update_fields=['daily_limit'])
        second_video = InstagramVideo.objects.create(account=self.ig, external_id='second')
        second = MigrationItem.objects.create(video=second_video, youtube_account=self.yt, bulk_job=self.job,
                                               source=MigrationSource.BULK)
        self.stage()
        stage_video(second.pk, self.source)
        self.assertIsNotNone(claim_upload(self.item.pk))
        self.assertIsNone(claim_upload(second.pk))

    def test_local_library_lookup_never_removes_original(self):
        library = self.directory / 'library'
        library.mkdir()
        original = library / 'video.mp4'
        original.write_bytes(b'library fixture')
        with self.settings(REELBRIDGE_LOCAL_VIDEO_LIBRARY=library):
            self.assertEqual(library_video('video'), original)
            self.assertIsNone(library_video('../video'))
            stage_video(self.item.pk, library_video('video'))
        change_bulk_status(self.job, 'cancel')
        cleanup_staged_video(self.item.pk)
        self.assertTrue(original.exists())

    @patch('bridge.tasks.process_migration.delay')
    def test_dispatch_stages_from_local_library(self, enqueue):
        library = self.directory / 'library'
        library.mkdir()
        (library / 'video.mp4').write_bytes(b'library fixture')
        with self.settings(REELBRIDGE_LOCAL_VIDEO_LIBRARY=library):
            dispatch_migrations()
        self.assertIsNotNone(staged_file(self.item.pk))
        enqueue.assert_called_once_with(str(self.item.pk))

    @patch('bridge.auto_worker.sync_instagram_media')
    @patch('bridge.auto_worker.platform_client')
    def test_auto_sync_queues_only_new_videos_once(self, factory, sync):
        now = timezone.now()
        config = AutoSyncConfig.objects.create(instagram_account=self.ig, youtube_account=self.yt,
            enabled=True, interval_minutes=1, last_checked_at=now - timedelta(minutes=5))
        new = InstagramVideo.objects.create(account=self.ig, external_id='new', title='New', published_at=now - timedelta(minutes=2))
        self.assertEqual(poll_config(config.pk, now), 1)
        self.assertEqual(poll_config(config.pk, now, force=True), 0)
        self.assertEqual(MigrationItem.objects.get(video=new).source, MigrationSource.AUTO_SYNC)
        config.enabled = False
        config.save()
        auto_item = MigrationItem.objects.get(video=new)
        stage_video(auto_item.pk, self.source)
        self.assertIsNone(claim_upload(auto_item.pk))

    @patch('bridge.worker.upload_youtube_file', return_value={'id': 'yt-auto-id'})
    @patch('bridge.worker.download_instagram_media')
    @patch('bridge.worker.platform_client')
    def test_auto_fetches_instagram_media_when_unstaged_and_cleans_up(self, factory, download, upload):
        def fake_download(account, client, external_id, destination_dir):
            destination_dir.mkdir(parents=True, exist_ok=True)
            target = destination_dir / 'source.mp4'
            target.write_bytes(b'remote ig reel bytes')
            return target

        download.side_effect = fake_download
        yt_client = Mock()
        yt_client.videos.return_value.list.return_value.execute.return_value = {
            'items': [{'processingDetails': {'processingStatus': 'succeeded'}}],
        }
        factory.side_effect = [Mock(), yt_client]

        self.assertEqual(process_upload(self.item.pk), 'submitted')
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, UploadStatus.UPLOADED)
        self.assertEqual(self.item.youtube_video_id, 'yt-auto-id')
        self.assertIsNone(staged_file(self.item.pk))
        self.assertIsNone(self.item.staged_at)

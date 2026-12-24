from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import (
    AutoSyncConfig, BulkJobStatus, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, MigrationSource, Platform, UploadStatus,
)


class ApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username='creator')
        cls.other = get_user_model().objects.create_user(username='other')
        cls.ig = ConnectedAccount.objects.create(user=cls.user, platform=Platform.INSTAGRAM, external_id='ig')
        cls.yt = ConnectedAccount.objects.create(user=cls.user, platform=Platform.YOUTUBE, external_id='yt')
        cls.other_ig = ConnectedAccount.objects.create(user=cls.other, platform=Platform.INSTAGRAM, external_id='other')
        cls.video = InstagramVideo.objects.create(account=cls.ig, external_id='v1', title='Beach', caption='A walk #beach')
        cls.video2 = InstagramVideo.objects.create(account=cls.ig, external_id='v2', title='Forest')
        cls.other_video = InstagramVideo.objects.create(account=cls.other_ig, external_id='other')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def bulk_data(self):
        return {'instagram_account': str(self.ig.pk), 'youtube_account': str(self.yt.pk),
                'video_ids': [str(self.video.pk), str(self.video2.pk)], 'daily_limit': 1,
                'starts_at': '2027-01-05T09:00:00Z', 'timezone': 'UTC', 'privacy': 'unlisted'}

    def test_lists_and_dashboard_are_scoped(self):
        self.assertEqual(len(self.client.get('/api/accounts/status/').data['accounts']), 2)
        self.assertEqual(self.client.get('/api/instagram/media/').data['count'], 2)
        self.assertEqual(self.client.get('/api/dashboard/').data['videos'], 2)
        self.assertEqual(self.client.get('/api/instagram/media/?account=invalid').status_code, 400)

    def test_anonymous_requests_are_rejected(self):
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get('/api/instagram/media/').status_code, [401, 403])

    def test_auto_sync_create_update_toggle(self):
        pair = {'instagram_account': str(self.ig.pk), 'youtube_account': str(self.yt.pk)}
        response = self.client.post('/api/automation/auto-sync/', {**pair, 'enabled': True}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        self.assertEqual(self.client.post('/api/automation/auto-sync/', pair, format='json').status_code, 400)
        self.assertEqual(self.client.patch(f'/api/automation/auto-sync/{pk}/', {'interval_minutes': 0}, format='json').status_code, 400)
        response = self.client.post(f'/api/automation/auto-sync/{pk}/toggle/', {'enabled': False}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(AutoSyncConfig.objects.get(pk=pk).enabled)
        self.assertEqual(len(self.client.get('/api/automation/auto-sync/').data), 1)

    def test_bulk_preview_create_and_duplicate(self):
        data = self.bulk_data()
        preview = self.client.post('/api/automation/bulk-migrations/preview/', data, format='json')
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual([row['day'] for row in preview.data['schedule']], [1, 2])
        self.assertEqual(BulkMigrationJob.objects.count(), 0)
        response = self.client.post('/api/automation/bulk-migrations/', data, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(MigrationItem.objects.count(), 2)
        self.assertEqual(self.client.post('/api/automation/bulk-migrations/', data, format='json').status_code, 400)
        self.assertEqual(self.client.get('/api/migrations/history/').data['count'], 2)
        self.assertEqual(self.client.get('/api/dashboard/').data['uploads']['pending'], 2)

    def test_bulk_rejects_other_users_video_and_account(self):
        data = self.bulk_data()
        data['video_ids'] = [str(self.other_video.pk)]
        self.assertEqual(self.client.post('/api/automation/bulk-migrations/', data, format='json').status_code, 400)
        data = self.bulk_data()
        data['instagram_account'] = str(self.other_ig.pk)
        self.assertEqual(self.client.post('/api/automation/bulk-migrations/', data, format='json').status_code, 400)

    def test_pause_resume_cancel_and_retry(self):
        response = self.client.post('/api/automation/bulk-migrations/', self.bulk_data(), format='json')
        pk = response.data['id']
        base = f'/api/automation/bulk-migrations/{pk}'
        self.assertEqual(self.client.post(f'{base}/pause/').data['status'], BulkJobStatus.PAUSED)
        self.assertEqual(self.client.post(f'{base}/resume/').data['status'], BulkJobStatus.RUNNING)
        item = MigrationItem.objects.get(video=self.video)
        item.status = UploadStatus.FAILED
        item.attempts = 1
        item.save()
        retry = self.client.post(f'/api/migrations/{item.pk}/retry/')
        self.assertEqual(retry.data['status'], UploadStatus.PENDING)
        self.assertEqual(retry.data['attempts'], 1)
        self.assertEqual(self.client.post(f'{base}/cancel/').data['status'], BulkJobStatus.CANCELLED)
        self.assertEqual(MigrationItem.objects.filter(status=UploadStatus.CANCELLED).count(), 2)
        self.assertEqual(self.client.post(f'{base}/resume/').status_code, 400)

    def test_retry_completed_job_and_reject_nonfailed(self):
        job = BulkMigrationJob.objects.create(instagram_account=self.ig, youtube_account=self.yt,
                                               starts_at=timezone.now(), status=BulkJobStatus.COMPLETED)
        item = MigrationItem.objects.create(video=self.video, youtube_account=self.yt, bulk_job=job,
                                            source=MigrationSource.BULK, status=UploadStatus.FAILED)
        self.assertEqual(self.client.post(f'/api/migrations/{item.pk}/retry/').status_code, 200)
        job.refresh_from_db()
        self.assertEqual(job.status, BulkJobStatus.RUNNING)
        self.assertEqual(self.client.post(f'/api/migrations/{item.pk}/retry/').status_code, 400)

    def test_disconnect_pauses_jobs_and_disables_sync(self):
        config = AutoSyncConfig.objects.create(instagram_account=self.ig, youtube_account=self.yt, enabled=True)
        job = BulkMigrationJob.objects.create(instagram_account=self.ig, youtube_account=self.yt, starts_at=timezone.now(), status=BulkJobStatus.RUNNING)
        response = self.client.post('/api/accounts/instagram/disconnect/')
        self.assertEqual(response.status_code, 200)
        config.refresh_from_db()
        job.refresh_from_db()
        self.assertFalse(config.enabled)
        self.assertEqual(job.status, BulkJobStatus.PAUSED)
        self.assertEqual(self.client.post(f'/api/automation/bulk-migrations/{job.pk}/resume/').status_code, 400)

    def test_live_integration_is_explicitly_unavailable(self):
        self.assertEqual(self.client.post('/api/instagram/media/sync/').status_code, 503)
        self.assertEqual(self.client.get('/api/accounts/instagram/oauth-url/').status_code, 501)

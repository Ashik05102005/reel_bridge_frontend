from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.exceptions import ValidationError

from .models import ConnectedAccount, InstagramVideo, Platform
from .platform_clients import sync_instagram_media, upload_youtube_file
from .platform_data import import_instagram_page, youtube_video_resource


class PlatformDataTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user(username='creator')
        cls.account = ConnectedAccount.objects.create(user=user, platform=Platform.INSTAGRAM, external_id='123')

    def test_import_filters_and_updates_without_storing_video_url(self):
        page = {'data': [{'id': '1', 'media_type': 'VIDEO', 'media_product_type': 'REELS',
                          'caption': 'A walk #nature', 'thumbnail_url': 'https://example.com/thumb.jpg',
                          'media_url': 'https://example.com/video.mp4', 'timestamp': '2026-01-01T12:00:00Z'},
                         {'id': '2', 'media_type': 'IMAGE'}]}
        self.assertEqual(import_instagram_page(self.account, page), {'created': 1, 'updated': 0, 'skipped': 1})
        page['data'][0]['caption'] = 'Updated'
        self.assertEqual(import_instagram_page(self.account, page)['updated'], 1)
        video = InstagramVideo.objects.get(external_id='1')
        self.assertEqual(video.media_type, 'reel')
        self.assertEqual(video.caption, 'Updated')
        self.assertNotIn('media_url', {field.name for field in video._meta.fields})

    def test_invalid_page_does_not_write(self):
        with self.assertRaises(ValidationError):
            import_instagram_page(self.account, {'data': [{'id': '1', 'media_type': 'VIDEO'}, {'id': '2'}]})
        self.assertEqual(InstagramVideo.objects.count(), 0)

    def test_sync_follows_cursors(self):
        client = Mock()
        first, second = Mock(), Mock()
        first.json.return_value = {'data': [{'id': '1', 'media_type': 'VIDEO'}],
                                   'paging': {'next': 'present', 'cursors': {'after': 'cursor'}}}
        second.json.return_value = {'data': [{'id': '2', 'media_type': 'VIDEO'}]}
        client.get.side_effect = [first, second]
        self.assertEqual(sync_instagram_media(self.account, client)['created'], 2)
        self.assertEqual(client.get.call_args_list[1].kwargs['params']['after'], 'cursor')

    def test_resource_validation(self):
        video = InstagramVideo(account=self.account, title='Forest', caption='Walk #trees #Trees')
        resource = youtube_video_resource(video, privacy='unlisted')
        self.assertEqual(resource['snippet']['tags'], ['trees'])
        self.assertEqual(resource['status']['privacyStatus'], 'unlisted')
        video.caption = 'x' * 5001
        with self.assertRaises(ValueError):
            youtube_video_resource(video)

    def test_upload_uses_local_file_and_returns_video_id(self):
        client = Mock()
        request = client.videos.return_value.insert.return_value
        progress = Mock()
        progress.progress.return_value = 0.5
        request.next_chunk.side_effect = [(progress, None), (None, {'id': 'youtube-id'})]
        callback = Mock()
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'test.mp4'
            path.write_bytes(b'test fixture')
            response = upload_youtube_file(client, path, {'snippet': {}, 'status': {}}, callback)
        self.assertEqual(response['id'], 'youtube-id')
        callback.assert_called_once_with(0.5)

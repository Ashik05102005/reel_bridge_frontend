from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlparse

from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .crypto import decrypt_token, encrypt_token
from .models import ConnectedAccount, Platform
from .oauth import OAuthFlowError, make_oauth_state, verify_oauth_state

TEST_FERNET_KEY = Fernet.generate_key().decode()
TEST_OAUTH_SETTINGS = {
    'REELBRIDGE_TOKEN_ENCRYPTION_KEY': TEST_FERNET_KEY,
    'GOOGLE_CLIENT_ID': 'test-google-id',
    'GOOGLE_CLIENT_SECRET': 'test-google-secret',
    'YOUTUBE_REDIRECT_URI': 'http://127.0.0.1:8000/api/accounts/youtube/callback/',
    'META_APP_ID': 'test-meta-id',
    'META_APP_SECRET': 'test-meta-secret',
    'META_LOGIN_CONFIG_ID': 'test-config-123',
    'META_GRAPH_VERSION': 'v22.0',
    'INSTAGRAM_REDIRECT_URI': 'http://127.0.0.1:8000/api/accounts/instagram/callback/',
    'FRONTEND_URL': 'http://localhost:5173',
}


def _mock_response(payload, ok=True):
    resp = MagicMock()
    resp.ok = ok
    resp.json.return_value = payload
    return resp


@override_settings(**TEST_OAUTH_SETTINGS)
class OAuthTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username='oauthuser')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_encrypt_decrypt_roundtrip_and_state_verification(self):
        secret = 'ya29.super-secret-token'
        encrypted = encrypt_token(secret)
        self.assertNotEqual(encrypted, secret)
        self.assertEqual(decrypt_token(encrypted), secret)

        state = make_oauth_state(self.user.pk, Platform.YOUTUBE)
        self.assertEqual(verify_oauth_state(state, Platform.YOUTUBE), self.user)
        with self.assertRaises(OAuthFlowError):
            verify_oauth_state(state, Platform.INSTAGRAM)
        with self.assertRaises(OAuthFlowError):
            verify_oauth_state('tampered', Platform.YOUTUBE)

    def test_youtube_oauth_url_and_callback_store_encrypted_tokens(self):
        url_resp = self.client.get('/api/accounts/youtube/oauth-url/')
        self.assertEqual(url_resp.status_code, 200)
        parsed = urlparse(url_resp.data['url'])
        query = parse_qs(parsed.query)
        self.assertEqual(query['access_type'], ['offline'])
        self.assertEqual(query['prompt'], ['consent'])
        self.assertIn('youtube.upload', query['scope'][0])
        state = query['state'][0]

        with patch('bridge.oauth.requests.post', return_value=_mock_response({
            'access_token': 'yt-access-123',
            'refresh_token': 'yt-refresh-456',
            'expires_in': 3600,
            'scope': 'https://www.googleapis.com/auth/youtube.upload',
        })), patch('bridge.oauth.requests.get', return_value=_mock_response({
            'items': [{'id': 'UC_TEST_1', 'snippet': {'title': 'My Shorts Channel'}}],
        })):
            callback = self.client.get(
                f'/api/accounts/youtube/callback/?code=abc&state={state}'
            )

        self.assertEqual(callback.status_code, 302)
        self.assertIn('connected=youtube', callback['Location'])

        account = ConnectedAccount.objects.get(user=self.user, platform=Platform.YOUTUBE)
        self.assertEqual(account.external_id, 'UC_TEST_1')
        self.assertEqual(account.display_name, 'My Shorts Channel')
        self.assertNotEqual(account.access_token_encrypted, 'yt-access-123')
        self.assertEqual(decrypt_token(account.access_token_encrypted), 'yt-access-123')
        self.assertEqual(decrypt_token(account.refresh_token_encrypted), 'yt-refresh-456')

        # Account status serializer must never expose token fields
        status_resp = self.client.get('/api/accounts/status/')
        serialized = status_resp.data['accounts'][0]
        self.assertNotIn('access_token_encrypted', serialized)
        self.assertNotIn('refresh_token_encrypted', serialized)

        # Disconnect clears stored tokens
        self.client.post('/api/accounts/youtube/disconnect/')
        account.refresh_from_db()
        self.assertFalse(account.connected)
        self.assertEqual(account.access_token_encrypted, '')
        self.assertEqual(account.refresh_token_encrypted, '')

    def test_instagram_oauth_url_and_callback_store_long_lived_token(self):
        url_resp = self.client.get('/api/accounts/instagram/oauth-url/')
        self.assertEqual(url_resp.status_code, 200)
        parsed = urlparse(url_resp.data['url'])
        self.assertEqual(parsed.netloc, 'www.facebook.com')
        query = parse_qs(parsed.query)
        self.assertEqual(query['client_id'], ['test-meta-id'])
        self.assertEqual(query['config_id'], ['test-config-123'])
        state = query['state'][0]

        with patch('bridge.oauth.requests.get', side_effect=[
            _mock_response({'access_token': 'suat-token-999'}),
            _mock_response({
                'data': {
                    'scopes': ['instagram_basic'],
                    'granular_scopes': [
                        {'scope': 'instagram_basic', 'target_ids': ['17841400']},
                    ],
                }
            }),
            _mock_response({'id': '17841400', 'username': 'reelbridge'}),
        ]):
            callback = self.client.get(
                f'/api/accounts/instagram/callback/?code=unified-code&state={state}'
            )

        self.assertEqual(callback.status_code, 302)
        self.assertIn('connected=instagram', callback['Location'])

        account = ConnectedAccount.objects.get(user=self.user, platform=Platform.INSTAGRAM)
        self.assertEqual(account.external_id, '17841400')
        self.assertEqual(account.display_name, '@reelbridge')
        self.assertIsNone(account.token_expires_at)
        self.assertEqual(decrypt_token(account.access_token_encrypted), 'suat-token-999')

    def test_callback_rejects_missing_or_invalid_state(self):
        resp = self.client.get('/api/accounts/youtube/callback/?code=abc&state=bad')
        self.assertEqual(resp.status_code, 302)
        self.assertIn('error=', resp['Location'])
        self.assertEqual(ConnectedAccount.objects.count(), 0)

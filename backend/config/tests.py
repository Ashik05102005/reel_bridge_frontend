from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import OperationalError
from django.test import TestCase
from django.urls import reverse


class HealthTests(TestCase):
    def test_database_connection(self):
        response = self.client.get(reverse('health'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'status': 'ok', 'database': 'connected'})

    @patch('config.views.connection.cursor', side_effect=OperationalError)
    def test_database_unavailable(self, cursor):
        response = self.client.get(reverse('health'))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()['database'], 'unavailable')

    def test_only_get_is_allowed(self):
        self.assertEqual(self.client.post(reverse('health')).status_code, 405)


class AuthAndDocsTests(TestCase):
    def test_jwt_obtain_refresh_and_access_protected_endpoint(self):
        user_model = get_user_model()
        user_model.objects.create_user(username='demo', password='strong-test-password-123')

        token_response = self.client.post(
            reverse('token_obtain_pair'),
            {'username': 'demo', 'password': 'strong-test-password-123'},
            content_type='application/json',
        )
        self.assertEqual(token_response.status_code, 200)
        access = token_response.json()['access']
        refresh = token_response.json()['refresh']

        api_response = self.client.get(
            '/api/dashboard/',
            HTTP_AUTHORIZATION=f'Bearer {access}',
        )
        self.assertEqual(api_response.status_code, 200)
        self.assertEqual(api_response.json()['videos'], 0)

        me_response = self.client.get(
            reverse('auth_me'),
            HTTP_AUTHORIZATION=f'Bearer {access}',
        )
        self.assertEqual(me_response.status_code, 200)
        self.assertEqual(me_response.json()['username'], 'demo')

        refresh_response = self.client.post(
            reverse('token_refresh'),
            {'refresh': refresh},
            content_type='application/json',
        )
        self.assertEqual(refresh_response.status_code, 200)
        self.assertIn('access', refresh_response.json())

    def test_cors_header_allows_vite_dev_origin(self):
        response = self.client.get(
            reverse('health'),
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Access-Control-Allow-Origin'], 'http://localhost:5173')

    def test_openapi_schema_and_docs_endpoints(self):
        schema_response = self.client.get(reverse('schema'))
        self.assertEqual(schema_response.status_code, 200)
        self.assertIn('openapi', schema_response.content.decode())

        docs_response = self.client.get(reverse('swagger-ui'))
        self.assertEqual(docs_response.status_code, 200)

        redoc_response = self.client.get(reverse('redoc'))
        self.assertEqual(redoc_response.status_code, 200)

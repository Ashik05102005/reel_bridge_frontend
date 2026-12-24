from unittest.mock import patch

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

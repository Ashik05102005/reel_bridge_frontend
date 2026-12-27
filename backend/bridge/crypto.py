"""Fernet symmetric encryption helpers for OAuth tokens at rest."""

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _get_fernet():
    key = getattr(settings, 'REELBRIDGE_TOKEN_ENCRYPTION_KEY', '') or ''
    if not key:
        raise ImproperlyConfigured(
            'REELBRIDGE_TOKEN_ENCRYPTION_KEY is not configured. '
            'Generate one with Fernet.generate_key().'
        )
    try:
        return Fernet(key.encode() if isinstance(key, str) else key)
    except (TypeError, ValueError) as exc:
        raise ImproperlyConfigured('REELBRIDGE_TOKEN_ENCRYPTION_KEY must be a valid Fernet key.') from exc


def encrypt_token(value):
    """Encrypt a plaintext OAuth token string for database storage."""
    if not value:
        return ''
    return _get_fernet().encrypt(value.encode('utf-8')).decode('utf-8')


def decrypt_token(value):
    """Decrypt a stored OAuth token string back to plaintext."""
    if not value:
        return ''
    try:
        return _get_fernet().decrypt(value.encode('utf-8')).decode('utf-8')
    except InvalidToken as exc:
        raise ValueError('Stored OAuth token could not be decrypted with the current key.') from exc

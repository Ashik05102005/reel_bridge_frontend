"""Client factory callables configured via REELBRIDGE_*_CLIENT_FACTORY env vars."""

from datetime import timedelta

import requests
from django.conf import settings
from django.utils import timezone
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

from .crypto import decrypt_token
from .models import Platform
from .oauth import YOUTUBE_SCOPES, refresh_youtube_access_token


def build_instagram_client(account):
    """Return a requests.Session authenticated with the stored Instagram/Meta access token."""
    if account.platform != Platform.INSTAGRAM or not account.connected:
        raise ValueError('A connected Instagram account is required.')
    access_token = decrypt_token(account.access_token_encrypted)
    if not access_token:
        raise ValueError('Instagram account has no stored access token. Reconnect the account.')

    session = requests.Session()
    session.headers.update({'Authorization': f'Bearer {access_token}'})
    return session


def build_youtube_client(account):
    """Return an authenticated googleapiclient YouTube Data API v3 resource."""
    if account.platform != Platform.YOUTUBE or not account.connected:
        raise ValueError('A connected YouTube account is required.')

    needs_refresh = (
        not account.access_token_encrypted
        or (
            account.token_expires_at is not None
            and account.token_expires_at <= timezone.now() + timedelta(minutes=2)
        )
    )
    if needs_refresh and account.refresh_token_encrypted:
        access_token = refresh_youtube_access_token(account)
    else:
        access_token = decrypt_token(account.access_token_encrypted)

    if not access_token:
        raise ValueError('YouTube account has no stored access token. Reconnect the account.')

    refresh_token = decrypt_token(account.refresh_token_encrypted) if account.refresh_token_encrypted else None
    credentials = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        token_uri='https://oauth2.googleapis.com/token',
        client_id=settings.GOOGLE_CLIENT_ID,
        client_secret=settings.GOOGLE_CLIENT_SECRET,
        scopes=account.scopes or YOUTUBE_SCOPES,
    )
    return build('youtube', 'v3', credentials=credentials, cache_discovery=False)

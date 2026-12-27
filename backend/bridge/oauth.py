"""OAuth 2.0 helpers for official YouTube (Google) and Instagram (Meta Graph API) accounts."""

import logging
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.core.exceptions import ImproperlyConfigured
from django.utils import timezone

from .crypto import decrypt_token, encrypt_token
from .models import ConnectedAccount, Platform

logger = logging.getLogger(__name__)

OAUTH_STATE_SALT = 'reelbridge-oauth-state'
OAUTH_STATE_MAX_AGE = 600  # 10 minutes

YOUTUBE_SCOPES = [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly',
]
INSTAGRAM_SCOPES = [
    'instagram_basic',
]


class OAuthConfigurationError(RuntimeError):
    """Raised when required OAuth credentials or encryption keys are not configured."""


class OAuthFlowError(RuntimeError):
    """Raised when an OAuth authorization callback or token refresh fails."""


def _require_encryption_key():
    if not getattr(settings, 'REELBRIDGE_TOKEN_ENCRYPTION_KEY', ''):
        raise OAuthConfigurationError('REELBRIDGE_TOKEN_ENCRYPTION_KEY is not configured.')


def make_oauth_state(user_id, platform):
    return signing.dumps(
        {'uid': str(user_id), 'platform': platform},
        salt=OAUTH_STATE_SALT,
    )


def verify_oauth_state(state, platform):
    if not state:
        raise OAuthFlowError('Missing OAuth state parameter.')
    try:
        payload = signing.loads(state, salt=OAUTH_STATE_SALT, max_age=OAUTH_STATE_MAX_AGE)
    except signing.SignatureExpired as exc:
        raise OAuthFlowError('OAuth session expired. Please try connecting again.') from exc
    except signing.BadSignature as exc:
        raise OAuthFlowError('Invalid OAuth state parameter.') from exc
    if payload.get('platform') != platform:
        raise OAuthFlowError('OAuth state platform mismatch.')
    user = get_user_model().objects.filter(pk=payload.get('uid')).first()
    if user is None:
        raise OAuthFlowError('OAuth user could not be found.')
    return user


# --- YouTube (Google OAuth 2.0) ---

def _require_google_config():
    _require_encryption_key()
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise OAuthConfigurationError('Google OAuth credentials are not configured.')


def build_youtube_auth_url(user):
    _require_google_config()
    params = {
        'client_id': settings.GOOGLE_CLIENT_ID,
        'redirect_uri': settings.YOUTUBE_REDIRECT_URI,
        'response_type': 'code',
        'scope': ' '.join(YOUTUBE_SCOPES),
        'access_type': 'offline',
        'prompt': 'consent',
        'include_granted_scopes': 'true',
        'state': make_oauth_state(user.pk, Platform.YOUTUBE),
    }
    return f'https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}'


def complete_youtube_oauth(code, state):
    _require_google_config()
    user = verify_oauth_state(state, Platform.YOUTUBE)
    if not code:
        raise OAuthFlowError('Missing authorization code from Google.')

    token_resp = requests.post(
        'https://oauth2.googleapis.com/token',
        data={
            'code': code,
            'client_id': settings.GOOGLE_CLIENT_ID,
            'client_secret': settings.GOOGLE_CLIENT_SECRET,
            'redirect_uri': settings.YOUTUBE_REDIRECT_URI,
            'grant_type': 'authorization_code',
        },
        timeout=20,
    )
    if not token_resp.ok:
        raise OAuthFlowError('Failed to exchange authorization code with Google.')
    token_data = token_resp.json()
    access_token = token_data.get('access_token', '')
    refresh_token = token_data.get('refresh_token', '')
    expires_in = int(token_data.get('expires_in') or 3600)
    granted_scopes = (token_data.get('scope') or '').split() or YOUTUBE_SCOPES
    if not access_token:
        raise OAuthFlowError('Google did not return an access token.')

    channel_resp = requests.get(
        'https://www.googleapis.com/youtube/v3/channels',
        params={'part': 'snippet', 'mine': 'true'},
        headers={'Authorization': f'Bearer {access_token}'},
        timeout=20,
    )
    if not channel_resp.ok:
        raise OAuthFlowError('Failed to load YouTube channel details.')
    items = channel_resp.json().get('items') or []
    if not items:
        raise OAuthFlowError('No YouTube channel found for this Google account.')
    channel = items[0]
    external_id = channel['id']
    display_name = (channel.get('snippet') or {}).get('title') or external_id

    try:
        encrypted_access = encrypt_token(access_token)
        encrypted_refresh = encrypt_token(refresh_token) if refresh_token else ''
    except ImproperlyConfigured as exc:
        raise OAuthConfigurationError(str(exc)) from exc

    existing = ConnectedAccount.objects.filter(
        user=user, platform=Platform.YOUTUBE, external_id=external_id
    ).first()
    defaults = {
        'display_name': display_name,
        'connected': True,
        'access_token_encrypted': encrypted_access,
        'token_expires_at': timezone.now() + timedelta(seconds=expires_in),
        'scopes': granted_scopes,
    }
    if encrypted_refresh:
        defaults['refresh_token_encrypted'] = encrypted_refresh
    elif existing and existing.refresh_token_encrypted:
        defaults['refresh_token_encrypted'] = existing.refresh_token_encrypted

    account, _ = ConnectedAccount.objects.update_or_create(
        user=user,
        platform=Platform.YOUTUBE,
        external_id=external_id,
        defaults=defaults,
    )
    return account


def refresh_youtube_access_token(account):
    """Refresh an expired YouTube OAuth access token using the stored refresh token."""
    _require_google_config()
    refresh_token = decrypt_token(account.refresh_token_encrypted)
    if not refresh_token:
        raise OAuthFlowError('No YouTube refresh token is stored. Reconnect the account.')

    resp = requests.post(
        'https://oauth2.googleapis.com/token',
        data={
            'client_id': settings.GOOGLE_CLIENT_ID,
            'client_secret': settings.GOOGLE_CLIENT_SECRET,
            'refresh_token': refresh_token,
            'grant_type': 'refresh_token',
        },
        timeout=20,
    )
    if not resp.ok:
        raise OAuthFlowError('Failed to refresh YouTube access token.')
    data = resp.json()
    new_access = data.get('access_token')
    if not new_access:
        raise OAuthFlowError('Google refresh response did not contain an access token.')
    expires_in = int(data.get('expires_in') or 3600)
    account.access_token_encrypted = encrypt_token(new_access)
    account.token_expires_at = timezone.now() + timedelta(seconds=expires_in)
    account.save(update_fields=['access_token_encrypted', 'token_expires_at', 'updated_at'])
    return new_access


# --- Instagram (Meta API setup with Unified Login — System-user access token) ---

def _require_instagram_config():
    _require_encryption_key()
    if not settings.META_APP_ID or not settings.META_APP_SECRET:
        raise OAuthConfigurationError(
            'Meta OAuth credentials (META_APP_ID / META_APP_SECRET) are not configured.'
        )
    if not getattr(settings, 'META_LOGIN_CONFIG_ID', ''):
        raise OAuthConfigurationError(
            'META_LOGIN_CONFIG_ID is not configured. Create a configuration under '
            'Instagram → API setup with Unified login and add its ID to backend/.env.local.'
        )


def build_instagram_auth_url(user):
    _require_instagram_config()
    params = {
        'client_id': settings.META_APP_ID,
        'config_id': settings.META_LOGIN_CONFIG_ID,
        'redirect_uri': settings.INSTAGRAM_REDIRECT_URI,
        'response_type': 'code',
        'state': make_oauth_state(user.pk, Platform.INSTAGRAM),
    }
    return f'https://www.facebook.com/{settings.META_GRAPH_VERSION}/dialog/oauth?{urlencode(params)}'


def _extract_ig_id_from_debug_token(version, access_token):
    debug_resp = requests.get(
        f'https://graph.facebook.com/{version}/debug_token',
        params={
            'input_token': access_token,
            'access_token': f'{settings.META_APP_ID}|{settings.META_APP_SECRET}',
        },
        timeout=20,
    )
    if not debug_resp.ok:
        return None, [], 'debug_token request failed'
    data = debug_resp.json().get('data') or {}
    scopes = data.get('scopes') or []
    granular = data.get('granular_scopes') or []
    summary = ', '.join(f"{g.get('scope')}={g.get('target_ids', [])}" for g in granular)

    # Prefer instagram_basic target_ids, then any other instagram_* scope target_ids
    for preferred in ('instagram_basic',):
        for entry in granular:
            if entry.get('scope') == preferred and entry.get('target_ids'):
                return str(entry['target_ids'][0]), scopes, summary

    for entry in granular:
        if (entry.get('scope') or '').startswith('instagram_') and entry.get('target_ids'):
            return str(entry['target_ids'][0]), scopes, summary

    return None, scopes, summary


def complete_instagram_oauth(code, state):
    _require_instagram_config()
    user = verify_oauth_state(state, Platform.INSTAGRAM)
    clean_code = (code or '').strip()
    if clean_code.endswith('#_'):
        clean_code = clean_code[:-2]
    if not clean_code:
        raise OAuthFlowError('Missing authorization code from Meta.')

    version = settings.META_GRAPH_VERSION
    token_resp = requests.get(
        f'https://graph.facebook.com/{version}/oauth/access_token',
        params={
            'client_id': settings.META_APP_ID,
            'client_secret': settings.META_APP_SECRET,
            'redirect_uri': settings.INSTAGRAM_REDIRECT_URI,
            'code': clean_code,
        },
        timeout=20,
    )
    if not token_resp.ok:
        try:
            err_msg = (token_resp.json().get('error') or {}).get('message', '')
        except ValueError:
            err_msg = ''
        logger.warning('Meta Unified Login token exchange failed (%s): %s', token_resp.status_code, err_msg)
        detail = (
            f'Failed to exchange authorization code with Meta: {err_msg}'
            if err_msg
            else 'Failed to exchange authorization code with Meta.'
        )
        raise OAuthFlowError(detail)

    token_data = token_resp.json()
    access_token = token_data.get('access_token')
    if not access_token:
        raise OAuthFlowError('Meta did not return an access token.')
    expires_in = token_data.get('expires_in')
    token_expires_at = (
        timezone.now() + timedelta(seconds=int(expires_in))
        if expires_in
        else None  # System-user access tokens (SUAT) do not expire
    )

    ig_id, granted_scopes, granular_summary = _extract_ig_id_from_debug_token(version, access_token)

    # Fallback: check assigned/owned Instagram accounts and /me/accounts
    if not ig_id:
        for edge in ('me/assigned_instagram_accounts', 'me/instagram_accounts'):
            edge_resp = requests.get(
                f'https://graph.facebook.com/{version}/{edge}',
                params={'fields': 'id,username,name', 'access_token': access_token},
                timeout=20,
            )
            if edge_resp.ok:
                edge_items = edge_resp.json().get('data') or []
                if edge_items and edge_items[0].get('id'):
                    ig_id = str(edge_items[0]['id'])
                    break

    if not ig_id:
        pages_resp = requests.get(
            f'https://graph.facebook.com/{version}/me/accounts',
            params={
                'fields': 'id,name,instagram_business_account{id,username,name},connected_instagram_account{id,username,name}',
                'access_token': access_token,
            },
            timeout=20,
        )
        if pages_resp.ok:
            for page in pages_resp.json().get('data') or []:
                candidate = page.get('instagram_business_account') or page.get('connected_instagram_account')
                if candidate and candidate.get('id'):
                    ig_id = str(candidate['id'])
                    break

    if not ig_id:
        logger.warning('Meta Unified Login returned no Instagram account ID. granular_scopes=[%s]', granular_summary)
        raise OAuthFlowError(
            'No authorized Instagram professional account was returned. '
            f'Granular scopes: [{granular_summary or "none"}].'
        )

    profile_resp = requests.get(
        f'https://graph.facebook.com/{version}/{ig_id}',
        params={
            'fields': 'id,username,name',
            'access_token': access_token,
        },
        timeout=20,
    )
    if profile_resp.ok:
        profile = profile_resp.json()
        username = profile.get('username')
        display_name = f'@{username}' if username else profile.get('name') or ig_id
    else:
        display_name = ig_id

    try:
        encrypted_access = encrypt_token(access_token)
    except ImproperlyConfigured as exc:
        raise OAuthConfigurationError(str(exc)) from exc

    account, _ = ConnectedAccount.objects.update_or_create(
        user=user,
        platform=Platform.INSTAGRAM,
        external_id=ig_id,
        defaults={
            'display_name': display_name,
            'connected': True,
            'access_token_encrypted': encrypted_access,
            'refresh_token_encrypted': '',
            'token_expires_at': token_expires_at,
            'scopes': granted_scopes or INSTAGRAM_SCOPES,
        },
    )
    return account


def build_auth_url(user, platform):
    if platform == Platform.YOUTUBE:
        return build_youtube_auth_url(user)
    if platform == Platform.INSTAGRAM:
        return build_instagram_auth_url(user)
    raise OAuthFlowError(f'Unsupported platform: {platform}')


def complete_oauth(platform, code, state):
    if platform == Platform.YOUTUBE:
        return complete_youtube_oauth(code, state)
    if platform == Platform.INSTAGRAM:
        return complete_instagram_oauth(code, state)
    raise OAuthFlowError(f'Unsupported platform: {platform}')

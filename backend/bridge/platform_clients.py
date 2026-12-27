"""Platform operations using clients supplied by the calling application."""

import mimetypes
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import quote, urlparse

import requests
from django.conf import settings
from googleapiclient.http import MediaFileUpload

from .models import Platform
from .platform_data import import_instagram_page


def sync_instagram_media(account, client, api_version=None):
    """Read an account's media pages with a supplied Instagram Graph client."""
    if account.platform != Platform.INSTAGRAM or not account.connected:
        raise ValueError('A connected Instagram account is required.')
    version = api_version or getattr(settings, 'META_GRAPH_VERSION', 'v22.0')
    account_id = quote(account.external_id, safe='')
    url = f'https://graph.facebook.com/{version}/{account_id}/media'
    params = {'fields': 'id,media_type,media_product_type,caption,thumbnail_url,permalink,timestamp'}
    totals = {'created': 0, 'updated': 0, 'skipped': 0}
    cursors = set()
    while True:
        response = client.get(url, params=params, timeout=30)
        response.raise_for_status()
        payload = response.json()
        counts = import_instagram_page(account, payload)
        for key in totals:
            totals[key] += counts[key]
        paging = payload.get('paging') or {}
        cursor = (paging.get('cursors') or {}).get('after') if paging.get('next') else None
        if not cursor:
            return totals
        if cursor in cursors:
            raise ValueError('Instagram returned a repeated pagination cursor.')
        cursors.add(cursor)
        params = {**params, 'after': cursor}


def download_instagram_media(account, client, external_id, destination_dir, api_version=None, max_bytes=500 * 1024 * 1024):
    """Fetch temporary video bytes for the owner's own Instagram media via official Graph API.

    The signed media_url is used transiently to stream bytes to destination_dir/source.mp4
    and is never persisted in the database.
    """
    if account.platform != Platform.INSTAGRAM or not account.connected:
        raise ValueError('A connected Instagram account is required.')
    if not external_id:
        raise ValueError('Instagram media ID is missing.')

    version = api_version or getattr(settings, 'META_GRAPH_VERSION', 'v22.0')
    media_id = quote(str(external_id), safe='')
    meta_resp = client.get(
        f'https://graph.facebook.com/{version}/{media_id}',
        params={'fields': 'media_url,media_type'},
        timeout=30,
    )
    meta_resp.raise_for_status()
    payload = meta_resp.json()
    media_url = payload.get('media_url') or ''
    if not media_url:
        raise ValueError('Instagram did not return a downloadable media_url for this item (it may be restricted or copyrighted).')
    if urlparse(media_url).scheme != 'https':
        raise ValueError('Instagram returned a non-HTTPS media URL.')

    directory = Path(destination_dir)
    directory.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with requests.get(media_url, stream=True, timeout=(15, 120)) as video_resp:
            video_resp.raise_for_status()
            written = 0
            with NamedTemporaryFile(dir=directory, suffix='.part', delete=False) as output:
                temporary = Path(output.name)
                for chunk in video_resp.iter_content(chunk_size=1024 * 1024):
                    if not chunk:
                        continue
                    written += len(chunk)
                    if written > max_bytes:
                        raise ValueError('Instagram video exceeds the maximum allowed file size.')
                    output.write(chunk)
            if written == 0:
                raise ValueError('Downloaded Instagram video file is empty.')
        target = directory / 'source.mp4'
        os.replace(temporary, target)
        temporary = None
        return target
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)


class UploadInterrupted(Exception):
    pass


def upload_youtube_file(client, file_path, resource, progress_callback=None, should_continue=None):
    """Upload a caller-provided local video file using a supplied YouTube client."""
    path = Path(file_path)
    if not path.is_file():
        raise ValueError('The local video file does not exist.')
    mime_type = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    media = MediaFileUpload(str(path), mimetype=mime_type, chunksize=8 * 1024 * 1024, resumable=True)
    try:
        request = client.videos().insert(part='snippet,status', body=resource, media_body=media)
        response = None
        while response is None:
            if should_continue and not should_continue():
                raise UploadInterrupted('Upload cancelled while in progress.')
            progress, response = request.next_chunk()
            if progress is not None and progress_callback:
                progress_callback(progress.progress())
    finally:
        media.stream().close()
    if not response.get('id'):
        raise ValueError('YouTube did not return a video ID.')
    return response

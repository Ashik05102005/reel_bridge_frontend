"""Platform operations using clients supplied by the calling application."""

import mimetypes
from pathlib import Path
from urllib.parse import quote

from googleapiclient.http import MediaFileUpload

from .models import Platform
from .platform_data import import_instagram_page


def sync_instagram_media(account, client, api_version='v27.0'):
    """Read an account's media pages with a supplied Instagram Graph client."""
    if account.platform != Platform.INSTAGRAM or not account.connected:
        raise ValueError('A connected Instagram account is required.')
    account_id = quote(account.external_id, safe='')
    url = f'https://graph.facebook.com/{api_version}/{account_id}/media'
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

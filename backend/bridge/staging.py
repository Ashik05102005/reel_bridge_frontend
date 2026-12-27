"""Manage temporary copies of caller-provided local videos."""

import os
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import MigrationItem, UploadStatus

VIDEO_SUFFIXES = ('.mp4', '.mov', '.webm', '.m4v')


def staging_directory(item_id):
    return settings.REELBRIDGE_TEMP_VIDEO_DIR / str(item_id)


def staged_file(item_id):
    directory = staging_directory(item_id)
    return next((directory / f'source{suffix}' for suffix in VIDEO_SUFFIXES
                 if (directory / f'source{suffix}').is_file()), None)


def library_video(external_id):
    library = settings.REELBRIDGE_LOCAL_VIDEO_LIBRARY
    if not library or not external_id or not external_id.replace('_', '').replace('-', '').isalnum():
        return None
    matches = [library / f'{external_id}{suffix}' for suffix in VIDEO_SUFFIXES
               if (library / f'{external_id}{suffix}').is_file()]
    if len(matches) > 1:
        raise ValueError('Multiple local videos match this Instagram media ID.')
    return matches[0] if matches else None


def stage_video(item_id, source_path):
    source = Path(source_path)
    suffix = source.suffix.lower()
    if not source.is_file() or suffix not in VIDEO_SUFFIXES:
        raise ValueError('Provide an existing MP4, MOV, WebM, or M4V file.')
    item = MigrationItem.objects.get(pk=item_id)
    directory = staging_directory(item.pk)
    directory.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with NamedTemporaryFile(dir=directory, suffix='.part', delete=False) as output:
            temporary = Path(output.name)
            with source.open('rb') as input_file:
                shutil.copyfileobj(input_file, output)
        with transaction.atomic():
            item = MigrationItem.objects.select_for_update().get(pk=item.pk)
            if item.status != UploadStatus.PENDING or item.staged_at or staged_file(item.pk):
                raise ValueError('Only pending items without a staged file can be staged.')
            target = directory / f'source{suffix}'
            os.replace(temporary, target)
            temporary = None
            item.staged_at = timezone.now()
            item.save(update_fields=['staged_at', 'updated_at'])
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)
    return item


def stage_video_from_upload(item_id, uploaded_file, max_bytes=500 * 1024 * 1024):
    """Stage a user-uploaded video file for a pending migration item."""
    suffix = Path(getattr(uploaded_file, 'name', '') or '').suffix.lower()
    if suffix not in VIDEO_SUFFIXES:
        raise ValueError('Upload an MP4, MOV, WebM, or M4V video file.')
    if getattr(uploaded_file, 'size', 0) > max_bytes:
        raise ValueError('Uploaded video exceeds the maximum allowed file size.')

    item = MigrationItem.objects.get(pk=item_id)
    directory = staging_directory(item.pk)
    directory.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        written = 0
        with NamedTemporaryFile(dir=directory, suffix='.part', delete=False) as output:
            temporary = Path(output.name)
            for chunk in uploaded_file.chunks():
                written += len(chunk)
                if written > max_bytes:
                    raise ValueError('Uploaded video exceeds the maximum allowed file size.')
                output.write(chunk)
        if written == 0:
            raise ValueError('Uploaded video file is empty.')
        with transaction.atomic():
            item = MigrationItem.objects.select_for_update().get(pk=item.pk)
            if item.status != UploadStatus.PENDING:
                raise ValueError('Only pending items can have a video uploaded.')
            existing = staged_file(item.pk)
            if existing:
                existing.unlink(missing_ok=True)
            target = directory / f'source{suffix}'
            os.replace(temporary, target)
            temporary = None
            item.staged_at = timezone.now()
            item.error = ''
            item.save(update_fields=['staged_at', 'error', 'updated_at'])
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)
    return item


def cleanup_staged_video(item_id):
    with transaction.atomic():
        item = MigrationItem.objects.select_for_update().get(pk=item_id)
        if item.status not in (UploadStatus.UPLOADED, UploadStatus.CANCELLED) or not item.staged_at:
            return False
        path = staged_file(item.pk)
        if path:
            path.unlink(missing_ok=True)
        item.staged_at = None
        item.save(update_fields=['staged_at', 'updated_at'])
        try:
            staging_directory(item.pk).rmdir()
        except OSError:
            pass
        return True

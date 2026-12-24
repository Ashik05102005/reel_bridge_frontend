"""Convert platform metadata without storing or transferring video files."""

from django.db import transaction
from rest_framework import serializers

from .models import InstagramVideo, Platform, Privacy
from .services import upload_metadata


class InstagramMediaRecord(serializers.Serializer):
    id = serializers.CharField(max_length=255)
    media_type = serializers.ChoiceField(choices=['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'])
    media_product_type = serializers.CharField(required=False, allow_blank=True)
    caption = serializers.CharField(required=False, allow_blank=True, default='')
    thumbnail_url = serializers.URLField(required=False, allow_blank=True, default='', max_length=2000)
    permalink = serializers.URLField(required=False, allow_blank=True, default='', max_length=2000)
    timestamp = serializers.DateTimeField(required=False, allow_null=True, default=None)


@transaction.atomic
def import_instagram_page(account, payload):
    """Upsert top-level videos from one Instagram media response page."""
    if account.platform != Platform.INSTAGRAM:
        raise ValueError('An Instagram account is required.')
    if not isinstance(payload, dict) or not isinstance(payload.get('data'), list):
        raise ValueError('Expected a response object containing a data list.')
    serializer = InstagramMediaRecord(data=payload['data'], many=True)
    serializer.is_valid(raise_exception=True)
    created = updated = skipped = 0
    for record in serializer.validated_data:
        if record['media_type'] != 'VIDEO':
            skipped += 1
            continue
        _, is_created = InstagramVideo.objects.update_or_create(
            account=account, external_id=record['id'],
            defaults={'caption': record['caption'], 'thumbnail_url': record['thumbnail_url'],
                      'permalink': record['permalink'], 'published_at': record['timestamp'],
                      'media_type': 'reel' if record.get('media_product_type') == 'REELS' else 'video'},
        )
        created += int(is_created)
        updated += int(not is_created)
    return {'created': created, 'updated': updated, 'skipped': skipped}


def youtube_video_resource(video, privacy=Privacy.PRIVATE, category_id='22'):
    """Prepare a videos.insert resource for a future upload worker."""
    metadata = upload_metadata(video)
    return youtube_resource(metadata['title'], metadata['description'], metadata['tags'], privacy, category_id)


def youtube_resource(title, description, source_tags, privacy=Privacy.PRIVATE, category_id='22'):
    if privacy not in Privacy.values:
        raise ValueError('Invalid YouTube privacy status.')
    title = title.strip()[:100]
    if not title or any(char in title + description for char in '<>'):
        raise ValueError('YouTube title and description must be nonempty where required and cannot contain angle brackets.')
    if len(description.encode('utf-8')) > 5000:
        raise ValueError('YouTube description exceeds 5000 bytes.')
    tags = []
    seen = set()
    for tag in source_tags:
        key = tag.casefold()
        if key not in seen:
            tags.append(tag)
            seen.add(key)
    if sum(len(tag) + (2 if ' ' in tag else 0) for tag in tags) + max(0, len(tags) - 1) > 500:
        raise ValueError('YouTube tags exceed the 500-character limit.')
    return {'snippet': {'title': title, 'description': description, 'tags': tags, 'categoryId': str(category_id)},
            'status': {'privacyStatus': privacy}}

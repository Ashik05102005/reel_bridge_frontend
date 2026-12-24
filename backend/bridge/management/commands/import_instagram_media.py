import json
from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.management.base import BaseCommand, CommandError
from rest_framework.exceptions import ValidationError

from bridge.models import ConnectedAccount, Platform
from bridge.platform_data import import_instagram_page


class Command(BaseCommand):
    help = 'Import one saved Instagram media response page into an existing account.'

    def add_arguments(self, parser):
        parser.add_argument('--account', required=True, help='ReelBridge Instagram account UUID')
        parser.add_argument('--file', required=True, help='Path to a JSON response file')

    def handle(self, *args, **options):
        try:
            account = ConnectedAccount.objects.get(pk=options['account'], platform=Platform.INSTAGRAM)
        except (ConnectedAccount.DoesNotExist, ValueError, DjangoValidationError) as exc:
            raise CommandError('Instagram account not found.') from exc
        try:
            payload = json.loads(Path(options['file']).read_text(encoding='utf-8'))
            result = import_instagram_page(account, payload)
        except (OSError, ValueError, ValidationError) as exc:
            raise CommandError(f'Could not import response: {exc}') from exc
        self.stdout.write(self.style.SUCCESS(
            f"Created {result['created']}, updated {result['updated']}, skipped {result['skipped']}."
        ))

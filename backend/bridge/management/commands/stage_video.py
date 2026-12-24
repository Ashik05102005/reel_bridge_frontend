from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from bridge.models import MigrationItem
from bridge.staging import stage_video


class Command(BaseCommand):
    help = 'Stage a local video copy for a pending migration item.'

    def add_arguments(self, parser):
        parser.add_argument('--item', required=True, help='Migration item UUID')
        parser.add_argument('--file', required=True, help='Path to a local video file')

    def handle(self, *args, **options):
        try:
            item = stage_video(options['item'], options['file'])
        except (MigrationItem.DoesNotExist, ValidationError, ValueError, OSError) as exc:
            raise CommandError(f'Could not stage video: {exc}') from exc
        self.stdout.write(self.style.SUCCESS(f'Staged a temporary copy for {item.pk}.'))

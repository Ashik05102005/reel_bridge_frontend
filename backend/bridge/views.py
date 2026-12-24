from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from kombu.exceptions import OperationalError

from .models import (
    AutoSyncConfig, BulkJobStatus, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, Platform, UploadStatus,
)
from .serializers import (
    AccountSerializer, AutoSyncSerializer, BulkJobSerializer, BulkRequestSerializer,
    MigrationItemSerializer, VideoSerializer,
)
from .services import bulk_schedule, change_bulk_status, create_bulk_job, retry_item
from .tasks import run_auto_sync, sync_media


class UserAPIView(APIView):
    permission_classes = [IsAuthenticated]


class ResultsPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 200


class AccountStatusView(UserAPIView):
    def get(self, request):
        accounts = ConnectedAccount.objects.filter(user=request.user).order_by('platform', 'display_name')
        return Response({'accounts': AccountSerializer(accounts, many=True).data})


class AccountDisconnectView(UserAPIView):
    @transaction.atomic
    def post(self, request, platform):
        if platform not in Platform.values:
            raise serializers.ValidationError({'platform': 'Unknown platform.'})
        accounts = ConnectedAccount.objects.filter(user=request.user, platform=platform, connected=True)
        ids = list(accounts.values_list('pk', flat=True))
        accounts.update(connected=False, updated_at=timezone.now())
        AutoSyncConfig.objects.filter(Q(instagram_account_id__in=ids) | Q(youtube_account_id__in=ids)).update(
            enabled=False, updated_at=timezone.now(),
        )
        BulkMigrationJob.objects.filter(
            Q(instagram_account_id__in=ids) | Q(youtube_account_id__in=ids),
            status__in=[BulkJobStatus.PENDING, BulkJobStatus.RUNNING],
        ).update(status=BulkJobStatus.PAUSED, updated_at=timezone.now())
        return Response({'platform': platform, 'connected': False})


class IntegrationPendingView(UserAPIView):
    def post(self, request, **kwargs):
        return Response({'detail': 'Live platform integration is not implemented yet.'}, status=status.HTTP_501_NOT_IMPLEMENTED)

    def get(self, request, **kwargs):
        return self.post(request, **kwargs)


class MediaSyncView(UserAPIView):
    def post(self, request):
        if not settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY:
            return Response({'detail': 'Instagram client is not configured.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        accounts = ConnectedAccount.objects.filter(user=request.user, platform=Platform.INSTAGRAM, connected=True)
        if request.data.get('account'):
            account_id = serializers.UUIDField().run_validation(request.data['account'])
            accounts = accounts.filter(pk=account_id)
        ids = list(accounts.values_list('pk', flat=True))
        if not ids:
            raise serializers.ValidationError('No connected Instagram account was found.')
        try:
            for account_id in ids:
                sync_media.delay(str(account_id))
        except OperationalError:
            return Response({'detail': 'Background queue is unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({'queued': len(ids)}, status=status.HTTP_202_ACCEPTED)


class AutoSyncRunView(UserAPIView):
    def post(self, request):
        if not settings.REELBRIDGE_INSTAGRAM_CLIENT_FACTORY:
            return Response({'detail': 'Instagram client is not configured.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        ids = list(AutoSyncConfig.objects.filter(instagram_account__user=request.user, enabled=True).values_list('pk', flat=True))
        try:
            for config_id in ids:
                run_auto_sync.delay(str(config_id))
        except OperationalError:
            return Response({'detail': 'Background queue is unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({'queued': len(ids)}, status=status.HTTP_202_ACCEPTED)


class VideoListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = VideoSerializer
    pagination_class = ResultsPagination

    def get_queryset(self):
        videos = InstagramVideo.objects.filter(account__user=self.request.user)
        account_id = self.request.query_params.get('account')
        if account_id:
            videos = videos.filter(account_id=serializers.UUIDField().run_validation(account_id))
        return videos.order_by('-published_at', '-created_at')


class AutoSyncListView(UserAPIView):
    def get(self, request):
        configs = AutoSyncConfig.objects.filter(instagram_account__user=request.user).order_by('-updated_at')
        return Response(AutoSyncSerializer(configs, many=True, context={'request': request}).data)

    def post(self, request):
        serializer = AutoSyncSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            instance = serializer.save()
        except IntegrityError:
            raise serializers.ValidationError('An Auto Sync configuration already exists for this account pair.')
        return Response(AutoSyncSerializer(instance, context={'request': request}).data, status=status.HTTP_201_CREATED)


class AutoSyncDetailView(UserAPIView):
    def patch(self, request, pk):
        instance = get_object_or_404(AutoSyncConfig, pk=pk, instagram_account__user=request.user)
        serializer = AutoSyncSerializer(instance, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            serializer.save()
        except IntegrityError:
            raise serializers.ValidationError('An Auto Sync configuration already exists for this account pair.')
        return Response(serializer.data)


class AutoSyncToggleView(UserAPIView):
    def post(self, request, pk):
        instance = get_object_or_404(AutoSyncConfig, pk=pk, instagram_account__user=request.user)
        serializer = serializers.BooleanField()
        enabled = serializer.run_validation(request.data.get('enabled'))
        if enabled and not (instance.instagram_account.connected and instance.youtube_account.connected):
            raise serializers.ValidationError('Both accounts must be connected to enable Auto Sync.')
        if enabled and not instance.enabled:
            instance.last_checked_at = timezone.now()
        instance.enabled = enabled
        instance.save(update_fields=['enabled', 'last_checked_at', 'updated_at'])
        return Response(AutoSyncSerializer(instance, context={'request': request}).data)


class BulkListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BulkJobSerializer
    pagination_class = ResultsPagination

    def get_queryset(self):
        return BulkMigrationJob.objects.filter(instagram_account__user=self.request.user).order_by('-created_at')

    def post(self, request):
        serializer = BulkRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            job = create_bulk_job(serializer.validated_data)
        except IntegrityError:
            raise serializers.ValidationError({'video_ids': 'A migration already exists for one or more videos.'})
        return Response(BulkJobSerializer(job).data, status=status.HTTP_201_CREATED)


class BulkPreviewView(UserAPIView):
    def post(self, request):
        serializer = BulkRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        rows = bulk_schedule(serializer.validated_data)
        return Response({'schedule': [{**row, 'video_id': str(row['video_id']),
                                      'scheduled_at': row['scheduled_at'].isoformat()} for row in rows]})


class BulkActiveView(UserAPIView):
    def get(self, request):
        jobs = BulkMigrationJob.objects.filter(
            instagram_account__user=request.user,
            status__in=[BulkJobStatus.PENDING, BulkJobStatus.RUNNING, BulkJobStatus.PAUSED],
        ).order_by('-created_at')
        return Response(BulkJobSerializer(jobs, many=True).data)


class BulkActionView(UserAPIView):
    def post(self, request, pk, action):
        job = get_object_or_404(BulkMigrationJob, pk=pk, instagram_account__user=request.user)
        if action == 'resume' and not (job.instagram_account.connected and job.youtube_account.connected):
            raise serializers.ValidationError('Both accounts must be connected to resume the job.')
        return Response(BulkJobSerializer(change_bulk_status(job, action)).data)


class HistoryView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MigrationItemSerializer
    pagination_class = ResultsPagination

    def get_queryset(self):
        items = MigrationItem.objects.filter(youtube_account__user=self.request.user)
        value = self.request.query_params.get('status')
        if value:
            value = serializers.ChoiceField(choices=UploadStatus.choices).run_validation(value)
            items = items.filter(status=value)
        return items.order_by('-created_at')


class RetryView(UserAPIView):
    def post(self, request, pk):
        item = get_object_or_404(MigrationItem, pk=pk, youtube_account__user=request.user)
        if not item.youtube_account.connected or not item.video.account.connected:
            raise serializers.ValidationError('Both accounts must be connected to retry.')
        return Response(MigrationItemSerializer(retry_item(item)).data)


class DashboardView(UserAPIView):
    def get(self, request):
        videos = InstagramVideo.objects.filter(account__user=request.user)
        items = MigrationItem.objects.filter(youtube_account__user=request.user)
        counts = items.aggregate(**{value: Count('id', filter=Q(status=value)) for value in UploadStatus.values})
        return Response({'videos': videos.count(), 'uploads': counts})

from urllib.parse import urlencode

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema, inline_serializer
from kombu.exceptions import OperationalError
from rest_framework import generics, serializers, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    AutoSyncConfig, BulkJobStatus, BulkMigrationJob, ConnectedAccount, InstagramVideo,
    MigrationItem, Platform, UploadStatus, UserSettings,
)
from .oauth import OAuthConfigurationError, OAuthFlowError, build_auth_url, complete_oauth
from .serializers import (
    AccountSerializer, AutoSyncSerializer, BulkJobSerializer, BulkRequestSerializer,
    MigrationItemSerializer, UserSettingsSerializer, VideoSerializer,
)
from .services import bulk_schedule, change_bulk_status, create_bulk_job, remove_pending_item, retry_item
from .staging import stage_video_from_upload
from .tasks import run_auto_sync, sync_media


class UserAPIView(APIView):
    permission_classes = [IsAuthenticated]


class ResultsPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 200


_DetailResponse = inline_serializer(
    name='DetailResponse',
    fields={'detail': serializers.CharField()},
)
_QueuedResponse = inline_serializer(
    name='QueuedResponse',
    fields={'queued': serializers.IntegerField()},
)
_ScheduleItemSerializer = inline_serializer(
    name='BulkScheduleItem',
    fields={
        'video_id': serializers.UUIDField(),
        'day': serializers.IntegerField(),
        'scheduled_at': serializers.DateTimeField(),
    },
)


class AccountStatusView(UserAPIView):
    @extend_schema(
        tags=['Accounts'],
        responses=inline_serializer(
            name='AccountStatusResponse',
            fields={'accounts': AccountSerializer(many=True)},
        ),
    )
    def get(self, request):
        accounts = ConnectedAccount.objects.filter(user=request.user).order_by('platform', 'display_name')
        return Response({'accounts': AccountSerializer(accounts, many=True).data})


class AccountDisconnectView(UserAPIView):
    @extend_schema(
        tags=['Accounts'],
        request=None,
        responses=inline_serializer(
            name='AccountDisconnectResponse',
            fields={
                'platform': serializers.CharField(),
                'connected': serializers.BooleanField(),
            },
        ),
    )
    @transaction.atomic
    def post(self, request, platform):
        if platform not in Platform.values:
            raise serializers.ValidationError({'platform': 'Unknown platform.'})
        accounts = ConnectedAccount.objects.filter(user=request.user, platform=platform, connected=True)
        ids = list(accounts.values_list('pk', flat=True))
        accounts.update(
            connected=False,
            access_token_encrypted='',
            refresh_token_encrypted='',
            token_expires_at=None,
            scopes=[],
            updated_at=timezone.now(),
        )
        AutoSyncConfig.objects.filter(Q(instagram_account_id__in=ids) | Q(youtube_account_id__in=ids)).update(
            enabled=False, updated_at=timezone.now(),
        )
        BulkMigrationJob.objects.filter(
            Q(instagram_account_id__in=ids) | Q(youtube_account_id__in=ids),
            status__in=[BulkJobStatus.PENDING, BulkJobStatus.RUNNING],
        ).update(status=BulkJobStatus.PAUSED, updated_at=timezone.now())
        return Response({'platform': platform, 'connected': False})


class OAuthUrlView(UserAPIView):
    @extend_schema(
        tags=['Accounts'],
        responses={
            200: inline_serializer(
                name='OAuthUrlResponse',
                fields={
                    'platform': serializers.CharField(),
                    'url': serializers.URLField(),
                },
            ),
            400: _DetailResponse,
            503: _DetailResponse,
        },
    )
    def get(self, request, platform):
        if platform not in Platform.values:
            return Response({'detail': 'Unknown platform.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            url = build_auth_url(request.user, platform)
        except OAuthConfigurationError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({'platform': platform, 'url': url})

    @extend_schema(tags=['Accounts'], request=None, responses={200: _DetailResponse, 503: _DetailResponse})
    def post(self, request, platform):
        return self.get(request, platform)


class OAuthCallbackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        tags=['Accounts'],
        parameters=[
            OpenApiParameter('code', OpenApiTypes.STR, OpenApiParameter.QUERY, required=False),
            OpenApiParameter('state', OpenApiTypes.STR, OpenApiParameter.QUERY, required=False),
            OpenApiParameter('error', OpenApiTypes.STR, OpenApiParameter.QUERY, required=False),
        ],
        responses={302: None},
    )
    def get(self, request, platform):
        frontend_redirect = f"{settings.FRONTEND_URL}/connect-accounts"
        if platform not in Platform.values:
            return HttpResponseRedirect(f"{frontend_redirect}?{urlencode({'error': 'Unsupported platform.'})}")

        provider_error = request.query_params.get('error')
        if provider_error:
            return HttpResponseRedirect(f"{frontend_redirect}?{urlencode({'error': f'{platform} authorization cancelled.'})}")

        try:
            complete_oauth(
                platform,
                request.query_params.get('code', ''),
                request.query_params.get('state', ''),
            )
        except (OAuthConfigurationError, OAuthFlowError) as exc:
            return HttpResponseRedirect(f"{frontend_redirect}?{urlencode({'error': str(exc)})}")

        return HttpResponseRedirect(f"{frontend_redirect}?{urlencode({'connected': platform})}")


class MediaSyncView(UserAPIView):
    @extend_schema(
        tags=['Instagram Media'],
        request=inline_serializer(
            name='MediaSyncRequest',
            fields={'account': serializers.UUIDField(required=False)},
        ),
        responses={202: _QueuedResponse, 503: _DetailResponse},
    )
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
    @extend_schema(
        tags=['Auto Sync'],
        request=None,
        responses={202: _QueuedResponse, 503: _DetailResponse},
    )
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


@extend_schema(
    tags=['Instagram Media'],
    parameters=[OpenApiParameter('account', OpenApiTypes.UUID, OpenApiParameter.QUERY, required=False)],
)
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
    @extend_schema(tags=['Auto Sync'], responses=AutoSyncSerializer(many=True))
    def get(self, request):
        configs = AutoSyncConfig.objects.filter(instagram_account__user=request.user).order_by('-updated_at')
        return Response(AutoSyncSerializer(configs, many=True, context={'request': request}).data)

    @extend_schema(tags=['Auto Sync'], request=AutoSyncSerializer, responses={201: AutoSyncSerializer})
    def post(self, request):
        serializer = AutoSyncSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            instance = serializer.save()
        except IntegrityError:
            raise serializers.ValidationError('An Auto Sync configuration already exists for this account pair.')
        return Response(AutoSyncSerializer(instance, context={'request': request}).data, status=status.HTTP_201_CREATED)


class AutoSyncDetailView(UserAPIView):
    @extend_schema(tags=['Auto Sync'], request=AutoSyncSerializer, responses=AutoSyncSerializer)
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
    @extend_schema(
        tags=['Auto Sync'],
        request=inline_serializer(
            name='AutoSyncToggleRequest',
            fields={'enabled': serializers.BooleanField()},
        ),
        responses=AutoSyncSerializer,
    )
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

    @extend_schema(tags=['Bulk Migration'])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(tags=['Bulk Migration'], request=BulkRequestSerializer, responses={201: BulkJobSerializer})
    def post(self, request):
        serializer = BulkRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            job = create_bulk_job(serializer.validated_data)
        except IntegrityError:
            raise serializers.ValidationError({'video_ids': 'A migration already exists for one or more videos.'})
        return Response(BulkJobSerializer(job).data, status=status.HTTP_201_CREATED)


class BulkPreviewView(UserAPIView):
    @extend_schema(
        tags=['Bulk Migration'],
        request=BulkRequestSerializer,
        responses=inline_serializer(
            name='BulkPreviewResponse',
            fields={'schedule': serializers.ListSerializer(child=_ScheduleItemSerializer)},
        ),
    )
    def post(self, request):
        serializer = BulkRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        rows = bulk_schedule(serializer.validated_data)
        return Response({'schedule': [{**row, 'video_id': str(row['video_id']),
                                      'scheduled_at': row['scheduled_at'].isoformat()} for row in rows]})


class BulkActiveView(UserAPIView):
    @extend_schema(tags=['Bulk Migration'], responses=BulkJobSerializer(many=True))
    def get(self, request):
        jobs = BulkMigrationJob.objects.filter(
            instagram_account__user=request.user,
            status__in=[BulkJobStatus.PENDING, BulkJobStatus.RUNNING, BulkJobStatus.PAUSED],
        ).order_by('-created_at')
        return Response(BulkJobSerializer(jobs, many=True).data)


class BulkActionView(UserAPIView):
    @extend_schema(tags=['Bulk Migration'], request=None, responses=BulkJobSerializer)
    def post(self, request, pk, action):
        job = get_object_or_404(BulkMigrationJob, pk=pk, instagram_account__user=request.user)
        if action == 'resume' and not (job.instagram_account.connected and job.youtube_account.connected):
            raise serializers.ValidationError('Both accounts must be connected to resume the job.')
        return Response(BulkJobSerializer(change_bulk_status(job, action)).data)


@extend_schema(
    tags=['Migrations'],
    parameters=[
        OpenApiParameter(
            'status',
            OpenApiTypes.STR,
            OpenApiParameter.QUERY,
            required=False,
            enum=UploadStatus.values,
        )
    ],
)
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
    @extend_schema(tags=['Migrations'], request=None, responses=MigrationItemSerializer)
    def post(self, request, pk):
        item = get_object_or_404(MigrationItem, pk=pk, youtube_account__user=request.user)
        if not item.youtube_account.connected or not item.video.account.connected:
            raise serializers.ValidationError('Both accounts must be connected to retry.')
        return Response(MigrationItemSerializer(retry_item(item)).data)


class MigrationItemDeleteView(UserAPIView):
    @extend_schema(tags=['Migrations'], responses={204: None, 400: _DetailResponse})
    def delete(self, request, pk):
        item = get_object_or_404(MigrationItem, pk=pk, youtube_account__user=request.user)
        remove_pending_item(item)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MigrationVideoUploadView(UserAPIView):
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        tags=['Migrations'],
        request={
            'multipart/form-data': inline_serializer(
                name='VideoUploadRequest',
                fields={'file': serializers.FileField()},
            )
        },
        responses={200: MigrationItemSerializer, 400: _DetailResponse},
    )
    def post(self, request, pk):
        item = get_object_or_404(MigrationItem, pk=pk, youtube_account__user=request.user)
        uploaded = request.FILES.get('file')
        if not uploaded:
            raise serializers.ValidationError({'file': 'Attach an MP4, MOV, WebM, or M4V video file.'})
        try:
            updated = stage_video_from_upload(item.pk, uploaded)
        except ValueError as exc:
            raise serializers.ValidationError({'file': str(exc)})
        return Response(MigrationItemSerializer(updated).data)


class DashboardView(UserAPIView):
    @extend_schema(
        tags=['Dashboard'],
        responses=inline_serializer(
            name='DashboardResponse',
            fields={
                'videos': serializers.IntegerField(),
                'uploads': serializers.DictField(child=serializers.IntegerField()),
            },
        ),
    )
    def get(self, request):
        videos = InstagramVideo.objects.filter(account__user=request.user)
        items = MigrationItem.objects.filter(youtube_account__user=request.user)
        counts = items.aggregate(**{value: Count('id', filter=Q(status=value)) for value in UploadStatus.values})
        return Response({'videos': videos.count(), 'uploads': counts})


class CurrentUserView(UserAPIView):
    @extend_schema(
        tags=['Auth'],
        responses=inline_serializer(
            name='CurrentUserResponse',
            fields={
                'id': serializers.IntegerField(),
                'username': serializers.CharField(),
                'email': serializers.EmailField(allow_blank=True),
                'first_name': serializers.CharField(allow_blank=True),
                'last_name': serializers.CharField(allow_blank=True),
            },
        ),
    )
    def get(self, request):
        user = request.user
        return Response({
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
        })


class UserSettingsView(UserAPIView):
    @extend_schema(tags=['Settings'], responses=UserSettingsSerializer)
    def get(self, request):
        instance, _ = UserSettings.objects.get_or_create(user=request.user)
        return Response(UserSettingsSerializer(instance).data)

    @extend_schema(tags=['Settings'], request=UserSettingsSerializer, responses=UserSettingsSerializer)
    def patch(self, request):
        instance, _ = UserSettings.objects.get_or_create(user=request.user)
        serializer = UserSettingsSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

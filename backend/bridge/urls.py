from django.urls import path

from . import views

urlpatterns = [
    path('accounts/status/', views.AccountStatusView.as_view()),
    path('accounts/<str:platform>/disconnect/', views.AccountDisconnectView.as_view()),
    path('accounts/<str:platform>/oauth-url/', views.OAuthUrlView.as_view()),
    path('accounts/<str:platform>/callback/', views.OAuthCallbackView.as_view()),
    path('instagram/media/', views.VideoListView.as_view()),
    path('instagram/media/sync/', views.MediaSyncView.as_view()),
    path('automation/auto-sync/', views.AutoSyncListView.as_view()),
    path('automation/auto-sync/<uuid:pk>/', views.AutoSyncDetailView.as_view()),
    path('automation/auto-sync/<uuid:pk>/toggle/', views.AutoSyncToggleView.as_view()),
    path('automation/auto-sync/run/', views.AutoSyncRunView.as_view()),
    path('automation/bulk-migrations/', views.BulkListView.as_view()),
    path('automation/bulk-migrations/preview/', views.BulkPreviewView.as_view()),
    path('automation/bulk-migrations/active/', views.BulkActiveView.as_view()),
    path('automation/bulk-migrations/<uuid:pk>/pause/', views.BulkActionView.as_view(), {'action': 'pause'}),
    path('automation/bulk-migrations/<uuid:pk>/resume/', views.BulkActionView.as_view(), {'action': 'resume'}),
    path('automation/bulk-migrations/<uuid:pk>/cancel/', views.BulkActionView.as_view(), {'action': 'cancel'}),
    path('migrations/history/', views.HistoryView.as_view()),
    path('migrations/<uuid:pk>/', views.MigrationItemDeleteView.as_view()),
    path('migrations/<uuid:pk>/retry/', views.RetryView.as_view()),
    path('migrations/<uuid:pk>/upload-video/', views.MigrationVideoUploadView.as_view()),
    path('dashboard/', views.DashboardView.as_view()),
    path('settings/', views.UserSettingsView.as_view()),
]

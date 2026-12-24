# ReelBridge backend

The Django service lives alongside the React app. It provides REST APIs, platform adapters, and Celery background processing. Live account authorization and frontend integration remain pending.

## Data model

- `ConnectedAccount` identifies an Instagram or YouTube account belonging to a Django user.
- `InstagramVideo` stores the media ID, caption, thumbnail URL, permalink, and other metadata.
- `AutoSyncConfig` stores the account pair, enabled state, polling interval, and upload preferences.
- `BulkMigrationJob` stores the account pair, daily limit, schedule, and job status.
- `MigrationItem` stores the upload queue and history, including status, attempts, progress, and the YouTube video ID. A unique constraint prevents duplicate uploads of the same source video to the same destination.

No video file or video bytes are stored in these models. The worker removes temporary copies after confirmed processing or cancellation of a pending item. Account relationship validation is available through `full_clean()` and should be called by the application when creating or updating records outside the API.

## REST API

The following routes use the current Django user (authenticated via JWT Bearer token or Django session). They operate on records already in the database.

### Authentication & API Docs

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/token/` | Obtain JWT access and refresh tokens |
| POST | `/api/auth/token/refresh/` | Refresh an access token |
| GET | `/api/schema/` | Download the OpenAPI 3 schema (`drf-spectacular`) |
| GET | `/api/docs/` | Interactive Swagger UI |
| GET | `/api/redoc/` | ReDoc API documentation |

Copy `backend/.env.example` to `backend/.env` to configure `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, database credentials, and `CELERY_BROKER_URL` automatically. Never commit `backend/.env`.

### Bridge Endpoints

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/accounts/status/` | List connected account records |
| POST | `/api/accounts/<platform>/disconnect/` | Mark local accounts disconnected and pause their jobs |
| GET | `/api/instagram/media/` | List media metadata, optionally filtered by `account` UUID |
| GET, POST | `/api/automation/auto-sync/` | List or create Auto Sync configurations |
| PATCH | `/api/automation/auto-sync/<id>/` | Update a configuration |
| POST | `/api/automation/auto-sync/<id>/toggle/` | Set `enabled` |
| POST | `/api/automation/bulk-migrations/preview/` | Preview a daily schedule |
| GET, POST | `/api/automation/bulk-migrations/` | List or create bulk jobs |
| GET | `/api/automation/bulk-migrations/active/` | List active jobs |
| POST | `/api/automation/bulk-migrations/<id>/{pause,resume,cancel}/` | Change job state |
| GET | `/api/migrations/history/` | List queue and history records, optionally filtered by `status` |
| POST | `/api/migrations/<id>/retry/` | Return a failed item to the queue |
| GET | `/api/dashboard/` | Get media and upload counts |

Media, job, and history lists are paginated. Bulk preview and creation accept `instagram_account`, `youtube_account`, `video_ids`, `daily_limit`, `starts_at` with a time-zone offset, `timezone` as an IANA name, and `privacy`.

`POST /api/instagram/media/sync/` queues a media refresh and accepts an optional `account` UUID. `POST /api/automation/auto-sync/run/` queues checks for enabled configurations. Both return HTTP 503 when the Instagram client factory is unavailable. The account authorization URL route returns HTTP 501. The React demo remains independent of these endpoints.

## Platform adapters

`bridge.platform_clients.sync_instagram_media` accepts an already configured Instagram Graph client and imports video metadata across pages. It uses the Facebook Graph variant. `bridge.platform_clients.upload_youtube_file` accepts an already configured YouTube client and a caller-provided local video file. It returns the upload response and leaves the original file untouched. `bridge.platform_data.youtube_video_resource` prepares the upload metadata.

The worker calls these functions through application-supplied client factories. No Instagram video is downloaded by the backend. Use only local video files you have permission to transfer.

To import a saved Instagram media response page into an existing account, use the following command with its ReelBridge account UUID and a local JSON file.

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\manage.py import_instagram_media --account ACCOUNT_UUID --file .\media-response.json
```

The adapters follow the [Meta Instagram media reference](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media) and [YouTube video insertion reference](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert).

## Background processing

Celery Beat checks Auto Sync every minute and dispatches due uploads and confirmation checks every 15 seconds. Workers respect paused jobs, scheduled times, daily limits, and disabled Auto Sync. A pause allows an upload already in progress to finish. Cancellation stops further chunks where possible. An uncertain upload is marked `review` and retains its temporary copy for inspection.

The worker requires a running Redis broker and application-supplied Instagram and YouTube client factories. The `REELBRIDGE_INSTAGRAM_CLIENT_FACTORY` and `REELBRIDGE_YOUTUBE_CLIENT_FACTORY` environment variables name Python callables that accept a `ConnectedAccount` and return the respective configured client. These factories and live account authorization are not included. `CELERY_BROKER_URL` defaults to `redis://localhost:6379/0`.

Video files must come from a user-provided local file or library. To stage a copy for one pending migration item, run the following command.

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\manage.py stage_video --item ITEM_UUID --file .\my-video.mp4
```

For automatic staging, set `REELBRIDGE_LOCAL_VIDEO_LIBRARY` to a local directory containing files named by Instagram media ID, such as `179845120001.mp4`. MP4, MOV, WebM, and M4V are supported. The worker copies files to `backend/.runtime/videos` by default. `REELBRIDGE_TEMP_VIDEO_DIR` can override that location. Original files are left untouched.

After running migrations, start the worker and Beat in separate PowerShell terminals. Each terminal needs the same database, broker, and file-location settings.

```powershell
Set-Location .\backend
& .\.venv\Scripts\python.exe -m celery -A config worker --pool=solo --loglevel=info
```

```powershell
Set-Location .\backend
& .\.venv\Scripts\python.exe -m celery -A config beat --loglevel=info
```

An upload is marked `uploaded` and its temporary copy removed only after YouTube reports successful processing. Failed preparations retain the copy for retry. Review items require checking YouTube before any manual recovery.

## Run with PostgreSQL

Run these commands in PowerShell from the project root. Python 3.12 or newer and a running PostgreSQL server are required.

```powershell
py -m venv backend/.venv
& .\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
$env:PGHOST = 'localhost'
$env:PGPORT = '5432'
$env:PGDATABASE = 'reelbridge'
$env:PGUSER = 'postgres'
$env:PGPASSWORD = ([System.Net.NetworkCredential]::new('', (Read-Host 'PostgreSQL password' -AsSecureString))).Password
```

If the database does not exist yet, create it using your PostgreSQL installation. For example, when PostgreSQL 18 is installed in its default Windows location, run the following once.

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\createdb.exe' -h $env:PGHOST -p $env:PGPORT -U $env:PGUSER $env:PGDATABASE
```

If `REELBRIDGE_DB` was previously set to `sqlite`, remove it before running PostgreSQL. Then run the migrations and start the service.

```powershell
Remove-Item Env:REELBRIDGE_DB -ErrorAction SilentlyContinue
& .\backend\.venv\Scripts\python.exe .\backend\manage.py migrate
& .\backend\.venv\Scripts\python.exe .\backend\manage.py runserver 127.0.0.1:8000
```

Visit [the health endpoint](http://127.0.0.1:8000/api/health/). A successful response includes `"database": "connected"`. Stop the server with Ctrl+C and remove `PGPASSWORD` from the terminal environment when finished.

## Run tests locally with SQLite

SQLite is an explicit local testing option and does not verify PostgreSQL connectivity.

```powershell
$env:REELBRIDGE_DB = 'sqlite'
& .\backend\.venv\Scripts\python.exe .\backend\manage.py test config.tests bridge.tests bridge.test_api bridge.test_platform_data bridge.test_workers
Remove-Item Env:REELBRIDGE_DB
```

# ReelBridge

ReelBridge is a React + Django REST Framework application for migrating eligible Instagram Reels and videos to YouTube Shorts, with independent **Auto Sync** and daily-limit **Bulk Migration** workflows.

## Local setup

### Backend (Django + DRF + PostgreSQL + Celery)
See [backend/README.md](backend/README.md) for full details.

1. Copy `backend/.env.example` to `backend/.env` and set `PGPASSWORD` and `DJANGO_SECRET_KEY`.
2. Activate `backend/.venv`, run `py manage.py migrate` and `py manage.py createsuperuser`, and start:
   - API: `py manage.py runserver 127.0.0.1:8000` (Swagger UI at `/api/docs/`)
   - Worker: `celery -A config worker --pool=solo --loglevel=info`
   - Beat: `celery -A config beat --loglevel=info`

### Frontend (React + Vite)
1. Copy `.env.example` to `.env.local` in the project root (`VITE_API_BASE_URL=http://127.0.0.1:8000/api`).
2. Run:
   ```sh
   npm install
   npm run dev
   ```
3. Sign in with your Django user credentials.

## Checks

- Frontend lint: `npm run lint`
- Frontend tests: `npm test`
- Frontend build: `npm run build`
- Backend tests (SQLite): see [backend/README.md](backend/README.md)

## Structure

- `src/context/ReelBridgeContext.jsx` manages JWT session state and syncs data with the Django REST API.
- `src/services/api.js` provides the Axios client with automatic JWT refresh.
- `src/utils/apiMappers.js` maps DRF responses into frontend state.
- `src/utils/metadata.js` maps captions, hashtags, and titles, and builds daily schedule previews.
- `src/utils/timeZone.js` converts scheduled times using the selected IANA time zone.
- `backend/` contains the Django API, platform adapters, and Celery tasks.

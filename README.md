# capsa-api

Fastify API for Capsa: app update config, public PDF/playlist feed, votes, reports and R2 upload links.

## Endpoints

- `GET /health`
- `GET /api/app-config` — update gates (`minSupportedVersion`, `latestVersion`, `apkUrl`, `changelog`)
- `GET /api/public/feed` — `type=all|pdf|playlist`, `sort=top|new|trending`, `category`, `q`, `limit`, `offset`
- `GET /api/public/items/:kind/:id` — `kind` is `pdf` or `playlist`; returns signed file links
- `POST /api/public/uploads` — auth; returns a presigned R2 PUT link and key
- `POST /api/public/publish` — auth; publish a PDF or playlist
- `POST /api/public/vote` — auth; up/down vote (`value` 1, -1 or 0)
- `POST /api/public/category-vote` — auth; vote the category
- `POST /api/public/report` — auth; item hides automatically after `REPORTS_TO_HIDE` different users
- `GET /api/public/mine` — auth; own published items
- `PATCH /api/public/items/:kind/:id` — auth/owner; edit title, description, category, tags
- `DELETE /api/public/items/:kind/:id` — auth/owner; delete item and its R2 files

## Environment

Copy `.env.example` to `.env` and fill in:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server only)
- `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
- Optional: `MAX_PDF_BYTES` (default 50 MB), `REPORTS_TO_HIDE` (default 3)

The database schema lives in `supabase/schema.sql`. Apply it once with the Supabase SQL editor or `supabase db query --linked --file supabase/schema.sql`.

## Run

```bash
npm install
npm run dev
npm test
```

# SMK AI Studio

A full-stack AI video and image generation studio with a modular provider adapter architecture, PostgreSQL persistence, credit accounting, and an administrator console.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend**: Express (`server.ts`) running with Vite middleware in development and static serving in production
- **Database**: PostgreSQL with Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`)
- **Authentication**: Firebase Authentication (Google Sign-In provisioned by default; email/password and reset wired when enabled in Firebase Console)
- **Media Delivery**: Confined local storage under `storage/uploads` and `storage/outputs` with HMAC-SHA256 signed URLs and HTTP `Range` streaming for MP4 video playback

## Environment Variables

See `.env.example` for the full template:

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Google Veo / Omni Flash video, AI image generation, and Prompt Assistant |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Yes | PostgreSQL runtime connection parameters |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Migrations only | Schema push via Drizzle Kit (`src/db/drizzle.config.ts`) |
| `RUNWAY_API_KEY` | Optional | Activates Runway Gen-4 Turbo / Gen-3 Alpha adapter |
| `LUMA_API_KEY` | Optional | Activates Luma Dream Machine Ray 2 adapter |
| `KLING_API_KEY` | Optional | Activates Kling 2.0 Master / 1.6 Pro adapter |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional | Activates live subscription checkout |
| `ADMIN_EMAILS` | Optional | Comma-separated emails granted administrator role on first sign-in |

## Local Commands

```bash
npm install
npm run lint
npm run build
npm run dev
```

## AI Provider Adapter Architecture

All AI calls execute securely on the backend under `/server/providers/`:

- `googleVeoAdapter.ts` — Google Omni Flash / Veo text-to-video & image-to-video (`gemini-omni-1.2-flash` via `v1beta` Interactions API)
- `googleImageAdapter.ts` — Google Studio Image generation (`gemini-3.1-flash-lite-image`, `gemini-nano-banana-3`)
- `promptAssistant.ts` — Prompt expansion across 10 filmmaking styles (`gemini-helium`)
- `externalProviders.ts` — Real API adapters for Runway, Luma AI, and Kling AI with upstream task polling and automatic missing-key guards

Failed jobs automatically refund deducted credits inside an atomic PostgreSQL transaction.

## Administrator Setup

The studio owner email is configured for automatic administrator access on first login. Additional admins can be added via `ADMIN_EMAILS` or promoted inside **Admin Console > Users**.

## Enabling Email/Password Login

Google Sign-In works immediately. To also allow email registration, password sign-in, and password reset, enable the **Email/Password** sign-in provider in your Firebase Console under **Authentication > Sign-in method**.

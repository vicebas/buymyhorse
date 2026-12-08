# HorseRoster Local Testing

Last updated: 2026-12-07

## Purpose

HorseRoster tests run on the developer machine against disposable local services. They must never use the production PostgreSQL database or AWS buckets.

## First-time setup

Requirements:

- Node.js 20 or newer
- Docker with Docker Compose

Install dependencies and create the ignored local test environment file:

```bash
npm install
cp .env.test.example .env.test
npm run test:e2e:install
```

All values in `.env.test.example` are local-only placeholders. Do not copy production credentials into `.env.test`.

## Local services

Start PostgreSQL and MinIO-compatible Silo storage, wait for health checks, and create the public/private test buckets:

```bash
npm run test:services:up
```

Service addresses:

- PostgreSQL: `127.0.0.1:55432`, database `horseroster_test`
- S3-compatible API: `http://127.0.0.1:59000`
- Storage console: `http://127.0.0.1:59001`

Stop containers while retaining local test data:

```bash
npm run test:services:down
```

Explicitly remove containers and test volumes:

```bash
npm run test:services:clean
```

`test:services:clean` is destructive only to the Docker volumes declared in `docker-compose.test.yml`.

## Database reset safety

Run:

```bash
npm run test:db:reset
```

Before Prisma is allowed to reset anything, the guard requires:

- `NODE_ENV=test`
- a local database hostname
- database name `horseroster_test`
- a local S3 endpoint
- the exact test bucket names
- path-style S3 addressing

The command exits before Prisma runs if any requirement is missing or unsafe.

## Test commands

Pull the pinned browser runtime once:

```bash
npm run test:e2e:install
```

```bash
npm run test:unit
npm run test:integration
npm run test:e2e
npm run typecheck
npm run verify
```

`npm run verify` starts the local services, then runs lint, type checking, unit tests, integration tests, and a production build using `.env.test`. Browser tests remain an explicit command because they run five desktop/mobile browser projects.

The browser suite runs in Docker so Chromium, Firefox, and WebKit use the same system libraries on every developer machine. It still starts the application locally and covers desktop Chrome, Firefox, Safari/WebKit, Pixel 7, and iPhone 14 profiles.

## Storage coverage and limitation

The local MinIO-compatible service verifies S3 API behavior, public/private bucket separation, signed URLs, and cleanup without touching AWS.

It does not verify production IAM roles, CloudFront behavior, bucket CORS, DNS, or AWS bucket policies. Perform the short production storage smoke test in `docs/local-release-workflow.md` after deployment.

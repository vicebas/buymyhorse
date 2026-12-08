# HorseRoster Local Release-Candidate Workflow

Last updated: 2026-12-07

## Release rule

HorseRoster has one hosted application machine and no permanent staging host. Every release must use an image built and verified locally, then loaded on the production host without rebuilding.

## 1. Verify locally

From a clean working tree with `.env.test` configured:

```bash
npm run verify
npm run test:e2e
```

Resolve every failure before building a release image.

## 2. Build one immutable image

Choose the Git commit being released and use it as the image tag:

```bash
release_commit="$(git rev-parse HEAD)"
docker build \
  --build-arg NEXT_PUBLIC_PUBLIC_ASSET_BASE_URL="https://your-cloudfront-domain" \
  --tag "horseroster:${release_commit}" \
  .
docker save "horseroster:${release_commit}" | gzip > "horseroster-${release_commit}.tar.gz"
```

Record the commit, image tag, build time, and verification result in the release notes.

## 3. Back up and record production

Before changing the production application:

- create a PostgreSQL custom-format backup using the production database’s approved credential method
- record the currently deployed `APP_IMAGE_TAG`
- record the current Git commit
- confirm the previous image still exists on the host
- run `npx prisma migrate status` against production

Store the backup outside the application checkout and verify that it has a non-zero size.

## 4. Transfer and load the verified image

Copy the compressed image archive to the production host using the existing secure administration channel, then load it:

```bash
gunzip --stdout "horseroster-<commit>.tar.gz" | docker load
```

Set `APP_IMAGE_TAG=<commit>` in the Compose environment. Apply reviewed migrations, then start the exact loaded image without rebuilding:

```bash
docker compose --env-file .env.production up -d --no-build app caddy
```

## 5. Production smoke checks

Verify:

- the public dashboard and marketplace load over HTTPS
- login succeeds for a designated smoke-test account
- an authenticated page loads
- one public image resolves through CloudFront
- a harmless test upload reaches the intended public bucket and can be deleted
- a harmless private record upload reaches the private bucket
- its signed URL works while anonymous object access remains denied
- application and Caddy logs contain no new startup or migration errors

Local MinIO-compatible storage cannot validate IAM, CloudFront, CORS, or production bucket policies, so the two storage checks are mandatory.

## 6. Rollback

If application smoke checks fail:

1. Restore the previous `APP_IMAGE_TAG`.
2. Run Compose with `--no-build` again.
3. Confirm the previous image is healthy.
4. Preserve logs and the failed image for diagnosis.

Do not automatically reverse successful data migrations or product transactions. Use a reviewed forward/compensating migration when database rollback is required.
# Remaining-stage migration and smoke notes

Before running code containing record previews, message attachments, or custody transfer, apply migrations through `20261208150000_records_attachments_custody`. Confirm the backfill leaves no horse without `recordCustodianSellerProfileId` before application traffic resumes.

Focused smoke checks:

1. Upload two records together, force one failure, and retry only the failed item.
2. Preview PDF, image, video, and unsupported records as custodian and active grant recipient; confirm expired and revoked grants receive no object details.
3. Send text-only, attachment-only, and mixed messages from both participants; confirm sender names, previews, polling, and inbox summaries.
4. Transfer a zero-record horse and a horse with active shares using both Preserve and Revoke; confirm listing ownership remains unchanged.
5. Retry the same transfer idempotency key and confirm it returns the completed transfer.
6. Confirm the former custodian sees history without controls and the recipient can manage and transfer onward.

Rollback the application image if smoke checks fail. Do not reverse a completed custody transfer through SQL or migration rollback; create a compensating audited transfer.

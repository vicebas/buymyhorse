# HorseRoster Website Update — Staged Delivery Plan

Last updated: 2026-12-07

## Purpose

This is the active implementation plan for the next HorseRoster website update.

The work is intentionally divided into stages. Complete, test, review, and approve one stage before starting the next. Do not treat this document as authorization to implement every stage in one pass.

Use this plan together with:

- `docs/horseroster-spec.md`
- `docs/project-status.md`
- `docs/marketing/04_Reference_Docs/horseroster-brand-package.html`
- `docs/marketing/04_Reference_Docs/horseroster-dev-handoff.html`

## Delivery Rules

1. Work on one stage at a time.
2. Before each stage, re-check the current implementation and database state.
3. Keep migrations backward-compatible until the stage is deployed successfully.
4. Run the stage-specific checks before requesting review.
5. Update `docs/project-status.md` after each completed stage.
6. Do not begin the next stage until the current stage is accepted or explicitly waived.
7. New requirements discovered during a stage go into a later stage unless they block safe completion.
8. USEF lookup remains feature-gated until the required external access is supplied.

## Current Technical Baseline

HorseRoster currently uses:

- Next.js App Router, React 19, TypeScript, and Tailwind CSS
- PostgreSQL with Prisma
- NextAuth credentials and JWT sessions
- public S3/CloudFront storage for listing media
- private S3 storage and signed URLs for horse records
- Sharp image processing and in-container FFmpeg video processing
- SendGrid notifications
- Docker Compose on EC2 with Caddy

Existing features that should be reused:

- horse create/edit and publication validation
- primary horse photo plus `HorseMedia` gallery items
- saved horses at `/buyer/saved`
- horse-scoped buyer/barn conversations
- private horse records, access requests, grants, revocation, and audit logs
- barn public profiles and unique barn slugs
- product notifications and email delivery

## Scope Summary

Planned product areas:

- horse listing fields and unified photo/video management
- optional USEF Number and later USEF lookup
- marketplace search, saved-horse wording, sale-type placement, and video previews
- barn contact details and social links
- message photo/video attachments and sender names
- user-facing `Records` terminology
- multiple-record upload and in-browser record preview
- records-custody transfer between existing barn accounts
- logo and responsive-quality corrections
- automated tests, local release-candidate validation, deployment, rollback, and support

Not in scope:

- ecommerce or Shopify
- native mobile apps
- invitations or account creation during records transfer
- account merging
- horse-listing ownership transfer
- EquiTag redesign
- undefined `Change document` behavior

## Stage Overview

| Stage | Name | Primary outcome | Dependency |
|---|---|---|---|
| 0 | Foundations and release safety | Shared limits, local test services, release workflow, additive schema design | None |
| 1 | Horse listing and media | One listing workflow for fields, photos, and videos | Stage 0 |
| 2 | Marketplace, barn, and brand | Improved discovery, contact details, wording, and responsive UI | Stage 1 |
| 3 | Records upload and preview | Batch record upload and permission-checked browser preview | Stage 0 |
| 4 | Messaging attachments | Private photo/video messages with real sender names | Stage 0 |
| 5 | Records custody transfer | Audited custody transfer between existing barns | Stage 3 |
| 6 | USEF lookup | Confirmed, non-destructive USEF import | External USEF access |
| 7 | Release and support | Cross-browser validation, production deploy, rollback, support | Approved stages |

Stages 1–6 are separate deliverables. A release may include only the stages that have been completed and approved.

---

## Stage 0 — Foundations and Release Safety

### Goal

Prepare reusable validation, test infrastructure, schema sequencing, and deployment safeguards before changing high-risk media or private-record workflows.

### Planned work

- Add a test foundation:
  - Vitest for services and validation
  - React Testing Library for interactive components
  - PostgreSQL-backed route/integration tests
  - Playwright for critical browser workflows
- Define shared limits and structured error codes for listing media, records, and message attachments.
- Document additive and constraint migrations separately.
- Add disposable local PostgreSQL and S3-compatible services that cannot reach production data.
- Confirm production backup, previous Docker image, smoke checks, and rollback steps.
- Add centralized permission helpers for listing ownership, records custody, active grants, and conversation participation.

### Locked limits

- Listing photo: 10 MB
- Listing video: 250 MB
- Listing aggregate media: 2 GB per horse
- Message image: 10 MB
- Message video: 75 MB
- Message aggregate: 100 MB per message
- Records: 10 files per selection, 100 MB per file, 250 MB per batch

### Acceptance criteria

- Test commands run locally and in the intended deployment workflow.
- Permission helpers have denial-path coverage.
- Migration order and rollback behavior are documented.
- Local tests and production do not share storage or database state.
- No user-facing feature behavior changes in this stage.

### Stop gate

Review the test, migration, and local release-candidate approach before starting Stage 1, 3, or 4.

---

## Stage 1 — Horse Listing Fields and Unified Media

**Status: implemented and locally verified on 2026-12-07.**

### Goal

Let barn users manage listing details, photos, and videos from the horse create/edit flow without a separate Gallery workflow.

### Planned data changes

- Add nullable `Horse.usefNumber` for manual entry.
- Add stored original-size fields for the primary image and `HorseMedia`.
- Make `Horse.description` required after a fresh null/blank data check.
- Preserve existing Horse Type tables and selections for history and rollback.
- Stop writing new Horse Type selections; do not delete legacy rows.

### Planned form changes

- Place Description before Key Info and require non-blank text.
- Keep these publication requirements: name, description, primary photo, breed, sex, primary discipline, pricing visibility, age, height, and location.
- Make Sale Type, Secondary Discipline, Best Suited For, Key Details, Show Highlights, FEI Passport, and other non-core fields optional.
- Remove Horse Type from create/edit and public filtering surfaces.
- Add manual USEF Number entry with trimming, length validation, and leading-zero preservation.

### Planned media behavior

- Embed one photo/video manager in horse create and edit.
- Allow one mixed multi-file selection or drag-and-drop action.
- Show preview, file type, size, order, primary-photo state, progress, retry, removal, and failure state.
- Upload images with concurrency two and videos one at a time.
- Remove the fixed hosted-video count limit.
- Keep at most 20 gallery photos plus the primary photo.
- Enforce the per-file and 2 GB aggregate limits on client and server.
- Create an unpublished draft before media upload when adding a new horse.
- Publish only after required fields and the primary photo are valid.
- Preserve successful uploads and the draft when one file fails.
- Redirect legacy gallery pages to the edit page’s media section.
- Remove Gallery actions from MyBarn while preserving the public media gallery.

### Key files

- `src/components/horses/horse-form.tsx`
- `src/components/horses/horse-listing-media-manager.tsx`
- `src/app/api/horses/[id]/media/route.ts`
- `src/lib/media/horse-media-plan.ts`
- `src/lib/media/horse-media.ts`
- `src/lib/horses/upsert-horse-listing.ts`
- `prisma/schema.prisma`

### Failure behavior

- Reject unsupported types, invalid signatures, zero-byte files, oversized files, and exceeded quota.
- A failed video remains retryable and does not delete the draft.
- A database failure cleans up newly uploaded S3 objects.
- A publication failure leaves the horse unpublished and lists the missing requirements.

### Acceptance criteria

- A user can choose mixed photos/videos once and see per-file outcomes.
- No separate Gallery action is needed.
- Description and the locked core fields control publication readiness.
- Horse Type is absent from editable and public filtering UI.
- Existing Horse Type data remains intact.
- Video count is unlimited within the 2 GB horse quota.
- A near-limit video does not cause concurrent FFmpeg processing.

### Stop gate

Review the complete create/edit/media workflow in the local release-candidate environment before Stage 2.

---

## Stage 2 — Marketplace, Barn Profiles, Terminology, and Brand

**Status: implemented in code on 2026-12-08. Per request, the full verify and Playwright workflows were not run. Stop gate is active; Stage 3 has not started.**

### Goal

Improve horse discovery and barn contact actions while applying the requested product language and logo corrections.

### Marketplace work

- Add a `q` search parameter matching partial horse name or barn display name, case-insensitively.
- Combine search with existing filters using `AND`.
- Add PostgreSQL trigram indexes where supported; retain a safe fallback for the small dataset.
- Display Sale Types directly beside the horse name and remove duplicate sale-type tags.
- Rename buyer-facing `Favorites` wording to `Saved Horses` while keeping `/buyer/saved` and saved data unchanged.
- Add a prominent Saved Horses link above the marketplace grid for authenticated users.
- Fetch the first ready listing video/poster for card previews.
- Desktop previews start muted after a short hover/focus delay, with one preview active at a time.
- Touch devices require an explicit play action and never autoplay.
- Respect reduced motion, data saver, failed playback, and keyboard navigation.

### Barn profile work

- Add optional Instagram, Facebook, TikTok, and YouTube HTTPS URLs.
- Keep Website optional and `primaryNotificationEmail` private.
- Move public location, phone, website, social links, and contact actions into the top profile summary.
- Add `Message Barn` and `View Barn Profile` to a clear Contact Barn group on horse pages.
- Preserve duplicate barn display names and unique barn slugs.

### Records terminology

Use `Records` consistently in user-facing UI, email, notifications, dialogs, validation, empty states, responsive menus, and accessibility labels.

Required labels:

- `Open HorseVault` → `Open Records`
- `Add Documents` → `Add Records`
- `Open Horse Profile` → `Horse Profile`
- `Document Title` → `Record Title`
- `Upload Documents` → `Upload Records`

Canonical UI routes:

- `/mybarn/records`
- `/mybarn/horses/[id]/records`

Legacy HorseVault/EquiVault routes should redirect. Internal Prisma, storage, and API names may remain document/vault-based to avoid a risky rename.

### Brand and responsive work

- Use the documented 26 px desktop header wordmark with a smaller proportional mobile size.
- Keep the surrounding SVG canvas transparent while retaining the intended icon tile.
- Verify light and dark lockups in public, buyer, barn, and admin headers.
- Test changed screens at 320, 375, 768, 1024, and 1440 px.

### Acceptance criteria

- Partial horse/barn search works with every existing filter.
- Sale Type appears beside the horse name.
- Signed-in users can clearly reach Saved Horses.
- Video previews behave correctly on pointer, keyboard, touch, reduced-motion, and data-saver paths.
- Barn links render only when populated and reject unsafe URL schemes.
- Duplicate barn names do not create URL collisions.
- No stale user-facing HorseVault/Document feature label remains unless explicitly approved.
- Logo rendering is correct in both themes and at agreed widths.

### Stop gate

Review marketplace, horse page, public barn page, headers, and mobile layouts before proceeding.

---

## Stage 3 — Multiple-Record Upload and Browser Preview

**Status: implemented in code on 2026-12-08 with targeted checks.**

### Goal

Allow custodians to upload several records in one action and allow custodians and authorized recipients to preview supported records without a product-provided download action.

### Upload work

- Select up to 10 files in one operation.
- Enforce 100 MB per file and 250 MB per batch.
- Build an editable upload queue.
- Default Record Title to the filename without its extension.
- Default Category to Other and allow per-record editing.
- Show progress, success, failure, removal, and retry per file.
- Upload individual files with controlled concurrency.
- Do not re-upload successful records after a partial failure.
- Preserve private S3 layout and audit logs.

### Preview work

- Add Preview actions for custodians and active grant recipients.
- Replace shared-record Download actions with Preview.
- Issue short-lived, permission-checked inline signed URLs.
- Render PDF through PDF.js/canvas, images in a constrained viewer, and MP4/WebM with inline video controls.
- Show unsupported formats with a safe `Preview unavailable` state.
- Do not automatically download records or navigate directly to private objects.
- Check grant expiry and revocation every time a preview is issued.
- Display a notice that hidden download controls are not DRM and cannot prevent screenshots or technically capable saving.

### Key files

- `src/components/horses/upload-horse-document-form.tsx`
- `src/components/horses/grant-access-view.tsx`
- `src/components/horses/vault-document-actions.tsx`
- `src/app/api/horses/[id]/documents/route.ts`
- private storage helpers in `src/lib/storage`
- records access helpers in `src/lib/vault`

### Acceptance criteria

- Ten supported records can be queued from one selection.
- Partial failure and retry do not duplicate successful uploads.
- Custodians and authorized recipients can preview supported formats.
- Expired, revoked, and unauthorized users cannot infer private object existence.
- Shared-record UI does not expose a Download button or attachment response.
- Unsupported formats remain stored and show a safe fallback.

### Stop gate

Complete a focused private-file security review before Stage 5.

---

## Stage 4 — Messaging Attachments and Sender Names

**Status: implemented in code on 2026-12-08 with targeted checks.**

### Goal

Allow conversation participants to send private photos/videos and show the real participant name throughout messaging UI.

### Planned data changes

Add `HorseMessageAttachment` with message ID, private storage key, original filename, MIME type, file size, image/video type, and timestamps. Existing text and grant messages remain valid with no attachments.

### Planned behavior

- Allow up to four attachments per message.
- Accept JPEG, PNG, WebP, MP4, and WebM after server-side signature validation.
- Store attachments in private S3.
- Support body-only, attachment-only, and body-plus-attachment messages.
- Send multipart requests and display aggregate upload progress.
- Preview selected attachments and allow individual removal before sending.
- Render attachments through short-lived, permission-checked preview URLs.
- Display sender name above each message:
  - barn messages use barn display name
  - other users use account name, then email fallback
- Remove generic `Buyer` labels from messaging headers, inbox items, and controls.
- Preserve internal buyer IDs, roles, and relation names.
- Use `Photo`, `Video`, or an attachment count in inbox previews.

### Failure behavior

- Storage failure creates no message.
- Database failure deletes newly uploaded objects.
- Unauthorized users receive no object-existence information.
- Failed sends preserve message text and selected files where the browser permits.

### Acceptance criteria

- Every supported body/attachment combination works.
- Limits are enforced on client and server.
- Sender names and fallbacks are correct.
- Block, mute, read tracking, polling, unread counts, and grant messages still work.
- No broken message or orphaned private object remains after a failed send.

### Stop gate

Review messaging permissions, storage cleanup, mobile layout, and legacy messages before release inclusion.

---

## Stage 5 — Records Custody Transfer

**Status: implemented in code on 2026-12-08 with targeted checks. Migration must be applied before use.**

### Goal

Transfer management custody of a horse’s records to another existing HorseRoster barn without changing horse-listing ownership or moving files.

### Locked product decisions

- Transfer is true custody transfer, not a copy or permanent share.
- Recipient must already have a user account and barn profile.
- Horse listing ownership remains unchanged.
- The new custodian can upload, edit, share, revoke, and transfer onward.
- Every transfer asks whether active shares are preserved or revoked.
- Transfer is immediate after sender confirmation; no recipient acceptance flow.
- No invitation, account creation, account merge, or horse ownership transfer.

### Planned data changes

- Add `Horse.recordCustodianSellerProfileId`.
- Backfill custody from the current listing owner before making it required.
- Add `RecordCustodyTransfer` with from/to barn, actor, share disposition, record count, idempotency key, and timestamp.
- Add custody-transfer activity and notification types.
- Authorize record operations by custodian rather than listing owner.

### Planned workflow

1. Current custodian enters the recipient account email.
2. Preflight resolves an existing, enabled barn account case-insensitively.
3. Confirmation shows exact horse, recipient barn/email, active record count, active share count, and Preserve/Revoke choice.
4. Commit in a serializable transaction with revalidation and a row lock.
5. Update custody, apply grant disposition, write audit/transfer history, and create an in-app notification atomically.
6. Send email after commit. Email failure never rolls back custody.

Files remain under the existing horse storage prefix and are not copied or moved.

### Planned endpoints

- `POST /api/horses/[horseId]/records-transfer/preview`
- `POST /api/horses/[horseId]/records-transfer`

The commit request includes recipient email, `PRESERVE` or `REVOKE`, confirmation, expected custodian ID, and a client-generated idempotency key.

### Acceptance criteria

- Only the current custodian can start a transfer.
- Only an existing enabled barn can receive custody.
- Listing ownership does not change.
- Share disposition and custody update atomically.
- Duplicate or lost-response retries cannot transfer twice.
- Former custodians lose management access; new custodians gain it.
- Onward transfer works.
- Every transfer is visible in audit history and the recipient is notified.

### Stop gate

Require a dedicated security and concurrency review before production deployment.

---

## Stage 6 — USEF Lookup

**Status: externally blocked and intentionally deferred. Manual USEF Number entry remains available.**

### Goal

Use an approved USEF integration to retrieve one exact horse candidate and apply only confirmed values to currently empty HorseRoster fields.

### External entry gate

Do not begin live integration work until the client supplies approved API access, legal authorization, base URLs, authentication method, sandbox credentials, schemas, sample data, rate limits, and approved field mappings.

Manual USEF Number entry from Stage 1 remains available without these dependencies.

### Planned flow

- `POST /api/horses/[horseId]/usef/lookup` returns a short-lived lookup ID, exact candidate, proposed mappings, and field eligibility.
- `POST /api/horses/[horseId]/usef/apply` revalidates ownership, expiry, horse identity, and current field emptiness.
- Apply only explicitly approved fields and never overwrite a non-empty HorseRoster value.

### Expected mapping, pending approval

- USEF identifier → USEF Number
- registered name → horse name when empty
- exact normalized breed, sex, and color → active option IDs
- sire, dam, and dam sire → existing bloodline text
- registration status → registration status
- foaling/age and competition data remain display-only until mapping is approved
- owner, contact, and licensing data are not imported

### Resilience and audit

- Keep credentials server-only.
- Use a 15-second timeout and one transient retry.
- Honor upstream 429 and `Retry-After`.
- Limit to 10 lookups per user per minute and the same number once per 30 seconds.
- Expire unapplied candidates after 15 minutes.
- Log status, latency, external request ID, mapped fields, actor, and error code—not credentials or full payloads.
- Distinguish no match, ambiguity, invalid number, auth failure, upstream outage, rate limit, mapping failure, and expired confirmation.

### Acceptance criteria

- Unconfigured lookup is hidden or disabled cleanly.
- Manual entry always works.
- The exact candidate is shown before any write.
- No existing non-empty value can be overwritten.
- Rate limits, errors, audit details, and expiry work as documented.

### Stop gate

Client validates sandbox results and mapping before production credentials are enabled.

---

## Stage 7 — Release, Revision, and Support

**Status: local repository preparation documented. Production image creation and deployment are outside this implementation request.**

### Goal

Release only approved stages after local release-candidate validation, with production rollback protection and a defined support window.

### Release sequence

1. Start the disposable local PostgreSQL and MinIO services.
2. Reset and migrate the local test database.
3. Run automated suites and local smoke checks.
4. Complete responsive checks at 320, 375, 768, 1024, and 1440 px.
5. Complete Chromium, Firefox, and WebKit checks.
6. Collect one consolidated client revision list.
7. Complete only in-scope revisions.
8. Build and tag one immutable local release-candidate image.
9. Back up production and retain the previous image/commit.
10. Apply production migration preflight and deploy the exact locally tested image.
11. Run production smoke checks and record the result.

### Rollback rules

- Roll back the application image if smoke checks fail.
- Keep additive columns/tables unless a reviewed migration explicitly removes them.
- Never automatically undo a completed custody transfer.
- Reverse custody only through a new compensating, audited transfer.

### Support window

- Fourteen calendar days beginning at production acceptance.
- Covers reproducible defects in delivered stages.
- Excludes new features, upstream USEF changes/outages, infrastructure cost changes, and unsupported browser/file behavior.

## Stage Selection Guidance

Recommended first implementation sequence:

1. Stage 0 — Foundations and release safety
2. Stage 1 — Horse listing and media
3. Stage 2 — Marketplace, barn, terminology, and brand
4. Stage 3 — Records upload and preview

Then choose separately:

- Stage 4 for messaging attachments
- Stage 5 for records custody transfer
- Stage 6 only after USEF dependencies are ready

## Known Risks

| Risk | Level | Mitigation |
|---|---|---|
| Large video processing exhausts the EC2 app container | High | Process one video at a time, enforce quota, and load-test the local release candidate before a production smoke test. |
| Private record or attachment URL leakage | Critical | Short-lived URLs, permission checks before issuance, private bucket, no URL logging. |
| Custody permissions expose or strand records | Critical | Central permission helper, row locking, idempotency, audit history, denial-path tests. |
| Browser preview is mistaken for DRM | Medium | Remove product download actions but disclose browser limitations clearly. |
| USEF access is unavailable or incompatible | High | Keep lookup feature-gated and retain manual USEF entry. |
| Search extension is unavailable in production | Low | Confirm `pg_trgm`; use case-insensitive fallback for the current small dataset. |
| Scope is attempted as one release | Critical | Enforce stage stop gates and release only accepted stages. |

## Open Questions

- What is the intended behavior of the undefined `Change document` requirement?
- Which screen has a featured heading that is not already `Featured Horses`?
- Does the logo defect differ from the repository brand handoff? If so, provide a screenshot or approved replacement asset.
- Should any barn email be public? The default remains no; notification email stays private.
- When will USEF documentation, sandbox access, credentials, rate limits, and approved mappings be available?

## Stage Kickoff Template

Use this prompt when beginning a stage:

```text
Read docs/horseroster-spec.md, docs/project-status.md, and docs/next-steps.md.
Implement only Stage [NUMBER] from docs/next-steps.md.
Do not begin another stage.
Inspect the current implementation and database assumptions before editing.
Keep changes backward-compatible and follow the stage's acceptance criteria and stop gate.
Run the relevant checks and update docs/project-status.md when the stage is complete.
Report any blocked dependency without expanding scope.
```

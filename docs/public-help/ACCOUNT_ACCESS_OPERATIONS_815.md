# Guest account-access intake — operational release assessment (#815 / PR #834)

Status: **DRAFT; public collection OFF by default; not Production-approved**. Activation controls reviewed against current source on 2026-11-30. This is not a public privacy notice or proof of a staffed service.

## Deployment and public activation are separate

`ACCOUNT_ACCESS_PUBLIC_ENABLED=1` is the only value that allows public collection. Missing, empty, `0`, `true` and other values keep it off. This flag is an operational switch, not evidence of privacy approval or staffing. Do not set it in Preview or Production until the actual release dependencies below are satisfied and the current shared-environment owner authorizes the change.

While off, `POST /api/public/account-access` returns HTTP 503 with `ACCOUNT_ACCESS_DISABLED` **before origin validation, body parsing, rate-limit work or any request-storage access**. A second check after parsing rejects a request if the gate changed while its body was being read. Startup does not initialize the guest request schema. The switch does not delete existing records, cancel an already accepted transaction, revoke staff permissions or enable disposal. Rollback to off stops new admissions; authorized staff can still read and triage existing requests under the same current permission, audit and CSRF controls.

`GET /help/account-access` and the root static form aliases serve English/Filipino recovery guidance without a form when off. `GET /help/account-access/status.json` exposes only the Boolean availability state, with no-store headers and no database lookup. Public Help uses this cookie-free public GET; its entry links start hidden and stay hidden on a failed/malformed response. The enabled form also starts hidden until that status is confirmed. Recovery instructions remain available without claiming an inbox, a monitored queue or a response time. Static Help deployments that do not mount the status route keep intake links hidden.

The browser workflow runs separate disposable full-gateway/PostgreSQL jobs with the gate off and on. The off job verifies that request/limit tables are absent, malformed/large POST bodies return the disabled response, Help entries stay hidden, and English/Filipino direct paths have no data-entry controls. The enabled job retains the synthetic real-session intake/staff tests. The HTTP fixture additionally proves existing staff triage remains available while public collection is off. These are engineering checks, not authorization to launch a staffed support service.

## Actual route and human responsibility

When explicitly enabled after release approval, the only guest contact path is `GET /help/account-access` + `POST /api/public/account-access`; success means committed storage in `guest_account_access_requests` and a generic HTTP 202 response. There is **no inbound Support email**, automatic response, account lookup, recovery/approval action, ticket-user portal, external notification provider, or response-time SLA. If storage fails the form retains input and reports failure/unknown state; neither the app nor documentation should say it was saved.

Only authenticated existing staff with current `support.manage` and an unscoped Philippine country/platform assignment can open `/admin/account-access` and its API. Territory-scoped or foreign-country assignments are rejected. Support Agent initial classification/escalation follows `docs/sop/SOP_SUPPORT_TRIAGE.md`, but that SOP does **not** prove a named on-duty staff operator or a monitored guest queue. Before a public release, agents must verify one **actual authorized staff login** and an operationally assigned team checks the private queue. Do not create a synthetic production assignment or request real user secrets as a workaround. No customer email reply capability exists in this implementation.

## Privacy and retention — unresolved release dependency

`docs/agreements/PRIVACY_NOTICE_FRAMEWORK.md` §7 requires purpose/record-type retention approved before publication and expressly prohibits arbitrary periods. It is still a DRAFT. `docs/privacy/INITIAL_PIC_DPO_GOVERNANCE.md` records unresolved controller allocation and public privacy contact. The 90-day/12-month referral policy in `docs/growth/REFERRAL_RETENTION_DECISION.md` is **domain-specific** and cannot be borrowed for guest account-access messages.

Guest request content (unverified contact email, optional name, reason, free text and staff note) still persists **without an approved or activated disposal policy**. A bounded operator-only disposal mechanism now exists in `account-access-retention.js`, with genuinely read-only dry-run, explicit digest-bound initialization/apply, preserved holds and atomic content-free run evidence. Its checked-in policy remains draft with null periods/references; it cannot run against a database until a complete policy is supplied. It has no HTTP route, startup hook or scheduler. See `ACCOUNT_ACCESS_DISPOSAL_815.md` for engineering controls and the still-unresolved approval/backup/operator gates; code availability is not permission to activate it.

Duplicate/rate-limit metadata in `guest_account_access_limits` is deleted only when a later guest submission reaches its in-transaction cleanup, where windows older than two days are removed. It is not a request-record retention policy. Do not advertise automated PII deletion or a fixed period. Before activation, controller/privacy governance must approve guest-request purpose, lawful basis, transparent notice, record-specific retention/disposal handling, backup treatment and responsible operator. Verify the approved deletion/review process on this scoped release or explicitly withhold launch until it exists. Do not expose raw contact evidence in logs/issues.

## Source-IP / proxy calibration

`server-account-access.js` uses `req.socket.remoteAddress` only; untrusted `X-Forwarded-For`, `Forwarded`, `X-Real-IP` and arbitrary visitor-supplied headers are intentionally ignored. `ACCOUNT_ACCESS_LIMITS` currently holds transactional per-hour maxima of **300 global**, **60 source** and **3 contact**, with same-day duplicate suppression. Behind a shared Railway/CDN reverse proxy, `remoteAddress` may be the proxy rather than the client: multiple legitimate visitors can share the 60-source bucket. This is a conservative availability tradeoff, not verified per-visitor IP rate limiting. Do not turn on blanket `trust proxy` or parse client-provided forwarding headers without independently verified ingress provenance/hop boundaries and tests for spoofing. Before release, inspect deployed ingress/network topology, monitor synthetic safe load/429 behavior and adjust only after the legitimate traffic and abuse threat model are reviewed. Do not remove the global/contact quotas.

## Release gates (current-head evidence required)

1. Default-off and explicitly enabled Help/form/route tests pass on the **new** PR head, including isolated real Chromium GET from Help to form, and maintain the existing guest no-private-API boundary. Code deployment with the flag off must not be recorded as completion of #815's public support outcome.
2. Verify an actual current `support.manage` PH/platform staff session; list/detail/triage, audit and CSRF, denies for unprivileged staff, and the exact gateway bytes served. Synthetic fixtures alone are insufficient.
3. Record real staff queue coverage; approve/validate guest-message retention and truthful privacy notice; calibrate ingress/source limits without trusting spoofable headers.
4. Obtain current orchestrator's explicit shared Preview handoff. Pin exact head and run Preview browser/DB acceptance. After review, merge **that same head**, wait for Production SUCCESS and independently test `https://caliof.com` before issue closure. Never claim green CI as owner acceptance.

No cost, payment, external communications or Preview/Production mutation is authorized by this document.

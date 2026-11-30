# Public release GET proof

Refs #907. This operations check records public, unauthenticated evidence from the
fixed production and internal Preview domains. It never changes a deployment,
source pointer, account, session, preference, fixture or economic record.

## Running and reading the evidence

The GitHub Actions **Release Public GET Proof** workflow automatically checks the
literal main commit on a main push. It waits up to twelve minutes for that
revision to become healthy, then compares the served static files byte for byte
with a separate checkout of that exact commit. Health must still identify that
same revision after all checks.

A manual dispatch requires the target and full 40-character source revision.
When reviewing this tooling, its pull request uses the explicit public targets
in `.github/release-get-proof-pins.json`. These pins do not control deployment
and are ignored for main pushes. Only the foreground release owner updates a
Preview pin after coordinating the shared slot.

The artifact contains the full expected source SHA, the application's advertised
12-character revision, environment, observation time, per-asset SHA256 and
anonymous denial results. The source checks include the owner Orders UI, styles and receivable helper,
so future counter-order changes cannot pass on a stale served UI. The Merchant
Catalog/Storefront module and Marketplace stylesheet are also required source
assets, covering the private read-render context boundary from #912. It also checks the current manual staff entry, owner
AI UI remaining off, and public account intake remaining disabled. A deliberate
future activation must explicitly update these release expectations.

## Limits and required surrounding gates

This is a public revision/source/health check, not an authenticated product
scenario, full application audit, real email delivery or physical Android test.
No credentials or production functional/financial writes are used. Railway
deployment SUCCESS must still be independently verified. Application code still
requires its normal exact-head CI, independent review and isolated authenticated
Preview acceptance before merge; this proof does not replace them.

The application advertises a shortened SHA. The separately checked full
deployment SHA and exact-source asset hashes provide the surrounding evidence;
the checker does not claim the health endpoint exposes a full SHA.

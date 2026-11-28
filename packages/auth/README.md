# Store identity and administration access

This server package owns the shared identity implementation. The current adapter
exposes email/username sign-in, sign-out, session and explicitly authorized Admin
operations; there is no public administration registration endpoint.
`createCustomerAuth` shares identity storage but denies administration operations
and uses a separate configured cookie namespace plus a customer session surface.
Storefront login, registration, account editing and sign-out are mounted. Customer
registration is allowed only after installation completes, accepts explicit profile
fields only, and never creates administration grants.

Admin and storefront may use different public origins. Configure `ADMIN_URL` and
`STOREFRONT_URL` in each deployed project with the correct HTTPS origins and the
shared database/identity settings; sessions remain scoped to their own host and
audience. No cross-domain cookie sharing or wildcard trusted origins is required.
The private `.local/production.env` is read only by `setup:issue`; it does not
populate the hosting projects' environment settings. HTTP production also requires
`AUTH_TRUSTED_IP_HEADER` from a trusted ingress, unlike the standalone setup issuer.
For direct Vercel deployments, `x-vercel-forwarded-for` is the documented ingress
header ([Vercel request headers](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)).
Auth route failures log the error type and validated configuration field, without
logging configuration values or raw database error messages.

MongoDB driver **7.8.0** can retain a closed topology after an initial automatic
connection failure. Data entry points explicitly await the shared client's public
`connect()` before operations; the driver shares concurrent connection attempts and
clears rejected connection locks. Setup and identity services keep the same client,
without retrying writes or closing a pool after a request. The regression in
`tests/setup.test.mjs` simulates a failed local TCP connection and proves recovery
on the same setup service with concurrent reads. Application data readers use
`connectDatabase` from `@workspace/database/server` for the same lifecycle.

The admin UI changes sessions through its app-owned Server Actions. This package's
`signIn`/`signOut` methods dispatch an in-process `Request` to the same Better Auth
handler as HTTP, retaining the endpoint allowlist, origin checks and shared atomic
request/account limits. There is no HTTP call back into the application. Old body
length/encoding headers are removed when constructing the JSON request.

The Action copies returned cookies using Better Auth's public
`parseSetCookieHeader`/`toCookieOptions` into Next's `cookies()` store, then returns
the locale-aware replace redirect outside the error handler. React `useActionState`
owns pending/error state; controlled login inputs remain intact on validation
errors. The UI performs no additional `router.replace`/`router.refresh` sequence.
This preserves session/cache coordination without exposing credentials in returned
Action state. Locale is passed explicitly and validated: Next root-params getters
are not available inside Actions in Next 16.4.3.

`access.ts` defines the `admin:access` capability. A grant is stored in
`accessGrants`, with a unique string `userId` index and
`capabilities` and `disabled`. A missing or disabled grant denies access. The
administration reads it after validating the current database-backed session;
neither a browser role nor a cached session user grants administration access.
`CAPABILITIES` also separates user reads/bans, session reads/revocation, grants,
and API key issuance/revocation. It is an identity contract, not a commerce role system.
See [the implementation and activation boundaries](../../docs/auth-identity-implementation.md).

The current session namespace is `storeapp-admin`. Its cookie is host-only;
session records also carry an input-disabled audience field. Storefront uses
`storeapp-customer`; neither surface accepts the other's session.

## Local configuration

Copy the root `.env.example` to `.env.local` and set the
connection, database name, origin and random secret. The numeric policy values
were explicitly approved by Ali on 2026-11-01. Missing values fail validation;
the application never uses test users or a fallback database. Production also
requires HTTPS and a trusted ingress IP header that clients cannot override.

Vercel Production prepares additive indexes through the shared
[uncached deployment task](../../README.md#automatic-vercel-initialization).
For explicit local/legacy index maintenance, run from the repository root:

```powershell
pnpm --filter @workspace/auth db:initialize
```

This explicit operation checks replica set/sharded topology and creates the
collections/indexes from Better Auth's public `getSchema` export, plus the
rate-limit cleanup index. It does not create an owner or issue a setup link.
In 1.7.16, `getSchema` keeps field-level `unique`/`index` metadata in `fields`,
separate from `indexes`; initialization processes both. Single-field indexes use
MongoDB-generated names and explicit table indexes preserve their schema names,
except optional identity indexes governed by `identity-indexes.ts`.
The MongoDB adapter itself also ensures model indexes on first use; this command
prepares them before transactional operations and avoids depending on request-time
index creation. Duplicate data/index conflicts must be resolved rather than hidden.

Sessions expire after the configured inactivity period. RSC reads disable refresh
to avoid a database/cookie mismatch; the small browser renewal component calls
the real session endpoint at the configured update interval and on visibility.
Authorization always remains server-side, independent of renewal success.

The atomic MongoDB rate limiter has both network and account buckets. Account
checks also apply to direct server sign-in calls. Keys are HMAC digests and TTL
is cleanup only; the update pipeline enforces the window on the database server.

## Verification and scope

```powershell
pnpm --filter @workspace/database test
pnpm --filter @workspace/auth test
pnpm --filter admin typecheck
```

For live integration tests, set `MONGODB_TEST_URI` to a test-only connection
allowed to create/drop random `storeapp_auth_test_*`, `storeapp_identity_test_*` and `storeapp_setup_test_*` databases. The tests
seed only that namespace and remove it afterward. Without this explicit setting
the integration test is reported as skipped; unit/surface tests still run.

Native TypeScript test/scripts require Node 22.18+; application runtime needs
Node 20.19+ because of the MongoDB driver. No browser is started by these commands.

Verified against Better Auth and MongoDB adapter 1.7.16, MongoDB driver 7.8.0,
Next.js 16.4.3 and next-intl 4.14.9. References:

- [Better Auth MongoDB adapter](https://better-auth.com/docs/adapters/mongo)
- [Sessions](https://better-auth.com/docs/concepts/session-management)
- [Rate limiting](https://better-auth.com/docs/concepts/rate-limit)
- Installed public declarations: `better-auth/dist/db/get-schema.d.mts`,
  `@better-auth/mongo-adapter/dist/index.d.mts`, and the core rate-limit storage type.
- Next bundled guides: authentication with Cache Components and route runtime
  (explicit `runtime` exports are incompatible with Cache Components in 16.4.3).

## Production setup link from the operator's computer

Run independently of Vercel builds/previews, using Node 22.18+:

```powershell
pnpm setup:issue --env-file .local/production.env
```

Create the private `.local/production.env` with the relevant Admin fields from the root `.env.example` and fill
it with the deployed admin project's production settings: the same remote MongoDB
connection/database, HTTPS ADMIN_URL, AUTH_SECRET, authentication policy,
all four SETUP_* policy values. AUTH_TRUSTED_IP_HEADER is optional for this operator
command because issuing a token processes no HTTP visitor request. MONGODB_TEST_URI
is also optional and unused by the command. NODE_ENV may be omitted
or production; the command always validates production rules. No values are read
from the development `.env.local` or merged from the ambient shell environment.
For standard Vercel ingress, consult its request-header contract when selecting
AUTH_TRUSTED_IP_HEADER: https://vercel.com/docs/headers/request-headers .

The command initializes indexes using the existing deployment initializer and
issues authorization through the same setup service. It creates no account and
exposes no new HTTP endpoint. The link is saved in a new private file under
`.local/setup-links/`; stdout prints only the target origin and file path. Open
that file locally and follow its link. Never add this command to build scripts.

An active link/setup session prevents a second issue; use the existing file or
wait for the configured authorization to expire. A completed installation remains
permanently closed. Database errors do not reopen it. Files are excluded from Git;
keep them in the operator's private user directory (Windows permissions are owned
by the enclosing user profile; Unix permissions are requested as 0600/0700).

No production link is issued merely by adding this command. Integration tests use
random temporary databases and assert that no account is created and failed
issuances do not overwrite the first private link.

## Development commands

The application uses its validated connection in the root .env.local. The selected
local database is storeapp at mongodb://localhost:27017/, configured as a
single-member replica set. Development commands require a loopback database and
admin origin outside production.

Run from the repository root:

```powershell
pnpm dev:auth setup
pnpm dev:auth grant --email "owner@example.com"
pnpm dev:auth revoke --email "owner@example.com"
```

setup creates only the one-time setup authorization and stores its private URL in
.local/storeapp-setup.md; it does not create any account. A valid existing link or
setup session is preserved, and completed setup cannot be reopened. Creation of the
owner happens only when the real setup form is submitted successfully.

With no email, grant and revoke apply to ALL existing accounts, including the
owner. An unknown email or malformed argument fails without changing permissions.

```powershell
pnpm dev:auth grant
pnpm dev:auth revoke
```

Commands modify only admin:access, preserving other capabilities and bans. Refresh
the existing browser session to observe the change. They never create test accounts.
There are no start/user fixture commands or secondary development database launcher.

To start completely over during local development:

```powershell
pnpm dev:auth reset
```

**reset permanently deletes ALL data in the configured local application database**,
including identities, sessions, products and the completed installation record.
It rebuilds the schema/indexes and issues a new private setup link in
`.local/storeapp-setup.md`, without creating any account. Previous sessions and
setup authorizations become invalid. The database name comes from the validated
application environment; production, remote connections and MongoDB system
databases are refused before deletion. Setup policy is validated before deletion.
This explicit developer operation is separate from the normal permanent setup lock.

Automated integration tests use MONGODB_TEST_URI with randomly named, temporary
test databases; they never reset the configured application database. They cover
setup completion/rollback/concurrency, scoped and all-account access changes, and
JSON sign-out with session invalidation and origin protection. No browser is started.

## Setup transaction contract

`setup/service.ts` uses Better Auth's own `signUpEmail` on a server-only instance
with public registration still blocked. The credential-creation before hook uses
the public `getCurrentAdapter` export from `@better-auth/core/context` to add the
access grant, settings and installation closure to the same transaction. Password
hashing/account creation remain owned by Better Auth; no after-commit hook is
used for ownership writes. Fault-injection and concurrency tests run on a real
replica set and verify rollback, recovery and single-owner completion.

The initialization record is permanent; deleting users or replaying a link cannot
reopen completed setup. Setup secrets are hashes in storage and are absent from
URLs sent to the server (the private link uses a fragment). Expiry is checked on
every operation independently of TTL cleanup. Session issuance after successful
setup is a separate normal login, so a lost response cannot create another owner.

Verified interfaces: `better-auth/dist/db/with-hooks.mjs`,
`better-auth/dist/api/routes/sign-up.mjs`, the exported core transaction declarations,
and [database hooks](https://better-auth.com/docs/concepts/database).
MongoDB driver 7.8.0's installed `connection_string.ts` marks `timeoutMS` ignored
and deprecated; configuration therefore uses supported connection timeouts.

Admin now exposes permission-gated user search, bans, grants, session revocation,
own profile editing and own API key issuance/revocation. Session tokens and stored
key hashes are excluded from view models; a new key's secret is returned once.
The approved API key policy is seven days and 30 requests per minute, configured
through validated environment values. Existing users are not automatically upgraded.
Recovery/email delivery, OTP, MCP and production deployment wiring remain closed
or separate work as described in the implementation guide.

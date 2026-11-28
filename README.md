# Storeapp

An independent store built with Next.js, pnpm workspaces, Turborepo, and shadcn/ui.

## Applications

- `apps/storefront`: customer storefront (formerly `apps/web`), development port 3000.
- `apps/admin`: merchant administration app, development port 3001. Its root is protected by server-side session and access checks, with sign-in at `/login` and no public registration.
- `apps/docs`: Arabic developer documentation for theme authoring and core contracts, development port 3002. See the [documentation app guide](apps/docs/README.md).
- The independent API application is deferred until its framework is selected.

The applications use Next.js 16.4.6 and React 19.3.1. Shared UI and tooling live in `packages`; applications do not import from one another.

Administration identity uses `@workspace/auth` (Better Auth 1.7.16), backed by
`@workspace/database` (MongoDB driver 7.8.0). Copy the root `.env.example` to
`.env.local` before connecting. See [authentication setup and
verification](packages/auth/README.md) for index initialization, session isolation,
rate limits and test database configuration. The first-owner setup flow is
available at `/setup` through a private token; production deployment automation
remains deferred.

Admin enables Cache Components and Partial Prefetching: public shells are
prerendered and session-dependent content streams at request time. Storefront
rendering configuration is independent.

## Commerce packages

`@workspace/commerce` exposes catalog, money, markets, pricing, inventory, carts
and orders through domain entry points. For example, use
`@workspace/commerce/catalog/items/public` to read published items and
`@workspace/commerce/orders/server` for order operations. Payment and shipping
adapters implement the contracts consumed by checkout and orders. Background
execution belongs to `@workspace/commerce-jobs`.

Payment and shipping each own their provider definitions, verification and
credential scope. Register a provider's secret and option fields in its domain,
then use the server-only connection store in `@workspace/database/connections`.
The store reads public status, retains omitted secrets on rotation, verifies
the candidate before saving and rejects competing revisions. The domain vault
selects its own key ring. Stripe also binds credentials to the verified account
and records changes in a transaction with its audit log.

## Development

```bash
pnpm install
pnpm dev
```

Run one application with `pnpm --filter admin dev` or `pnpm --filter storefront dev`.
The admin development and standalone production port is configured in `apps/admin/package.json` so both applications can run together locally.

```bash
pnpm typecheck
pnpm lint
pnpm build
```

## Internationalization and RTL

Storefront and admin consume `@workspace/i18n`, backed by `next-intl@4.14.9`. Each app owns
its language support list, fallback locale, display names, and reading directions
in `i18n/config.ts`. The initial supported languages are Arabic and
English, with Arabic as the fallback when the browser language is unsupported.
Adding a language requires its message catalog in the consuming app; this configuration
does not represent a merchant-editable language setting.

- Storefront uses visible locale prefixes: `/ar` and `/en`.
- Admin uses `localePrefix: "never"`; `[locale]` exists only in the internal route.
- Each app owns its routing in `i18n/routing.ts`, request configuration in
  `i18n/request.ts`, navigation wrappers in `i18n/navigation.ts`, and translations
  in `messages`. Use these navigation wrappers for localized links and redirects.
- Language detection prioritizes a URL prefix, then the app's locale cookie,
  then `Accept-Language`, then the fallback. The cookies are named
  `storefront-locale` and `admin-locale` so local apps do not overwrite each other.
- Cookies follow next-intl's session lifetime; switching language preserves the
  current path, query string, and fragment.
- `lang` and `dir` are rendered on the server. Both apps wrap Base UI components
  in the shared `DirectionProvider`; shadcn's `rtl: true` is already enabled.
- Arabic uses Noto Sans Arabic, and English keeps Inter. Theme support is retained.

Reference documentation: [next-intl routing](https://next-intl.dev/docs/routing/setup),
[routing configuration](https://next-intl.dev/docs/routing/configuration),
[shadcn RTL](https://ui.shadcn.com/docs/rtl), and
[Base UI direction](https://ui.shadcn.com/docs/components/base/direction).

See [the shared i18n package](packages/i18n/README.md) for its public API and how to connect another Next.js application.

## Environment configuration

Keep local values in the root `.env.local` and restart the affected process
after editing it. `pnpm dev`, app-specific dev commands and `pnpm dev:jobs`
read that file. Existing variables provided to a process take precedence.
The source file is ignored by Git. Use literal dotenv values, quoted when
needed for spaces or comment characters.

To preview a production build on the same machine with loopback app URLs and a
local MongoDB, build and bind the production server to localhost:

```sh
pnpm --filter storefront build
pnpm --filter storefront start --hostname localhost
```

For Admin, use `--filter admin` in both commands. Local HTTP preview supports
`http://localhost:3000` and `http://localhost:3001` without an ingress proxy.
Deployed services require HTTPS and a trusted client IP header.

MongoDB, service identities, vault encryption keys and storage access are
operator-managed infrastructure. Sandbox provider credentials and options are managed in Admin. Payment credentials
are encrypted with the payment vault key ring, and OTO credentials with a separate
shipping key ring scoped to shipping consumers.

Each app declares its build environment in `apps/admin/turbo.json` or
`apps/storefront/turbo.json`, extending the shared root task. These allowlists
drive both local app loads and Turbo's strict build mode. The build cache key
also accounts for the root local file. Declare new variables in the example
and the owning scope. `MONGODB_TEST_URI` belongs to the test runner.

Set hosted values in the deployment environment. Vercel can share a value
between selected projects while retaining per-project values for distinct
credentials, such as upload and download permissions. [Vercel shared environment variables](https://vercel.com/docs/environment-variables/shared-environment-variables)

Verified with Turbo 2.11.10 and its bundled
`docs/crafting-your-repository/using-environment-variables.mdx` and
`docs/reference/package-configurations.mdx`.

## Database access

### Automatic Vercel initialization

Production deployments of both apps run the shared `db:initialize` Turbo task
before `build`. It is never cached, including when the build artifact is restored
from remote cache. Keep Vercel's Turborepo build command (`turbo run build`);
calling `next build` directly bypasses task dependencies. The script runs only
when `VERCEL=1` and `VERCEL_ENV=production`, using the deployment's existing
`ADMIN_URL`, `AUTH_*` and `MONGODB_*` configuration. It loads no environment files
and skips local, Preview and Cloudflare builds before opening a database.

The shared MongoDB lease serializes the two deployments. It uses server time,
majority writes and renewal while work runs. Optional
`DATABASE_INITIALIZATION_LEASE_MS` (default 30000) and
`DATABASE_INITIALIZATION_WAIT_MS` (default 120000) control lease duration and
maximum acquisition wait. Both apps should use the same policy. A timeout, lost
lease, invalid configuration or index conflict fails the task and stops the build.
An abandoned lease expires; a later deployment replays the additive operations.
An old owner cannot mark work complete or release a successor's lock.

Initialization prepares identity/access/setup indexes and the rate-limit TTL
index, category indexes/state, and missing presentation defaults for an already
configured store. Existing accounts, grants, setup state, theme choice/settings
and category content are preserved. Repeating an unchanged deployment still
checks the indexes; adding another category locale is picked up automatically.
No account, setup link, role grant or external cache request is created.

The lease does not cancel MongoDB DDL already in flight after a process pause.
Automatic steps must remain additive and safe to replay; they never drop indexes
or rewrite merchant data. Legacy index replacement and destructive data migrations
remain reviewed maintenance. Index/data conflicts are reported rather than repaired
by deleting data. A failed deployment does not roll back previously added indexes.
Cloudflare runtime/deployment support remains deferred.

Implementation: MongoDB driver 7.8.0, Better Auth 1.7.16 and Turbo 2.11.10;
[Vercel environment flags](https://vercel.com/docs/environment-variables/system-environment-variables),
[Turbo task caching](https://turborepo.dev/docs/reference/configuration#cache),
[MongoDB server-time updates](https://www.mongodb.com/docs/manual/reference/method/db.collection.updateone/)
and [idempotent index creation](https://www.mongodb.com/docs/manual/core/indexes/create-index/).

`@workspace/database` owns the MongoDB **7.8.0** client registry and validated
connection settings. Apps read all database settings through `readDatabaseConfig`;
data entry points use `connectDatabase`. Identity and setup services retain the
same client and await its public `connect()` before real database operations.
Construction performs no I/O. The driver coordinates concurrent connection
attempts and clears failed connection locks; application code does not retry
writes or close shared clients after requests. Only standalone operator commands
and isolated test teardown close the clients they use.

The registry reuses a client per URI/options inside one Node.js process, including
development reloads. Different database names can share its pool. Admin and
storefront deployments still have independent instances and pools; this is not
cross-process pooling. Connection limits must account for both apps, replica
members, monitoring connections and the number of warm instances.

Optional `MONGODB_*` budgets are listed in each app's `.env.example`. They control
pool size, concurrent connection creation, idle lifetime, queue wait, server
selection, TCP connect and socket inactivity. Omitted budgets use driver defaults;
empty or invalid values fail. Select values from deployment load and database
limits, not copied example constants. `timeoutMS` is intentionally unavailable:
the installed driver's `connection_string.ts` marks it ignored and deprecated.
Query execution budgets belong to their domain's operations, not a guessed global
deadline. See [MongoDB pool guidance](https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/connection-pools/).

Queries return explicit projections where only view fields are needed. The core
client explicitly selects `primary`, including when a URI suggests another read
preference: identity authorization and bootstrap transactions are authoritative.
An eventual-consistency reader would need its own reviewed service policy.
Transactions involving media references
explicitly select `primary` and share one session. Index initialization and schema
maintenance follow the deployment/maintenance boundary above; requests do not run application
migrations. Keep domain validation and permissions at service entry points rather
than introducing a generic repository that accepts arbitrary filters.

The current connection lifetime targets Node.js, including Vercel Functions.
Vercel's [pool attachment guide](https://vercel.com/kb/guide/connection-pooling-with-functions)
addresses relational drivers; it is not evidence for wrapping MongoClient with
that helper. Cloudflare Workers have a separate connection lifetime: its
[MongoDB guide](https://developers.cloudflare.com/workers/databases/third-party-integrations/mongodb/)
describes per-invocation connections or Durable Objects for reuse. A Durable
Object must run the database operations itself, not return driver objects over
RPC. A Workers/Next adapter and its service boundaries require a separate reviewed
deployment design; this Node registry alone does not establish Workers support.

## Tests

Run `pnpm test` for the local package, application, theme and upstream suites.
MongoDB integration uses a local replica set and a randomly named database for
each suite. Set `MONGODB_TEST_URI` in the root `.env.local`; no
separate test environment file or application database reset is needed.

| Command                     | Scope                                                          |
| --------------------------- | -------------------------------------------------------------- |
| `pnpm test:packages`        | i18n, database, SEO, local S3 transport and identity           |
| `pnpm test:app`             | application regressions, UI theme, image policy and boundaries |
| `pnpm test:themes`          | theme storage, routing, contracts and authoring tools          |
| `pnpm test:upstream`        | core ownership and fork compatibility                          |
| `pnpm test:themes:isolated` | optional local Next builds, HTTP and session isolation         |

The isolated runner executes its suites sequentially, closes child servers and
removes its temporary copies and databases, including on test failure. It does
not read production settings or contact published stores or live R2 buckets.
`test:admin:prerender` and `test:themes:prerender` inspect existing local build
output; run them after a local build. The storefront build also runs its artifact
check automatically. CI runs the connection-free suites; full MongoDB integration
remains a local check requiring the replica set.

Keep assertions beside their owning package or under `tests/`, and use code
fixtures for isolated data. Keep deployment secrets in `.local/production.env`
and development settings in the root `.env.local`; do not save test
credentials, reports or additional environment profiles in the source tree.

## Adding components

To add components to your app, run the following command at the root of your `storefront` app:

```bash
pnpm dlx shadcn@latest add button -c apps/storefront
```

This will place the ui components in the `packages/ui/src/components` directory.

## Using components

To use the components in your app, import them from the `ui` package.

```tsx
import { Button } from "@workspace/ui/components/button"
```

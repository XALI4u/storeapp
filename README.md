# Storeapp

An independent store built with Next.js, pnpm workspaces, Turborepo, and shadcn/ui.

## Applications

- `apps/storefront`: customer storefront (formerly `apps/web`), development port 3000.
- `apps/admin`: merchant administration app, development port 3001. Its root is protected by server-side session and access checks, with sign-in at `/login` and no public registration.
- The independent API application is deferred until its framework is selected.

Both applications use Next.js 16.4.3 and React 19.3.1. Shared UI and tooling live in `packages`; applications do not import from one another.

Administration identity uses `@workspace/auth` (Better Auth 1.7.14), backed by
`@workspace/database` (MongoDB driver 7.8.0). Copy `apps/admin/.env.example` to
`.env.local` in that directory before connecting. See [authentication setup and
verification](packages/auth/README.md) for index initialization, session isolation,
rate limits and test database configuration. The first-owner setup flow is
available at `/setup` through a private token; production deployment automation
remains deferred.

Admin enables Cache Components and Partial Prefetching: public shells are
prerendered and session-dependent content streams at request time. Storefront
rendering configuration is independent.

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

Both apps consume `@workspace/i18n`, backed by `next-intl@4.14.9`. Each app owns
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

## Build environment with Turborepo

Each app declares its build environment in `apps/admin/turbo.json` or
`apps/storefront/turbo.json`, extending the shared root task. These allowlists
retain Turbo's strict environment mode and include configuration changes in the
build cache key. Add new app environment inputs to the owning app's configuration
alongside its `.env.example`; do not include `MONGODB_TEST_URI` in production builds.
Environment values and credentials belong in the deployment environment, never
in these JSON files. A local `.env.local` loaded by Next can hide a missing Turbo
declaration that becomes visible when a deployment injects environment variables.

Verified with Turbo 2.11.10 and its bundled
`docs/crafting-your-repository/using-environment-variables.mdx` and
`docs/reference/package-configurations.mdx`.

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

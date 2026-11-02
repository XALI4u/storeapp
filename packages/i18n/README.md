# @workspace/i18n

Shared internationalization integration for this monorepo's Next.js applications.
Source package: consumers transpile it through Next.js; it is not a published npm
distribution or an adapter for non-Next.js runtimes.

## Ownership and public API

The package depends on `next-intl@4.14.9`, with Next.js `^16.3.0` and React
`^19.0.0` as peers. It owns request locale validation and exposes next-intl's
typed APIs through separate entry points, preserving server/client resolution:

| Import                       | Purpose                                       |
| ---------------------------- | --------------------------------------------- |
| `@workspace/i18n`            | Translation hooks, provider, and core helpers |
| `@workspace/i18n/server`     | `createRequestConfig`, server APIs and types  |
| `@workspace/i18n/routing`    | `defineRouting` and routing types             |
| `@workspace/i18n/navigation` | `createNavigation`                            |
| `@workspace/i18n/middleware` | Default `createMiddleware` export             |
| `@workspace/i18n/plugin`     | Default Next.js plugin export                 |

Apps own supported locales, fallback, labels/directions, catalogs, routing,
cookies, fonts, and message type augmentation. The package imports no app files
and contains no language list, catalog, cookie name, or app path. Different apps
can use different languages without modifying the package. Root/UI imports do
not import the request handler or server APIs.

## Connect an application

1. Add `@workspace/i18n: workspace:*` to the app's dependencies. Next.js and
   React must satisfy the peer ranges. Existing apps also declare `next-intl`
   directly for the official `AppConfig` module augmentation; runtime imports
   go through this package. Keep that declaration on the same pinned version.
2. In `next.config.ts`, import the default plugin from
   `@workspace/i18n/plugin`, apply it to the Next config, and include
   `@workspace/i18n` in `transpilePackages`. The plugin discovers the app's
   `i18n/request.ts`; pass an explicit request path if the app uses another location.
3. Define app-owned locales and fallback in `i18n/config.ts`. Use `defineRouting`
   from `@workspace/i18n/routing` in `i18n/routing.ts` to set the locale prefix,
   cookie and any other native next-intl routing options.
4. Create `i18n/request.ts`:

```ts
import { createRequestConfig } from "@workspace/i18n/server"
import * as rootParams from "next/root-params"
import { routing } from "./routing"

export default createRequestConfig({
  locales: routing.locales,
  getLocale: () => rootParams.locale(),
  getConfig: async (locale) => ({
    messages: (await import(`../messages/${locale}.json`)).default,
  }),
})
```

`getLocale` is app-owned because Next generates root parameter names from that
app's route tree. An app using `[lang]` supplies `rootParams.lang` instead.
The explicit locale passed to server APIs takes precedence over this getter.
Invalid or missing request locales produce `notFound()` before the catalog
loader runs. Initial language detection and the configured fallback belong to
the routing middleware. Catalog/service failures propagate without a silent
fallback. `getConfig` can also return time zone, formats and other native request
options; the validated locale always remains authoritative.

5. In `i18n/navigation.ts`, call `createNavigation(routing)` from
   `@workspace/i18n/navigation`. In `proxy.ts`, call the default middleware
   factory with the same routing config. Keep the matcher's literal in the app:
   Next requires static analysis and each app owns its route exclusions.
6. Render the provider, `lang` and `dir` from the app layout. Keep catalogs and
   `next-intl`'s `AppConfig` augmentation local to that app (see the existing
   admin and storefront examples). Do not combine unrelated app augmentations
   into a single TypeScript program or import another app's files.

## Verification and references

From the repository root:

```sh
pnpm test:i18n:unit
pnpm typecheck
pnpm lint
pnpm build
# With both apps running on the URLs configured by the test suite:
pnpm test:i18n
```

Unit tests use Node's native TypeScript stripping (Node 22.18+). They cover the
request policy without loading React Server Component modules into plain Node.
Integration tests exercise the actual Next.js server and client boundaries.

Verified against installed Next.js 16.4.3 and next-intl 4.14.9, including
`next-intl/dist/types/server/react-server/getRequestConfig.d.ts`, its routing
types, and Next's bundled `dist/docs` guides for `next/root-params`, Proxy,
and `transpilePackages`.

- [Official routing setup](https://next-intl.dev/docs/routing/setup)
- [Request configuration](https://next-intl.dev/docs/usage/configuration)
- [TypeScript augmentation](https://next-intl.dev/docs/workflows/typescript)

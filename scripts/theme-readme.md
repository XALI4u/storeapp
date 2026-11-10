# {{themeId}}

This directory belongs to the fork author. It is not rewritten by sync or core updates.
It starts from {{starter}}; the copied files now belong to you. Create another independent copy with `pnpm theme:create another-name`. Add one or more `--category digital --category services` flags to select discovery labels; see `pnpm theme:create --help`.

- manifest.ts exports definition from @workspace/theme-contract/definition. It owns translated strings, page/layout descriptors, categories, resources and setting defaults. Keep id equal to the directory name; no version fields are needed during development.
- theme.tsx connects the declared pages and layouts to their server renderers.
- The layouts in theme.tsx place content once. Core supplies main and the skip link. Do not add html, body or main.
- Home receives the real store-profile DTO. Identity and purchase pages place the core request slots. Product presentation lives in products.tsx and commerce.tsx.
- Add a components/ directory when you need reusable presentation or small client interactions.
- styles.css is imported automatically. Scope CSS under [data-store-theme="{{themeId}}"] or use CSS Modules. Use complete Tailwind classes; nested pages are scanned too.

The default site includes home, product, category, cart, checkout, login, register and account. Run pnpm site:init separately to create themes/site.ts; it refuses to replace an existing site. For each additional route, declare its page/layout in definition, implement it and add the pageId to site.ts. Use PageLink from @workspace/theme-contract/navigation instead of duplicating URLs. Every activatable theme must implement the site's published pages.

The accent field drives --theme-accent; show-menu controls only the optional account menu, not authentication or session renewal. Translate text in both ar/en message catalogs. Categories describe presentation only; no product, checkout or subscription service is supplied by a category.

From the repository root:

```powershell
pnpm themes:sync
pnpm --filter @workspace/custom-themes typecheck
pnpm --filter @workspace/themes typecheck
pnpm themes:check {{themeId}}
pnpm --filter storefront typecheck
pnpm build
```

Use the admin Themes screen to activate after building. Saved properties and switching built themes need no rebuild. New code, routes, classes or bundled resources require a build/deployment. If your site already contains custom pages, implement them before activation; the generator does not edit the site.

Core owns data, authorization, session handling, cache, metadata and media resolution. Do not import application internals, DB/auth/storage, next/headers or runtime environment APIs. Request slots remain opaque React elements. Add commerce pages only when their core contracts exist.

See packages/themes/README.md for the full authoring guide and current capabilities.

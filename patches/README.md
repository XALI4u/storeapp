# next-themes 0.4.6

React 19.3 warns when next-themes creates its inline bootstrap script on a client
mount, including a locale root-layout remount. See
[upstream issue 397](https://github.com/pacocoursey/next-themes/issues/397).

The patch uses React's `useSyncExternalStore` server/hydration snapshot to retain
the original script for SSR and hydration, and omit it from client-created trees.
The original bootstrap still applies the saved/system theme before hydration;
the provider continues to manage runtime changes and persistence. No script MIME
types, console filters, application theme defaults or provider APIs are changed.
Both CommonJS and ESM entrypoints are patched. This workspace uses React 19.3.1;
the patch requires `useSyncExternalStore` (React 18+).

pnpm applies the version-specific patch from `pnpm-workspace.yaml` and verifies it
through the lockfile. Recheck it when upgrading next-themes, and remove it once
the upstream release handles client mounts correctly.

`pnpm test:theme` checks the SSR bootstrap and the client-snapshot branch in both installed entrypoints. It fails if the install is missing the patch. A Node
DOM verification also passed hydration, locale-key remounts, fresh client mounts,
storage persistence, toggling and system changes with no React console errors.
This does not claim a browser test; no browser was launched.

React's snapshot contract:
[useSyncExternalStore — server rendering](https://react.dev/reference/react/useSyncExternalStore#adding-support-for-server-rendering).

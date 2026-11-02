// Frozen consumer of the initial v2 API. Do not rewrite to hide a breaking change.
import type { StoreTheme, ThemeHomeProps } from "@workspace/theme-contract"

function Home({ store, content }: ThemeHomeProps) {
  return (
    <>
      <h1>{store.name}</h1>
      {content}
    </>
  )
}

export const theme = {
  manifest: {
    id: "legacy-consumer",
    contractVersion: 2,
    messages: {
      en: { name: "Legacy fixture", description: "Compatibility test" },
    },
  },
  layout: {
    root: "min-h-svh",
    skipLink: "sr-only",
    header: "border-b",
    headerInner: "flex",
    brand: "font-bold",
    tools: "flex",
    main: "grid",
  },
  Home,
} satisfies StoreTheme

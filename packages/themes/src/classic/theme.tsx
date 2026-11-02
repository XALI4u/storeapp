import type {
  ThemeHomeProps,
  ThemeLayout,
  StoreTheme,
} from "@workspace/theme-contract"
import { manifest } from "./manifest"
export const layout = {
  root: "min-h-svh bg-background text-foreground",
  skipLink: "sr-only focus:not-sr-only",
  header: "border-b border-border",
  headerInner:
    "mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-6",
  brand: "text-lg font-semibold",
  tools: "flex items-center gap-4",
  main: "mx-auto flex max-w-6xl flex-col gap-6 px-6 py-24",
} satisfies ThemeLayout
function Home({ store, content }: ThemeHomeProps) {
  return (
    <>
      <div className="h-1 w-16 rounded-full bg-[var(--theme-accent)]" />
      <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">
        {store.name}
      </h1>
      {content}
    </>
  )
}
export const theme = { manifest, layout, Home } satisfies StoreTheme

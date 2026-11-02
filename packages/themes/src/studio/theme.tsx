import type {
  ThemeHomeProps,
  ThemeLayout,
  StoreTheme,
} from "@workspace/theme-contract"
import { manifest } from "./manifest"
export const layout = {
  root: "grid min-h-svh bg-background text-foreground md:grid-cols-[minmax(14rem,1fr)_3fr]",
  skipLink: "sr-only focus:not-sr-only",
  header: "border-b border-border p-8 md:border-e md:border-b-0",
  headerInner: "flex h-full flex-col justify-between gap-8",
  brand: "text-2xl font-semibold",
  tools: "flex flex-wrap items-center gap-4",
  main: "flex flex-col justify-center gap-10 p-8 md:p-16",
} satisfies ThemeLayout
function Home({ store, content }: ThemeHomeProps) {
  return (
    <>
      <h1 className="border-s-4 border-[var(--theme-accent)] ps-6 text-5xl leading-tight font-semibold tracking-tight md:text-7xl">
        {store.name}
      </h1>
      <div className="max-w-xl">{content}</div>
    </>
  )
}
export const theme = { manifest, layout, Home } satisfies StoreTheme

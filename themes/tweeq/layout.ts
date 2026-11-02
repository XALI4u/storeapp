import type { ThemeLayout } from "@workspace/theme-contract"
export const layout = {
  root: "min-h-svh overflow-x-clip bg-[var(--tweeq-paper)] text-[var(--tweeq-ink)]",
  skipLink:
    "sr-only focus:not-sr-only focus:fixed focus:start-6 focus:top-6 focus:z-50 focus:rounded-full focus:bg-[var(--tweeq-paper)] focus:px-6 focus:py-3",
  header: "relative z-20 mx-4 border-b border-[var(--tweeq-line)] md:mx-10",
  headerInner:
    "mx-auto flex min-h-24 max-w-[92rem] flex-wrap items-center justify-between gap-5 py-5",
  brand:
    "max-w-[65%] break-words text-xl font-semibold tracking-tight md:text-2xl",
  tools: "flex items-center gap-4",
  main: "mx-auto max-w-[100rem] px-4 pb-6 pt-4 outline-none md:px-10 md:pb-10 md:pt-6",
} satisfies ThemeLayout

export const layout = {
  root: "min-h-svh overflow-x-clip bg-[var(--tweeq-paper)] text-[var(--tweeq-ink)]",
  header: "relative z-20 mx-4 border-b border-[var(--tweeq-line)] md:mx-10",
  headerInner:
    "mx-auto flex min-h-24 max-w-[92rem] flex-wrap items-center justify-between gap-5 py-5",
  brand:
    "max-w-[65%] break-words text-xl font-semibold tracking-tight md:text-2xl",
  tools: "flex items-center gap-4",
} as const

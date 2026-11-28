export const shellWidth = "mx-auto w-full min-w-0 max-w-7xl px-4 sm:px-8"

export const sections = {
  products: "product-list",
  categories: "canvas-categories",
} as const

export const homeSections = [
  { id: sections.products, label: "products" },
  { id: sections.categories, label: "categories" },
] as const

export const textLink =
  "inline-flex w-fit items-center gap-2 text-sm font-medium underline underline-offset-4 hover:text-muted-foreground"

export const panel =
  "min-w-0 rounded-xl border border-border bg-popover p-4 text-popover-foreground sm:p-6"

export const splitPanels =
  "grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:gap-6"

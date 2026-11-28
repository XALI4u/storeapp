import type { ComponentProps } from "react"

const variants = {
  solid: "bg-foreground text-background",
  inverse: "bg-(--folio-on-dark) text-(color:--folio-ink)",
} as const

type Variant = keyof typeof variants

export function buttonStyles(variant: Variant = "solid") {
  return `inline-grid min-h-11 w-fit place-items-center px-4 font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 ${variants[variant]}`
}

export function Button({
  type = "button",
  variant,
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type={type} className={buttonStyles(variant)} {...props} />
}

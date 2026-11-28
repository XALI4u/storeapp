import type { ComponentProps } from "react"

const variants = {
  primary: "bg-primary px-5 text-primary-foreground hover:underline",
  inverse: "bg-background px-5 text-foreground hover:underline",
  secondary: "px-2 text-foreground underline",
} as const

type Variant = keyof typeof variants

export function buttonStyles(variant: Variant = "primary") {
  return `inline-flex min-h-11 w-fit items-center justify-center font-semibold underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 ${variants[variant]}`
}

export function Button({
  type = "button",
  variant = "primary",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={buttonStyles(variant)}
      data-variant={variant}
      {...props}
    />
  )
}

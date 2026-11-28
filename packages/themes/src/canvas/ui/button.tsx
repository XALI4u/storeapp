import type { ComponentProps } from "react"

const variants = {
  solid:
    "border-transparent bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border-border bg-background text-foreground hover:bg-muted",
  ghost: "border-transparent text-foreground hover:bg-muted",
} as const

const sizes = {
  sm: "min-h-9 gap-1.5 px-2.5 text-xs",
  md: "min-h-11 gap-2 px-4 text-sm",
} as const

type ButtonStyle = {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  className?: string
}

export function buttonStyles({
  variant = "solid",
  size = "md",
  className,
}: ButtonStyle = {}) {
  return [
    "inline-flex shrink-0 items-center justify-center rounded-md border font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
    variants[variant],
    sizes[size],
    className,
  ]
    .filter(Boolean)
    .join(" ")
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & ButtonStyle) {
  return (
    <button
      type={type}
      className={buttonStyles({ variant, size, className })}
      {...props}
    />
  )
}

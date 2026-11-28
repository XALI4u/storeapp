import type { ComponentProps } from "react"

export const buttonStyles =
  "inline-flex min-h-11 w-fit items-center justify-center justify-self-start rounded-full bg-foreground px-5 py-2 text-background underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"

export function Button({
  type = "button",
  ...props
}: ComponentProps<"button">) {
  return <button type={type} className={buttonStyles} {...props} />
}

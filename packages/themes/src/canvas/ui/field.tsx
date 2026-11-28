import type { ComponentProps } from "react"

const control =
  "min-h-11 min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 aria-invalid:border-destructive"

export function Field({ className = "", ...props }: ComponentProps<"label">) {
  return (
    <label
      className={`grid gap-1.5 text-sm font-medium ${className}`}
      {...props}
    />
  )
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${control} ${className}`} {...props} />
}

export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return <select className={`${control} ${className}`} {...props} />
}

export function Textarea({
  className = "",
  ...props
}: ComponentProps<"textarea">) {
  return <textarea className={`${control} resize-y ${className}`} {...props} />
}

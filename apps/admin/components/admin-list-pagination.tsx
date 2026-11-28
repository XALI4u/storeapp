import type { ComponentProps } from "react"
import { buttonVariants } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"

type Destination = { href: ComponentProps<typeof Link>["href"]; label: string }

export function AdminListPagination({
  label,
  previous,
  next,
}: {
  label: string
  previous?: Destination
  next?: Destination
}) {
  if (!previous && !next) return null
  const style = buttonVariants({ variant: "outline", size: "sm" })
  return (
    <nav aria-label={label} className="flex flex-wrap justify-end gap-2">
      {previous && (
        <Link href={previous.href} prefetch={false} className={style}>
          {previous.label}
        </Link>
      )}
      {next && (
        <Link href={next.href} prefetch={false} className={style}>
          {next.label}
        </Link>
      )}
    </nav>
  )
}

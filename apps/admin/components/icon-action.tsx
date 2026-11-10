import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { localeInfo, type Locale } from "@/i18n/config"
import type { ComponentProps } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { Button, buttonVariants } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"

type IconAction = {
  icon: ComponentProps<typeof HugeiconsIcon>["icon"]
  label: string
}

export function IconLink({
  icon,
  label,
  href,
}: IconAction & { href: ComponentProps<typeof Link>["href"] }) {
  return (
    <Link
      href={href}
      className={buttonVariants({ size: "icon-lg", variant: "ghost" })}
      aria-label={label}
      title={label}
    >
      <HugeiconsIcon icon={icon} aria-hidden="true" />
    </Link>
  )
}

export function IconButton({
  icon,
  label,
  ...props
}: IconAction &
  Pick<
    ComponentProps<typeof Button>,
    "onClick" | "disabled" | "variant" | "aria-expanded" | "aria-controls"
  >) {
  return (
    <Button
      type="button"
      size="icon-lg"
      variant="ghost"
      aria-label={label}
      title={label}
      {...props}
    >
      <HugeiconsIcon icon={icon} aria-hidden="true" />
    </Button>
  )
}

export function DetailHeading({
  href,
  label,
  locale,
  title,
}: Omit<ComponentProps<typeof IconLink>, "icon"> & {
  locale: Locale
  title: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <IconLink
        href={href}
        label={label}
        icon={
          localeInfo[locale].direction === "rtl"
            ? ArrowRight01Icon
            : ArrowLeft01Icon
        }
      />
      <h1 className="min-w-0 text-2xl font-semibold break-words">{title}</h1>
    </div>
  )
}

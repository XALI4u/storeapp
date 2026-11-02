"use client"
import { useTranslations } from "@workspace/i18n"
import { HugeiconsIcon } from "@hugeicons/react"
import { Search01Icon } from "@hugeicons/core-free-icons"
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInput,
  useSidebar,
} from "@workspace/ui/components/sidebar"
import { Button } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { SidebarToggle } from "./sidebar-toggle"

export function AppSidebarHeader({
  query,
  onQueryChange,
  onNavigate,
}: {
  query: string
  onQueryChange: (value: string) => void
  onNavigate: () => void
}) {
  const t = useTranslations("AdminShell")
  const { state, toggleSidebar, isMobile } = useSidebar()
  return (
    <SidebarHeader>
      <div className="flex items-center gap-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0"
              aria-label={t("title")}
              tooltip={t("title")}
              render={<Link href={routes.dashboard} />}
              onClick={onNavigate}
            >
              <span
                className="bg-accent-gradient inline-block size-6 shrink-0 rounded-md"
                aria-hidden="true"
              />
              <span className="admin-brand-name font-semibold">
                {t("title")}
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarToggle location="sidebar" />
      </div>
      {state === "collapsed" && !isMobile ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("search")}
          onClick={toggleSidebar}
        >
          <HugeiconsIcon icon={Search01Icon} />
        </Button>
      ) : (
        <SidebarInput
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      )}
    </SidebarHeader>
  )
}

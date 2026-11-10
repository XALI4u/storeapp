"use client"
import { routes } from "@/config/routes"

import { useState } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import { HugeiconsIcon } from "@hugeicons/react"
import { DashboardSquare01Icon } from "@hugeicons/core-free-icons"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@workspace/ui/components/sidebar"
import { localeInfo } from "@/i18n/config"
import { Link, usePathname } from "@/i18n/navigation"
import { AdminDrawer } from "@/components/admin-drawer"
import { AppSidebarHeader } from "./sidebar-header"
import { dashboardMetrics } from "@/features/dashboard/metrics"

export function AppSidebar() {
  const pathname = usePathname()
  const t = useTranslations("AdminShell")
  const metrics = useTranslations("Dashboard.metrics")
  const direction = localeInfo[useLocale()].direction
  const { isMobile, openMobile, setOpenMobile } = useSidebar()
  const [query, setQuery] = useState("")
  const visible = dashboardMetrics.filter((item) =>
    metrics(`${item.key}.title`)
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase())
  )
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false)
  }

  const navigation = (
    <>
      <AppSidebarHeader
        query={query}
        onQueryChange={setQuery}
        onNavigate={closeMobile}
      />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {(
                [
                  "products",
                  "settings",
                  "markets",
                  "pricing",
                  "orders",
                  "categories",
                  "users",
                  "apiKeys",
                  "account",
                  "media",
                ] as const
              ).map((key) => (
                <SidebarMenuItem key={key}>
                  <SidebarMenuButton
                    isActive={pathname.startsWith(routes[key])}
                    tooltip={t(key)}
                    render={<Link href={routes[key]} />}
                    onClick={closeMobile}
                  >
                    <span className="admin-sidebar-label">{t(key)}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={pathname === routes.dashboard}
                  tooltip={t("overview")}
                  render={<Link href={routes.dashboard} />}
                  onClick={closeMobile}
                >
                  <HugeiconsIcon icon={DashboardSquare01Icon} />
                  <span className="admin-sidebar-label">{t("overview")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={pathname === routes.themes}
                  tooltip={t("themes")}
                  render={<Link href={routes.themes} />}
                  onClick={closeMobile}
                >
                  <span className="admin-sidebar-label">{t("themes")}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>{t("metrics")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {visible.map((item) => (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    tooltip={metrics(`${item.key}.title`)}
                    render={<Link href={`${routes.dashboard}#${item.key}`} />}
                    onClick={closeMobile}
                  >
                    <HugeiconsIcon icon={item.icon} />
                    <span className="admin-sidebar-label">
                      {metrics(`${item.key}.title`)}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            {visible.length === 0 && (
              <p
                className="px-2 py-3 text-xs text-muted-foreground"
                role="status"
              >
                {t("noResults")}
              </p>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <p className="admin-sidebar-label px-2 py-2 text-xs text-muted-foreground">
          {t("workspace")}
        </p>
      </SidebarFooter>
    </>
  )
  if (isMobile) {
    return (
      <AdminDrawer
        open={openMobile}
        onOpenChange={setOpenMobile}
        side="start"
        title={t("title")}
        closeLabel={t("closeNavigation")}
      >
        {navigation}
      </AdminDrawer>
    )
  }
  return (
    <Sidebar
      variant="inset"
      collapsible="icon"
      side={direction === "rtl" ? "right" : "left"}
      dir={direction}
    >
      {navigation}
    </Sidebar>
  )
}

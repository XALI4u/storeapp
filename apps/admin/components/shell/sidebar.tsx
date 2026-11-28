"use client"
import { routes } from "@/config/routes"

import { useState } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import { HugeiconsIcon } from "@hugeicons/react"
import { sidebarGroups } from "./sidebar-groups"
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
  const term = query.trim().toLocaleLowerCase()
  const matches = (label: string) => label.toLocaleLowerCase().includes(term)
  const groups = sidebarGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => matches(t(`groups.${group.label}`)) || matches(t(item.label))
      ),
    }))
    .filter((group) => group.items.length)
  const visible = dashboardMetrics.filter(
    (item) => matches(t("metrics")) || matches(metrics(`${item.key}.title`))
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
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{t(`groups.${group.label}`)}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map(({ href, label, icon }) => {
                  const active =
                    pathname === href ||
                    (href !== routes.dashboard &&
                      pathname.startsWith(href + "/"))
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton
                        isActive={active}
                        aria-current={active ? "page" : undefined}
                        aria-label={t(label)}
                        tooltip={t(label)}
                        render={<Link href={href} />}
                        onClick={closeMobile}
                      >
                        <HugeiconsIcon icon={icon} aria-hidden="true" />
                        <span className="admin-sidebar-label">{t(label)}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        {visible.length > 0 && (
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
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {!groups.length && !visible.length && (
          <p className="px-2 py-3 text-xs text-muted-foreground" role="status">
            {t("noResults")}
          </p>
        )}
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

"use client"

import type { ComponentProps, ReactNode } from "react"
import { useLocale } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { ScrollArea } from "@workspace/ui/components/scroll-area"
import { localeInfo } from "@/i18n/config"

export function AdminDrawer({
  children,
  trigger,
  footer,
  title,
  description,
  closeLabel,
  busy,
  finalFocus,
  side = "end",
  ...props
}: Pick<ComponentProps<typeof Drawer>, "open" | "onOpenChange"> & {
  children: ReactNode
  trigger?: ReactNode
  footer?: ReactNode
  title: string
  description?: string
  closeLabel: string
  busy?: boolean
  finalFocus?: ComponentProps<typeof DrawerContent>["finalFocus"]
  side?: "start" | "end"
}) {
  const { direction } = localeInfo[useLocale()]
  const left = (side === "start") === (direction === "ltr")
  return (
    <Drawer
      {...props}
      swipeDirection={left ? "left" : "right"}
      disablePointerDismissal
    >
      {trigger}
      <DrawerContent
        dir={direction}
        finalFocus={finalFocus}
        className={left ? "!right-auto !left-0" : "!right-0 !left-auto"}
      >
        <DrawerHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <DrawerTitle>{title}</DrawerTitle>
              {description && (
                <DrawerDescription>{description}</DrawerDescription>
              )}
            </div>
            <DrawerClose
              render={
                <Button type="button" variant="outline" disabled={busy} />
              }
            >
              {closeLabel}
            </DrawerClose>
          </div>
        </DrawerHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="p-4">{children}</div>
        </ScrollArea>
        {footer && <DrawerFooter>{footer}</DrawerFooter>}
      </DrawerContent>
    </Drawer>
  )
}

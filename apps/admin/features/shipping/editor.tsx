"use client"

import { useState, type ReactNode } from "react"
import { Button } from "@workspace/ui/components/button"
import { AdminDrawer } from "@/components/admin-drawer"

export function ShippingEditor({
  title,
  edit,
  close,
  children,
}: {
  title: string
  edit: string
  close: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <AdminDrawer
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="outline" onClick={() => setOpen(true)}>
          {edit}
        </Button>
      }
      title={title}
      closeLabel={close}
    >
      {children}
    </AdminDrawer>
  )
}

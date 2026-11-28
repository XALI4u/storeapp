"use client"

import type { ReactElement, ReactNode } from "react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"

export function ToolbarTooltip({
  label,
  trigger,
}: {
  label: ReactNode
  trigger: ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

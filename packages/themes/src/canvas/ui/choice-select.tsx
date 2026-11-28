"use client"

import { Select } from "@base-ui/react/select"
import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRef, type RefObject } from "react"

type Choice<Value extends string> = {
  value: Value
  label: string
  lang?: string
}

export function ChoiceSelect<Value extends string>({
  value,
  options,
  label,
  placeholder,
  disabled,
  compact,
  container,
  onChange,
}: {
  value: Value | null
  options: readonly Choice<Value>[]
  label?: string
  placeholder?: string
  disabled?: boolean
  compact?: boolean
  container?: RefObject<HTMLElement | null>
  onChange: (value: Value) => void
}) {
  const portal = useRef<HTMLDivElement>(null)

  return (
    <div ref={portal} className={compact ? "max-w-full min-w-0" : "min-w-0"}>
      <Select.Root<Value>
        value={value}
        items={options}
        modal={false}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onChange(next)
        }}
      >
        <Select.Trigger
          aria-label={label}
          className={`group flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 data-placeholder:text-muted-foreground ${compact ? "max-w-full" : "w-full"}`}
        >
          <Select.Value
            placeholder={placeholder}
            className="min-w-0 truncate text-start"
          />
          <Select.Icon className="shrink-0 text-muted-foreground transition-transform motion-safe:group-aria-expanded:rotate-180">
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              size={16}
              aria-hidden="true"
            />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal container={container ?? portal}>
          <Select.Positioner
            align="start"
            alignItemWithTrigger={false}
            sideOffset={6}
            positionMethod="fixed"
            className="z-50"
          >
            <Select.Popup className="max-h-(--available-height) w-max max-w-(--available-width) min-w-(--anchor-width) overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
              <Select.List>
                {options.map((option) => (
                  <Select.Item
                    key={option.value}
                    value={option.value}
                    lang={option.lang}
                    className="grid min-h-10 cursor-default grid-cols-[minmax(0,1fr)_1rem] items-center gap-3 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-muted data-[selected]:font-semibold"
                  >
                    <Select.ItemText className="wrap-anywhere">
                      {option.label}
                    </Select.ItemText>
                    <Select.ItemIndicator className="col-start-2 text-primary">
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        size={16}
                        aria-hidden="true"
                      />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  )
}

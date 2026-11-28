"use client"

import { useId } from "react"

import { Field, FieldLabel } from "@workspace/ui/components/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"

export type LocaleOption = {
  value: string
  label: string
}

export type LocaleSelectProps = {
  value: string
  options: readonly LocaleOption[]
  label: string
  hideLabel?: boolean
  disabled: boolean
  onValueChange: (value: string) => void
}

export function LocaleSelect({
  value,
  options,
  label,
  hideLabel = false,
  disabled,
  onValueChange,
}: LocaleSelectProps) {
  const id = useId()

  return (
    <Field data-disabled={disabled}>
      {!hideLabel && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Select
        items={options}
        value={value}
        disabled={disabled}
        onValueChange={(nextValue) => {
          if (nextValue !== null && nextValue !== value) {
            onValueChange(nextValue)
          }
        }}
      >
        <SelectTrigger id={id} aria-label={hideLabel ? label : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                <span lang={option.value}>{option.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

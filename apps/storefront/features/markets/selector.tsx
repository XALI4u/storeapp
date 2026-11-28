"use client"

import { HugeiconsIcon } from "@hugeicons/react"
import { Globe02Icon } from "@hugeicons/core-free-icons"
import { useId } from "react"
import { useMarketSelection } from "@workspace/theme-contract/markets"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { ToolbarTooltip } from "@workspace/ui/compositions/toolbar-tooltip"
import type {
  MarketSelection,
  MarketSelectionActions,
} from "@workspace/theme-contract/definition"

type Option = { value: string; label: string }

function MarketField({
  label,
  value,
  placeholder,
  items,
  disabled,
  onChange,
}: {
  label: string
  value: string | null
  placeholder?: string
  items: Option[]
  disabled: boolean
  onChange: (value: string) => void
}) {
  const id = useId()

  return (
    <Field data-disabled={disabled}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        items={items}
        disabled={disabled}
        onValueChange={(nextValue) => {
          if (nextValue !== null) onChange(nextValue)
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false}>
          <SelectGroup>
            {items.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

export function MarketSelector({
  data,
  actions,
  labels,
  locale,
  queryKeys,
  baseCurrency,
}: {
  data: MarketSelection
  actions: MarketSelectionActions
  labels: Record<
    | "choose"
    | "country"
    | "currency"
    | "save"
    | "pending"
    | "error"
    | "more"
    | "empty"
    | "cancel"
    | "selectCountry",
    string
  >
  locale: string
  queryKeys: readonly string[]
  baseCurrency: string | null
}) {
  const {
    choices,
    country,
    currency,
    selectedMarket: market,
    currencies: currencyChoices,
    pending,
    saving,
    failed,
    canSave,
    hasMore,
    chooseCountry,
    chooseCurrency,
    save,
    browseMore,
    reset,
  } = useMarketSelection({ ...data, baseCurrency, queryKeys }, actions)
  const countries = new Intl.DisplayNames(locale, { type: "region" })
  const currencies = new Intl.DisplayNames(locale, { type: "currency" })

  return (
    <Dialog
      onOpenChange={(open, event) => {
        if (pending) {
          event.cancel()
          return
        }
        if (open) reset()
      }}
    >
      <ToolbarTooltip
        label={labels.choose}
        trigger={
          <DialogTrigger
            render={<Button type="button" variant="ghost" size="icon-lg" />}
            aria-label={labels.choose}
          >
            <HugeiconsIcon icon={Globe02Icon} aria-hidden="true" />
          </DialogTrigger>
        }
      />
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{labels.choose}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          aria-busy={pending}
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {choices.length > 0 ? (
            <div className="grid gap-4">
              <MarketField
                label={labels.country}
                placeholder={labels.selectCountry}
                value={country || null}
                items={choices.map((choice) => ({
                  value: choice.country,
                  label: countries.of(choice.country) ?? choice.country,
                }))}
                disabled={pending}
                onChange={chooseCountry}
              />
              {market && (
                <MarketField
                  label={labels.currency}
                  value={currency || null}
                  items={currencyChoices.map((code) => ({
                    value: code,
                    label: `${currencies.of(code) ?? code} (${code})`,
                  }))}
                  disabled={pending}
                  onChange={chooseCurrency}
                />
              )}
            </div>
          ) : (
            <p>{labels.empty}</p>
          )}
          {hasMore && (
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={browseMore}
              >
                {labels.more}
              </Button>
            </div>
          )}
          {failed && <p role="alert">{labels.error}</p>}
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="outline" disabled={pending} />
              }
            >
              {labels.cancel}
            </DialogClose>
            {choices.length > 0 && (
              <Button type="submit" disabled={pending || !canSave}>
                {saving ? labels.pending : labels.save}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

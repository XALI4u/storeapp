"use client"


import { useId, useRef } from "react"
import { usePageLocale } from "@workspace/theme-contract/navigation"
import { useMarketSelection } from "@workspace/theme-contract/markets"
import type { FragmentProps } from "@workspace/theme-contract/definition"
import { Button } from "./ui/button"
import { ChoiceSelect } from "./ui/choice-select"
import type { definition } from "./manifest"

export function Language({ label }: { label?: string }) {
  const { value, options, disabled, select } = usePageLocale()
  return (
    <ChoiceSelect
      label={label}
      value={value}
      options={options.map((option) => ({ ...option, lang: option.value }))}
      disabled={disabled}
      compact
      onChange={select}
    />
  )
}

export function Market({
  data,
  actions,
  locale,
  messages: m,
}: FragmentProps<"market-selector", typeof definition>) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const selection = useMarketSelection(data, actions)
  const names = new Intl.DisplayNames(locale, { type: "currency" })

  return (
    <>
      <Button
        variant="outline"
        aria-haspopup="dialog"
        className="max-w-full"
        onClick={() => {
          selection.reset()
          dialog.current?.showModal()
        }}
      >
        <span className="truncate">{data.market?.name ?? m.market}</span>
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-visible rounded-xl border border-border bg-popover text-popover-foreground shadow-xl backdrop:bg-black/45"
        onCancel={(event) => {
          if (selection.pending) event.preventDefault()
        }}
      >
        <form
          className="grid max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto p-5 sm:p-6"
          aria-busy={selection.pending}
          onSubmit={(event) => {
            event.preventDefault()
            void selection.save()
          }}
        >
          <h2 id={title} className="text-lg font-semibold">
            {m.market}
          </h2>
          {selection.choices.length > 0 ? (
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">{m.country}</span>
              <ChoiceSelect
                container={dialog}
                label={m.country}
                placeholder={m["choose-country"]}
                value={selection.country || null}
                options={selection.choices.map((market) => ({
                  value: market.country,
                  label: market.name,
                }))}
                disabled={selection.pending}
                onChange={selection.chooseCountry}
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {m["empty-markets"]}
            </p>
          )}
          {selection.selectedMarket && (
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">{m.currency}</span>
              <ChoiceSelect
                container={dialog}
                label={m.currency}
                placeholder={m.currency}
                value={selection.currency || null}
                options={selection.currencies.map((code) => ({
                  value: code,
                  label: `${names.of(code) ?? code} (${code})`,
                }))}
                disabled={selection.pending}
                onChange={selection.chooseCurrency}
              />
            </div>
          )}
          {selection.hasMore && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-self-start"
              disabled={selection.pending}
              onClick={selection.browseMore}
            >
              {m["more-markets"]}
            </Button>
          )}
          {selection.failed && (
            <p role="alert" className="text-sm text-destructive">
              {m.failed}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
            <Button
              variant="outline"
              disabled={selection.pending}
              onClick={() => dialog.current?.close()}
            >
              {m.close}
            </Button>
            <Button
              type="submit"
              disabled={selection.pending || !selection.canSave}
            >
              {selection.saving ? m.pending : m.apply}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  )
}

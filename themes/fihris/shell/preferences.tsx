"use client"

import { Button } from "../ui/button"
import { useRef } from "react"
import { useMarketSelection } from "@workspace/theme-contract/markets"
import { usePageLocale } from "@workspace/theme-contract/navigation"
import type { FragmentProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"

export function Language({ label }: { label?: string }) {
  const { value, options, disabled, select } = usePageLocale()
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => select(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} lang={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function Market({
  data,
  actions,
  locale,
  messages,
}: FragmentProps<"market-selector", typeof definition>) {
  const dialog = useRef<HTMLDialogElement>(null)
  const {
    choices,
    country,
    currency,
    selectedMarket: market,
    currencies,
    canSave,
    pending,
    saving,
    failed,
    hasMore,
    chooseCountry,
    chooseCurrency,
    save,
    browseMore,
    reset,
  } = useMarketSelection(data, actions)
  const names = new Intl.DisplayNames(locale, { type: "region" })

  return (
    <>
      <button
        type="button"
        onClick={() => {
          reset()
          dialog.current?.showModal()
        }}
      >
        {data.market ? names.of(data.market.country) : messages.market}
      </button>
      <dialog
        ref={dialog}
        className="fihris-dialog"
        aria-label={messages.market}
      >
        <form
          className="fihris-fields"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <h2>{messages.market}</h2>
          {choices.length > 0 ? (
            <>
              <label>
                {messages.country}
                <select
                  value={country}
                  required
                  disabled={pending}
                  onChange={(event) => chooseCountry(event.target.value)}
                >
                  <option value="">{messages["select-country"]}</option>
                  {choices.map((item) => (
                    <option key={item.id} value={item.country}>
                      {names.of(item.country)}
                    </option>
                  ))}
                </select>
              </label>
              {market && (
                <label>
                  {messages.currency}
                  <select
                    value={currency}
                    disabled={pending}
                    onChange={(event) => chooseCurrency(event.target.value)}
                  >
                    {currencies.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            <p>{messages["no-markets"]}</p>
          )}
          {hasMore && (
            <button type="button" disabled={pending} onClick={browseMore}>
              {messages.more}
            </button>
          )}
          {failed && <p role="alert">{messages.failure}</p>}
          <div className="fihris-actions">
            <Button
              type="submit"

              disabled={pending || !canSave}
            >
              {saving ? messages.busy : messages.apply}
            </Button>
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              {messages.close}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  )
}

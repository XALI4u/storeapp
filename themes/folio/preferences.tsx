"use client"

import { useId, useState } from "react"
import { useMarketSelection } from "@workspace/theme-contract/markets"
import { usePageLocale } from "@workspace/theme-contract/navigation"
import type { FragmentProps } from "@workspace/theme-contract/definition"
import type { definition } from "./manifest"

export function Language({ label }: { label?: string }) {
  const { value, options, disabled, select } = usePageLocale()
  return (
    <select
      className="folio-rail-select"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => select(e.target.value)}
    >
      {options.map((item) => (
        <option key={item.value} value={item.value} lang={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  )
}

export function Market({
  data,
  locale,
  actions,
  messages: m,
}: FragmentProps<"market-selector", typeof definition>) {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const {
    choices: markets,
    country,
    currency,
    selectedMarket: market,
    currencies,
    pending,
    saving,
    failed,
    hasMore,
    canSave,
    chooseCountry,
    chooseCurrency,
    save,
    browseMore,
  } = useMarketSelection(data, actions)
  const names = new Intl.DisplayNames(locale, { type: "region" })
  const currencyNames = new Intl.DisplayNames(locale, { type: "currency" })
  return (
    <div className="folio-market">
      <button
        type="button"
        className="folio-rail-select"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((visible) => !visible)}
      >
        {data.market ? names.of(data.market.country) : m.market}
      </button>
      {open && (
        <form
          className="folio-market-fields"
          id={panelId}
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {markets.length ? (
            <label>
              {m.country}
              <select
                value={country}
                disabled={pending}
                onChange={(event) => chooseCountry(event.target.value)}
              >
                <option value="">{m["choose-country"]}</option>
                {markets.map((entry) => (
                  <option key={entry.id} value={entry.country}>
                    {names.of(entry.country)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>{m["empty-markets"]}</p>
          )}
          {market && (
            <label>
              {m.currency}
              <select
                disabled={pending}
                value={currency}
                onChange={(event) => chooseCurrency(event.target.value)}
              >
                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {currencyNames.of(code)} ({code})
                  </option>
                ))}
              </select>
            </label>
          )}
          {hasMore && (
            <button type="button" disabled={pending} onClick={browseMore}>
              {m["more-markets"]}
            </button>
          )}
          {failed && <p role="alert">{m.failed}</p>}
          <button
            type="submit"
            className="folio-rail-select"
            disabled={!canSave || pending}
          >
            {saving ? m.pending : m.apply}
          </button>
        </form>
      )}
    </div>
  )
}

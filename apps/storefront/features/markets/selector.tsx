"use client"

import { useState, useTransition } from "react"
import type {
  MarketSelection,
  MarketSelectionActions,
} from "@workspace/theme-contract/definition"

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
    | "empty",
    string
  >
  locale: string
  queryKeys: readonly string[]
  baseCurrency: string | null
}) {
  const [choices, setChoices] = useState(() =>
    data.market && !data.choices.some((choice) => choice.id === data.market?.id)
      ? [data.market, ...data.choices]
      : data.choices
  )
  const [next, setNext] = useState(data.next)
  const [country, setCountry] = useState(data.market?.country ?? "")
  const [currency, setCurrency] = useState(data.currency ?? "")
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  const market = choices.find((choice) => choice.country === country)
  const currencyChoices = [
    ...new Set([
      ...(baseCurrency ? [baseCurrency] : []),
      ...(market?.displayCurrencies ?? []),
    ]),
  ]
  const countries = new Intl.DisplayNames(locale, { type: "region" })
  const currencies = new Intl.DisplayNames(locale, { type: "currency" })
  return (
    <details className="relative text-sm">
      <summary className="cursor-pointer rounded-md border px-3 py-2">
        {data.market
          ? data.currency
            ? `${countries.of(data.market.country)} · ${data.currency}`
            : countries.of(data.market.country)
          : labels.choose}
      </summary>
      <form
        className="absolute end-0 z-20 mt-2 grid w-64 gap-3 rounded-lg border bg-background p-4 shadow-lg"
        onSubmit={(event) => {
          event.preventDefault()
          start(async () => {
            setFailed(false)
            try {
              if (!(await actions.save(country, currency))) {
                setFailed(true)
                return
              }
              const url = new URL(window.location.href)
              for (const key of queryKeys) url.searchParams.delete(key)
              window.location.replace(url.href)
            } catch {
              setFailed(true)
            }
          })
        }}
      >
        {choices.length ? (
          <>
            <label className="grid gap-1">
              {labels.country}
              <select
                required
                disabled={pending}
                value={country}
                className="w-full rounded border bg-background p-2"
                onChange={(event) => {
                  setCountry(event.target.value)
                  setCurrency(
                    baseCurrency ??
                      choices.find(
                        (choice) => choice.country === event.target.value
                      )?.currency ??
                      ""
                  )
                }}
              >
                <option value="">{labels.choose}</option>
                {choices.map((choice) => (
                  <option key={choice.id} value={choice.country}>
                    {countries.of(choice.country)}
                  </option>
                ))}
              </select>
            </label>
            {market && (
              <label className="grid gap-1">
                {labels.currency}
                <select
                  disabled={pending}
                  value={currency}
                  className="w-full rounded border bg-background p-2"
                  onChange={(event) => setCurrency(event.target.value)}
                >
                  {currencyChoices.map((code) => (
                    <option key={code} value={code}>
                      {currencies.of(code)} ({code})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="submit"
              disabled={
                pending || !market || !currencyChoices.includes(currency)
              }
              className="rounded bg-primary p-2 text-primary-foreground disabled:opacity-50"
            >
              {pending ? labels.pending : labels.save}
            </button>
          </>
        ) : (
          <p>{labels.empty}</p>
        )}
        {next && (
          <button
            type="button"
            disabled={pending}
            className="underline"
            onClick={() =>
              start(async () => {
                try {
                  const page = await actions.browse(next)
                  if (!page) {
                    setFailed(true)
                    return
                  }
                  setChoices((previous) => [
                    ...previous,
                    ...page.items.filter(
                      (choice) =>
                        !previous.some((existing) => existing.id === choice.id)
                    ),
                  ])
                  setNext(page.next)
                  setFailed(false)
                } catch {
                  setFailed(true)
                }
              })
            }
          >
            {labels.more}
          </button>
        )}
        {failed && <p role="alert">{labels.error}</p>}
      </form>
    </details>
  )
}

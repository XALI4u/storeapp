"use client"

import { useRef, useState } from "react"
import type {
  MarketSelection,
  MarketSelectionActions,
} from "./definition/index.ts"
import {
  marketCurrencies,
  marketPreferenceLocation,
  mergeMarketChoices,
} from "./market-preference.ts"

type Operation = "saving" | "browsing"

export function useMarketSelection(
  data: MarketSelection,
  actions: MarketSelectionActions
) {
  const [page, setPage] = useState({ items: data.choices, next: data.next })
  const [country, setCountry] = useState(data.market?.country ?? "")
  const [currency, setCurrency] = useState(data.currency ?? "")
  const [failed, setFailed] = useState(false)
  const [operation, setOperation] = useState<Operation | null>(null)
  const active = useRef(false)
  const choices = data.market
    ? mergeMarketChoices([data.market], page.items)
    : page.items
  const selectedMarket = choices.find((market) => market.country === country)
  const currencies = marketCurrencies(selectedMarket, data.baseCurrency)
  const canSave = currencies.includes(currency)

  function chooseCountry(value: string) {
    setCountry(value)
    const market = choices.find((choice) => choice.country === value)
    setCurrency(marketCurrencies(market, data.baseCurrency)[0] ?? "")
    setFailed(false)
  }

  function chooseCurrency(value: string) {
    setCurrency(value)
    setFailed(false)
  }

  function reset() {
    setCountry(data.market?.country ?? "")
    setCurrency(data.currency ?? "")
    setFailed(false)
  }

  async function run(kind: Operation, work: () => Promise<boolean>) {
    if (active.current) return
    active.current = true
    setOperation(kind)
    setFailed(false)
    try {
      setFailed(!(await work()))
    } catch {
      setFailed(true)
    } finally {
      active.current = false
      setOperation(null)
    }
  }

  async function browseMore() {
    const cursor = page.next
    if (!cursor) return
    await run("browsing", async () => {
      const nextPage = await actions.browse(cursor)
      if (!nextPage) return false
      setPage({
        items: mergeMarketChoices(page.items, nextPage.items),
        next: nextPage.next,
      })
      return true
    })
  }

  async function save() {
    if (!canSave) return
    await run("saving", async () => {
      if (!(await actions.save(country, currency))) return false
      window.location.replace(
        marketPreferenceLocation(window.location.href, data.queryKeys ?? [])
      )
      return true
    })
  }

  return {
    choices,
    currencies,
    selectedMarket,
    country,
    currency,
    hasMore: page.next !== null,
    pending: operation !== null,
    saving: operation === "saving",
    canSave,
    failed,
    chooseCountry,
    chooseCurrency,
    save,
    browseMore,
    reset,
  }
}

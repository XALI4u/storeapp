"use client"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import { decimalMoney, formatMoney } from "@workspace/money"
import type { MarketView } from "@workspace/markets"
import type { PriceInput, PriceView } from "@workspace/pricing"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@workspace/ui/components/select"
import { TextField } from "@/components/forms/text-field"
import { browseMarkets, readMarket } from "@/features/markets/actions"
import {
  browsePrices,
  savePrice,
  retryPricePublication,
  type PriceResult,
} from "./actions"
type PriceRow = PriceView & {
  offerLabels: Readonly<Record<string, string>>
  marketLabels: Readonly<Record<string, string>>
}
export function PricingEditor({
  initial,
  offer,
  initialMarkets,
  canWrite,
  scoped = false,
}: {
  initial: { initialized: boolean; items: PriceRow[]; next: string | null }
  offer: { id: string; labels: Readonly<Record<string, string>> } | null
  initialMarkets: { items: MarketView[]; next: string | null } | null
  canWrite: boolean
  scoped?: boolean
}) {
  const t = useTranslations("Pricing"),
    locale = useLocale(),
    currencyNames = new Intl.DisplayNames(locale, { type: "currency" })
  const [page, setPage] = useState(initial),
    [marketPage, setMarketPage] = useState(initialMarkets),
    [current, setCurrent] = useState<PriceRow | null>(null),
    [market, setMarket] = useState<MarketView | null>(null)
  const [input, setInput] = useState<PriceInput>({
      offerId: offer?.id ?? "",
      marketId: "",
      currency: "",
      decimal: "",
      enabled: false,
    }),
    [result, setResult] = useState<PriceResult | null>(null),
    [pending, start] = useTransition()
  const selectMarket = async (id: string, currency?: string) => {
    const response = await readMarket(id)
    if (!response.ok || !response.data) {
      setResult({ status: "invalidMarket" })
      return
    }
    setMarket(response.data)
    const selected = response.data
    setInput((previous) => ({
      ...previous,
      marketId: id,
      currency: currency ?? selected.currency,
    }))
  }
  const load = (after: string | null = null) =>
    start(async () => {
      const next = await browsePrices(after, scoped ? offer?.id : null)
      if (next.ok) setPage(next.data)
      else setResult({ status: "failed" })
    })
  return (
    <div className="grid gap-6" aria-busy={pending}>
      {!page.initialized && <p role="status">{t("notInitialized")}</p>}
      {result && (
        <div role={result.status === "saved" ? "status" : "alert"}>
          <p>{t(result.status)}</p>
          {result.revalidationPending && (
            <>
              <p>{t("revalidationPending")}</p>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  start(async () => setResult(await retryPricePublication()))
                }
              >
                {t("retry")}
              </Button>
            </>
          )}
        </div>
      )}
      {(!scoped || page.items.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>{t("list")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              {page.items.length === 0 && <p>{t("empty")}</p>}
              {page.items.map((price) => (
                <div
                  key={price.id}
                  className="flex flex-wrap items-center gap-3"
                >
                  <span>
                    {price.offerLabels[locale] ?? t("untranslated")} ·{" "}
                    {price.marketLabels[locale] ?? t("untranslated")} ·{" "}
                    {formatMoney(price.money, locale)} ·{" "}
                    {t(price.enabled ? "enabled" : "disabled")}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        setCurrent(price)
                        setInput({
                          offerId: price.offerId,
                          marketId: price.marketId,
                          currency: price.money.currency,
                          decimal: decimalMoney(price.money),
                          enabled: price.enabled,
                        })
                        if (marketPage)
                          await selectMarket(
                            price.marketId,
                            price.money.currency
                          )
                      })
                    }
                  >
                    {t("edit")}
                  </Button>
                </div>
              ))}
              {page.next && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => load(page.next)}
                >
                  {t("next")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
      {!input.offerId && <p>{t("chooseOfferHelp")}</p>}
      {!marketPage && <p>{t("marketPermission")}</p>}
      {input.offerId && marketPage && (
        <Card>
          <CardHeader>
            <CardTitle>{t(current ? "edit" : "create")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-5"
              onSubmit={(event) => {
                event.preventDefault()
                start(async () => {
                  const response = await savePrice(
                    locale,
                    current?.id ?? null,
                    current?.revision ?? null,
                    input
                  )
                  setResult(response)
                  if (response.price) {
                    const next = await browsePrices(
                      null,
                      scoped ? offer?.id : null
                    )
                    if (next.ok) {
                      setPage(next.data)
                      const saved = next.data.items.find(
                        (row) => row.id === response.price!.id
                      )
                      if (saved) setCurrent(saved)
                    }
                  }
                })
              }}
            >
              {offer && (!scoped || current) && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    setCurrent(null)
                    setMarket(null)
                    setInput({
                      offerId: offer.id,
                      marketId: "",
                      currency: "",
                      decimal: "",
                      enabled: false,
                    })
                  }}
                >
                  {t("createForOffer", {
                    name: offer.labels[locale] ?? t("untranslated"),
                  })}
                </Button>
              )}
              <Label htmlFor="price-market">{t("market")}</Label>
              <Select
                value={input.marketId || null}
                disabled={pending || !canWrite || Boolean(current)}
                onValueChange={(id) => {
                  if (id) start(() => selectMarket(id))
                }}
              >
                <SelectTrigger id="price-market">
                  <SelectValue>
                    {market
                      ? (market.labels[locale] ?? t("untranslated"))
                      : t("chooseMarket")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {marketPage.items.map((value) => (
                    <SelectItem key={value.id} value={value.id}>
                      {value.labels[locale] ?? t("untranslated")} (
                      {value.country})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {marketPage.next && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || Boolean(current)}
                  onClick={() =>
                    start(async () => {
                      const next = await browseMarkets(marketPage.next)
                      if (next.ok) setMarketPage(next.data)
                      else setResult({ status: "failed" })
                    })
                  }
                >
                  {t("nextMarkets")}
                </Button>
              )}
              {market && (
                <>
                  <Label htmlFor="price-currency">{t("currency")}</Label>
                  <Select
                    value={input.currency || null}
                    disabled={pending || !canWrite || Boolean(current)}
                    onValueChange={(currency) => {
                      if (currency)
                        setInput((previous) => ({ ...previous, currency }))
                    }}
                  >
                    <SelectTrigger id="price-currency">
                      <SelectValue>
                        {input.currency
                          ? `${currencyNames.of(input.currency)} (${input.currency})`
                          : t("chooseCurrency")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {market.displayCurrencies.map((currency) => (
                        <SelectItem key={currency} value={currency}>
                          {currencyNames.of(currency)} ({currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p>{t(market.taxPolicy)}</p>
                </>
              )}
              <TextField
                id="price-amount"
                label={t("amount")}
                description={t("amountHelp")}
                value={input.decimal}
                inputMode="decimal"
                disabled={pending || !canWrite}
                onChange={(event) =>
                  setInput((previous) => ({
                    ...previous,
                    decimal: event.target.value,
                  }))
                }
              />
              <div className="flex items-center gap-3">
                <Checkbox
                  id="price-enabled"
                  checked={input.enabled}
                  nativeButton
                  render={<button type="button" />}
                  disabled={pending || !canWrite}
                  onCheckedChange={(enabled) =>
                    setInput((previous) => ({
                      ...previous,
                      enabled: enabled === true,
                    }))
                  }
                />
                <Label htmlFor="price-enabled">{t("enablePrice")}</Label>
              </div>
              <Button
                type="submit"
                disabled={pending || !canWrite || !page.initialized}
              >
                {t("save")}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

"use client"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  REGION_CODES,
  TAX_POLICIES,
  MARKET_LIMITS,
  type MarketView,
  type MarketInput,
  type TaxPolicy,
} from "@workspace/markets"
import { CURRENCY_DIGITS } from "@workspace/money"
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
import {
  browseMarkets,
  saveMarket,
  retryMarketPublication,
  type MarketResult,
} from "./actions"
type Form = Omit<MarketInput, "taxPolicy"> & { taxPolicy: TaxPolicy | "" }
const empty = (): Form => ({
  country: "",
  currency: "",
  displayCurrencies: [],
  taxPolicy: "",
  enabled: false,
  labels: {},
})
export function MarketEditor({
  initial,
  canWrite,
  contentLocales,
}: {
  initial: { initialized: boolean; items: MarketView[]; next: string | null }
  canWrite: boolean
  contentLocales: readonly { value: string; label: string }[]
}) {
  const t = useTranslations("Markets"),
    locale = useLocale(),
    regions = new Intl.DisplayNames(locale, { type: "region" }),
    currencies = new Intl.DisplayNames(locale, { type: "currency" })
  const [page, setPage] = useState(initial),
    [current, setCurrent] = useState<MarketView | null>(null),
    [input, setInput] = useState<Form>(empty),
    [displayCurrency, setDisplayCurrency] = useState("")
  const [result, setResult] = useState<MarketResult | null>(null),
    [pending, start] = useTransition()
  const load = (after: string | null = null) =>
    start(async () => {
      const next = await browseMarkets(after)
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
                  start(async () => setResult(await retryMarketPublication()))
                }
              >
                {t("retry")}
              </Button>
            </>
          )}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t("list")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3">
            {page.items.length === 0 && <p>{t("empty")}</p>}
            {page.items.map((market) => (
              <div
                key={market.id}
                className="flex flex-wrap items-center gap-3"
              >
                <span>
                  {market.labels[locale] ?? t("untranslated")} ·{" "}
                  {regions.of(market.country)} · {market.currency} ·{" "}
                  {t(market.enabled ? "enabled" : "disabled")}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    setCurrent(market)
                    setInput(market)
                  }}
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
                const response = await saveMarket(
                  locale,
                  current?.id ?? null,
                  current?.revision ?? null,
                  {
                    country: input.country,
                    currency: input.currency,
                    displayCurrencies: input.displayCurrencies,
                    taxPolicy: input.taxPolicy,
                    enabled: input.enabled,
                    labels: Object.fromEntries(
                      Object.entries(input.labels).filter(([, name]) =>
                        name.trim()
                      )
                    ),
                  }
                )
                setResult(response)
                if (response.market) {
                  setCurrent(response.market)
                  setInput(response.market)
                  const next = await browseMarkets()
                  if (next.ok) setPage(next.data)
                }
              })
            }}
          >
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setCurrent(null)
                setInput(empty())
              }}
            >
              {t("create")}
            </Button>
            {contentLocales.map((language) => (
              <TextField
                key={language.value}
                id={`market-name-${language.value}`}
                label={t("name", { language: language.label })}
                value={input.labels[language.value] ?? ""}
                maxLength={MARKET_LIMITS.name}
                disabled={pending || !canWrite}
                onChange={(event) =>
                  setInput((previous) => ({
                    ...previous,
                    labels: {
                      ...previous.labels,
                      [language.value]: event.target.value,
                    },
                  }))
                }
              />
            ))}
            <Label htmlFor="market-country">{t("country")}</Label>
            <Select
              value={input.country || null}
              disabled={pending || !canWrite}
              onValueChange={(country) => {
                if (country) setInput((previous) => ({ ...previous, country }))
              }}
            >
              <SelectTrigger id="market-country">
                <SelectValue>
                  {input.country
                    ? regions.of(input.country)
                    : t("chooseCountry")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {REGION_CODES.map((country) => (
                  <SelectItem key={country} value={country}>
                    {regions.of(country)} ({country})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label htmlFor="market-currency">{t("currency")}</Label>
            <Select
              value={input.currency || null}
              disabled={pending || !canWrite}
              onValueChange={(currency) => {
                if (currency)
                  setInput((previous) => ({
                    ...previous,
                    currency,
                    displayCurrencies: [
                      ...new Set([...previous.displayCurrencies, currency]),
                    ],
                  }))
              }}
            >
              <SelectTrigger id="market-currency">
                <SelectValue>
                  {input.currency
                    ? `${currencies.of(input.currency)} (${input.currency})`
                    : t("chooseCurrency")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.keys(CURRENCY_DIGITS).map((currency) => (
                  <SelectItem key={currency} value={currency}>
                    {currencies.of(currency)} ({currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label htmlFor="market-tax">{t("taxPolicy")}</Label>
            <Select
              value={input.taxPolicy || null}
              disabled={pending || !canWrite}
              onValueChange={(taxPolicy) => {
                if (taxPolicy && TAX_POLICIES.includes(taxPolicy as TaxPolicy))
                  setInput((previous) => ({
                    ...previous,
                    taxPolicy: taxPolicy as TaxPolicy,
                  }))
              }}
            >
              <SelectTrigger id="market-tax">
                <SelectValue>
                  {input.taxPolicy ? t(input.taxPolicy) : t("chooseTax")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TAX_POLICIES.map((policy) => (
                  <SelectItem key={policy} value={policy}>
                    {t(policy)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{t("taxHelp")}</p>
            <Label htmlFor="display-currency">{t("displayCurrencies")}</Label>
            <Select
              value={displayCurrency || null}
              disabled={pending || !canWrite}
              onValueChange={(value) => {
                if (value) setDisplayCurrency(value)
              }}
            >
              <SelectTrigger id="display-currency">
                <SelectValue>
                  {displayCurrency
                    ? `${currencies.of(displayCurrency)} (${displayCurrency})`
                    : t("chooseCurrency")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.keys(CURRENCY_DIGITS).map((currency) => (
                  <SelectItem key={currency} value={currency}>
                    {currencies.of(currency)} ({currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              disabled={pending || !canWrite || !displayCurrency}
              onClick={() =>
                setInput((previous) => ({
                  ...previous,
                  displayCurrencies: [
                    ...new Set([
                      ...previous.displayCurrencies,
                      displayCurrency,
                    ]),
                  ],
                }))
              }
            >
              {t("addCurrency")}
            </Button>
            {input.displayCurrencies.map((currency) => (
              <div key={currency} className="flex items-center gap-3">
                <span>
                  {currencies.of(currency)} ({currency})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || !canWrite || currency === input.currency}
                  onClick={() =>
                    setInput((previous) => ({
                      ...previous,
                      displayCurrencies: previous.displayCurrencies.filter(
                        (value) => value !== currency
                      ),
                    }))
                  }
                >
                  {t("removeCurrency")}
                </Button>
              </div>
            ))}
            <div className="flex items-center gap-3">
              <Checkbox
                id="market-enabled"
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
              <Label htmlFor="market-enabled">{t("enableMarket")}</Label>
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
    </div>
  )
}

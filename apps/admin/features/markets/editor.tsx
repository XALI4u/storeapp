"use client"
import { PencilEdit01Icon, Cancel01Icon } from "@hugeicons/core-free-icons"
import { IconButton } from "@/components/icon-action"
import {
  useId,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  REGION_CODES,
  TAX_POLICIES,
  MARKET_LIMITS,
  type MarketView,
  type MarketInput,
  type TaxPolicy,
} from "@workspace/commerce/markets"
import { CURRENCY_DIGITS } from "@workspace/commerce/money"
import { Button } from "@workspace/ui/components/button"
import { Switch } from "@workspace/ui/components/switch"
import { Badge } from "@workspace/ui/components/badge"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Empty, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"
import { AdminDrawer } from "@/components/admin-drawer"
import { Label } from "@workspace/ui/components/label"
import {
  Card,
  CardHeader,
  CardTitle,
  CardAction,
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
const empty = (currency = ""): Form => ({
  country: "",
  currency,
  displayCurrencies: currency ? [currency] : [],
  taxPolicy: "",
  enabled: false,
  labels: {},
})
export function MarketEditor({
  initial,
  canWrite,
  pricingCurrency,
  contentLocales,
}: {
  initial: { initialized: boolean; items: MarketView[]; next: string | null }
  canWrite: boolean
  pricingCurrency: string | null
  contentLocales: readonly { value: string; label: string }[]
}) {
  const t = useTranslations("Markets"),
    locale = useLocale(),
    regions = new Intl.DisplayNames(locale, { type: "region" })
  const formId = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [formError, setFormError] = useState<MarketResult["status"] | null>(
    null
  )
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [page, setPage] = useState(initial),
    [current, setCurrent] = useState<MarketView | null>(null),
    [input, setInput] = useState<Form>(() => empty(pricingCurrency ?? ""))
  const [result, setResult] = useState<MarketResult | null>(null),
    [pending, start] = useTransition()
  const load = (after: string | null = null) =>
    start(async () => {
      const next = await browseMarkets(after)
      if (next.ok) {
        setPage(next.data)
        setRefreshFailed(false)
      } else setResult({ status: "failed" })
    })
  return (
    <div className="grid gap-6" aria-busy={pending}>
      {refreshFailed && (
        <Alert variant="destructive">
          <AlertDescription>{t("refreshFailed")}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => load()}
          >
            {t("retry")}
          </Button>
        </Alert>
      )}
      {!page.initialized && (
        <Alert role="status">
          <AlertDescription>{t("notInitialized")}</AlertDescription>
        </Alert>
      )}
      {result && (
        <Alert
          variant={result.status === "saved" ? "default" : "destructive"}
          role={result.status === "saved" ? "status" : "alert"}
        >
          <AlertDescription>{t(result.status)}</AlertDescription>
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
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t("list")}</CardTitle>
          {canWrite && page.initialized && (
            <CardAction>
              <Button
                type="button"
                disabled={pending}
                onClick={(event) => {
                  opener.current = event.currentTarget
                  setCurrent(null)
                  setInput(empty(pricingCurrency ?? ""))

                  setFormError(null)
                  setOpen(true)
                }}
              >
                {t("create")}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid gap-3">
            {page.items.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("empty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
            {page.items.map((market) => (
              <div
                key={market.id}
                className="flex items-center justify-between gap-3 border-b py-2"
              >
                <div className="min-w-0 break-words">
                  <p className="font-medium">
                    {market.labels[locale] ?? t("untranslated")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {regions.of(market.country)}
                    {!pricingCurrency && ` · ${market.currency}`}
                  </p>
                </div>
                <Badge variant="secondary">
                  {t(market.enabled ? "enabled" : "disabled")}
                </Badge>
                {canWrite && (
                  <IconButton
                    icon={PencilEdit01Icon}
                    label={t("edit")}
                    disabled={pending}
                    onClick={(event) => {
                      opener.current = event.currentTarget
                      setCurrent(market)
                      setInput(market)
                      setFormError(null)
                      setOpen(true)
                    }}
                  />
                )}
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
      <AdminDrawer
        open={open}
        onOpenChange={(value, details) => {
          if (pending) details.cancel()
          else setOpen(value)
        }}
        title={t(current ? "edit" : "create")}
        closeLabel={t("close")}
        finalFocus={opener}
        busy={pending}
        footer={
          <>
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{t(formError)}</AlertDescription>
              </Alert>
            )}
            <Button
              type="submit"
              form={formId}
              disabled={pending || !canWrite || !page.initialized}
            >
              {t(pending ? "saving" : "save")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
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
              if (!response.market) {
                setFormError(response.status)
                return
              }
              setResult(response)
              setOpen(false)
              const next = await browseMarkets()
              if (next.ok) setPage(next.data)
              setRefreshFailed(!next.ok)
            })
          }}
        >
          <MarketFields
            input={input}
            setInput={setInput}
            contentLocales={contentLocales}
            showLegacyCurrencies={!pricingCurrency}
            disabled={pending || !canWrite}
          />
        </form>
      </AdminDrawer>
    </div>
  )
}

function MarketFields({
  input,
  setInput,
  contentLocales,
  showLegacyCurrencies,
  disabled,
}: {
  input: Form
  setInput: Dispatch<SetStateAction<Form>>
  contentLocales: readonly { value: string; label: string }[]
  disabled: boolean
  showLegacyCurrencies: boolean
}) {
  const t = useTranslations("Markets")
  const locale = useLocale()
  const regions = new Intl.DisplayNames(locale, { type: "region" })
  const currencies = new Intl.DisplayNames(locale, { type: "currency" })
  const [displayCurrency, setDisplayCurrency] = useState("")
  return (
    <>
      {contentLocales.map((language) => (
        <TextField
          key={language.value}
          id={`market-name-${language.value}`}
          label={t("name", { language: language.label })}
          value={input.labels[language.value] ?? ""}
          maxLength={MARKET_LIMITS.name}
          disabled={disabled}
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
      <div className="grid gap-2">
        <Label htmlFor="market-country">{t("country")}</Label>
        <Select
          value={input.country || null}
          disabled={disabled}
          onValueChange={(country) => {
            if (country) setInput((previous) => ({ ...previous, country }))
          }}
        >
          <SelectTrigger id="market-country">
            <SelectValue>
              {input.country ? regions.of(input.country) : t("chooseCountry")}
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
      </div>
      {showLegacyCurrencies && (
        <div className="grid gap-2">
          <Label htmlFor="market-currency">{t("currency")}</Label>
          <Select
            value={input.currency || null}
            disabled={disabled}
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
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="market-tax">{t("taxPolicy")}</Label>
        <Select
          value={input.taxPolicy || null}
          disabled={disabled}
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
      </div>
      <p className="text-sm text-muted-foreground">{t("taxHelp")}</p>
      <div className="grid gap-2">
        <Label htmlFor="display-currency">{t("displayCurrencies")}</Label>
        <Select
          value={displayCurrency || null}
          disabled={disabled}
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
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !displayCurrency}
        onClick={() =>
          setInput((previous) => ({
            ...previous,
            displayCurrencies: [
              ...new Set([...previous.displayCurrencies, displayCurrency]),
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
          <IconButton
            icon={Cancel01Icon}
            label={t("removeCurrency")}
            disabled={disabled || currency === input.currency}
            onClick={() =>
              setInput((previous) => ({
                ...previous,
                displayCurrencies: previous.displayCurrencies.filter(
                  (value) => value !== currency
                ),
              }))
            }
          />
        </div>
      ))}

      <div className="flex items-center gap-3">
        <Switch
          id="market-enabled"
          checked={input.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) =>
            setInput((previous) => ({
              ...previous,
              enabled: enabled === true,
            }))
          }
        />
        <Label htmlFor="market-enabled">{t("enableMarket")}</Label>
      </div>
    </>
  )
}

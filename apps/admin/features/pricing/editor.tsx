"use client"
import { PencilEdit01Icon } from "@hugeicons/core-free-icons"
import { routes } from "@/config/routes"
import { Link } from "@/i18n/navigation"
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
import { decimalMoney, formatMoney } from "@workspace/commerce/money"
import type { MarketView } from "@workspace/commerce/markets"
import {
  DEFAULT_PRICE_MARKET,
  type PriceInput,
  type PriceView,
} from "@workspace/commerce/pricing"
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
  initial: {
    initialized: boolean
    pricingCurrency: string | null
    items: PriceRow[]
    next: string | null
  }
  offer: { id: string; labels: Readonly<Record<string, string>> } | null
  initialMarkets: { items: MarketView[]; next: string | null } | null
  canWrite: boolean
  scoped?: boolean
}) {
  const t = useTranslations("Pricing"),
    locale = useLocale()
  const formId = useId()
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [formError, setFormError] = useState<PriceResult["status"] | null>(null)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [page, setPage] = useState(initial),
    [marketPage, setMarketPage] = useState(
      initialMarkets ??
        (initial.pricingCurrency ? { items: [], next: null } : null)
    ),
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
  const pricingCurrency = page.pricingCurrency
  const selectMarket = async (id: string, currency?: string) => {
    if (id === DEFAULT_PRICE_MARKET && pricingCurrency) {
      setMarket(null)
      setInput((previous) => ({
        ...previous,
        marketId: id,
        currency: pricingCurrency,
      }))
      return
    }
    const response = await readMarket(id)
    if (!response.ok || !response.data) {
      setFormError("invalidMarket")
      return
    }
    setMarket(response.data)
    const selected = response.data
    setInput((previous) => ({
      ...previous,
      marketId: id,
      currency: pricingCurrency ?? currency ?? selected.currency,
    }))
  }
  const load = (after: string | null = null) =>
    start(async () => {
      const next = await browsePrices(after, scoped ? offer?.id : null)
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
      {page.initialized && !pricingCurrency && (
        <Alert role="status">
          <AlertDescription>
            {t("settingsRequired")}{" "}
            <Link href={routes.settings}>{t("openSettings")}</Link>
          </AlertDescription>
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
                  start(async () => setResult(await retryPricePublication()))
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
          {offer &&
            canWrite &&
            marketPage &&
            page.initialized &&
            pricingCurrency && (
              <CardAction>
                <Button
                  type="button"
                  disabled={pending}
                  onClick={(event) => {
                    opener.current = event.currentTarget
                    setCurrent(null)
                    setMarket(null)
                    setInput({
                      offerId: offer.id,
                      marketId: pricingCurrency ? DEFAULT_PRICE_MARKET : "",
                      currency: pricingCurrency ?? "",
                      decimal: "",
                      enabled: false,
                    })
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
          <div className="grid gap-4">
            {page.items.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("empty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
            {page.items.map((price) => (
              <div
                key={price.id}
                className="flex items-center justify-between gap-3 border-b py-2"
              >
                <div className="min-w-0 break-words">
                  <p className="font-medium">
                    {price.offerLabels[locale] ?? t("untranslated")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {price.marketId === DEFAULT_PRICE_MARKET
                      ? t("defaultPrice")
                      : (price.marketLabels[locale] ?? t("untranslated"))}{" "}
                    · {formatMoney(price.money, locale)}
                  </p>
                </div>
                <Badge variant="secondary">
                  {t(price.enabled ? "enabled" : "disabled")}
                </Badge>
                {canWrite &&
                  marketPage &&
                  (!pricingCurrency ||
                    price.money.currency === pricingCurrency) && (
                    <IconButton
                      icon={PencilEdit01Icon}
                      label={t("edit")}
                      disabled={pending}
                      onClick={(event) => {
                        opener.current = event.currentTarget
                        setFormError(null)
                        setMarket(null)
                        setCurrent(price)
                        setInput({
                          offerId: price.offerId,
                          marketId: price.marketId,
                          currency: price.money.currency,
                          decimal: decimalMoney(price.money),
                          enabled: price.enabled,
                        })
                        setOpen(true)
                        start(() =>
                          selectMarket(price.marketId, price.money.currency)
                        )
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
      {!offer && (
        <Alert>
          <AlertDescription>{t("chooseOfferHelp")}</AlertDescription>
        </Alert>
      )}
      {!marketPage && (
        <Alert>
          <AlertDescription>{t("marketPermission")}</AlertDescription>
        </Alert>
      )}
      {input.offerId && marketPage && (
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
                disabled={
                  pending ||
                  !canWrite ||
                  !page.initialized ||
                  (!market && input.marketId !== DEFAULT_PRICE_MARKET)
                }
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
                const response = await savePrice(
                  locale,
                  current?.id ?? null,
                  current?.revision ?? null,
                  input
                )
                if (!response.price) {
                  setFormError(response.status)
                  return
                }
                setResult(response)
                setOpen(false)
                const next = await browsePrices(null, scoped ? offer?.id : null)
                setRefreshFailed(!next.ok)
                if (next.ok) setPage(next.data)
              })
            }}
          >
            <PriceFields
              input={input}
              setInput={setInput}
              market={market}
              pricingCurrency={pricingCurrency}
              marketPage={marketPage}
              disabled={pending || !canWrite}
              locked={Boolean(current)}
              onSelectMarket={(id) => {
                setFormError(null)
                start(() => selectMarket(id))
              }}
              onMoreMarkets={() => {
                const after = marketPage.next
                if (!after) return
                start(async () => {
                  const next = await browseMarkets(after)
                  if (next.ok) setMarketPage(next.data)
                  else setFormError("failed")
                })
              }}
            />
          </form>
        </AdminDrawer>
      )}
    </div>
  )
}

function PriceFields({
  input,
  setInput,
  market,
  marketPage,
  pricingCurrency,
  disabled,
  locked,
  onSelectMarket,
  onMoreMarkets,
}: {
  input: PriceInput
  setInput: Dispatch<SetStateAction<PriceInput>>
  market: MarketView | null
  marketPage: { items: MarketView[]; next: string | null }
  pricingCurrency: string | null
  disabled: boolean
  locked: boolean
  onSelectMarket: (id: string) => void
  onMoreMarkets: () => void
}) {
  const t = useTranslations("Pricing")
  const locale = useLocale()
  const currencyNames = new Intl.DisplayNames(locale, { type: "currency" })
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="price-market">{t("market")}</Label>
        <Select
          value={input.marketId || null}
          disabled={disabled || locked}
          onValueChange={(id) => {
            if (id) onSelectMarket(id)
          }}
        >
          <SelectTrigger id="price-market">
            <SelectValue>
              {input.marketId === DEFAULT_PRICE_MARKET
                ? t("defaultPrice")
                : market
                  ? (market.labels[locale] ?? t("untranslated"))
                  : t("chooseMarket")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {pricingCurrency && (
              <SelectItem value={DEFAULT_PRICE_MARKET}>
                {t("defaultPrice")}
              </SelectItem>
            )}
            {marketPage.items.map((value) => (
              <SelectItem key={value.id} value={value.id}>
                {value.labels[locale] ?? t("untranslated")} ({value.country})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {marketPage.next && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled || locked}
          onClick={onMoreMarkets}
        >
          {t("nextMarkets")}
        </Button>
      )}
      {pricingCurrency && (
        <p className="text-sm text-muted-foreground">
          {t("currency")}: {pricingCurrency}
        </p>
      )}
      {market && (
        <>
          {!pricingCurrency && (
            <div className="grid gap-2">
              <Label htmlFor="price-currency">{t("currency")}</Label>
              <Select
                value={input.currency || null}
                disabled={disabled || locked}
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
            </div>
          )}
          <p>{t(market.taxPolicy)}</p>
        </>
      )}
      <TextField
        id="price-amount"
        label={t("amount")}
        description={t("amountHelp")}
        value={input.decimal}
        inputMode="decimal"
        disabled={disabled}
        onChange={(event) =>
          setInput((previous) => ({
            ...previous,
            decimal: event.target.value,
          }))
        }
      />
      <div className="flex items-center gap-3">
        <Switch
          id="price-enabled"
          checked={input.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) =>
            setInput((previous) => ({
              ...previous,
              enabled: enabled === true,
            }))
          }
        />
        <Label htmlFor="price-enabled">{t("enablePrice")}</Label>
      </div>
    </>
  )
}

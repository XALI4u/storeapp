"use client"
import { Button } from "./ui/button"
import { useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { CartButton } from "./cart-button"
import type { PublicData } from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
export function ProductPurchase({
  data: initial,
  pageId,
  locale,
  params,
  messages,
}: {
  data: PublicData["item-commerce"]
  pageId: string
  locale: string
  params: Readonly<Record<string, string>>
  messages: Readonly<Record<string, string>>
}) {
  const router = useRouter()
  const token = useSyncExternalStore(
    subscribeSelection,
    () =>
      new URLSearchParams(window.location.search).get(
        initial.queries.variantQuery
      ),
    () => initial.picker.token
  )
  const data = resolveSelection(initial, token)
  function select(next: string | null) {
    const url = new URL(window.location.href)
    url.searchParams.delete(data.queries.variantsCursorQuery)
    url.searchParams.delete(data.queries.offersCursorQuery)
    if (next) url.searchParams.set(data.queries.variantQuery, next)
    else url.searchParams.delete(data.queries.variantQuery)
    if (!initial.optionOffers) {
      router.push(url.pathname + url.search + url.hash, { scroll: false })
      return
    }
    window.history.pushState(null, "", url)
    window.dispatchEvent(new Event(selectionEvent))
  }
  const contextQuery: readonly (readonly [string, string])[] =
    data.pricing?.selectedMarket &&
    data.queries.marketQuery &&
    data.queries.currencyQuery
      ? [
          [data.queries.marketQuery, data.pricing.selectedMarket.id],
          ...(data.pricing.currency
            ? ([[data.queries.currencyQuery, data.pricing.currency]] as const)
            : []),
        ]
      : []
  const selectedQuery: readonly (readonly [string, string])[] = [
    ...contextQuery,
    ...(data.selected
      ? ([[data.queries.variantQuery, data.selected.id]] as const)
      : []),
  ]
  const target = { pageId, locale, params }
  const pricing = data.pricing
  const quotes = new Map(pricing?.quotes.map((quote) => [quote.offerId, quote]))
  const picker = data.picker
  const choiceGroups = new Map<string, (typeof picker.choices)[number][]>()
  for (const choice of picker.choices) {
    const group = choiceGroups.get(choice.groupId)
    if (group) group.push(choice)
    else choiceGroups.set(choice.groupId, [choice])
  }
  const optionQuery = (token: string | null) =>
    token
      ? [...contextQuery, [data.queries.variantQuery, token] as const]
      : contextQuery
  const fields = picker.chosen.map((chosen, index) => {
    const step =
      picker.previousSteps?.[index] ??
      resolveSelection(initial, chosen.before).picker
    const options = step.choices.filter(
      (choice) => choice.groupId === chosen.groupId
    )
    if (!options.some((choice) => choice.valueId === chosen.valueId))
      options.push({ ...chosen, token: picker.token! })
    return {
      groupId: chosen.groupId,
      name: chosen.group,
      value: chosen.valueId,
      options,
      before: chosen.before,
      more: step.next,
    }
  })
  for (const [groupId, options] of choiceGroups) {
    fields.push({
      groupId,
      name: options[0]!.group,
      value: "",
      options,
      before: picker.token,
      more: null,
    })
  }
  return (
    <section
      className="grid gap-5 divide-y divide-border"
      aria-label={messages.configurations}
    >
      {fields.map((field) => (
        <div key={field.groupId} className="grid min-w-0 gap-2 pb-5">
          <fieldset className="min-w-0">
            <legend className="mb-2 font-semibold">{field.name}</legend>
            <div className="flex flex-wrap gap-2">
              {field.options
                .sort((a, b) =>
                  a.value.localeCompare(b.value, locale, { numeric: true })
                )
                .map((choice) => (
                  <Button
                    key={choice.valueId}
                    type="button"
                    aria-pressed={field.value === choice.valueId}
                    onClick={() => {
                      if (field.value !== choice.valueId) select(choice.token)
                    }}
                    variant={
                      field.value === choice.valueId ? "solid" : "outline"
                    }
                  >
                    {field.value === choice.valueId && (
                      <svg
                        aria-hidden="true"
                        className="size-4 shrink-0"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <path
                          d="m3 8 3 3 7-7"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    {choice.value}
                  </Button>
                ))}
            </div>
          </fieldset>
          {field.more && (
            <PageLink
              {...target}
              query={[
                ...optionQuery(field.before),
                [data.queries.variantsCursorQuery, field.more],
              ]}
              className="w-fit text-sm underline"
            >
              {messages["next-configurations"]}
            </PageLink>
          )}
        </div>
      ))}
      {picker.next && (
        <PageLink
          {...target}
          query={[
            ...optionQuery(picker.token),
            [data.queries.variantsCursorQuery, picker.next],
          ]}
          className="w-fit text-sm underline"
        >
          {messages["next-configurations"]}
        </PageLink>
      )}
      {data.offers.length ? (
        <>
          <ul className="grid gap-3">
            {data.offers.map((offer) => {
              const quote = quotes.get(offer.id)
              return (
                <li key={offer.id} className="grid gap-2 rounded-xl border p-4">
                  {(data.offers.length > 1 || data.offersNext) && (
                    <h3 className="font-semibold">{offer.name}</h3>
                  )}
                  {offer.mode === "made-to-order" && (
                    <p className="text-sm text-muted-foreground">
                      {messages[offer.mode]}
                    </p>
                  )}
                  {quote && pricing?.selectedMarket ? (
                    <>
                      <p>
                        <strong className="text-xl">{quote.formatted}</strong>{" "}
                        <span className="text-sm text-muted-foreground">
                          {messages[quote.taxPolicy]}
                        </span>
                      </p>
                      {quote.approximate && (
                        <p className="text-sm text-muted-foreground">
                          {messages["approximate-price"]}{" "}
                          <bdi>{quote.approximate}</bdi>
                        </p>
                      )}
                      <CartButton
                        offerId={offer.id}
                        marketId={pricing.selectedMarket.id}
                        currency={quote.currency}
                        className="mt-2 w-full"
                      />
                    </>
                  ) : (
                    <p role="status" className="text-sm text-muted-foreground">
                      {
                        messages[
                          pricing?.selectedMarket
                            ? "price-unavailable"
                            : "price-needs-market"
                        ]
                      }
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <p role="status" className="rounded-xl border bg-muted/40 p-4 text-sm">
          {
            messages[
              !data.selected && (picker.choices.length || picker.chosen.length)
                ? "variant-first"
                : "empty-offers"
            ]
          }
        </p>
      )}
      {data.offersNext && (
        <PageLink
          {...target}
          query={[
            ...selectedQuery,
            [data.queries.offersCursorQuery, data.offersNext],
          ]}
          className="w-fit text-sm underline"
        >
          {messages["next-offers"]}
        </PageLink>
      )}
    </section>
  )
}

const selectionEvent = "product-option-change"
function subscribeSelection(update: () => void) {
  window.addEventListener("popstate", update)
  window.addEventListener(selectionEvent, update)
  return () => {
    window.removeEventListener("popstate", update)
    window.removeEventListener(selectionEvent, update)
  }
}

type CommerceData = PublicData["item-commerce"]
export function resolveSelection(
  data: CommerceData,
  token: string | null
): CommerceData {
  if (!data.optionOffers || token === data.picker.token) return data
  const [id, depthText] = token?.split(".") ?? []
  const representative = data.variants.find((row) => row.id === id)
  if (token && !representative) return data
  const depth = depthText
    ? Number(depthText)
    : (representative?.choices.length ?? 0)
  if (
    !Number.isInteger(depth) ||
    depth < 0 ||
    depth > (representative?.choices.length ?? 0)
  )
    return data
  const path = representative?.choices.slice(0, depth) ?? []
  const choices = new Map<string, CommerceData["picker"]["choices"][number]>()
  for (const variant of data.variants) {
    if (
      !path.every((entry, i) => variant.choices[i]?.valueId === entry.valueId)
    )
      continue
    const next = variant.choices[depth]
    if (!next) continue
    const complete = variant.choices.length === depth + 1
    if (complete || !choices.has(next.valueId))
      choices.set(next.valueId, {
        ...next,
        token: complete ? variant.id : `${variant.id}.${depth + 1}`,
      })
  }
  const selected = representative && !depthText ? representative : null
  return {
    ...data,
    selected,
    offers: depthText
      ? []
      : data.optionOffers.filter(
          (offer) => offer.variantId === (selected?.id ?? null)
        ),
    picker: {
      token,
      next: null,
      choices: [...choices.values()],
      chosen: path.map((entry, i) => ({
        ...entry,
        before: i ? `${id}.${i}` : null,
      })),
    },
  }
}

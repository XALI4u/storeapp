import { CartButton } from "@workspace/theme-contract/cart"
import type { PublicData } from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
export function Commerce({
  data,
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
  const variants =
    data.selected &&
    !data.variants.some((variant) => variant.id === data.selected?.id)
      ? [data.selected, ...data.variants]
      : data.variants
  const singleGroup =
    variants.length > 0 &&
    variants.every(
      (variant) =>
        variant.choices.length === 1 &&
        variant.choices[0]?.groupId === variants[0]?.choices[0]?.groupId
    )
      ? variants[0]?.choices[0]?.group
      : undefined
  return (
    <section className="grid gap-6" aria-label={messages.configurations}>
      {variants.length > 0 && (
        <div className="grid gap-3">
          <h2 className="text-lg font-semibold">
            {singleGroup ?? messages["select-variant"]}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {variants.map((variant) => (
              <li key={variant.id}>
                <PageLink
                  {...target}
                  query={[
                    ...contextQuery,
                    [data.queries.variantQuery, variant.id],
                  ]}
                  aria-current={
                    data.selected?.id === variant.id ? "true" : undefined
                  }
                  className="block rounded-lg border px-4 py-2 hover:bg-muted aria-[current=true]:border-foreground aria-[current=true]:bg-muted"
                >
                  {variant.choices
                    .map((choice) =>
                      singleGroup
                        ? choice.value
                        : `${choice.group}: ${choice.value}`
                    )
                    .join(" / ")}
                </PageLink>
              </li>
            ))}
          </ul>
          {data.selected && (
            <PageLink
              {...target}
              query={contextQuery}
              className="w-fit text-sm underline"
            >
              {messages["clear-variant"]}
            </PageLink>
          )}
          {data.variantsNext && (
            <PageLink
              {...target}
              query={[
                ...selectedQuery,
                [data.queries.variantsCursorQuery, data.variantsNext],
              ]}
              className="w-fit text-sm underline"
            >
              {messages["next-configurations"]}
            </PageLink>
          )}
        </div>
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
                        className="mt-2 w-full rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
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
              !data.selected && variants.length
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

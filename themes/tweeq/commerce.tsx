import { CartButton } from "@workspace/theme-contract/cart"
import { MarketChoice } from "./market-choice"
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
  return (
    <section className="grid gap-5" aria-label={messages.configurations}>
      <h2 className="text-2xl font-semibold">{messages.configurations}</h2>
      <MarketChoice
        data={data}
        pageId={pageId}
        locale={locale}
        params={params}
        messages={messages}
      />
      <PageLink
        query={contextQuery}
        pageId={pageId}
        locale={locale}
        params={params}
        className="w-fit underline"
        aria-current={!data.selected ? "true" : undefined}
      >
        {messages["simple-product"]}
      </PageLink>
      {data.variants.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.variants.map((variant) => (
            <li key={variant.id}>
              <PageLink
                pageId={pageId}
                locale={locale}
                params={params}
                query={[
                  ...contextQuery,
                  [data.queries.variantQuery, variant.id],
                ]}
                aria-current={
                  data.selected?.id === variant.id ? "true" : undefined
                }
                className="block rounded-lg border p-4 underline-offset-4 hover:underline"
              >
                {variant.choices.map((choice) => (
                  <span key={choice.groupId} className="block">
                    {choice.group}: {choice.value}
                  </span>
                ))}
              </PageLink>
            </li>
          ))}
        </ul>
      ) : (
        <p>{messages["empty-configurations"]}</p>
      )}
      {data.selected && (
        <dl className="grid gap-2">
          {data.selected.choices.map((choice) => (
            <div key={choice.groupId}>
              <dt className="font-semibold">{choice.group}</dt>
              <dd>{choice.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {data.variantsNext && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          query={[
            ...selectedQuery,
            [data.queries.variantsCursorQuery, data.variantsNext],
          ]}
          className="w-fit underline"
        >
          {messages["next-configurations"]}
        </PageLink>
      )}
      {data.offers.length ? (
        <ul className="grid gap-3">
          {data.offers.map((offer) => (
            <li key={offer.id} className="rounded-lg border p-4">
              <h3 className="font-medium">{offer.name}</h3>
              <p>{messages[offer.mode]}</p>
              {data.pricing?.selectedMarket &&
                (data.pricing.quotes.find(
                  (quote) => quote.offerId === offer.id
                ) ? (
                  <p>
                    {
                      data.pricing.quotes.find(
                        (quote) => quote.offerId === offer.id
                      )!.formatted
                    }{" "}
                    ·{" "}
                    {
                      messages[
                        data.pricing.quotes.find(
                          (quote) => quote.offerId === offer.id
                        )!.taxPolicy
                      ]
                    }
                  </p>
                ) : (
                  <p>{messages["price-unavailable"]}</p>
                ))}
              {data.pricing?.selectedMarket &&
                data.pricing.currency &&
                data.pricing.quotes.some(
                  (quote) => quote.offerId === offer.id
                ) && (
                  <CartButton
                    offerId={offer.id}
                    marketId={data.pricing.selectedMarket.id}
                    currency={data.pricing.currency}
                    className="mt-3 w-fit rounded-md border px-4 py-2 font-medium"
                  />
                )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{messages["empty-offers"]}</p>
      )}
      {data.offersNext && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          query={[
            ...selectedQuery,
            [data.queries.offersCursorQuery, data.offersNext],
          ]}
          className="w-fit underline"
        >
          {messages["next-offers"]}
        </PageLink>
      )}
    </section>
  )
}

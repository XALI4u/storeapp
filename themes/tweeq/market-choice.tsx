import type { PublicData } from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
export function MarketChoice({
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
  const pricing = data.pricing,
    marketQuery = data.queries.marketQuery,
    currencyQuery = data.queries.currencyQuery,
    afterQuery = data.queries.marketsCursorQuery
  if (!pricing || !marketQuery || !currencyQuery || !afterQuery) return null
  const variant: readonly (readonly [string, string])[] = data.selected
    ? [[data.queries.variantQuery, data.selected.id]]
    : []
  return (
    <section className="grid gap-4" aria-label={messages["choose-market"]}>
      <h3 className="text-lg font-medium">{messages["choose-market"]}</h3>
      <div className="flex flex-wrap gap-3">
        {pricing.markets.items.map((market) => (
          <PageLink
            key={market.id}
            pageId={pageId}
            locale={locale}
            params={params}
            query={[...variant, [marketQuery, market.id]]}
            aria-current={
              pricing.selectedMarket?.id === market.id ? "true" : undefined
            }
            className="rounded-lg border px-4 py-2 underline-offset-4 hover:underline"
          >
            {market.name}
          </PageLink>
        ))}
      </div>
      {pricing.markets.next && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          query={[
            ...variant,
            ...(pricing.selectedMarket
              ? ([[marketQuery, pricing.selectedMarket.id]] as const)
              : []),
            [afterQuery, pricing.markets.next],
          ]}
          className="w-fit underline"
        >
          {messages["more-markets"]}
        </PageLink>
      )}
      {pricing.unavailable && (
        <p role="status">{messages["market-unavailable"]}</p>
      )}
      {pricing.selectedMarket && (
        <>
          <p className="font-medium">{pricing.selectedMarket.name}</p>
          <h4>{messages["display-currency"]}</h4>
          <div className="flex flex-wrap gap-3">
            {pricing.selectedMarket.displayCurrencies.map((currency) => (
              <PageLink
                key={currency}
                pageId={pageId}
                locale={locale}
                params={params}
                query={[
                  ...variant,
                  [marketQuery, pricing.selectedMarket!.id],
                  [currencyQuery, currency],
                ]}
                aria-current={
                  pricing.currency === currency ? "true" : undefined
                }
                className="rounded-lg border px-4 py-2 underline-offset-4 hover:underline"
              >
                {currency}
              </PageLink>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

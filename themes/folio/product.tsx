import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import type { definition } from "./manifest"
import { Buy } from "./buy"

export function Product({
  data,
  messages: m,
  params,
  locale,
}: PageProps<typeof definition, "product">) {
  const { name, image, description } = data.product
  const { picker, queries, pricing, offers, offersNext } = data.purchase
  const target = { pageId: "product", locale, params }
  const market = pricing?.selectedMarket
  const marketQuery: [string, string][] = []
  if (market && queries.marketQuery)
    marketQuery.push([queries.marketQuery, market.id])
  if (pricing?.currency && queries.currencyQuery)
    marketQuery.push([queries.currencyQuery, pricing.currency])
  const selection = (token: string | null): [string, string][] =>
    token ? [...marketQuery, [queries.variantQuery, token]] : marketQuery
  const quotes = new Map(pricing?.quotes.map((quote) => [quote.offerId, quote]))
  return (
    <article className="folio-product">
      <div className="folio-stack">
        <PageLink pageId="home" locale={locale} className="folio-link">
          {m.home}
        </PageLink>
        <p className="folio-format">{m.format}</p>
        <h1>{name}</h1>
        {description.trim() && (
          <p className="folio-description">{description}</p>
        )}
        {image && <img {...image} fetchPriority="high" />}
      </div>
      <section className="folio-purchase folio-stack" aria-label={m.checkout}>
        {picker.chosen.length > 0 && (
          <div className="folio-tags">
            {picker.chosen.map((choice) => (
              <PageLink
                key={choice.groupId}
                {...target}
                query={selection(choice.before)}
              >
                {choice.group} · {choice.value}
              </PageLink>
            ))}
          </div>
        )}
        {picker.choices.length > 0 && (
          <div className="folio-stack">
            <h2>{m.options}</h2>
            <div className="folio-tags">
              {picker.choices.map((choice) => (
                <PageLink
                  key={choice.token}
                  {...target}
                  query={selection(choice.token)}
                >
                  {choice.group} · {choice.value}
                </PageLink>
              ))}
            </div>
          </div>
        )}
        {picker.next && (
          <PageLink
            className="folio-link"
            {...target}
            query={[
              ...selection(picker.token),
              [queries.variantsCursorQuery, picker.next],
            ]}
          >
            {m["more-options"]}
          </PageLink>
        )}
        {offers.length === 0 && picker.choices.length === 0 && (
          <p>{m["offer-unavailable"]}</p>
        )}
        {offers.map((offer) => {
          const quote = quotes.get(offer.id)
          return (
            <div key={offer.id} className="folio-offer folio-stack">
              <h2>{offer.name}</h2>
              {quote && market ? (
                <>
                  <p className="folio-price">
                    <bdi>{quote.formatted}</bdi>
                  </p>
                  <Buy
                    item={{
                      offerId: offer.id,
                      marketId: market.id,
                      currency: quote.currency,
                    }}
                  />
                </>
              ) : (
                <p>{m["price-unavailable"]}</p>
              )}
            </div>
          )
        })}
        {offersNext && (
          <PageLink
            className="folio-link"
            {...target}
            query={[
              ...selection(picker.token),
              [queries.offersCursorQuery, offersNext],
            ]}
          >
            {m["more-offers"]}
          </PageLink>
        )}
      </section>
    </article>
  )
}

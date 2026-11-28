import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"
import type { definition } from "../manifest"
import { BagButton } from "./bag-button"

export function Product({
  data,
  locale,
  params,
  messages: m,
}: PageProps<typeof definition, "product">) {
  const { image, name, description } = data.product
  const { picker, queries, pricing, offers, offersNext } = data.commerce
  const page = { pageId: "product", locale, params }
  const market = pricing?.selectedMarket
  const base: [string, string][] = []
  if (market && queries.marketQuery) base.push([queries.marketQuery, market.id])
  if (pricing?.currency && queries.currencyQuery)
    base.push([queries.currencyQuery, pricing.currency])
  const selected = (token: string | null): [string, string][] =>
    token ? [[queries.variantQuery, token], ...base] : base
  const groups = new Map<string, (typeof picker.choices)[number][]>()
  for (const choice of picker.choices) {
    const group = groups.get(choice.groupId)
    if (group) group.push(choice)
    else groups.set(choice.groupId, [choice])
  }
  const quotes = new Map(pricing?.quotes.map((quote) => [quote.offerId, quote]))

  return (
    <article className="fihris-detail">
      {image && (
        <figure>
          <img {...image} fetchPriority="high" />
        </figure>
      )}
      <div className="fihris-fields fihris-product-copy">
        <PageLink pageId="home" locale={locale} className="fihris-text-link">
          {m["back-to-index"]}
        </PageLink>
        <h1 className="fihris-title">{name}</h1>
        {description.trim() && description.trim() !== name.trim() && (
          <p className="fihris-description">{description}</p>
        )}
        {picker.chosen.length > 0 && (
          <ul className="fihris-pills">
            {picker.chosen.map((choice) => (
              <li key={choice.groupId}>
                <PageLink {...page} query={selected(choice.before)}>
                  {choice.group} · {choice.value}
                </PageLink>
              </li>
            ))}
          </ul>
        )}
        {[...groups].map(([groupId, options]) => (
          <section key={groupId} className="fihris-fields">
            <h2>{options[0]?.group}</h2>
            <ul className="fihris-pills">
              {options.map((choice) => (
                <li key={choice.valueId}>
                  <PageLink {...page} query={selected(choice.token)}>
                    {choice.value}
                  </PageLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {picker.next && (
          <PageLink
            {...page}
            className="fihris-text-link"
            query={[
              ...selected(picker.token),
              [queries.variantsCursorQuery, picker.next],
            ]}
          >
            {m["next-configurations"]}
          </PageLink>
        )}
        {!offers.length && (
          <p>
            {picker.choices.length ? m["variant-first"] : m["empty-offers"]}
          </p>
        )}
        <ul className="fihris-offers">
          {offers.map((offer) => {
            const quote = quotes.get(offer.id)
            return (
              <li key={offer.id} className="fihris-fields">
                <h2>{offer.name}</h2>
                {quote && market ? (
                  <>
                    <p>
                      <bdi>{quote.formatted}</bdi>{" "}
                      <small>{m[quote.taxPolicy]}</small>
                    </p>
                    {quote.approximate && (
                      <p>
                        {m["approximate-price"]} <bdi>{quote.approximate}</bdi>
                      </p>
                    )}
                    <BagButton
                      item={{
                        offerId: offer.id,
                        marketId: market.id,
                        currency: quote.currency,
                      }}
                    />
                  </>
                ) : (
                  <p>
                    {market ? m["price-unavailable"] : m["price-needs-market"]}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
        {offersNext && (
          <PageLink
            {...page}
            className="fihris-text-link"
            query={[
              ...selected(picker.token),
              [queries.offersCursorQuery, offersNext],
            ]}
          >
            {m["next-offers"]}
          </PageLink>
        )}
      </div>
    </article>
  )
}

import type { ComponentProps, ReactNode } from "react"
import type { PublicData } from "@workspace/theme-contract/definition"
import { PageLink } from "../page-link"

export function Listing({
  id,
  title,
  list,
  empty,
  more,
  cursor,
  page,
  kind,
}: {
  id: string
  title: ReactNode
  list: PublicData["item-list"] | PublicData["category-list"]
  empty: ReactNode
  more: ReactNode
  cursor: string
  page: Pick<ComponentProps<typeof PageLink>, "pageId" | "locale" | "params">
  kind: "categories" | "products"
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="fihris-listing"
      data-kind={kind}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      {list.items.length > 0 ? (
        <ul>
          {list.items.map((item) => {
            const tile = (
              <>
                {kind === "products" && (
                  <div className="fihris-tile-image" aria-hidden="true">
                    {item.image && (
                      <img {...item.image} alt="" loading="lazy" />
                    )}
                  </div>
                )}
                <span>{item.name}</span>
              </>
            )
            return (
              <li key={item.id}>
                {item.target ? (
                  <PageLink {...item.target}>{tile}</PageLink>
                ) : (
                  <div>{tile}</div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="fihris-empty">{empty}</p>
      )}
      {list.next && (
        <PageLink
          {...page}
          query={[[cursor, list.next]]}
          hash={id}
          className="fihris-text-link"
        >
          {more}
        </PageLink>
      )}
    </section>
  )
}

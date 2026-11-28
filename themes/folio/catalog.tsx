import { buttonStyles } from "./ui/button"
import type {
  PageProps,
  PublicData,
} from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { libraryAnchor } from "./layout"
import { definition } from "./manifest"

type Folio = typeof definition
type CatalogProps = Pick<
  PageProps<Folio, "home">,
  "locale" | "messages" | "params"
>

function Library({
  items,
  categories,
  pageId,
  locale,
  params,
  messages: m,
}: CatalogProps & {
  items: PublicData["item-list"]
  categories: PublicData["category-list"]
  pageId: "category" | "home"
}) {
  return (
    <section
      className="folio-library"
      id={libraryAnchor}
      aria-label={m.digital}
    >
      {categories.items.length > 0 && (
        <nav aria-label={m.categories} className="folio-tags">
          {categories.items.map(
            (category) =>
              category.target && (
                <PageLink {...category.target} key={category.id}>
                  {category.name}
                </PageLink>
              )
          )}
        </nav>
      )}
      {items.items.length > 0 ? (
        <ul className="folio-index">
          {items.items.map((item) => {
            const card = (
              <>
                {item.image && <img {...item.image} alt="" loading="lazy" />}
                <span>{item.name}</span>
              </>
            )
            return (
              <li key={item.id}>
                {item.target ? (
                  <PageLink {...item.target}>{card}</PageLink>
                ) : (
                  <span>{card}</span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p role="status">{m.empty}</p>
      )}
      {items.next && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          hash={libraryAnchor}
          query={[
            [
              definition.pages[pageId].bindings.items.params.cursorQuery,
              items.next,
            ],
          ]}
          className="folio-link"
        >
          {m.more}
        </PageLink>
      )}
    </section>
  )
}

export function Home({ data, ...context }: PageProps<Folio, "home">) {
  const { messages: m } = context
  return (
    <>
      <section className="folio-banner">
        <h1>{m.digital}</h1>
        <p>{m.intro}</p>
        {data.items.items.length > 0 && (
          <a href={`#${libraryAnchor}`} className={buttonStyles("inverse")}>
            {m.browse}
          </a>
        )}
      </section>
      <Library {...context} {...data} pageId="home" />
    </>
  )
}

export function Category({ data, ...context }: PageProps<Folio, "category">) {
  return (
    <>
      <header className="folio-category">
        <h1>{data.category.name}</h1>
        {data.category.description && <p>{data.category.description}</p>}
      </header>
      <Library {...context} {...data} pageId="category" />
    </>
  )
}

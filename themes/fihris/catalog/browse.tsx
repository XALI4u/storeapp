import { buttonStyles } from "../ui/button"
import type { PageProps } from "@workspace/theme-contract/definition"
import { definition } from "../manifest"
import { Listing } from "./listing"
import { indexSections } from "./sections"

type Fihris = typeof definition

export function Home({
  data,
  locale,
  params,
  messages: m,
}: PageProps<Fihris, "home">) {
  const page = { pageId: "home", locale, params }
  const { bindings } = definition.pages.home
  const artwork = data.products.items.find(({ image }) => Boolean(image))?.image

  return (
    <div className="fihris-browse">
      <section className="fihris-hero" data-image={Boolean(artwork)}>
        <div>
          <h1 className="fihris-title">{data.profile.name}</h1>
          <p>{m.welcome}</p>
          {data.products.items.length > 0 && (
            <a
              href={`#${indexSections.products}`}
              className={buttonStyles("inverse")}
            >
              {m.explore}
            </a>
          )}
        </div>
        {artwork && <img {...artwork} fetchPriority="high" />}
      </section>
      <Listing
        id={indexSections.categories}
        kind="categories"
        title={m.categories}
        list={data.categories}
        empty={m["empty-categories"]}
        more={m.next}
        cursor={bindings.categories.params.cursorQuery}
        page={page}
      />
      <Listing
        id={indexSections.products}
        kind="products"
        title={m.collection}
        list={data.products}
        empty={m["empty-products"]}
        more={m["next-products"]}
        cursor={bindings.products.params.cursorQuery}
        page={page}
      />
    </div>
  )
}

export function Category({
  data,
  locale,
  params,
  messages: m,
}: PageProps<Fihris, "category">) {
  const page = { pageId: "category", locale, params }
  const { bindings } = definition.pages.category
  const { name, description, image } = data.category

  return (
    <div className="fihris-browse">
      <header className="fihris-collection" data-image={Boolean(image)}>
        <div>
          <h1 className="fihris-title">{name}</h1>
          {description && <p className="fihris-description">{description}</p>}
        </div>
        {image && <img {...image} />}
      </header>
      {(data.children.items.length > 0 || data.children.next) && (
        <Listing
          id={indexSections.categories}
          kind="categories"
          title={m.children}
          list={data.children}
          empty={m["empty-children"]}
          more={m.next}
          cursor={bindings.children.params.cursorQuery}
          page={page}
        />
      )}
      <Listing
        id={indexSections.products}
        kind="products"
        title={m.products}
        list={data.products}
        empty={m["empty-products"]}
        more={m["next-products"]}
        cursor={bindings.products.params.cursorQuery}
        page={page}
      />
    </div>
  )
}

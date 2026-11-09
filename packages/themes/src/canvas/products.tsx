import { Commerce } from "./commerce"
import type {
  PublicData,
  PageProps,
} from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import type { definition } from "./manifest"
export function Products({
  list,
  pageId,
  locale,
  params,
  messages,
}: {
  list: PublicData["item-list"]
  pageId: string
  locale: string
  params: Readonly<Record<string, string>>
  messages: Readonly<Record<string, string>>
}) {
  return (
    <section
      id="product-list"
      className="grid gap-6 py-10"
      aria-label={messages.products}
    >
      <h2 className="text-3xl font-semibold">{messages.products}</h2>
      {list.items.length ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.items.map((item) => (
            <article
              key={item.id}
              className="grid gap-3 overflow-hidden rounded-2xl border p-5"
            >
              {item.image && (
                <img
                  {...item.image}
                  loading="lazy"
                  className="aspect-video h-auto w-full rounded-lg object-contain"
                />
              )}
              <h3 className="text-xl font-medium">
                {item.target ? (
                  <PageLink
                    {...item.target}
                    className="underline-offset-4 hover:underline"
                  >
                    {item.name}
                  </PageLink>
                ) : (
                  item.name
                )}
              </h3>
            </article>
          ))}
        </div>
      ) : (
        <p>{messages["empty-products"]}</p>
      )}
      {list.next && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          query={[["products-after", list.next]]}
          hash="product-list"
          className="w-fit underline underline-offset-4"
        >
          {messages["next-products"]}
        </PageLink>
      )}
    </section>
  )
}
export function Product({
  data,
  locale,
  messages,
  params,
}: PageProps<typeof definition, "product">) {
  return (
    <article className="grid gap-6 py-10">
      <PageLink pageId="home" locale={locale} className="w-fit underline">
        {messages.home}
      </PageLink>
      <div className="grid items-start gap-8 lg:grid-cols-2">
        {data.product.image && (
          <img
            {...data.product.image}
            className="max-h-[34rem] w-full rounded-2xl bg-muted/40 object-contain"
          />
        )}
        <div
          className={
            data.product.image
              ? "grid gap-6"
              : "grid max-w-3xl gap-6 lg:col-span-2"
          }
        >
          <h1 className="text-4xl font-semibold break-words">
            {data.product.name}
          </h1>
          <Commerce
            data={data.commerce}
            pageId="product"
            locale={locale}
            params={params}
            messages={messages}
          />
          {data.product.description.trim() &&
            data.product.description.trim() !== data.product.name.trim() && (
              <p className="border-t pt-5 leading-loose whitespace-pre-line text-muted-foreground">
                {data.product.description}
              </p>
            )}
        </div>
      </div>
    </article>
  )
}

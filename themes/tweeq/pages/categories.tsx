import { Products } from "../products"
import type {
  PageProps,
  PublicData,
} from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import type { definition } from "../manifest"

export function Categories({
  list,
  title,
  messages,
  pageId,
  locale,
  params,
}: {
  list: PublicData["category-list"]
  title: string
  messages: Readonly<Record<string, string>>
  pageId: string
  locale: string
  params: Readonly<Record<string, string>>
}) {
  return (
    <section
      id="tweeq-categories"
      className="grid gap-7 px-3 py-12 md:px-8"
      aria-label={title}
    >
      <h2 className="text-3xl font-medium">{title}</h2>
      {list.items.length ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.items.map((item) => (
            <article
              key={item.id}
              className="overflow-hidden rounded-3xl border border-[var(--tweeq-line)] bg-[var(--tweeq-panel)]"
            >
              {item.image && (
                <img
                  {...item.image}
                  loading="lazy"
                  className="aspect-video h-auto w-full object-cover"
                />
              )}
              <h3 className="p-6 text-xl font-medium">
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
        <p className="text-[var(--tweeq-muted)]">{messages.empty}</p>
      )}
      {list.next && (
        <PageLink
          pageId={pageId}
          locale={locale}
          params={params}
          query={[["after", list.next]]}
          hash="tweeq-categories"
          className="w-fit underline underline-offset-4"
        >
          {messages.next}
        </PageLink>
      )}
    </section>
  )
}

export function Category({
  data,
  messages,
  locale,
  params,
}: PageProps<typeof definition, "category">) {
  return (
    <article className="py-8">
      <div className="grid gap-6 px-3 md:px-8">
        <PageLink
          pageId="home"
          locale={locale}
          className="w-fit text-sm underline underline-offset-4"
        >
          {messages.home}
        </PageLink>
        <h1 className="text-4xl font-medium break-words md:text-6xl">
          {data.category.name}
        </h1>
        {data.category.description && (
          <p className="max-w-3xl leading-loose whitespace-pre-line text-[var(--tweeq-muted)]">
            {data.category.description}
          </p>
        )}
        {data.category.image && (
          <img
            {...data.category.image}
            className="max-h-96 w-full rounded-3xl object-contain"
          />
        )}
      </div>
      <Categories
        list={data.children}
        title={messages.children!}
        messages={messages}
        pageId="category"
        locale={locale}
        params={params}
      />
      <Products
        list={data.products}
        pageId="category"
        locale={locale}
        params={params}
        messages={messages}
      />
    </article>
  )
}

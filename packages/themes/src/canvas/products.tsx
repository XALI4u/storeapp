import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { ProductPurchase } from "./purchase"
import type { definition } from "./manifest"

export function Product({
  data,
  locale,
  messages,
  params,
}: PageProps<typeof definition, "product">) {
  const { image, name } = data.product
  const description = data.product.description.trim()

  return (
    <article className="grid min-w-0 gap-6 sm:gap-8">
      <PageLink
        pageId="home"
        locale={locale}
        className="inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <HugeiconsIcon
          icon={ArrowLeft01Icon}
          size={18}
          aria-hidden="true"
          className="rtl:rotate-180"
        />
        {messages.home}
      </PageLink>
      <div
        className={
          image
            ? "grid min-w-0 items-start gap-8 lg:grid-cols-2 lg:gap-12"
            : "mx-auto w-full max-w-2xl"
        }
      >
        {image && (
          <img
            {...image}
            className="aspect-square w-full rounded-2xl bg-muted/40 object-contain"
          />
        )}
        <div className="grid min-w-0 gap-6">
          <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere sm:text-5xl">
            {name}
          </h1>
          <ProductPurchase
            data={data.commerce}
            pageId="product"
            locale={locale}
            params={params}
            messages={messages}
          />
          {description && description !== name.trim() && (
            <p className="border-t border-border pt-5 leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
    </article>
  )
}

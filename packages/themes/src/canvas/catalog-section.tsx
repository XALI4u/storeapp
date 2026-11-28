import type { ComponentProps, ReactNode } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import type { PublicData } from "@workspace/theme-contract/definition"
import { PageLink } from "./page-link"
import { textLink } from "./presentation"

const cardFrame =
  "flex h-full flex-col rounded-xl border border-border bg-card text-card-foreground"

type ListData = PublicData["item-list"] | PublicData["category-list"]

export function CatalogSection({
  id,
  title,
  list,
  emptyLabel,
  nextLabel,
  cursorQuery,
  page,
  kind,
}: {
  id: string
  title: ReactNode
  list: ListData
  emptyLabel: ReactNode
  nextLabel: ReactNode
  cursorQuery: string
  page: Pick<ComponentProps<typeof PageLink>, "pageId" | "locale" | "params">
  kind: "product" | "category"
}) {
  const headingId = `${id}-heading`
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="grid min-w-0 scroll-mt-6 gap-5 border-t border-border pt-6 sm:gap-7 sm:pt-8"
    >
      <h2
        id={headingId}
        className="text-2xl font-semibold tracking-tight sm:text-3xl"
      >
        {title}
      </h2>
      {list.items.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.items.map((item) => {
            const card = (
              <>
                {item.image && (
                  <div className="overflow-hidden rounded-t-xl bg-muted/45">
                    <img
                      {...item.image}
                      loading="lazy"
                      className={
                        kind === "product"
                          ? "aspect-[4/3] w-full object-contain"
                          : "aspect-[4/3] w-full object-cover"
                      }
                    />
                  </div>
                )}
                <div className="flex min-w-0 flex-1 items-center justify-between gap-3 p-4">
                  <h3 className="font-semibold wrap-anywhere">{item.name}</h3>
                  {item.target && (
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      size={18}
                      aria-hidden="true"
                      className="shrink-0 text-muted-foreground rtl:rotate-180"
                    />
                  )}
                </div>
              </>
            )
            return (
              <li key={item.id} className="min-w-0">
                {item.target ? (
                  <PageLink
                    {...item.target}
                    className={`${cardFrame} transition-colors hover:border-foreground/30 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
                  >
                    {card}
                  </PageLink>
                ) : (
                  <div className={cardFrame}>{card}</div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="rounded-xl bg-muted/50 px-5 py-6 text-sm text-muted-foreground">
          {emptyLabel}
        </p>
      )}
      {list.next && (
        <PageLink
          {...page}
          query={[[cursorQuery, list.next]]}
          hash={id}
          className={textLink}
        >
          {nextLabel}
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            size={16}
            aria-hidden="true"
            className="rtl:rotate-180"
          />
        </PageLink>
      )}
    </section>
  )
}

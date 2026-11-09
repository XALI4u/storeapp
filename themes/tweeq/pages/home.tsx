import { Products } from "../products"
import type { PageProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"
import { Categories } from "./categories"
import { StoreHeading } from "../components/store-heading"
import { Landscape } from "../components/landscape"
import { Contours } from "../components/contours"
import { getTweeqMessages } from "../messages"
export function Home({
  store,
  locale,
  data,
  messages,
  params,
}: PageProps<typeof definition, "home">) {
  const t = getTweeqMessages(locale)
  return (
    <>
      <section
        className="grid gap-4 lg:min-h-[min(48rem,82svh)] lg:grid-cols-12"
        aria-labelledby="tweeq-hero-label"
      >
        <div className="tweeq-intro flex min-w-0 flex-col justify-between gap-14 rounded-[1.5rem] px-6 py-10 md:px-10 md:py-12 lg:col-span-5">
          <div className="flex items-center gap-3">
            <span
              className="size-2 rounded-full bg-[var(--theme-accent)]"
              aria-hidden="true"
            />
            <p
              id="tweeq-hero-label"
              className="text-xs font-medium tracking-wide"
            >
              {t.eyebrow}
            </p>
          </div>
          <div className="grid gap-7">
            <StoreHeading name={store.name} />
            <p className="max-w-xs text-base leading-loose text-[var(--tweeq-muted)]">
              {t.introduction}
            </p>
          </div>
          <a
            className="tweeq-explore flex w-fit items-center gap-5 rounded-full border border-[var(--tweeq-line)] px-6 py-4 text-sm font-medium"
            href="#tweeq-story"
          >
            <span>{t.explore}</span>
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 4v16m-6-6 6 6 6-6"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </a>
        </div>
        <div className="tweeq-scene relative isolate min-h-[30rem] overflow-hidden rounded-[1.5rem] lg:col-span-7">
          <Landscape />
          <div
            className="tweeq-grain pointer-events-none absolute inset-0"
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-6 p-7 text-[var(--tweeq-scene-ink)] md:p-10">
            <p className="text-xs tracking-wide">{t.landscape}</p>
            <svg
              viewBox="0 0 40 40"
              className="size-9"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="20"
                cy="20"
                r="18"
                stroke="currentColor"
                strokeOpacity=".4"
              />
              <path
                d="M20 8v24M8 20h24m-6-6L14 26m0-12 12 12"
                stroke="currentColor"
              />
            </svg>
          </div>
          <div className="tweeq-scene-note absolute inset-x-0 bottom-0 p-7 md:p-10">
            <p className="max-w-[16rem] text-2xl leading-relaxed font-medium text-[var(--tweeq-on-dark)]">
              {t.landscapeNote}
            </p>
          </div>
        </div>
      </section>
      <Categories
        list={data.categories}
        title={messages.categories!}
        messages={messages}
        pageId="home"
        locale={locale}
        params={params}
      />
      <section
        id="tweeq-story"
        className="grid scroll-mt-8 gap-8 px-3 py-20 md:px-8 md:py-28 lg:grid-cols-12"
        aria-labelledby="tweeq-story-title"
      >
        <p className="flex items-start gap-3 text-xs text-[var(--tweeq-muted)] lg:col-span-3">
          <span className="mt-1 h-px w-8 bg-current" aria-hidden="true" />
          {t.storyLabel}
        </p>
        <div className="grid gap-7 lg:col-span-8 lg:col-start-5">
          <h2
            id="tweeq-story-title"
            className="max-w-3xl text-3xl leading-relaxed font-medium tracking-tight md:text-5xl md:leading-relaxed"
          >
            {t.storyTitle}
          </h2>
          <p className="max-w-lg text-sm leading-loose text-[var(--tweeq-muted)] md:text-base">
            {t.storyDescription}
          </p>
        </div>
      </section>
      <section
        className="tweeq-detail grid overflow-hidden rounded-[1.5rem] md:grid-cols-2"
        aria-labelledby="tweeq-detail-title"
      >
        <div className="relative aspect-square min-h-72 overflow-hidden text-[var(--tweeq-map-line)]">
          <div className="tweeq-contours absolute inset-0">
            <Contours />
          </div>
          <div className="absolute inset-0 grid place-items-center">
            <div
              className="tweeq-monogram grid size-28 place-items-center rounded-full border border-current text-5xl font-light"
              aria-hidden="true"
            >
              {Array.from(store.name.trim())[0]}
            </div>
          </div>
        </div>
        <div className="flex flex-col justify-center gap-7 p-8 md:p-14">
          <p className="text-xs text-[var(--tweeq-detail-muted)]">
            {t.detailLabel}
          </p>
          <h2
            id="tweeq-detail-title"
            className="max-w-md text-3xl leading-relaxed font-medium md:text-4xl md:leading-relaxed"
          >
            {t.detailTitle}
          </h2>
          <p className="max-w-sm text-sm leading-loose text-[var(--tweeq-detail-muted)]">
            {t.detailDescription}
          </p>
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-8 px-3 py-12 md:px-8">
        <div className="flex items-center gap-3">
          <span
            className="size-1.5 rounded-full bg-[var(--tweeq-muted)]"
            aria-hidden="true"
          />
          <span className="text-[var(--tweeq-muted)]">{store.name}</span>
        </div>
        <p className="text-sm font-medium">{t.closing}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6 border-t border-[var(--tweeq-line)] px-3 pt-7 md:px-8">
        <span className="text-sm font-medium">{store.name}</span>
        <a
          href="#store-content"
          className="text-xs text-[var(--tweeq-muted)] underline-offset-4 hover:underline"
        >
          {t.backToTop}
        </a>
      </div>
      <Products
        list={data.products}
        pageId="home"
        locale={locale}
        params={{}}
        messages={messages}
      />
    </>
  )
}

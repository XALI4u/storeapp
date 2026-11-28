import type { DownloadListView } from "@workspace/theme-contract/downloads"

/** The purchase and ownership checks are performed by the storefront. */
export function DownloadList({
  data,
  className,
}: {
  data: DownloadListView
  className?: string
}) {
  if (!data.items.length) return null
  return (
    <section className={className}>
      <h2 className="font-semibold">{data.title}</h2>
      <ul className="mt-2 grid gap-2">
        {data.items.map((file) => (
          <li
            key={file.href}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {file.title} · {file.fileName}
            </span>
            <a
              href={file.href}
              className="underline"
              aria-label={data.download + " " + file.title}
            >
              {data.download}
            </a>
          </li>
        ))}
      </ul>
      {data.next && (
        <a href={data.next.href} className="underline">
          {data.next.label}
        </a>
      )}
    </section>
  )
}

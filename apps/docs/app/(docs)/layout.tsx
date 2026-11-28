import type { ReactNode } from "react"
import { DocsLayout } from "fumadocs-ui/layouts/docs"
import { docsSite } from "../../lib/site"
import { source } from "../../lib/source"

export default function DocumentationLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <DocsLayout tree={source.getPageTree()} nav={{ title: docsSite.title }}>
      {children}
    </DocsLayout>
  )
}

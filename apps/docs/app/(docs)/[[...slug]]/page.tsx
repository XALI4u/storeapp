import { notFound } from "next/navigation"
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/page"
import mdxComponents from "fumadocs-ui/mdx"
import { source } from "../../../lib/source"

export function generateStaticParams() {
  return source.generateParams()
}

async function getPage(params: PageProps<"/[[...slug]]">["params"]) {
  const { slug } = await params
  const page = source.getPage(slug)
  if (!page) notFound()
  return page
}

export async function generateMetadata({ params }: PageProps<"/[[...slug]]">) {
  const { data } = await getPage(params)
  return { title: data.title, description: data.description }
}

export default async function DocumentationPage({
  params,
}: PageProps<"/[[...slug]]">) {
  const { data } = await getPage(params)
  const Body = data.body
  return (
    <DocsPage toc={data.toc} full={data.full}>
      <DocsTitle>{data.title}</DocsTitle>
      <DocsDescription>{data.description}</DocsDescription>
      <DocsBody>
        <Body components={mdxComponents} />
      </DocsBody>
    </DocsPage>
  )
}

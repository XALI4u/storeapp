import type { PageProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"
import { StoreHeading } from "../components/store-heading"

export function Home({ data, messages }: PageProps<typeof definition, "home">) {
  return (
    <section className="grid gap-6">
      <div
        aria-hidden="true"
        className="h-1 w-16 rounded-full bg-[var(--theme-accent)]"
      />
      <StoreHeading name={data.profile.name} />
      <p className="text-lg text-muted-foreground">{messages.welcome}</p>
    </section>
  )
}

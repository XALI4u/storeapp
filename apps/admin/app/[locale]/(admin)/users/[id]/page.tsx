import { IdentitySkeleton } from "@/features/identity/components/identity-skeleton"
import { Suspense } from "react"
import { UserScreen } from "@/features/identity/components/user-screen"
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <section className="grid gap-6 p-6">
      <Suspense fallback={<IdentitySkeleton variant="user" />}>
        <UserScreen params={params} />
      </Suspense>
    </section>
  )
}

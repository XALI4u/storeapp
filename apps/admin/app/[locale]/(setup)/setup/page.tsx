import { Suspense } from "react"
import { SetupScreen } from "@/features/setup/components/setup-screen"

export default function Page() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Suspense fallback={null}>
        <SetupScreen />
      </Suspense>
    </main>
  )
}

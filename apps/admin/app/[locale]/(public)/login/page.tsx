import { Suspense } from "react"
import { LoginScreen } from "@/features/auth/components/login-screen"

export default function Page() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Suspense fallback={null}>
        <LoginScreen />
      </Suspense>
    </main>
  )
}

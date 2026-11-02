import { Suspense } from "react"
import { DashboardScreen } from "@/features/dashboard/components/dashboard-screen"

export default function Page() {
  return (
    <Suspense fallback={null}>
      <DashboardScreen />
    </Suspense>
  )
}

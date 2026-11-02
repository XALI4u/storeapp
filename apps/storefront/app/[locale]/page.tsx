import { Suspense } from "react"
import { HomeScreen } from "@/features/home/screen"

export default function Page() {
  return (
    <Suspense fallback={null}>
      <HomeScreen />
    </Suspense>
  )
}

import { Suspense } from "react"
import { ThemesScreen } from "@/features/themes/components/themes-screen"
export default function Page() {
  return (
    <Suspense fallback={null}>
      <ThemesScreen />
    </Suspense>
  )
}

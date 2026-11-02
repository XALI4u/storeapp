import type { StoreTheme } from "@workspace/theme-contract"
import { manifest } from "./manifest"
import { layout } from "./layout"
import { Home } from "./pages/home"
export const theme = { manifest, layout, Home } satisfies StoreTheme

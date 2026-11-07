import { defineImplementation } from "@workspace/theme-contract/definition"
import { definition } from "./manifest"
import { DefaultLayout } from "./layouts/default"
import { Home } from "./pages/home"
import { Login, Register, Account } from "./pages/identity"

export const theme = defineImplementation({
  definition,
  pages: { home: Home, login: Login, register: Register, account: Account },
  layouts: { default: DefaultLayout },
  fragments: {},
  fonts: {},
})

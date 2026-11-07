import { createNavigation } from "@workspace/i18n/navigation"

import { routing } from "./routing"

export const {
  Link,
  redirect,
  permanentRedirect,
  usePathname,
  useRouter,
  getPathname,
} = createNavigation(routing)

import { createRequestConfig } from "@workspace/i18n/server"
import * as rootParams from "next/root-params"

import { routing } from "./routing"

export default createRequestConfig({
  locales: routing.locales,
  getLocale: () => rootParams.locale(),
  getConfig: async (locale) => ({
    messages: (await import(`../messages/${locale}.json`)).default,
  }),
})

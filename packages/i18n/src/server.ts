import type { Locale } from "next-intl"
import { getRequestConfig } from "next-intl/server"
import { notFound } from "next/navigation"
import { createRequestHandler, type RequestConfigOptions } from "./request"

export * from "next-intl/server"
export type { RequestConfigOptions } from "./request"

/** Validate before loading app-owned catalogs; never hide missing translations. */
export function createRequestConfig<const Locales extends readonly Locale[]>(
  options: RequestConfigOptions<Locales>
) {
  return getRequestConfig(createRequestHandler(options, notFound))
}

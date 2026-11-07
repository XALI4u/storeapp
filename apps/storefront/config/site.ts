import { pageHref, type PageTarget } from "@workspace/theme-contract/routing"
import { storefrontSite as site } from "@workspace/themes/site"

export { site }

export function siteHref(target: PageTarget) {
  return pageHref(site, target)
}

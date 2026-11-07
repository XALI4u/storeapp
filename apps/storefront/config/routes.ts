export { storefrontPaths as routes, privatePages } from "@workspace/themes/site"

export const identityHeadings = {
  login: "signIn",
  register: "signUp",
  account: "title",
} as const
export function isIdentityPage(
  pageId: string
): pageId is keyof typeof identityHeadings {
  return Object.hasOwn(identityHeadings, pageId)
}

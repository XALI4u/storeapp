export type SetupLabels = {
  title: string
  description: string
  begin: string
  pending: string
  complete: string
  name: string
  email: string
  password: string
  passwordHint: string
  storeName: string
  defaultLocale: string
  timeZone: string
  timeZoneHint: string
  selectLocale: string
  linkRequired: string
  closed: string
  done: string
  presentationPending: string
  login: string
  errors: Record<string, string> & { UNAVAILABLE: string }
}

export type PasswordPolicy = { minLength: number; maxLength: number }
export type SetupView = {
  status: "ready" | "closed" | "token-required"
  labels: SetupLabels
  languages: readonly { value: string; label: string }[]
  passwordPolicy: PasswordPolicy
}

import "server-only"
import { emailOTP } from "better-auth/plugins"
import { AuthConfigurationError } from "./config.ts"

export type OtpPurpose =
  "sign-in" | "email-verification" | "forget-password" | "change-email"
export type OtpPolicy = {
  length: number
  expiresIn: number
  allowedAttempts: number
  resendWindow: number
  resendMax: number
}
export type EmailOtpProvider = {
  send(input: { email: string; otp: string; type: OtpPurpose }): Promise<void>
}
// A phone provider must supply verified, canonical identities and an atomic
// challenge service; the pinned phone plugin has no hashed-storage option.
export type PhoneOtpProvider = {
  isCanonical(phoneNumber: string): Promise<boolean>
  issue(input: {
    phoneNumber: string
    purpose: "verify-phone"
    policy: OtpPolicy
  }): Promise<{ challengeId: string }>
  consume(input: {
    challengeId: string
    phoneNumber: string
    code: string
  }): Promise<boolean>
}

export function validateOtpPolicy(policy: OtpPolicy) {
  if (
    !policy ||
    (
      [
        "length",
        "expiresIn",
        "allowedAttempts",
        "resendWindow",
        "resendMax",
      ] as const
    ).some((key) => !Number.isSafeInteger(policy[key]) || policy[key] <= 0)
  )
    throw new AuthConfigurationError("otp")
  return policy
}

/** Preparation seam only: not exported by the package or mounted in either surface. */
export function prepareEmailOtp(
  provider: EmailOtpProvider,
  input: OtpPolicy
): ReturnType<typeof emailOTP> {
  const policy = validateOtpPolicy(input)
  if (typeof provider?.send !== "function")
    throw new AuthConfigurationError("emailOtpProvider")
  return emailOTP({
    sendVerificationOTP: (message) => provider.send(message),
    otpLength: policy.length,
    expiresIn: policy.expiresIn,
    allowedAttempts: policy.allowedAttempts,
    disableSignUp: true,
    storeOTP: "hashed",
    resendStrategy: "rotate",
    sendVerificationOnSignUp: false,
    changeEmail: { enabled: false },
    rateLimit: { window: policy.resendWindow, max: policy.resendMax },
  })
}

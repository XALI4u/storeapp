"use server"

import { cookies } from "next/headers"
import { initializeStorePresentation } from "@/server/store-presentation"
import {
  SetupError,
  SETUP_FIELDS,
  type SetupInput,
} from "@workspace/auth/setup"
import {
  getSetupService,
  SETUP_COOKIE,
  setupClientKey,
  setupCookieOptions,
} from "./server"

function failure(error: unknown) {
  if (error instanceof SetupError)
    return { ok: false, code: error.code } as const
  if (error && typeof error === "object" && "body" in error) {
    const body = error.body as { code?: string } | undefined
    const code = body?.code
    if (
      code &&
      [
        "INVALID_EMAIL",
        "PASSWORD_TOO_SHORT",
        "PASSWORD_TOO_LONG",
        "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
      ].includes(code)
    )
      return { ok: false, code } as const
  }
  return { ok: false, code: "UNAVAILABLE" } as const
}

export async function exchangeSetupToken(raw: string) {
  try {
    const result = await getSetupService().exchange(raw, await setupClientKey())
    ;(await cookies()).set(SETUP_COOKIE, result.session, {
      ...setupCookieOptions(),
      expires: result.expiresAt,
    })
    return { ok: true } as const
  } catch (error) {
    return failure(error)
  }
}

export async function completeSetup(form: FormData) {
  try {
    const session = (await cookies()).get(SETUP_COOKIE)?.value
    if (!session) throw new SetupError("INVALID")
    const fields = SETUP_FIELDS
    const values = fields.map((field) => form.get(field))
    if (values.some((value) => typeof value !== "string"))
      throw new SetupError("INVALID_DATA")
    const input = Object.fromEntries(
      fields.map((field, index) => [field, values[index]])
    ) as SetupInput
    await getSetupService().complete(session, input, await setupClientKey())
    ;(await cookies()).set(SETUP_COOKIE, "", {
      ...setupCookieOptions(),
      maxAge: 0,
    })
    // Ownership is already committed. A presentation/cache failure must never
    // ask the owner to repeat account creation; admin can explicitly resume it.
    let presentationPending = true
    try {
      presentationPending = (await initializeStorePresentation()) !== "saved"
    } catch {
      /* Resume from admin /themes. */
    }
    return { ok: true, presentationPending } as const
  } catch (error) {
    return failure(error)
  }
}

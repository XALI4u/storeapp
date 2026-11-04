"use server"
import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { isCapability } from "@workspace/auth/access"
import type { ActionFormState } from "@workspace/ui/compositions/action-form"
import { getAdminAuth } from "@/features/auth/server"
export async function issueKey(
  _state: ActionFormState,
  form: FormData
): Promise<ActionFormState> {
  const scopes = form.getAll("scopes")
  if (!scopes.every(isCapability)) return { error: "invalid" }
  try {
    const result = await getAdminAuth().issueApiKey(await headers(), scopes)
    revalidatePath("/[locale]/api-keys", "page")
    return { secret: result.key }
  } catch {
    return { error: "failed" }
  }
}
export async function revokeKey(
  id: string,
  _state: ActionFormState,
  _form: FormData
): Promise<ActionFormState> {
  try {
    await getAdminAuth().revokeApiKey(await headers(), id)
  } catch {
    return { error: "failed" }
  }
  revalidatePath("/[locale]/api-keys", "page")
  return { success: true }
}

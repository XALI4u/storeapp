"use server"
import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { isCapability } from "@workspace/auth/access"
import type { ActionFormState } from "@workspace/ui/compositions/action-form"
import type { IdentityFormState } from "@workspace/ui/compositions/identity-form"
import { getAdminAuth } from "@/features/auth/server"

export async function updateGrants(
  userId: string,
  _state: ActionFormState,
  form: FormData
): Promise<ActionFormState> {
  const capabilities = form.getAll("capabilities")
  if (!capabilities.every(isCapability)) return { error: "invalid" }
  try {
    await getAdminAuth().setCapabilities(await headers(), userId, capabilities)
  } catch {
    return { error: "failed" }
  }
  revalidatePath("/[locale]/users/[id]", "page")
  return { success: true }
}
export async function changeBan(
  userId: string,
  banned: boolean,
  _state: ActionFormState,
  _form: FormData
): Promise<ActionFormState> {
  if (typeof banned !== "boolean") return { error: "invalid" }
  try {
    await getAdminAuth().setUserBanned(await headers(), userId, banned)
  } catch {
    return { error: "failed" }
  }
  revalidatePath("/[locale]/users/[id]", "page")
  return { success: true }
}
export async function revokeSession(
  userId: string,
  sessionId: string,
  _state: ActionFormState,
  _form: FormData
): Promise<ActionFormState> {
  try {
    await getAdminAuth().revokeUserSession(await headers(), userId, sessionId)
  } catch {
    return { error: "failed" }
  }
  revalidatePath("/[locale]/users/[id]", "page")
  return { success: true }
}
export async function saveProfile(
  _state: IdentityFormState,
  form: FormData
): Promise<IdentityFormState> {
  const name = form.get("name"),
    username = form.get("username")
  if (typeof name !== "string" || typeof username !== "string")
    return { error: "invalid" }
  try {
    await getAdminAuth().requireAccess(await headers(), [])
    await getAdminAuth().updateProfile(await headers(), {
      name,
      ...(username ? { username } : {}),
    })
  } catch {
    return { error: "invalid" }
  }
  revalidatePath("/[locale]/account", "page")
  return { success: true }
}

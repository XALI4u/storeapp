import { cookies } from "next/headers"
import { connection } from "next/server"
import { getSetupLabels } from "../messages"
import {
  getSetupService,
  getSetupPasswordPolicy,
  SETUP_COOKIE,
} from "@/features/setup/server"
import { SetupForm } from "@/features/setup/components/setup-form"
import { localeOptions } from "@/i18n/config"

export async function SetupScreen() {
  await connection()
  const session = (await cookies()).get(SETUP_COOKIE)?.value
  const status = await getSetupService().status(session)
  const passwordPolicy = getSetupPasswordPolicy()
  return (
    <SetupForm
      status={status}
      passwordPolicy={passwordPolicy}
      languages={localeOptions}
      labels={await getSetupLabels(passwordPolicy)}
    />
  )
}

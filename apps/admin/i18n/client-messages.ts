import "server-only"
import { getMessages } from "@workspace/i18n/server"

/** Only shared client controls belong in the root payload; features pass their DTOs. */
export async function getClientMessages() {
  const messages = await getMessages()
  return {
    AdminShell: messages.AdminShell,
    LocaleSwitcher: messages.LocaleSwitcher,
    ThemeSwitcher: messages.ThemeSwitcher,
    Dashboard: { metrics: messages.Dashboard.metrics },
    Auth: { loadError: messages.Auth.loadError, retry: messages.Auth.retry },
  }
}

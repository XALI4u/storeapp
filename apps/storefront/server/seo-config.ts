import "server-only"
import { readSeoConfig } from "@/features/seo/config"

export function getSeoConfig() {
  return readSeoConfig(process.env)
}

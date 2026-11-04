import type { BetterAuthPlugin } from "better-auth"
import { ACCESS_GRANTS_COLLECTION } from "../access.ts"
import { INSTALLATION_COLLECTION } from "@workspace/database/store-contract"

export {
  INSTALLATION_COLLECTION,
  INSTALLATION_KEY,
} from "@workspace/database/store-contract"

export const storeSchemaPlugin = {
  id: "store-installation-schema",
  schema: {
    // Reserved phone identity schema. No sending/verification endpoint is mounted.
    user: {
      fields: {
        phoneNumber: {
          type: "string",
          required: false,
          unique: true,
          input: false,
        },
        phoneNumberVerified: { type: "boolean", required: false, input: false },
      },
    },
    accessGrant: {
      modelName: ACCESS_GRANTS_COLLECTION,
      fields: {
        userId: { type: "string", required: true, unique: true, input: false },
        capabilities: { type: "string[]", required: true, input: false },
        disabled: { type: "boolean", required: true, input: false },
      },
    },
    storeInstallation: {
      modelName: INSTALLATION_COLLECTION,
      fields: {
        key: { type: "string", required: true, unique: true, input: false },
        status: { type: "string", required: true, input: false },
        generation: { type: "number", required: true, input: false },
        tokenDigest: { type: "string", input: false, returned: false },
        tokenExpiresAt: { type: "date", input: false, returned: false },
        setupSessionDigest: { type: "string", input: false, returned: false },
        setupSessionExpiresAt: { type: "date", input: false, returned: false },
        ownerId: { type: "string", input: false },
        storeName: { type: "string", input: false },
        defaultLocale: { type: "string", input: false },
        timeZone: { type: "string", input: false },
        completedAt: { type: "date", input: false },
      },
    },
  },
} satisfies BetterAuthPlugin

import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { betterAuth } from "better-auth"
import { getCurrentAdapter } from "@better-auth/core/context"
import { getDatabase } from "@workspace/database/server"
import { createAdminAuth } from "../server.ts"
import { OWNER_CAPABILITIES } from "../access.ts"
import { createRateLimitStorage } from "../rate-limit.ts"
import type { AuthConfig } from "../config.ts"
import type { SetupPolicy } from "./policy.ts"
import { INSTALLATION_COLLECTION, INSTALLATION_KEY } from "./schema.ts"

// Version-one tokens contain 256 random bits, encoded as unpadded base64url.
const TOKEN_BYTES = 32
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex")
const token = () => randomBytes(TOKEN_BYTES).toString("base64url")

type Installation = {
  key: string
  status: "pending" | "complete"
  generation: number
  tokenDigest: string | null
  tokenExpiresAt: Date | null
  setupSessionDigest: string | null
  setupSessionExpiresAt: Date | null
  ownerId?: string
  storeName?: string
  defaultLocale?: string
  timeZone?: string
  completedAt?: Date
}

export const SETUP_FIELDS = [
  "name",
  "email",
  "password",
  "storeName",
  "defaultLocale",
  "timeZone",
] as const
export type SetupInput = Record<(typeof SETUP_FIELDS)[number], string>

type SetupErrorCode =
  | "CLOSED"
  | "INVALID"
  | "ACTIVE_LINK"
  | "RATE_LIMITED"
  | "INVALID_DATA"
  | "INVALID_LOCALE"
  | "INVALID_TIME_ZONE"
export class SetupError extends Error {
  readonly code: SetupErrorCode
  constructor(code: SetupErrorCode) {
    super(code)
    this.name = "SetupError"
    this.code = code
  }
}

export function createSetupService(
  config: AuthConfig,
  policy: SetupPolicy,
  options: {
    supportedLocales: readonly string[]
    checkpoint?: (
      stage: "after-user" | "after-grant" | "after-installation"
    ) => void
  }
) {
  const { client } = getDatabase(config.database)
  const db = client.db(config.database.name, { readPreference: "primary" })
  const installations = db.collection<Installation>(INSTALLATION_COLLECTION)
  const limiter = createRateLimitStorage(db, config.secret, "store-setup")
  const { auth } = createAdminAuth(config)
  const rate = { window: policy.rateWindowSeconds, max: policy.rateMax }

  async function limit(key: string) {
    await client.connect()
    if (!(await limiter.consume(key, rate)).allowed)
      throw new SetupError("RATE_LIMITED")
  }

  async function status(session?: string) {
    await client.connect()
    const installation = await installations.findOne({ key: INSTALLATION_KEY })
    if (!installation || installation.status === "complete")
      return "closed" as const
    if (
      session &&
      TOKEN_PATTERN.test(session) &&
      installation.setupSessionDigest === digest(session) &&
      installation.setupSessionExpiresAt &&
      installation.setupSessionExpiresAt > new Date()
    )
      return "ready" as const
    return "token-required" as const
  }

  return {
    status,
    /** Called by a trusted operator/deployment tool, never a public route. */
    async issue() {
      await client.connect()
      const current = await installations.findOne({ key: INSTALLATION_KEY })
      if (current?.status === "complete") throw new SetupError("CLOSED")
      const now = new Date()
      if (
        (current?.tokenExpiresAt && current.tokenExpiresAt > now) ||
        (current?.setupSessionExpiresAt && current.setupSessionExpiresAt > now)
      )
        throw new SetupError("ACTIVE_LINK")
      const raw = token()
      const data: Installation = {
        key: INSTALLATION_KEY,
        status: "pending",
        generation: (current?.generation ?? 0) + 1,
        tokenDigest: digest(raw),
        tokenExpiresAt: new Date(now.getTime() + policy.tokenTtlSeconds * 1000),
        setupSessionDigest: null,
        setupSessionExpiresAt: null,
      }
      if (current) {
        const result = await installations.updateOne(
          {
            key: INSTALLATION_KEY,
            status: "pending",
            generation: current.generation,
          },
          { $set: data }
        )
        if (!result.modifiedCount) throw new SetupError("ACTIVE_LINK")
      } else {
        try {
          await installations.insertOne(data)
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === 11000)
            throw new SetupError("ACTIVE_LINK")
          throw error
        }
      }
      return raw
    },
    async exchange(raw: string, clientKey: string) {
      await limit(`exchange:${clientKey}`)
      if (!TOKEN_PATTERN.test(raw)) throw new SetupError("INVALID")
      const session = token()
      const expiresAt = new Date(Date.now() + policy.sessionTtlSeconds * 1000)
      const result = await installations.findOneAndUpdate(
        {
          key: INSTALLATION_KEY,
          status: "pending",
          tokenDigest: digest(raw),
          tokenExpiresAt: { $gt: new Date() },
        },
        {
          $set: {
            tokenDigest: null,
            tokenExpiresAt: null,
            setupSessionDigest: digest(session),
            setupSessionExpiresAt: expiresAt,
          },
        },
        { returnDocument: "after" }
      )
      if (!result) throw new SetupError("INVALID")
      return { session, expiresAt }
    },
    async complete(session: string, input: SetupInput, clientKey: string) {
      await limit(`complete:${clientKey}`)
      if (!TOKEN_PATTERN.test(session) || (await status(session)) !== "ready")
        throw new SetupError("INVALID")
      if (
        SETUP_FIELDS.some(
          (field) => typeof input[field] !== "string" || !input[field].trim()
        )
      )
        throw new SetupError("INVALID_DATA")
      if (!options.supportedLocales.includes(input.defaultLocale))
        throw new SetupError("INVALID_LOCALE")
      let timeZone: string
      try {
        timeZone = new Intl.DateTimeFormat(undefined, {
          timeZone: input.timeZone.trim(),
        }).resolvedOptions().timeZone
      } catch {
        throw new SetupError("INVALID_TIME_ZONE")
      }
      // signUpEmail owns hashing/credential creation and its encompassing transaction.
      // This documented database hook uses the current public transaction adapter.
      const bootstrap = betterAuth({
        ...auth.options,
        // Private instance; the transaction below is the sole registration entry.
        hooks: undefined,
        emailAndPassword: {
          ...auth.options.emailAndPassword,
          disableSignUp: false,
          autoSignIn: false,
        },
        databaseHooks: {
          account: {
            create: {
              before: async (account, context) => {
                if (account.providerId !== "credential" || !context)
                  throw new SetupError("INVALID")
                const adapter = await getCurrentAdapter(context.context.adapter)
                const where = [
                  { field: "key", value: INSTALLATION_KEY },
                  { field: "status", value: "pending" },
                  { field: "setupSessionDigest", value: digest(session) },
                  {
                    field: "setupSessionExpiresAt",
                    operator: "gt" as const,
                    value: new Date(),
                  },
                ]
                const installation = await adapter.findOne({
                  model: "storeInstallation",
                  where,
                })
                if (!installation) throw new SetupError("INVALID")
                options.checkpoint?.("after-user")
                await adapter.create({
                  model: "accessGrant",
                  data: {
                    userId: account.userId,
                    capabilities: [...OWNER_CAPABILITIES],
                    disabled: false,
                  },
                })
                options.checkpoint?.("after-grant")
                const updated = await adapter.update({
                  model: "storeInstallation",
                  where,
                  update: {
                    status: "complete",
                    ownerId: account.userId,
                    completedAt: new Date(),
                    storeName: input.storeName.trim(),
                    defaultLocale: input.defaultLocale,
                    timeZone,
                    setupSessionDigest: null,
                    setupSessionExpiresAt: null,
                    tokenDigest: null,
                    tokenExpiresAt: null,
                  },
                })
                if (!updated) throw new SetupError("INVALID")
                options.checkpoint?.("after-installation")
              },
            },
          },
        },
      })
      const result = await bootstrap.api.signUpEmail({
        body: {
          name: input.name.trim(),
          email: input.email.trim(),
          password: input.password,
        },
      })
      return { ownerId: result.user.id }
    },
  }
}

import "server-only"
import { MongoServerError, type Db } from "mongodb"
import { credentialVault, type CredentialVault } from "./credential-vault.ts"
import { isRecord } from "./record.ts"

export type ConnectionFields<Key extends string = string> = {
  // Existing records keep their original identifier and authenticated encryption context.
  legacyRecordId?: string
  secrets: readonly Key[]
  optionalSecrets?: readonly Key[]
  options: readonly Key[]
}
export type ConnectionDraft = {
  options: Record<string, string>
  secrets: Record<string, string>
  input: Record<string, unknown>
  previousSecrets: Record<string, string> | null
  previousOptions?: Record<string, string>
}

type ProviderRow = {
  _id: string
  revision: number
  options: Record<string, string>
  sealed: ReturnType<CredentialVault["seal"]>
  updatedAt: Date
  updatedBy: string
}
const records = (db: Db) =>
  db.collection<ProviderRow>("sandboxProviderConnections")
const context = (
  db: Db,
  row: Pick<ProviderRow, "_id" | "revision" | "options">
) => ({
  database: db.databaseName,
  gateway: row._id,
  environment: "test",
  accountId: row._id,
  revision: row.revision,
  options: JSON.stringify(Object.entries(row.options).sort()),
})

export class ProviderConnectionError extends Error {
  readonly code: "invalid" | "conflict" | "verificationFailed" | "unavailable"

  constructor(code: ProviderConnectionError["code"]) {
    super(code)
    this.code = code
  }
}

export function stringField(value: unknown, max: number) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\p{Cc}]/u.test(value)
  )
    throw new ProviderConnectionError("invalid")
  return value.trim()
}

export function createConnectionStore<
  const Registry extends Record<string, ConnectionFields>,
>(scope: string, providerFields: Registry) {
  type ConnectedProvider = keyof Registry & string
  type Fields<P extends ConnectedProvider> = Registry[P]
  type Options<P extends ConnectedProvider> = Record<
    Fields<P>["options"][number],
    string
  >
  type Secrets<P extends ConnectedProvider> = Record<
    Fields<P>["secrets"][number],
    string
  >
  function fieldsFor(provider: ConnectedProvider): ConnectionFields {
    if (!isConnectedProvider(provider))
      throw new ProviderConnectionError("invalid")
    return providerFields[provider]!
  }

  function recordId(provider: ConnectedProvider) {
    return fieldsFor(provider).legacyRecordId ?? scope + ":" + provider
  }

  function isConnectedProvider(value: unknown): value is ConnectedProvider {
    return typeof value === "string" && Object.hasOwn(providerFields, value)
  }

  async function providerConnectionStatus<P extends ConnectedProvider>(
    db: Db,
    provider: P
  ) {
    const fields = fieldsFor(provider)
    const row = await records(db).findOne(
      { _id: recordId(provider) },
      { projection: { revision: 1, options: 1 } }
    )
    return row
      ? {
          revision: row.revision,
          options: Object.fromEntries(
            fields.options.map((key) => [key, row.options[key]])
          ) as Options<P>,
        }
      : null
  }

  function secretFields<P extends ConnectedProvider>(
    provider: P,
    value: unknown
  ): Secrets<P> {
    if (!isRecord(value)) throw new ProviderConnectionError("invalid")
    return Object.fromEntries(
      fieldsFor(provider).secrets.map((key) => [
        key,
        stringField(value[key], 2048),
      ])
    ) as Secrets<P>
  }

  async function readProviderConnection<P extends ConnectedProvider>(
    db: Db,
    vault: CredentialVault | null,
    provider: P
  ) {
    if (!isConnectedProvider(provider))
      throw new ProviderConnectionError("invalid")
    if (!vault) return null
    if (vault.scope !== scope) throw new ProviderConnectionError("invalid")
    const row = await records(db).findOne({ _id: recordId(provider) })
    if (!row) return null
    return {
      revision: row.revision,
      ...secretFields(provider, vault.open(context(db, row), row.sealed)),
      ...(row.options as Options<P>),
    }
  }

  async function saveProviderConnection(
    db: Db,
    vault: CredentialVault,
    provider: ConnectedProvider,
    revision: unknown,
    input: unknown,
    actor: string,
    verify: (draft: ConnectionDraft) => Promise<void>
  ) {
    if (
      vault.scope !== scope ||
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      !isRecord(input)
    )
      throw new ProviderConnectionError("invalid")
    const current = await records(db).findOne({ _id: recordId(provider) })
    if ((current?.revision ?? 0) !== revision)
      throw new ProviderConnectionError("conflict")
    const previous = current
      ? secretFields(provider, vault.open(context(db, current), current.sealed))
      : null
    const old = previous as Record<string, string> | null
    const { secrets: secretKeys, options: optionKeys } = fieldsFor(provider)
    const secrets = Object.fromEntries(
      secretKeys.map((key) => [
        key,
        stringField(input[key] ?? "", 2048) || old?.[key] || "",
      ])
    )
    const options = Object.fromEntries(
      optionKeys.map((key) => [key, stringField(input[key] ?? "", 256)])
    )
    try {
      await verify({
        options,
        secrets,
        input,
        previousSecrets: old,
        previousOptions: current?.options,
      })
    } catch (error) {
      if (error instanceof ProviderConnectionError) throw error
      throw new ProviderConnectionError("verificationFailed")
    }
    const next = { _id: recordId(provider), revision: revision + 1, options }
    try {
      const updated = await records(db).updateOne(
        { _id: next._id, revision },
        {
          $set: {
            revision: next.revision,
            options,
            sealed: vault.seal(context(db, next), secrets),
            updatedBy: actor,
            updatedAt: new Date(),
          },
        },
        { upsert: revision === 0 }
      )
      if (!updated.matchedCount && !updated.upsertedCount)
        throw new ProviderConnectionError("conflict")
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        throw new ProviderConnectionError("conflict")
      throw error
    }
  }

  return {
    vault: (
      env: Parameters<typeof credentialVault>[0]
    ): CredentialVault | null => credentialVault(env, scope),
    isConnectedProvider,
    providerConnectionStatus,
    readProviderConnection,
    saveProviderConnection,
  }
}

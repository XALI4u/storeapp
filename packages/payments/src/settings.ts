import "server-only"

import { MongoServerError, type Db } from "mongodb"
import {
  addonGateways,
  isPrimaryGateway,
  paymentGateways,
  type PaymentSettings,
  type PaymentSettingsRecord,
} from "./gateways.ts"

type StoredSettings = {
  _id: string
  revision: number
  settings: PaymentSettings
}
const SETTINGS_ID = "checkout"

export class PaymentSettingsError extends Error {
  readonly code: "invalid" | "conflict" | "primaryRequired" | "methodRequired"

  constructor(code: PaymentSettingsError["code"]) {
    super(code)
    this.name = "PaymentSettingsError"
    this.code = code
  }
}

export function validatePaymentSettings(input: {
  primary: unknown
  methods: readonly unknown[]
  addons: readonly unknown[]
}): PaymentSettings {
  if (
    new Set(input.methods).size !== input.methods.length ||
    new Set(input.addons).size !== input.addons.length
  )
    throw new PaymentSettingsError("invalid")
  const addons = addonGateways.filter((id) => input.addons.includes(id))
  if (addons.length !== input.addons.length)
    throw new PaymentSettingsError("invalid")
  if (input.primary === null) {
    if (addons.length) throw new PaymentSettingsError("primaryRequired")
    if (input.methods.length) throw new PaymentSettingsError("invalid")
    return { primary: null, addons }
  }
  if (!isPrimaryGateway(input.primary))
    throw new PaymentSettingsError("invalid")
  const methods = paymentGateways[input.primary].methods.filter((id) =>
    input.methods.includes(id)
  )
  if (methods.length !== input.methods.length)
    throw new PaymentSettingsError("invalid")
  if (!methods.length) throw new PaymentSettingsError("methodRequired")
  return { primary: { gateway: input.primary, methods }, addons }
}

function records(db: Db) {
  return db.collection<StoredSettings>("paymentSettings")
}

export async function readPaymentSettings(
  db: Db
): Promise<PaymentSettingsRecord> {
  const row = await records(db).findOne({ _id: SETTINGS_ID })
  return row
    ? { revision: row.revision, settings: row.settings }
    : { revision: 0, settings: null }
}

export async function savePaymentSettings(
  db: Db,
  revision: number,
  input: Parameters<typeof validatePaymentSettings>[0]
): Promise<PaymentSettingsRecord> {
  if (!Number.isSafeInteger(revision) || revision < 0)
    throw new PaymentSettingsError("invalid")
  const settings = validatePaymentSettings(input)
  try {
    const result = await records(db).findOneAndUpdate(
      { _id: SETTINGS_ID, revision },
      { $set: { settings }, $inc: { revision: 1 } },
      { upsert: revision === 0, returnDocument: "after" }
    )
    if (result) return { revision: result.revision, settings: result.settings }
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000)
      throw error
  }
  throw new PaymentSettingsError("conflict")
}

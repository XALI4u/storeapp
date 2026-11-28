import { AbortTaskRunError, logger, schedules } from "@trigger.dev/sdk"
import { createOrderService } from "@workspace/commerce/orders/server"
import { shippingVault, readProviderConnection } from "@workspace/shipping/connections"
import {
  paymentServiceRequestTimeoutMs,
  requestPaymentReconciliation,
} from "@workspace/payments/payment-admin"
import { listQueuedSandboxShipments, listSandboxShipmentsToSync } from "@workspace/shipping/dispatch"
import { readShippingSettings } from "@workspace/shipping/settings"
import { positiveInteger, sandboxDatabase } from "../src/config.ts"
import { triggerShipment } from "../src/shipment-runs.ts"

async function orders() {
  return createOrderService({ ...(await sandboxDatabase()), env: process.env })
}

function report<T extends { selected: number; failed?: number }>(
  operation: string,
  startedAt: number,
  result: T
) {
  logger.info(operation, { ...result, durationMs: Date.now() - startedAt })
  if (result.failed) throw new Error(operation + "_FAILED")
  return result
}

function requireDevelopment(environment: string) {
  if (environment !== "DEVELOPMENT")
    throw new AbortTaskRunError("COMMERCE_JOBS_REQUIRE_DEVELOPMENT")
}

export const expireStockHolds = schedules.task({
  id: "expire-stock-holds",
  concurrency: { total: 1 },
  run: async (_payload, { ctx }) => {
    requireDevelopment(ctx.environment.type)
    const startedAt = Date.now()
    const limit = positiveInteger("COMMERCE_HOLD_BATCH_SIZE")
    const result = await (await orders()).expireDueHolds(limit)
    return report("expire-stock-holds", startedAt, result)
  },
})

export const reconcilePayments = schedules.task({
  id: "reconcile-sandbox-payments",
  concurrency: { total: 1 },
  run: async (_payload, { ctx, signal }) => {
    requireDevelopment(ctx.environment.type)
    const startedAt = Date.now()
    if (!process.env.PAYMENT_JOBS_PRIVATE_KEY)
      throw new AbortTaskRunError("PAYMENT_JOBS_IDENTITY_REQUIRED")
    const limit = positiveInteger("COMMERCE_PAYMENT_BATCH_SIZE")
    const lookbackMinutes = positiveInteger("COMMERCE_PAYMENT_LOOKBACK_MINUTES")
    const timeoutMs = positiveInteger("COMMERCE_PAYMENT_TIMEOUT_MS")
    const { db } = await sandboxDatabase()
    const result = await requestPaymentReconciliation(
      process.env,
      {
        database: db.databaseName,
        limit,
        lookbackMinutes,
        timeoutMs: Math.min(timeoutMs, paymentServiceRequestTimeoutMs),
      },
      AbortSignal.any([signal, AbortSignal.timeout(paymentServiceRequestTimeoutMs)])
    )
    logger.info("reconcile-sandbox-payments", { ...result, durationMs: Date.now() - startedAt })
    if (result.failed) throw new Error("RECONCILE_SANDBOX_PAYMENTS_FAILED")
    return result
  },
})

export const reconcileShipments = schedules.task({
  id: "reconcile-sandbox-shipments",
  concurrency: { total: 1 },
  run: async (_payload, { ctx, signal }) => {
    requireDevelopment(ctx.environment.type)
    const startedAt = Date.now()
    const limit = positiveInteger("COMMERCE_SHIPMENT_BATCH_SIZE")
    const { db } = await sandboxDatabase()
    const [{ settings }, connection] = await Promise.all([
      readShippingSettings(db),
      readProviderConnection(db, shippingVault(process.env), "oto"),
    ])
    if (!connection) throw new AbortTaskRunError("OTO_SANDBOX_NOT_CONFIGURED")
    const oto = settings?.providers?.oto
    if (!oto) throw new AbortTaskRunError("OTO_SANDBOX_SETTINGS_REQUIRED")
    const [queued, active] = await Promise.all([
      oto.enabled ? listQueuedSandboxShipments(db, limit) : [],
      listSandboxShipmentsToSync(db, limit),
    ])
    signal.throwIfAborted()
    const requests = new Set(queued.map(({ _id }) => _id))
    const dispatched = await Promise.allSettled([
      ...queued.map(({ _id: id, revision }) =>
        triggerShipment({ id, kind: "request", revision }, ctx.run.id + ":" + revision)),
      ...active.filter(({ _id }) => !requests.has(_id)).map(({ _id: id }) =>
        triggerShipment({ id, kind: "sync", maintenance: true }, ctx.run.id)),
    ])
    return report("reconcile-sandbox-shipments", startedAt, {
      selected: dispatched.length,
      failed: dispatched.filter((result) => result.status === "rejected").length,
    })
  },
})

# Commerce jobs

Checkout selects eligible payment methods, validates the cart, requests a shipping
quote and starts the payment session in the storefront request. Webhook handlers
authenticate the notification and commit its result before acknowledging it.
Admin checks permissions and records shipment requests before handing them to
the worker. Shipment creation, cancellation, tracking and scheduled recovery run
in Trigger.dev. Both runtimes use the shipping package's registered provider.

The Trigger.dev 4.8.7 worker schedules three independent operations:

| Task                          | Domain operation                                                                                                                                                                           | Metrics                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `expire-stock-holds`          | Release due stock holds in MongoDB transactions                                                                                                                                            | Selected, released, duration                                         |
| `reconcile-sandbox-payments`  | Read recent unresolved Sandbox orders for connected payment providers, recent Stripe first-payment attempts, and due Stripe renewals. A verified order capture after expiration enters merchant review. | Per-provider reconciliation results, failure counts and duration     |
| `reconcile-sandbox-shipments` | Dispatch recovery and tracking runs for pending OTO Sandbox shipments. | Selected runs, failures and duration |

Run `pnpm dev:jobs` from the store workspace to start the worker in
**Development**. The command uses the CLI version pinned by the worker SDK
and grants pnpm permission to build the CLI's native dependencies for that invocation.
Sign in when the CLI asks.

The installed Trigger.dev skills live in `.agents/skills`. For task authoring,
follow their references to the documentation bundled with the pinned SDK.

Set the project reference and job limits once in the root `.env.local`.
The launcher selects the worker's MongoDB settings, OTO vault key ring and
payment reconciliation identity from the same file. Worker process settings take precedence when supplied
explicitly. The same launcher can use an isolated development database for tests.

Example settings for the root file:

```dotenv
TRIGGER_PROJECT_REF=proj_your_project_ref
COMMERCE_JOB_MAX_SECONDS=60
COMMERCE_HOLD_BATCH_SIZE=10
COMMERCE_PAYMENT_BATCH_SIZE=10
COMMERCE_PAYMENT_LOOKBACK_MINUTES=60
COMMERCE_PAYMENT_TIMEOUT_MS=15000
COMMERCE_SHIPMENT_BATCH_SIZE=10
```

Run `pnpm catalog:items:initialize` once when preparing the local database.
Attach the desired schedules to the tasks in the Development dashboard.
The payment lookback bounds scheduled reads. Verified payment notifications
and direct reconciliation still handle older attempts.

Each scheduled task runs one batch at a time. Failed batches are eligible for Trigger.dev
retry. The domain services rotate recently attempted records so an unavailable
record cannot block the rest of the queue. A provider lookup that returns 404
for a Moyasar attempt may mean the customer left before creating a payment.
It is counted separately and does not release a hold on its own.

### Payment reconciliation

Connect the Sandbox payment providers from Admin on the same database used by the
storefront. Create a dedicated Ed25519 key pair. Set `PAYMENT_JOBS_PRIVATE_KEY`
in the worker only (base64url PKCS#8 DER) and `PAYMENT_JOBS_PUBLIC_KEY` in the
storefront only (base64url SPKI DER). Set the worker's `STOREFRONT_URL` to the
local storefront origin. Run the existing index initializer. The worker uses
the signed reconciliation endpoint, and payment credentials are read from the
storefront's existing vault. The database name must match across both processes.

For a smoke test, leave the Development worker running. Trigger a run, record
its run ID, and close only the initiating client. Check the run in the dashboard
and inspect the isolated database for the expected change. Retry or replay the
same operation and confirm that stock, fulfillment, shipment and invoice records
have no duplicate effects. Keep the run IDs and observed counts for verification.

[Triggering and observing a Development run](https://trigger.dev/docs/cli-tasks-commands)

### OTO shipment creation

Set `TRIGGER_SECRET_KEY` in the root `.env.local` to the Development
secret for the same Trigger.dev project and restart Admin. The CLI signs the
local worker in separately. Keep the worker and Admin on the same local MongoDB
database and configure the existing OTO Sandbox token.

Admin saves an authorized shipment request in MongoDB and immediately starts
`process-sandbox-shipment`. Sync and cancellation also start this task. The
`reconcile-sandbox-shipments` schedule dispatches the same task for recovery and
tracking. Run the index initializer before activating the schedule.

The order page subscribes to updates tagged for that order through an
authenticated server endpoint. The worker emits a change after writing MongoDB.
Admin then reads the current state from MongoDB. OTO webhook notifications also
emit through the task after their transaction commits.

The worker reads current OTO settings and the paid order snapshot. It keeps the
shipment claim across an uncertain OTO response and checks the same merchant
reference on retry. A missing shipment identifier after an uncertain response
keeps the shipment under reconciliation. A definitively rejected request is
shown in Admin and can be resubmitted after review. The pending request's
contact details are removed when processing finishes or a rejection is recorded.

[Trigger.dev Realtime](https://trigger.dev/docs/realtime/backend/subscribe) ·
[Schedule setup](https://trigger.dev/docs/tasks/scheduled) ·
[Worker configuration](https://trigger.dev/docs/config/config-file)

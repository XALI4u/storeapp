# Checkout Sandbox

Run the storefront in local development with the local MongoDB replica set.
Prepare any new indexes with `pnpm catalog:items:initialize`. Use a test customer,
published products, stock, and a market matching the configured currency. In
`.env.local` at the workspace root, set `CHECKOUT_TEST_CURRENCY` and
`CHECKOUT_TEST_TAX_MINOR`. For the local shipping simulation set
`CHECKOUT_TEST_SHIPPING_MINOR`; for OTO use the shipping setup and connection in Admin.

Save one primary gateway in Admin → Payments. Enable Tabby or Tamara as add-ons.
Use an HTTPS storefront origin for the installment gateways and register only the
test endpoints on the matching Sandbox accounts. The browser return must reach
the same storefront origin where the test customer signed in. Use real test
account details, a structured OTO address, and at least one ready stock item for
installment orders. Tabby needs a published category per product. Tamara needs
an SKU on each product or selected variant.

| Gateway | Admin Sandbox setup |
| --- | --- |
| Stripe | Connect Stripe and select Cards. Send `checkout.session.completed` and `checkout.session.expired` to `/api/payments/stripe`. |
| Moyasar | Enter the test secret key, publishable key and webhook secret. Register `/api/payments/moyasar` in the Sandbox account. Confirm each wallet supported by the account before enabling it. |
| Tabby | Enter the test key, region, merchant branch code, market and webhook secret. Register `/api/payments/tabby` with the matching `X-Auth-Key`. Confirm immediate capture with Tabby before enabling it. |
| Tamara | Enter the API token, notification token and market. Confirm Auto-capture with Tamara and provide a fully captured Sandbox order from that account. Register the capture and failure events at `/api/payments/tamara`. |

Tamara stays hidden until the merchant confirms Auto-capture and the service
verifies the captured Sandbox order using the configured token. A token or
market change requires new verification to keep Tamara available.

For each gateway, compare the total and currency on the local review, provider
page and receipt. Test a success and a cancelled/expired attempt. On repeated
submission, the store resumes the existing session when it has the link. An
interrupted creation with an unknown result keeps its local claim and does not
open a second external session. Reconcile the provider attempt by the merchant
reference if necessary. A verified capture after the store hold expires is
routed to merchant review.

New payment sessions return through the storefront's localized `payment-return`
page. A return first checks the signed-in owner's local record, then makes one
automatic verification request if required. The server reads the stored provider
reference only and limits concurrent browser-initiated lookups per attempt.
Confirmed orders proceed to the receipt, and confirmed subscriptions proceed to
the account. If confirmation is still pending, the page offers a manual check.
Webhooks continue to process independently of the browser. Keep forwarding
`checkout.session.completed` and the invoice events for Stripe subscriptions.

[Stripe Sessions](https://docs.stripe.com/api/checkout/sessions/create) ·
[Tabby Checkout](https://docs.tabby.ai/api-reference/checkout/session-payload-model) ·
[Tamara Checkout](https://docs.tamara.co/reference/createcheckoutsession) ·
[Tamara Auto-capture](https://docs.tamara.co/reference/authoriseorder)

## Stripe connection

The operator provisions the payment service once. In the storefront server
environment, set `PAYMENT_VAULT_KEYS` to a JSON object mapping key IDs to
independently generated 32-byte random keys encoded as base64url. Set
`PAYMENT_VAULT_ACTIVE_KEY` to the ID used for new writes. Generate a dedicated
Ed25519 pair for requests from Admin. Set `PAYMENT_ADMIN_PRIVATE_KEY` only in
Admin to the base64url-encoded PKCS#8 DER private key and
`PAYMENT_ADMIN_PUBLIC_KEY` in the storefront to the base64url-encoded SPKI DER
public key. Run `pnpm catalog:items:initialize` for the local database. The
Stripe checkout, webhook, and connection management currently use the local
Sandbox guard.

In Admin → Payments → Stripe, enter the Stripe test API key, the signing secret
for the receiving endpoint or active `stripe listen` session, and the supported
currencies. Leave API version blank to use the Stripe account default, or enter a
version to pin it. Saving verifies the key against Stripe and shows the account
ID. The first signed webhook verifies the signing secret in use. Select Stripe
as the primary gateway and enable Cards. Both Checkout and subscription
operations use this connection. For a restricted key, grant the Stripe
capabilities used by the operations you enable, including Subscriptions write
for renewal controls.

Keep a recovery copy of the vault keys apart from database backups. To rotate a
vault key, add a new key ID and make it active, retaining the previous key.
Save the Stripe connection with both secret fields blank to re-encrypt the
stored values under the active key. Keep the keys needed to recover older
backups. The encrypted credentials are bound to the MongoDB database name.
To rotate a provider credential, replace its field in the provider's Admin form.
Blank credential fields retain their stored values. Restarting the apps is
required only when provisioning or changing the infrastructure key rings.

[Stripe API key practices](https://docs.stripe.com/keys-best-practices) ·
[Stripe webhook signatures](https://docs.stripe.com/webhooks/signature)

## Digital downloads

Create a private R2 bucket for sold files, separate from the image library.
Configure `DIGITAL_R2_ENDPOINT`, `DIGITAL_R2_BUCKET`,
`DIGITAL_R2_ACCESS_KEY_ID`, `DIGITAL_R2_SECRET_ACCESS_KEY`, and
`DIGITAL_R2_OPERATION_TIMEOUT_MS` in the root local environment. Both apps use
the same bucket. Admin needs write access and `DIGITAL_MAX_FILE_BYTES`;
storefront needs read access. Set the upload size against the deployment
ingress limit. Keep public access off.

In Admin, create a product, upload its file, publish a digital offer and set
its price. In the store, sign in and buy it through Moyasar Sandbox or Stripe
Sandbox. The purchase skips delivery and OTO, then shows download links after
the confirmed payment in the receipt and account. Try the same link while
signed out or signed in as another customer. Replacing the file affects
future purchases. Older orders keep the version they bought.

## Monthly subscriptions

For a database with the previous single-plan subscription model, stop old
application versions from writing subscriptions and run the migration before
enabling the new version. For the local application use:

```powershell
pnpm orders:maintenance migrate-subscriptions
```

The migration is repeatable. It copies the old offer into the first service,
links existing subscriptions in place, preserves paid dates, invoices and
provider references, and replaces the account-wide uniqueness index with the
per-service index. The automatic deployment initializer creates the new indexes.
Run the migration separately on upgrades of existing databases.

Run `pnpm catalog:items:initialize` to prepare the subscription indexes on the
local replica set. In Admin, set the store's pricing currency, select Stripe
with Cards in Payments, and create services under Subscriptions. Each service
can offer up to three published monthly plans. Set a price, public description,
and member content for each plan. Drafts are visible in Admin. The customer can
subscribe independently to several services, with one plan for each service.
An account needs order read access to list subscriptions and catalog write,
catalog publish and pricing write capabilities to edit the plan.

Save the Stripe connection as described above. Forward `invoice.paid`,
`invoice.payment_failed`,
`customer.subscription.updated`, `customer.subscription.deleted`, and
`checkout.session.expired` to `/api/payments/stripe`. Activate Majlis and sign
in as a test customer. From the plan, start the subscription directly in hosted
Checkout. The return opens the customer account. While payment is pending,
the account refreshes automatically for a short time. If confirmation takes
longer, use the payment status button.

Compare the confirmed paid period and next due date in the account and Admin
Subscriptions. Check that another account cannot see the member content. Advance
the Stripe test clock by one period and verify that the next paid invoice
extends access, a failed payment does not extend it, and cancellation removes
future due dates while preserving the paid period.

From the account, the subscriber can pause or resume collection and cancel
renewal. Admin can perform the same actions through the shared Stripe
connection with orders read and payments write access.

Pause voids invoices generated during the pause. Resume restores collection on
future invoices. Cancellation is scheduled for the end of the current
billing period. These actions preserve the paid entitlement and do not extend
it. After the paid period ends, access requires a newly confirmed payment.

[Stripe Billing events](https://docs.stripe.com/billing/subscriptions/webhooks) ·
[Pausing Stripe payment collection](https://docs.stripe.com/billing/subscriptions/pause-payment) ·
[Stripe test clocks](https://docs.stripe.com/billing/testing/test-clocks/simulate-subscriptions)

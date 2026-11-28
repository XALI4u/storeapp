# Shipping

`@workspace/shipping` defines carrier rates and the packed-parcel input.
`@workspace/shipping/server` creates and validates scoped checkout quotes.
`@workspace/shipping/oto` implements the OTO v2 rate reader. Another carrier
can implement `ShippingQuoteReader` without depending on OTO or Checkout.

## OTO sandbox

Generate a refresh token in the [OTO sandbox](https://support.tryoto.com/sandbox-account-setup).
Construct the reader once per server configuration with `environment: "sandbox"`,
the server-only `refreshToken`, the OTO account's `accountCountry` and
`accountCurrency`, and an operator-configured `timeoutMs`. Refresh tokens are
sent only to the refresh endpoint. The reader shares an in-flight refresh within
its instance and reuses the access token while it can cover the next request.
Each network request has a timeout. A 401 invalidates the token for the next call.

The reader quotes domestic doorstep deliveries within the configured account
country using OTO's carrier rates. The caller provides packed dimensions in
millimetres and both weights in grams. The adapter converts units and sends the
greater weight. OTO's documented response example omits currency, so an
unlabelled amount is accepted only when the requested currency matches the
explicitly configured account currency. An explicit response currency must
match the requested currency. Confirm the configured currency in the sandbox.

[OTO API v2](https://apis.tryoto.com/) · [Authorization](https://support.tryoto.com/authorization) · [Rate request and response](https://support.tryoto.com/how-to-check-oto-delivery-fees)

## Checkout integration

1. Fulfillment identifies the lines that require shipment and resolves the
   configured origin and packed parcels. The current reader takes a group of
   identical parcels. The caller owns packing and the volumetric weight policy.
2. Checkout resolves the current user's cart, market and structured delivery
   address on the server. The quote scope includes cart and address revisions,
   the market, currency, route, parcels and shipping settings revision.
3. With an explicit validity period, Checkout stores the quote server-side and
   issues an opaque quote ID. The browser submits only the quote ID and selected
   provider and option. Checkout loads the owned quote and compares its scope
   with the current data before creating the order. A changed scope or expired
   quote requires a new selection. An empty result means no available option.
4. A carrier rate describes the carrier's cost. Checkout applies the approved
   customer fee policy and snapshots the validated destination, provider,
   option, currency and amounts in the order. Any shipment creation belongs
   to a separate fulfillment operation after verified payment and when the
   parcels are ready. Orders needing payment reconciliation stay out of that
   operation.

## Store setup

1. Provision the independent shipping key ring using `SHIPPING_VAULT_KEYS` and
   `SHIPPING_VAULT_ACTIVE_KEY` in the root `.env.local`, then start the apps and worker.
2. In Admin → Settings → Shipping, save the dispatch address. In the OTO card,
   enter the sandbox account currency, the carrier's volumetric divisor in
   cm³/kg, the request timeout in milliseconds and the quote validity in
   seconds. Save the OTO Sandbox refresh token in its connection form and enable OTO Sandbox. Shipping settings use `shipping:read` and
   `shipping:write`. Editing parcel dimensions uses the product capabilities.
3. In the product editor, save the measurements of one packed unit in grams
   and millimetres. For now, the OTO option can quote a group of identical
   packed units. A cart with missing or incompatible parcel dimensions
   requires attention before payment.
4. In Checkout with a test customer, enter an address in the cart's market and
   choose a returned carrier service. The sandbox transfers that service's cost
   to the checkout. The paid order keeps the selected carrier, both amounts,
   delivery address, origin and packed parcel. The card in Admin controls test
   checkout only. Existing Moyasar test payment settings and tax still apply.

## OTO fulfillment boundaries

| Responsibility              | OTO v2                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store and warehouse mapping | A pickup location has its own code. Keep it separate from the provider connection and map it to the dispatch location when enabling shipment creation. [Pickup locations](https://support.tryoto.com/pickup-locations)                                                                                                                                                                                                                      |
| Carrier rates               | The current integration reads OTO rates. OTO also offers a separate path for contracts owned by the merchant. An adapter for a direct carrier can implement the same rate interface. [Rates and contracts](https://support.tryoto.com/flexible-shipping-solutions-with-oto-aggregator-integrator-models)                                                                                                                                    |
| Fulfillment after payment   | Create the OTO order with a stable store order reference and verified sender/recipient details. When the items are packed and ready, use the chosen delivery option to create a shipment. Treat an ambiguous response as a lookup/reconciliation before retrying. [Create order](https://support.tryoto.com/how-to-create-an-order-thru-oto-apis) · [Create shipment](https://support.tryoto.com/how-to-create-a-forward-shipment-via-apis) |
| Tracking and labels         | Store provider shipment identifiers on the fulfillment record. Verify notifications and deduplicate them before applying tracking changes. [Tracking](https://support.tryoto.com/tracking-apis) · [Labels](https://support.tryoto.com/how-to-get-label) · [Webhooks](https://support.tryoto.com/how-to-create-a-webhook)                                                                                                                    |

## Sandbox shipment management

The apps and worker read the same encrypted OTO connection on each operation. Open a paid OTO order in Admin → Orders, confirm
the parcel is packed and supply the sender and recipient contact details.
Saudi mobile numbers can be entered in local form (05 followed by eight
digits) or with `+966`. The app sends a canonical international number to
OTO. The recipient correction form also accepts a corrected mobile number
after a confirmed carrier rejection.
Enter a pickup location code when the carrier requires a specific OTO
warehouse. Creating or cancelling shipments requires `orders:read` and
`shipping:write`. Viewing the label requires `orders:read`.

Creation uses the saved checkout carrier option and a stable order reference.
When OTO accepts an asynchronous request, the order shows a pending shipment
and the order details refresh from MongoDB after a Trigger.dev Realtime update.
An uncertain transport
failure is reconciled by reading OTO before any further action. If the
provider still has no result, inspect the order and shipment logs in OTO.
The admin label opens a private PDF suitable for viewing and printing.
Cancellation waits for OTO's confirmed shipment status and retains the
payment and shipping history.

This workflow is restricted to local paid Sandbox orders. Automatic dispatch,
returns and international shipping are outside this workflow.

## OTO Sandbox notifications

Run `pnpm catalog:items:initialize` with the local Admin database configuration
to prepare the shipment indexes. Save the webhook signing and authorization
keys in the OTO connection form. Register two POST subscriptions
in the same OTO Sandbox account, for `orderStatus` and `shipmentError`. Both point
to the HTTPS ingress for Admin's `/api/shipping/oto`. Set `secretKey` and
`authorizationKey` to the matching local values. Leave `timestampFormat` and
`orderPrefix` unset to preserve the default millisecond timestamp and the
merchant reference. Expose only this route through the test ingress.

The handler verifies the configured Authorization header and OTO v2 HMAC. It
records each event and applies its eligible shipment update in one transaction.
The stored record includes provider and receipt timestamps. Operations logs
report delivery lag without order identifiers or customer data. Preliminary
statuses are recorded. The provider status read still verifies that a shipment
was issued and fills in tracking and label information. Carrier failures show
the provider's summary and code in Admin. Correction and resubmission remain
merchant actions. If the service returns 503, resend the same notification.
Do not assume a retry schedule from OTO; the scheduled status check covers
missed status notifications.

[OTO v2 payloads and HMAC](https://help.tryoto.com/en/support/solutions/articles/150000213819-webhook) ·
[Registration](https://support.tryoto.com/how-to-create-a-webhook)

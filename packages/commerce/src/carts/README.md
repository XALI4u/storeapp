# Account carts

The shared server service owns one active cart per authenticated customer. The host supplies a fresh account authorization callback; request bodies never select the owner or provide money. Guests and guest merging are outside this approved foundation.

Use `initializeCarts` through deployment initialization (or the explicit operator command `pnpm catalog:items:initialize`). Initialization is additive and creates no account or grant. Tests use a separately owned local replica-set database with automatic cleanup.

`add` accepts a caller-generated operation UUID and binds it to offer, market, currency and quantity. Replaying that operation acknowledges the committed addition without adding again. Quantity edits, removal and explicit market/currency changes require the expected cart revision. Changing market preserves lines and revalidates their availability; adding from another context to a nonempty cart requires an explicit context change first.

`get` returns bounded pages with current translated offer/variant descriptions and exact prices, with unavailable lines retained. No public shared cache contains account state. `reviewCart` scans bounded pages, checks cart revisions, and returns an exact items subtotal only when all lines are available in one currency. The review is not a binding quote or inventory reservation. Its `purchaseAvailable: false` expresses that it cannot create orders or charge money; taxes and shipping are not filled with zero. No guest cookie, retention TTL, automatic FX, payment gateway or fulfillment provider is supplied.

The storefront adapter lives in `apps/storefront/features/cart`; the theme contract exposes private request sources and an injected cart action. Theme renderers do not import this service. Protocol types, business rules and presentation DTOs have separate owners.

Run integration tests with `MONGODB_TEST_URI` pointing to a local replica set and `pnpm --filter @workspace/commerce test`. The full isolated production HTTP acceptance is `pnpm test:catalog:isolated` (no browser or live services).

"use client"

import {
  createContext,
  useContext,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"
import type { CartMutation, CartResult } from "./definition/types.ts"
import { PageLink } from "./navigation.tsx"

type Controls = {
  mutate: (input: CartMutation) => Promise<CartResult>
  locale: string
  messages: Readonly<Record<string, string>>
}
const Context = createContext<Controls | null>(null)
/** Only public labels and a server capability cross this provider; identity stays on the server. */
export function CartActionsProvider({
  children,
  ...value
}: Controls & { children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function CartButton({
  offerId,
  marketId,
  currency,
  className,
}: {
  offerId: string
  marketId: string
  currency: string
  className?: string
}) {
  const controls = useContext(Context)
  const [pending, start] = useTransition()
  const [status, setStatus] = useState<CartResult["status"] | null>(null)
  const operation = useRef<{ basis: string; id: string } | null>(null)
  if (!controls) return null
  const { mutate, locale, messages } = controls
  return (
    <div className="grid gap-2">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const basis = JSON.stringify([offerId, marketId, currency])
            if (!operation.current || operation.current.basis !== basis)
              operation.current = { basis, id: crypto.randomUUID() }
            try {
              const result = await mutate({
                kind: "add",
                offerId,
                marketId,
                currency,
                quantity: 1,
                operationId: operation.current.id,
              })
              setStatus(result.status)
              if (result.status === "saved") operation.current = null
            } catch {
              setStatus("failed")
            }
          })
        }
      >
        {pending ? messages.pending : messages.add}
      </button>
      {status && (
        <p role="status">
          {messages[status]}{" "}
          {status === "unauthenticated" ? (
            <PageLink pageId="login" locale={locale} className="underline">
              {messages.signIn}
            </PageLink>
          ) : (
            <PageLink pageId="cart" locale={locale} className="underline">
              {messages.cart}
            </PageLink>
          )}
        </p>
      )}
    </div>
  )
}

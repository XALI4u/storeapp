"use client"

import {
  createContext,
  useContext,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react"
import type {
  CartActions,
  CartMutation,
  CartResult,
} from "./definition/types.ts"

type Controls = Pick<CartActions, "mutate"> & {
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
export type CartItem = Pick<
  Extract<CartMutation, { kind: "add" }>,
  "offerId" | "marketId" | "currency"
>

export function useAddToCart({ offerId, marketId, currency }: CartItem) {
  const controls = useContext(Context)
  const [pending, start] = useTransition()
  const [status, setStatus] = useState<CartResult["status"] | null>(null)
  const operation = useRef<{ basis: string; id: string } | null>(null)
  if (!controls) return null
  const { mutate, locale, messages } = controls
  function add() {
    start(async () => {
      const basis = JSON.stringify([offerId, marketId, currency])
      if (!operation.current || operation.current.basis !== basis)
        operation.current = { basis, id: crypto.randomUUID() }
      const attempt = operation.current
      try {
        const result = await mutate({
          kind: "add",
          offerId,
          marketId,
          currency,
          quantity: 1,
          operationId: attempt.id,
        })
        if (operation.current !== attempt) return
        setStatus(result.status)
        if (result.status === "saved") operation.current = null
      } catch {
        if (operation.current === attempt) setStatus("failed")
      }
    })
  }
  return { add, pending, status, locale, messages }
}

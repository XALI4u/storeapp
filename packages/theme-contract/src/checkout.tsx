"use client"

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import type { SecurePaymentData } from "./definition/types.ts"

export type MountSecurePayment = (
  element: HTMLElement,
  payment: SecurePaymentData,
  signal: AbortSignal
) => Promise<void>

const Context = createContext<MountSecurePayment | null>(null)

export function SecurePaymentProvider({
  mount,
  children,
}: {
  mount: MountSecurePayment
  children: ReactNode
}) {
  return <Context.Provider value={mount}>{children}</Context.Provider>
}

/** The theme owns the mounting element and its loading and error states. */
export function useSecurePayment(payment: SecurePaymentData) {
  const mount = useContext(Context)
  const [element, ref] = useState<HTMLElement | null>(null)
  const [result, setResult] = useState<{
    payment: SecurePaymentData
    element: HTMLElement
    status: "ready" | "failed"
  } | null>(null)

  useEffect(() => {
    if (!element || !mount) return
    const controller = new AbortController()
    const done = (status: "ready" | "failed") => {
      if (!controller.signal.aborted) setResult({ element, payment, status })
    }
    void mount(element, payment, controller.signal).then(
      () => done("ready"),
      () => done("failed")
    )
    return () => controller.abort()
  }, [element, mount, payment])

  const status = !mount
    ? "failed"
    : result?.element === element && result.payment === payment
      ? result.status
      : "loading"
  return { ref, status } as const
}

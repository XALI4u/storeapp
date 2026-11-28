"use client"

import type { ComponentProps } from "react"
import { useRouter } from "next/navigation"
import type { SubscriptionRenewalChange } from "@workspace/commerce/orders/subscriptions"
import { ConfirmedActions } from "@workspace/ui/compositions/confirmed-actions"

type Props = Omit<
  ComponentProps<typeof ConfirmedActions<SubscriptionRenewalChange>>,
  "onSaved"
>

export function RenewalActions(props: Props) {
  const router = useRouter()
  return <ConfirmedActions {...props} onSaved={() => router.refresh()} />
}

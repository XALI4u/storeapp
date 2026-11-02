"use client"
import { useState, useTransition } from "react"
import { Button } from "@workspace/ui/components/button"
import { exchangeSetupToken } from "../actions"
import type { SetupLabels } from "../contracts"
import { useSetupToken } from "./use-setup-token"

export function SetupStart({ labels }: { labels: SetupLabels }) {
  const { token, clearToken } = useSetupToken()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="grid gap-4" aria-busy={pending}>
      {token !== undefined && !token && !pending && (
        <p>{labels.linkRequired}</p>
      )}
      <Button
        type="button"
        disabled={!token || pending}
        onClick={() => {
          if (!token || pending) return
          startTransition(async () => {
            setError(null)
            try {
              const result = await exchangeSetupToken(token)
              if (result.ok) clearToken()
              else
                setError(
                  labels.errors[result.code] ?? labels.errors.UNAVAILABLE
                )
            } catch {
              setError(labels.errors.UNAVAILABLE)
            }
          })
        }}
      >
        {pending ? labels.pending : labels.begin}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

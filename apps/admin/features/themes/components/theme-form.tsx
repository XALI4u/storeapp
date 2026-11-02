"use client"
import { useActionState } from "react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { saveTheme, retryRevalidation, initializeThemes } from "../actions"
export type ThemeLabels = Record<
  | "activate"
  | "pending"
  | "accent"
  | "saved"
  | "savedPending"
  | "failed"
  | "retry",
  string
>
export function InitializeThemeForm({
  label,
  labels,
}: {
  label: string
  labels: ThemeLabels
}) {
  const [state, action, pending] = useActionState(initializeThemes, "idle")
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <Button type="submit" disabled={pending}>
        {pending ? labels.pending : label}
      </Button>
      {state !== "idle" && <p role="status">{labels[state]}</p>}
    </form>
  )
}
export function ThemeForm({
  id,
  accent,
  labels,
}: {
  id: string
  accent: string
  labels: ThemeLabels
}) {
  const [state, action, pending] = useActionState(saveTheme, "idle")
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="theme" value={id} />
      <div className="grid gap-2">
        <Label htmlFor={`${id}-accent`}>{labels.accent}</Label>
        <Input
          id={`${id}-accent`}
          name="accent"
          type="color"
          defaultValue={accent}
          required
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? labels.pending : labels.activate}
      </Button>
      {state !== "idle" && (
        <p role="status" className="text-sm">
          {labels[state]}
        </p>
      )}
    </form>
  )
}
export function RevalidationForm({ labels }: { labels: ThemeLabels }) {
  const [state, action, pending] = useActionState(retryRevalidation, "idle")
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <Button variant="outline" type="submit" disabled={pending}>
        {pending ? labels.pending : labels.retry}
      </Button>
      {state !== "idle" && <p role="status">{labels[state]}</p>}
    </form>
  )
}

"use client"
import { useState } from "react"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { buttonVariants } from "@workspace/ui/components/button"
import type { SetupView } from "../contracts"
import { SetupStart } from "./setup-start"
import { SetupDetailsForm } from "./setup-details-form"

export function SetupForm({ status, ...view }: SetupView) {
  const [done, setDone] = useState(false)
  const [presentationPending, setPresentationPending] = useState(false)
  const { labels } = view
  return (
    <section
      className="grid w-full max-w-md gap-6"
      aria-labelledby="setup-title"
    >
      <div className="grid gap-2">
        <h1 id="setup-title" className="text-2xl font-semibold">
          {labels.title}
        </h1>
        <p className="text-muted-foreground">{labels.description}</p>
      </div>
      {done || status === "closed" ? (
        <div className="grid gap-4">
          <p role="status">{done ? labels.done : labels.closed}</p>
          {done && presentationPending && (
            <p role="status">{labels.presentationPending}</p>
          )}
          <Link href={routes.login} className={buttonVariants()}>
            {labels.login}
          </Link>
        </div>
      ) : status === "token-required" ? (
        <SetupStart labels={labels} />
      ) : (
        <SetupDetailsForm
          {...view}
          onComplete={(pending) => {
            setPresentationPending(pending)
            setDone(true)
          }}
        />
      )}
    </section>
  )
}

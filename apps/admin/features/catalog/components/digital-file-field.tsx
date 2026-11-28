"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"

export function DigitalFileField({
  id,
  labels,
}: {
  id: string
  labels: {
    file: string
    upload: string
    pending: string
    saved: string
    failed: string
    storageUnavailable: string
  }
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState("")
  async function upload() {
    const file = input.current?.files?.[0]
    if (!file || pending) return
    setPending(true)
    setStatus("")
    try {
      const response = await fetch("/api/digital-files/" + id, {
        method: "POST",
        body: file,
        headers: { "x-file-name": encodeURIComponent(file.name) },
      })
      if (!response.ok) {
        setStatus(
          response.status === 503 ? labels.storageUnavailable : labels.failed
        )
        return
      }
      if (input.current) input.current.value = ""
      setStatus(labels.saved)
      router.refresh()
    } catch {
      setStatus(labels.failed)
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="grid gap-3">
      <Input
        ref={input}
        aria-label={labels.file}
        type="file"
        disabled={pending}
      />
      <Button type="button" disabled={pending} onClick={upload}>
        {pending ? labels.pending : labels.upload}
      </Button>
      {status && <p role="status">{status}</p>}
    </div>
  )
}

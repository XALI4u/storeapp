"use client"
import { useRef, useState, type FormEvent, type ReactNode } from "react"
import Image from "next/image"
import type { OfferMode } from "@workspace/commerce/catalog/variants"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import { MediaPicker } from "@/features/media/components/media-picker"
import { mediaItemPath } from "@/features/media/paths"
import type { MediaLabels } from "@/features/media/messages"
import { routes } from "@/config/routes"
import { useRouter } from "@/i18n/navigation"

export function ProductSubmission({
  mode,
  children,
  save,
  saving,
  errors,
}: {
  mode: OfferMode
  children: ReactNode
  save: string
  saving: string
  errors: Record<string, string>
}) {
  const router = useRouter()
  const locked = useRef(false)
  const [pending, setPending] = useState(false),
    [error, setError] = useState("")
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked.current) return
    const data = new FormData(event.currentTarget)
    const file = data.get("file")
    if (file instanceof File && !file.name) data.delete("file")
    locked.current = true
    setPending(true)
    setError("")
    try {
      const response = await fetch(`/api/products/new/${mode}`, {
        method: "POST",
        body: data,
      })
      if (response.status === 413) throw new Error("tooLarge")
      const result = await response.json()
      if (!response.ok || typeof result.id !== "string")
        throw new Error(result.error)
      router.replace(`${routes.products}/${result.id}`)
    } catch (failure) {
      setError(
        (failure instanceof Error && errors[failure.message]) || errors.failed!
      )
      locked.current = false
      setPending(false)
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-5" aria-busy={pending}>
      <fieldset disabled={pending} className="grid min-w-0 gap-5">
        {children}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? saving : save}
        </Button>
        {error && <p role="alert">{error}</p>}
      </div>
    </form>
  )
}

export function CreateCover({
  labels,
  title,
  clear,
}: {
  labels: MediaLabels
  title: string
  clear: string
}) {
  const [id, setId] = useState<string | null>(null)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <input type="hidden" name="imageId" value={id ?? ""} />
        {id && (
          <div className="relative aspect-square">
            <Image
              fill
              sizes="22rem"
              unoptimized
              src={mediaItemPath(id)}
              alt=""
              className="object-contain"
            />
          </div>
        )}
        <MediaPicker
          labels={labels}
          field={{}}
          onSelect={(item) => setId(item.id)}
          disabled={false}
        />
        {id && (
          <Button type="button" variant="outline" onClick={() => setId(null)}>
            {clear}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

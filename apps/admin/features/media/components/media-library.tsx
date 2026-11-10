"use client"

import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@workspace/ui/components/alert-dialog"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import Image from "next/image"
import { useEffect, useId, useState, useTransition } from "react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Skeleton } from "@workspace/ui/components/skeleton"
import type { MediaItem, MediaPage } from "../contracts"
import type { MediaLabels } from "../messages"
import { mediaApi, mediaItemPath } from "../paths"
import { imagePolicy } from "../policy"

type Failure = "failed" | "invalid" | "tooLarge" | "conflict" | "inUse"

async function fetchPage(
  after?: string,
  signal?: AbortSignal
): Promise<MediaPage> {
  const response = await fetch(
    after ? `${mediaApi}?${new URLSearchParams({ after })}` : mediaApi,
    { signal }
  )
  if (!response.ok) throw new Error("MEDIA_LIST_FAILED")
  return response.json()
}

export function MediaLibrary({
  labels,
  initial,
  onSelect,
  fits,
}: {
  labels: MediaLabels
  initial?: MediaPage
  onSelect?: (item: MediaItem) => void
  fits?: (item: MediaItem) => boolean
}) {
  const inputId = useId()
  const [page, setPage] = useState(initial)
  const [loadFailed, setLoadFailed] = useState(false)
  const [file, setFile] = useState<{ id: string; value: File }>()
  const [failure, setFailure] = useState<Failure>()
  const [confirm, setConfirm] = useState<string>()
  const [uploading, startUpload] = useTransition()
  const [working, startWork] = useTransition()
  const busy = uploading || working

  useEffect(() => {
    if (initial) return
    const controller = new AbortController()
    void fetchPage(undefined, controller.signal).then(setPage, () => {
      if (!controller.signal.aborted) setLoadFailed(true)
    })
    return () => controller.abort()
  }, [initial])

  function load(after?: string) {
    startWork(async () => {
      setLoadFailed(false)
      try {
        const next = await fetchPage(after)
        setPage((current) => ({
          ...next,
          items:
            after && current
              ? [
                  ...current.items,
                  ...next.items.filter(
                    (item) => !current.items.some(({ id }) => id === item.id)
                  ),
                ]
              : next.items,
        }))
      } catch {
        setLoadFailed(true)
      }
    })
  }

  function upload() {
    if (!file) return
    startUpload(async () => {
      setFailure(undefined)
      try {
        const response = await fetch(mediaItemPath(file.id), {
          method: "PUT",
          headers: { "x-upload-name": encodeURIComponent(file.value.name) },
          body: file.value,
        })
        const result = await response.json()
        if (!response.ok) {
          setFailure(
            response.status === 413
              ? "tooLarge"
              : response.status === 422
                ? "invalid"
                : response.status === 409
                  ? "conflict"
                  : "failed"
          )
          return
        }
        const added: MediaItem = result.item
        setPage((current) => ({
          next: current?.next ?? null,
          items: [
            added,
            ...(current?.items.filter(({ id }) => id !== added.id) ?? []),
          ],
        }))
        setFile(undefined)
        if (onSelect && (!fits || fits(added))) onSelect(added)
      } catch {
        setFailure("failed")
      }
    })
  }

  function remove(id: string) {
    startWork(async () => {
      setFailure(undefined)
      try {
        const response = await fetch(mediaItemPath(id), { method: "DELETE" })
        if (!response.ok) {
          const result = await response.json()
          setFailure(result.status === "inUse" ? "inUse" : "failed")
          return
        }
        setPage(
          (current) =>
            current && {
              ...current,
              items: current.items.filter((item) => item.id !== id),
            }
        )
        setConfirm(undefined)
      } catch {
        setFailure("failed")
      }
    })
  }

  const items = page?.items.filter((item) => !onSelect || !item.deleting)
  return (
    <div className="grid gap-4" aria-busy={busy}>
      <div className="grid justify-items-start gap-2">
        <Label htmlFor={inputId}>{labels.file}</Label>
        <Input
          key={file ? "selected" : "empty"}
          id={inputId}
          type="file"
          accept={Object.values(imagePolicy.contentTypes).join(",")}
          disabled={busy}
          onChange={(event) => {
            const value = event.currentTarget.files?.[0]
            setFile(value ? { id: crypto.randomUUID(), value } : undefined)
            setFailure(undefined)
          }}
        />
        {file && (
          <p className="text-sm break-all text-muted-foreground">
            {file.value.name}
          </p>
        )}
        <Button
          type="button"
          onClick={upload}
          disabled={!file || busy || (!page && !loadFailed)}
        >
          {uploading
            ? labels.uploading
            : file && failure
              ? labels.retry
              : labels.upload}
        </Button>
      </div>
      {failure && !confirm && (
        <p role="alert" className="text-sm">
          {labels[failure]}
        </p>
      )}
      {loadFailed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert">{labels.failed}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => load()}
          >
            {labels.retry}
          </Button>
        </div>
      )}
      {!page && !loadFailed && <Skeleton className="h-28 w-full" />}
      {items?.length === 0 && (
        <p className="text-sm text-muted-foreground">{labels.empty}</p>
      )}
      {items && items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid min-w-0 gap-2 rounded-lg border p-2"
            >
              {!item.deleting && (
                <Image
                  unoptimized
                  src={mediaItemPath(item.id)}
                  alt=""
                  width={item.width}
                  height={item.height}
                  className="aspect-square w-full rounded-md bg-muted object-contain"
                />
              )}
              <p className="text-sm break-all">{item.name}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {item.width} × {item.height}
              </p>
              {onSelect ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || (fits !== undefined && !fits(item))}
                  onClick={() => onSelect(item)}
                >
                  {fits && !fits(item) ? labels.incompatible : labels.choose}
                </Button>
              ) : (
                <AlertDialog
                  open={confirm === item.id}
                  onOpenChange={(open, details) => {
                    if (busy) details.cancel()
                    else {
                      setFailure(undefined)
                      setConfirm(open ? item.id : undefined)
                    }
                  }}
                >
                  <div className="justify-self-end">
                    <AlertDialogTrigger
                      render={
                        <Button
                          type="button"
                          disabled={busy}
                          variant={item.deleting ? "outline" : "ghost"}
                          size={item.deleting ? "default" : "icon-lg"}
                          aria-label={
                            item.deleting ? labels.retry : labels.remove
                          }
                          title={item.deleting ? labels.retry : labels.remove}
                        />
                      }
                    >
                      {item.deleting ? (
                        labels.retry
                      ) : (
                        <HugeiconsIcon icon={Delete02Icon} aria-hidden="true" />
                      )}
                    </AlertDialogTrigger>
                  </div>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{labels.confirm}</AlertDialogTitle>
                      <AlertDialogDescription>
                        {item.name}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    {failure && (
                      <Alert variant="destructive">
                        <AlertDescription>{labels[failure]}</AlertDescription>
                      </Alert>
                    )}
                    <AlertDialogFooter>
                      <AlertDialogCancel type="button" disabled={busy}>
                        {labels.cancel}
                      </AlertDialogCancel>
                      <AlertDialogAction
                        type="button"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => remove(item.id)}
                      >
                        {labels.remove}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </li>
          ))}
        </ul>
      )}
      {page?.next && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => load(page.next!)}
        >
          {labels.more}
        </Button>
      )}
    </div>
  )
}

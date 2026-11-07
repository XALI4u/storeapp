"use client"

import { useId, useState, type ReactNode } from "react"
import { Button } from "@workspace/ui/components/button"

export function ThemeBrowser({
  categories,
  items,
  labels,
}: {
  categories: readonly {
    id: string
    label: string
    themeIds: readonly string[]
  }[]
  items: readonly { id: string; content: ReactNode }[]
  labels: { category: string; all: string; empty: string }
}) {
  const [category, setCategory] = useState<string | null>(null)
  const resultsId = useId()
  const selected = categories.find((option) => option.id === category)
  const visible = items.filter(
    (item) => !selected || selected.themeIds.includes(item.id)
  )
  return (
    <div className="grid gap-4">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={labels.category}
      >
        <Button
          type="button"
          variant={category === null ? "default" : "outline"}
          aria-pressed={category === null}
          aria-controls={resultsId}
          onClick={() => setCategory(null)}
        >
          {labels.all}
        </Button>
        {categories.map((option) => (
          <Button
            key={option.id}
            type="button"
            variant={category === option.id ? "default" : "outline"}
            aria-pressed={category === option.id}
            aria-controls={resultsId}
            onClick={() => setCategory(option.id)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div id={resultsId} className="grid gap-4 lg:grid-cols-2">
        {items.map((item) => (
          <div key={item.id} hidden={!visible.includes(item)}>
            {item.content}
          </div>
        ))}
        {visible.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {labels.empty}
          </p>
        )}
      </div>
    </div>
  )
}

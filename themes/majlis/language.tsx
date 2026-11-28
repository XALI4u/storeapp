"use client"

import { usePageLocale } from "@workspace/theme-contract/navigation"

export function ReadingLanguage({ label }: { label?: string }) {
  const { value, options, select, disabled } = usePageLocale()
  return (
    <div className="majlis-languages" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.value}
          aria-pressed={value === option.value}
          disabled={disabled || value === option.value}
          onClick={() => select(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

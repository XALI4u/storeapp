import type { ComponentProps } from "react"
import { Input } from "@workspace/ui/components/input"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"

// App composition: field metadata remains owned by each feature.
export function TextField({
  label,
  description,
  id,
  ...props
}: ComponentProps<typeof Input> & {
  id: string
  label: string
  description?: string
}) {
  const descriptionId = description ? id + "-description" : undefined
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...props}
        id={id}
        aria-describedby={
          [props["aria-describedby"], descriptionId]
            .filter(Boolean)
            .join(" ") || undefined
        }
      />
      {description && (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      )}
    </Field>
  )
}

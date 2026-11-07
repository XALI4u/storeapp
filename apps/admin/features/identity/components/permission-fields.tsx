"use client"

import { useState } from "react"
import { CAPABILITIES, type Capability } from "@workspace/auth/access"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"

export function PermissionFields({
  granted,
  editable,
  labels,
}: {
  granted: readonly Capability[]
  editable: readonly Capability[]
  labels: Readonly<Record<string, string>>
}) {
  const [selected, setSelected] = useState<readonly Capability[]>(granted)
  return Object.values(CAPABILITIES).map((capability) => (
    <div key={capability} className="flex items-center gap-2">
      <Checkbox
        id={`grant-${capability}`}
        name="capabilities"
        value={capability}
        checked={selected.includes(capability)}
        onCheckedChange={(checked) =>
          setSelected((current) =>
            checked
              ? [...current.filter((value) => value !== capability), capability]
              : current.filter((value) => value !== capability)
          )
        }
        nativeButton
        render={<button type="button" />}
        disabled={!editable.includes(capability)}
      />
      <Label htmlFor={`grant-${capability}`}>{labels[capability]}</Label>
    </div>
  ))
}

import { CAPABILITIES, type Capability } from "@workspace/auth/access"
import { useTranslations } from "@workspace/i18n"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"

export function PermissionFields({
  granted,
  editable,
}: {
  granted: readonly Capability[]
  editable: readonly Capability[]
}) {
  const t = useTranslations("Identity")
  return Object.values(CAPABILITIES).map((capability) => (
    <div key={capability} className="flex items-center gap-2">
      <Checkbox
        id={`grant-${capability}`}
        name="capabilities"
        value={capability}
        defaultChecked={granted.includes(capability)}
        disabled={!editable.includes(capability)}
      />
      <Label htmlFor={`grant-${capability}`}>
        {t(`capabilities.${capability}`)}
      </Label>
    </div>
  ))
}

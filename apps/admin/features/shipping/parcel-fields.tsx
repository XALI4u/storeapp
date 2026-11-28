import { getTranslations } from "@workspace/i18n/server"
import {
  PARCEL_FIELDS,
  type ParcelMeasurements,
} from "@workspace/shipping/settings"
import { TextField } from "@/components/forms/text-field"

export async function ParcelFields({
  parcel,
  required = false,
}: {
  parcel?: ParcelMeasurements
  required?: boolean
}) {
  const t = await getTranslations("ShippingSettings")
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {PARCEL_FIELDS.map((field) => (
        <TextField
          key={field}
          label={t(field)}
          id={field}
          name={field}
          type="number"
          min={1}
          step={1}
          defaultValue={parcel?.[field]}
          required={required}
        />
      ))}
    </div>
  )
}

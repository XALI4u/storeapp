import { connectDatabase } from "@workspace/database/server"
import { getTranslations } from "@workspace/i18n/server"
import { PARCEL_FIELDS, readProductParcels } from "@workspace/shipping/settings"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { ParcelFields } from "./parcel-fields"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { getAuthConfig } from "@/server/auth-config"
import { updateProductParcel } from "./actions"
import { ShippingEditor } from "./editor"

export async function ProductParcel({
  id,
  canWrite,
}: {
  id: string
  canWrite: boolean
}) {
  const { db } = await connectDatabase(getAuthConfig().database)
  const [records, t] = await Promise.all([
    readProductParcels(db, [id]),
    getTranslations("ShippingSettings"),
  ])
  const parcel = records.get(id)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("parcel")}</CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {parcel ? (
          <dl className="flex flex-wrap gap-x-5 gap-y-2">
            {PARCEL_FIELDS.map((field) => (
              <div key={field}>
                <dt>{t(field)}</dt>
                <dd className="font-medium text-foreground">{parcel[field]}</dd>
              </div>
            ))}
          </dl>
        ) : (
          t("missingParcel")
        )}
      </CardContent>
      {canWrite && (
        <CardFooter>
          <ShippingEditor
            title={t("parcel")}
            edit={t("edit")}
            close={t("close")}
          >
            <ActionForm
              action={updateProductParcel.bind(null, id)}
              labels={{
                submit: t("save"),
                pending: t("saving"),
                saved: t("saved"),
                failed: t("failed"),
              }}
            >
              <ParcelFields parcel={parcel} required />
            </ActionForm>
          </ShippingEditor>
        </CardFooter>
      )}
    </Card>
  )
}

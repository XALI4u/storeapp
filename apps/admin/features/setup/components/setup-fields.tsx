import { TextField } from "@/components/forms/text-field"
import { Field, FieldGroup, FieldLabel } from "@workspace/ui/components/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import type { SetupView } from "../contracts"

export function SetupFields({
  labels,
  languages,
  passwordPolicy,
  pending,
}: Omit<SetupView, "status"> & { pending: boolean }) {
  return (
    <FieldGroup>
      <TextField
        id="setup-name"
        name="name"
        label={labels.name}
        autoComplete="name"
        required
        disabled={pending}
      />
      <TextField
        id="setup-email"
        name="email"
        label={labels.email}
        type="email"
        autoComplete="username"
        dir="ltr"
        required
        disabled={pending}
      />
      <TextField
        id="setup-password"
        name="password"
        label={labels.password}
        description={labels.passwordHint}
        type="password"
        autoComplete="new-password"
        minLength={passwordPolicy.minLength}
        maxLength={passwordPolicy.maxLength}
        required
        disabled={pending}
      />
      <TextField
        id="setup-store"
        name="storeName"
        label={labels.storeName}
        required
        disabled={pending}
      />
      <Field>
        <FieldLabel htmlFor="setup-locale">{labels.defaultLocale}</FieldLabel>
        <Select
          name="defaultLocale"
          items={languages}
          required
          disabled={pending}
        >
          <SelectTrigger id="setup-locale">
            <SelectValue placeholder={labels.selectLocale} />
          </SelectTrigger>
          <SelectContent>
            {languages.map((language) => (
              <SelectItem key={language.value} value={language.value}>
                {language.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <TextField
        id="setup-timezone"
        name="timeZone"
        label={labels.timeZone}
        placeholder={labels.timeZoneHint}
        dir="ltr"
        required
        disabled={pending}
      />
    </FieldGroup>
  )
}

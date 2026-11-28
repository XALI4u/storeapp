"use client"

//#region language
import { usePageLocale } from "@workspace/theme-contract/navigation"

export function Language({ label }: { label: string }) {
  const { value, options, disabled, select } = usePageLocale()
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => select(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} lang={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
//#endregion

//#region market
import type { FragmentProps } from "@workspace/theme-contract/definition"
import { useMarketSelection } from "@workspace/theme-contract/markets"

export function Market({
  data,
  actions,
  labels,
}: Pick<FragmentProps<"market-selector">, "data" | "actions"> & {
  labels: {
    country: string
    chooseCountry: string
    currency: string
    more: string
    save: string
    error: string
  }
}) {
  const selection = useMarketSelection(data, actions)
  return (
    <form
      aria-busy={selection.pending}
      onSubmit={(event) => {
        event.preventDefault()
        void selection.save()
      }}
    >
      <label>
        {labels.country}
        <select
          value={selection.country}
          disabled={selection.pending}
          onChange={(event) => selection.chooseCountry(event.target.value)}
        >
          <option value="">{labels.chooseCountry}</option>
          {selection.choices.map((market) => (
            <option key={market.id} value={market.country}>
              {market.name}
            </option>
          ))}
        </select>
      </label>
      {selection.selectedMarket && (
        <label>
          {labels.currency}
          <select
            value={selection.currency}
            disabled={selection.pending}
            onChange={(event) => selection.chooseCurrency(event.target.value)}
          >
            {selection.currencies.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>
      )}
      {selection.hasMore && (
        <button
          type="button"
          disabled={selection.pending}
          onClick={selection.browseMore}
        >
          {labels.more}
        </button>
      )}
      <button disabled={selection.pending || !selection.canSave}>
        {labels.save}
      </button>
      {selection.failed && <p role="alert">{labels.error}</p>}
    </form>
  )
}
//#endregion

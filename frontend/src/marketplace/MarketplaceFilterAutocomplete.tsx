import { Autocomplete } from 'node_modules/@mui/material/index.mjs'
import LimitedTextField from 'src/common/LimitedTextField'

interface MarketplaceFilterAutocompleteProps {
  label: string
  options: string[]
  value: string[]
  onChange: (value: string[]) => void
  ariaLabel: string
  subheading?: string
  unreachableOptions?: string[]
}

export default function MarketplaceFilterAutocomplete({
  label,
  options,
  value,
  onChange,
  ariaLabel,
  subheading,
  unreachableOptions = [],
}: MarketplaceFilterAutocompleteProps) {
  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      size='small'
      options={options}
      value={value}
      getOptionDisabled={(option) => unreachableOptions.includes(option)}
      onChange={(_event, newValue) => onChange(newValue)}
      sx={{ maxWidth: '350px' }}
      renderInput={(params) => (
        <LimitedTextField
          {...params}
          label={label}
          helperText={subheading}
          slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, 'aria-label': ariaLabel } }}
        />
      )}
    />
  )
}

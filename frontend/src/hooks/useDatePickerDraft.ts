import { type Dayjs } from '@dayjs'
import { type DateValidationError, type PickerChangeHandlerContext } from '@mui/x-date-pickers'
import { useState } from 'react'

const isSameDate = (a: Dayjs | null, b: Dayjs | null) => a === b || (!!a && !!b && a.isSame(b))

/**
 * Keeps a date picker's partially typed value locally, so parent re-renders do not wipe keyboard input,
 * and only passes dates on to the parent once the picker reports them as valid.
 */
export function useDatePickerDraft(value: Dayjs | null, onValidChange: (date: Dayjs | null) => void) {
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)

  if (!isSameDate(value, lastValue)) {
    setLastValue(value)
    setDraft(value)
  }

  const onChange = (date: Dayjs | null, { validationError }: PickerChangeHandlerContext<DateValidationError>) => {
    setDraft(date)
    if (!validationError) {
      onValidChange(date)
    }
  }

  return { value: draft, onChange }
}

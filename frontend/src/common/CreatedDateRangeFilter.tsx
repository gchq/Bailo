import dayjs from '@dayjs'
import { Box, Stack, Typography } from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers'
import { useDatePickerDraft } from 'src/hooks/useDatePickerDraft'

interface CreatedDateRangeFilterProps {
  createdAfter?: string
  createdBefore?: string
  onCreatedAfterChange: (value?: string) => void
  onCreatedBeforeChange: (value?: string) => void
}

export default function CreatedDateRangeFilter({
  createdAfter,
  createdBefore,
  onCreatedAfterChange,
  onCreatedBeforeChange,
}: CreatedDateRangeFilterProps) {
  const hasError = Boolean(createdAfter && createdBefore && dayjs(createdAfter).isAfter(dayjs(createdBefore)))
  const afterPicker = useDatePickerDraft(createdAfter ? dayjs(createdAfter) : null, (date) =>
    onCreatedAfterChange(date?.format('YYYY-MM-DD')),
  )
  const beforePicker = useDatePickerDraft(createdBefore ? dayjs(createdBefore) : null, (date) =>
    onCreatedBeforeChange(date?.format('YYYY-MM-DD')),
  )
  const pickerSx = { width: 180 }

  return (
    <Stack spacing={0.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
        <Box data-test='createdAfterFilter'>
          <DatePicker
            label='From'
            {...afterPicker}
            maxDate={createdBefore ? dayjs(createdBefore) : undefined}
            // `false` would hide the picker's own invalid / out-of-range error, so pass undefined instead
            slotProps={{ textField: { size: 'small', error: hasError || undefined } }}
            sx={pickerSx}
          />
        </Box>
        <Typography aria-hidden='true'>-</Typography>
        <Box data-test='createdBeforeFilter'>
          <DatePicker
            label='To'
            {...beforePicker}
            minDate={createdAfter ? dayjs(createdAfter) : undefined}
            slotProps={{ textField: { size: 'small', error: hasError || undefined } }}
            sx={pickerSx}
          />
        </Box>
      </Stack>
      {hasError && (
        <Typography variant='caption' color='error'>
          The end date must be on or after the start date.
        </Typography>
      )}
    </Stack>
  )
}

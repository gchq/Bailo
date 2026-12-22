import CancelIcon from '@mui/icons-material/Cancel'
import { Autocomplete, Chip, Grid } from '@mui/material'
import { createFilterOptions } from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import { useGetPopularEntryTags } from 'actions/entry'
import { useContext, useState } from 'react'
import LimitedTextField from 'src/common/LimitedTextField'
import UserPermissionsContext from 'src/contexts/userPermissionsContext'
import { type RestrictedActionKeys } from 'types/types'

interface EntryTagSelectorProps {
  onChange: (newTag: string[]) => void
  tags: string[]
  errorText?: string
  restrictedToAction?: RestrictedActionKeys
  disabled?: boolean
}

export default function TagSelector({
  onChange,
  tags,
  errorText: _errorText = '',
  restrictedToAction,
  disabled = false,
}: EntryTagSelectorProps) {
  const { userPermissions } = useContext(UserPermissionsContext)
  const hasPermission = !restrictedToAction || userPermissions[restrictedToAction]?.hasPermission
  const canEdit = hasPermission && !disabled
  const { tags: popularTags, isTagsError } = useGetPopularEntryTags()
  const [inputValue, setInputValue] = useState('')
  type TagOption = { tag: string; kind: 'popular' | 'new' }
  const filter = createFilterOptions<TagOption>()

  return (
    <Box>
      {hasPermission && (
        <Autocomplete<TagOption>
          autoHighlight={true}
          value={null}
          renderValue={() => null}
          options={(isTagsError ? [] : (popularTags ?? []))
            .filter((t) => !tags.includes(t))
            .map((t) => ({ tag: t, kind: 'popular' as const }))}
          inputValue={inputValue}
          onInputChange={(_, v) => setInputValue(v)}
          filterOptions={(options, params) => {
            const filtered = filter(options, params)
            const v = params.inputValue.trim()
            const lower = v.toLowerCase()
            const existsInSelected = tags.some((t) => t.toLowerCase() === lower)
            const existsInOptions = options.some((opt) => opt.tag.toLowerCase() === lower)
            if (v && !existsInSelected && !existsInOptions) {
              filtered.unshift({ tag: v, kind: 'new' })
            }
            return filtered
          }}
          groupBy={(option) => (option.kind === 'popular' ? 'Suggested tags' : 'Add a new tag')}
          getOptionLabel={(option) => option.tag}
          onChange={(_, newValue) => {
            const v = newValue ? newValue.tag : ''
            const trimmed = v.trim()
            if (trimmed && !tags.includes(trimmed)) {
              onChange([...tags, trimmed])
            }
            setInputValue('')
          }}
          filterSelectedOptions
          disabled={!canEdit}
          sx={{ marginBottom: 2, marginTop: 1, maxWidth: 240 }}
          renderInput={(params) => (
            <LimitedTextField
              {...params}
              label='Add a tag'
              size='small'
              placeholder='Type to search or add'
              disabled={!canEdit}
            />
          )}
        />
      )}
      <Grid
        container
        spacing={1}
        sx={{
          alignItems: 'center',
        }}
      >
        {tags.map((label) => (
          <Grid key={label}>
            <Chip
              variant='filled'
              label={label}
              onDelete={canEdit ? () => onChange(tags.filter((t) => t !== label)) : undefined}
              deleteIcon={<CancelIcon fontSize='small' />}
            />
          </Grid>
        ))}
      </Grid>
    </Box>
  )
}

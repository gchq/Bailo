import { Typography } from '@mui/material'
import { useGetModel } from 'actions/entry'
import ChipSelector from 'src/common/ChipSelector'
import { DeletedModelChip } from 'src/MuiForms/ModelSelectorChip'

type ModelChipProps = {
  modelId: string
  selectedModelIds?: string[]
  onSelectedModelIdsChange?: (modelIds: string[]) => void
}

// Models can be deleted after a DA references them, so each one is looked up individually
export default function ModelChip({ modelId, selectedModelIds, onSelectedModelIdsChange }: ModelChipProps) {
  const { isEntryError } = useGetModel(modelId)

  // Same size and margins as the ChipSelector chips below
  if (isEntryError?.status === 404) {
    return <DeletedModelChip modelId={modelId} size='small' sx={{ mx: 0.5, my: 0.5 }} />
  }

  if (!selectedModelIds || !onSelectedModelIdsChange) {
    return (
      <Typography component='span' variant='body2'>
        {modelId}
      </Typography>
    )
  }

  return (
    <ChipSelector
      chipTooltipTitle='Filter by model'
      options={[modelId]}
      multiple
      selectedChips={selectedModelIds}
      onChange={onSelectedModelIdsChange}
      size='small'
      variant='outlined'
      ariaLabel='add model to Deployment Assessment filters'
      style={{ maxWidth: '400px' }}
    />
  )
}

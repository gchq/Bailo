import Info from '@mui/icons-material/Info'
import { IconButton } from '@mui/material'
import { useState } from 'react'
import InformationDialog from 'src/schemas/InformationDialog'
import { type SchemaInterface } from 'types/types'

type SchemaInformationButtonProps = {
  schema: SchemaInterface
}

export default function SchemaInformationButton({ schema }: SchemaInformationButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <IconButton onClick={() => setOpen(true)} aria-label='Schema information'>
        <Info color='primary' fontSize='small' />
      </IconButton>
      <InformationDialog open={open} schema={schema} onClose={() => setOpen(false)} />
    </>
  )
}

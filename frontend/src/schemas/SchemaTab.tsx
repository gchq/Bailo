import Create from '@mui/icons-material/Create'
import { Box, Button, Link, MenuItem, Select, type SelectChangeEvent, Stack } from '@mui/material'
import { Fragment, useMemo, useState } from 'react'
import SchemaList from 'src/schemas/SchemaList'
import { SchemaKind, type SchemaKindKeys } from 'types/types'
import { camelCaseToTitleCase } from 'utils/stringUtils'

export default function SchemaTab() {
  const [selectedCategory, setSelectedCategory] = useState<SchemaKindKeys>(SchemaKind.MODEL)

  const listButtons = useMemo(
    () =>
      Object.values(SchemaKind).map((kind) => (
        <MenuItem value={kind} key={kind}>
          {camelCaseToTitleCase(kind)}
        </MenuItem>
      )),
    [],
  )

  const handleSchemaOnChange = (event: SelectChangeEvent) => {
    setSelectedCategory(event.target.value as SchemaKindKeys)
  }

  const schemaLists = useMemo(
    () =>
      Object.values(SchemaKind).map((kind) => (
        <Fragment key={kind}>{selectedCategory === kind && <SchemaList schemaKind={kind} />}</Fragment>
      )),
    [selectedCategory],
  )

  return (
    <Stack sx={{ m: 2 }} spacing={2}>
      <Box sx={{ textAlign: 'right' }}>
        <Link href={`/schemas/new`}>
          <Button variant='contained' startIcon={<Create />}>
            Upload a new schema
          </Button>
        </Link>
      </Box>
      <Stack sx={{ m: 2 }} spacing={2}>
        <Select
          sx={{ width: '230px', height: 'fit-content' }}
          onChange={handleSchemaOnChange}
          value={selectedCategory}
          aria-label='Schema type'
        >
          {listButtons}
        </Select>
        {schemaLists}
      </Stack>
    </Stack>
  )
}

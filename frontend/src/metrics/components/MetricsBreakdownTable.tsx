import { Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { type ReactElement, useMemo } from 'react'
import { EmptyRow } from 'src/common/table/EmptyRow'
import { LoadingRows } from 'src/common/table/LoadingRows'
import MessageAlert from 'src/MessageAlert'

export type RowDataType<T> = T & { id: string }

export type CellRenderFunction<T> = (row: RowDataType<T>) => ReactElement

interface MetricsBreakdownTableProps<T> {
  title?: string
  headers: string[]
  data: RowDataType<T>[]
  isLoading?: boolean
  cellRenderFunctions: CellRenderFunction<T>[]
}

export function MetricsBreakdownTable<T>({
  title,
  headers,
  data,
  isLoading = false,
  cellRenderFunctions,
}: MetricsBreakdownTableProps<T>) {
  const theme = useTheme()
  const shapeParity = headers.length === cellRenderFunctions.length
  const displayCells = useMemo(
    () => (row: RowDataType<T>) => cellRenderFunctions.map((renderCell) => renderCell(row)),
    [cellRenderFunctions],
  )

  const tableRows = useMemo(() => {
    return data.map((row) => (
      <TableRow
        key={row.id}
        sx={{
          '& .MuiTableCell-root': {
            py: 2,
          },
          '&:last-child td, &:last-child th': {
            border: 0,
          },
        }}
      >
        {displayCells(row)}
      </TableRow>
    ))
  }, [data, displayCells])

  if (!shapeParity) {
    return (
      <MessageAlert
        message={'Table configuration mismatch: headers and cell renderers must have the same length'}
        severity='error'
      />
    )
  }

  return (
    <Stack spacing={2} sx={{ width: '100%' }}>
      {title && (
        <Typography sx={{ fontWeight: 'bold' }} variant='h6' color='primary'>
          {title}
        </Typography>
      )}
      <Box sx={{ backgroundColor: theme.palette.container.main, p: 2, borderRadius: 1 }}>
        <Table size='small'>
          <TableHead>
            <TableRow>
              {headers.map((header) => (
                <TableCell key={header}>{header}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading && <LoadingRows columnCount={headers.length} />}
            {!isLoading && data.length === 0 && (
              <EmptyRow colSpan={headers.length} text='No Deployment Asssessments found' />
            )}
            {!isLoading && tableRows}
          </TableBody>
        </Table>
      </Box>
    </Stack>
  )
}

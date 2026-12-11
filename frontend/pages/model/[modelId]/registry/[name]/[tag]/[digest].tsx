import ArrowBack from '@mui/icons-material/ArrowBack'
import Clear from '@mui/icons-material/Clear'
import ExpandMore from '@mui/icons-material/ExpandMore'
import Refresh from '@mui/icons-material/Refresh'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  List,
  ListItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { rerunImageArtefactScan, useGetImageScanResults } from 'actions/artefactScanning'
import { useRouter } from 'next/router'
import prettyBytes from 'pretty-bytes'
import { type ChangeEvent, useCallback, useContext, useMemo, useState } from 'react'
import CopyToClipboardButton from 'src/common/CopyToClipboardButton'
import EmptyBlob from 'src/common/EmptyBlob'
import Loading from 'src/common/Loading'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import Title from 'src/common/Title'
import UiConfigContext from 'src/contexts/uiConfigContext'
import CodeLine from 'src/entry/model/registry/CodeLine'
import VulnerabilityResult from 'src/entry/model/registry/VulnerabilityResult'
import MultipleErrorWrapper from 'src/errors/MultipleErrorWrapper'
import useNotification from 'src/hooks/useNotification'
import Link from 'src/Link'
import MessageAlert from 'src/MessageAlert'
import { getErrorMessage } from 'utils/fetcher'
import { plural } from 'utils/stringUtils'

interface VulnerabilityResultItem {
  cve: string
  description: string
  packageList: string[]
  severity: string
}

export default function ImageTagInformation() {
  const router = useRouter()
  const { modelId, name, tag, digest }: { modelId?: string; name?: string; tag?: string; digest?: string } =
    router.query

  const {
    image: modelImage,
    isImageLoading,
    isImageError,
    mutateImage,
  } = useGetImageScanResults(modelId as string, name as string, tag as string, digest as string, router.isReady)

  const uiConfig = useContext(UiConfigContext)
  const sendNotification = useNotification()

  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [open, setOpen] = useState(false)
  const [modelContent, setModalContent] = useState('')
  const [modalTitle, setModalTitle] = useState('')
  const [filterList, setFilterList] = useState<string[]>([])

  const toolName = modelImage && modelImage.scanResults ? modelImage.scanResults[0].toolName : ''
  const scanErrors = Object.fromEntries(
    modelImage?.scanResults?.flatMap(
      (scan) =>
        scan.summary
          ?.filter((summary): summary is string => typeof summary === 'string')
          .map((summary) => [scan.toolName, { message: summary }]) ?? [],
    ) ?? [],
  )

  const handleOpen = () => setOpen(true)
  const handleClose = () => setOpen(false)

  const theme = useTheme()

  const handleFilterListChipOnClick = useCallback(
    (filter: string) => {
      if (filterList.includes(filter)) {
        setFilterList((list) => list.filter((item) => item !== filter))
      } else {
        setFilterList([...filterList, filter])
      }
    },
    [filterList],
  )

  const chipFilters = useMemo(() => {
    return ['Critical', 'High', 'Medium', 'Low', 'Unknown'].map((filter) => (
      <Chip
        key={filter}
        color={filterList.includes(filter.toUpperCase()) ? 'secondary' : 'default'}
        onClick={() => handleFilterListChipOnClick(filter.toUpperCase())}
        label={filter}
      />
    ))
  }, [filterList, handleFilterListChipOnClick])

  const formattedData = useMemo(() => {
    let resultList: VulnerabilityResultItem[] = []

    if (!modelImage) {
      return []
    }

    if (modelImage.scanResults !== undefined) {
      for (const results of modelImage.scanResults) {
        if (
          results.additionalInfo !== undefined &&
          'Results' in results.additionalInfo &&
          results.additionalInfo.Results !== undefined
        ) {
          for (const result of results.additionalInfo.Results) {
            if (result.Vulnerabilities) {
              for (const vulnerability of result.Vulnerabilities) {
                const packageId = vulnerability.PkgID ?? vulnerability.PkgName ?? 'Unknown package'
                const cve = vulnerability.VulnerabilityID ?? `${packageId}: ${vulnerability.Title ?? ''}`
                const existingItem = resultList.find((resultListItem) => resultListItem.cve === cve)
                if (existingItem) {
                  existingItem.packageList.push(packageId)
                } else {
                  resultList.push({
                    cve,
                    description: vulnerability.Description ?? '',
                    severity: vulnerability.Severity ?? 'UNKNOWN',
                    packageList: [packageId],
                  })
                }
              }
            }
          }
        }
      }
    }
    if (filterList.length > 0) {
      resultList = resultList.filter((resultListItem) => filterList.includes(resultListItem.severity))
    }
    return resultList
  }, [filterList, modelImage])

  const handleModalOpen = useCallback((cve: string, description: string) => {
    handleOpen()
    setModalContent(description)
    setModalTitle(cve)
  }, [])

  const displayDescriptionSummary = (description: string) => {
    if (description.includes('Issue summary') || description.includes('Impact summary')) {
      return description.substring(
        description.indexOf('Issue summary: ') + 15,
        description.lastIndexOf('Impact summary'),
      )
    } else if (description.length > 250) {
      return description.substring(0, 250) + '...'
    } else {
      return description
    }
  }

  const tableRows = useCallback(() => {
    return formattedData.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((row, index) => (
      <TableRow key={row.cve + index} sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
        <TableCell component='th' scope='row'>
          {row.cve}
        </TableCell>
        <TableCell>{row.severity.toUpperCase()}</TableCell>
        <TableCell>
          <List dense>
            {row.packageList.map((packageId) => (
              <ListItem key={packageId} sx={{ pl: 0 }}>
                {packageId}
              </ListItem>
            ))}
          </List>
        </TableCell>
        <TableCell>
          <Stack spacing={2}>
            <MarkdownDisplay>{displayDescriptionSummary(row.description)}</MarkdownDisplay>
            {(row.description.startsWith('Issue summary') || row.description.length > 250) && (
              <Button onClick={() => handleModalOpen(row.cve, row.description)}>Read full description</Button>
            )}
          </Stack>
        </TableCell>
      </TableRow>
    ))
  }, [formattedData, page, rowsPerPage, handleModalOpen])

  const handleChangePage = (_event: React.MouseEvent<HTMLButtonElement> | null, newPage: number) => {
    setPage(newPage)
  }

  const handleChangeRowsPerPage = (event: ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10))
    setPage(0)
  }

  const handleRescan = useCallback(async () => {
    if (!modelImage) {
      return
    }
    const response = await rerunImageArtefactScan(modelId as string, name as string, modelImage.tag as string)
    if (response.status === 200) {
      sendNotification({
        variant: 'success',
        msg: `The image ${name}:${modelImage.tag} is being rescanned`,
        anchorOrigin: { horizontal: 'center', vertical: 'bottom' },
      })
      mutateImage()
    } else {
      sendNotification({
        variant: 'error',
        msg: await getErrorMessage(response),
        anchorOrigin: { horizontal: 'center', vertical: 'bottom' },
      })
    }
  }, [modelId, modelImage, mutateImage, name, sendNotification])

  const handleClearFiltersButton = useCallback(() => {
    setFilterList([])
  }, [])

  if (isImageError) {
    return <MessageAlert message={isImageError.info.message} severity='error' />
  }

  if (isImageLoading || !modelImage) {
    return <Loading />
  }

  return (
    <>
      <Title text={name && modelImage?.tag ? `${name}:${modelImage.tag}` : 'Loading...'} />
      <Container maxWidth='xl' sx={{ my: 4 }} data-test='releaseContainer'>
        <Paper sx={{ p: 4 }}>
          <Stack spacing={4}>
            <Stack
              direction={{ sm: 'row', xs: 'column' }}
              spacing={2}
              divider={<Divider flexItem orientation='vertical' />}
            >
              <Link href={`/model/${modelId}?tab=registry`}>
                <Button sx={{ width: 'fit-content' }} startIcon={<ArrowBack />}>
                  Back to model
                </Button>
              </Link>
              <Stack
                direction='row'
                sx={{
                  overflow: 'hidden',
                  alignItems: 'center',
                }}
              >
                <Typography
                  variant='h6'
                  component='h1'
                  color='primary'
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {name && modelImage.tag ? `${name}:${modelImage.tag}` : 'Loading...'}
                </Typography>
                <CopyToClipboardButton
                  textToCopy={''}
                  notificationText='Copied image name and tag to clipboard'
                  ariaLabel='copy image name and tag to clipboard'
                />
              </Stack>
            </Stack>
            {MultipleErrorWrapper('Image scan failed', scanErrors)}
            <Stack direction={{ sm: 'column', md: 'row' }} spacing={4}>
              <Stack direction='column'>
                <Typography
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  URI
                </Typography>
                <Box
                  sx={{
                    width: 'fit-content',
                  }}
                >
                  <CodeLine line={`docker pull ${uiConfig.registry.host}/${modelId}/${name}:${modelImage.tag}`} />
                </Box>
              </Stack>
              {modelImage.platform && (
                <Stack>
                  <Typography
                    sx={{
                      fontWeight: 'bold',
                    }}
                  >
                    Platform
                  </Typography>
                  <Box
                    sx={{
                      pt: 1,
                    }}
                  >
                    <Typography>{modelImage.platform ?? ''}</Typography>
                  </Box>
                </Stack>
              )}
            </Stack>
            <Stack
              direction={{ md: 'row', sm: 'column' }}
              spacing={{ md: 4, sm: 1 }}
              divider={<Divider flexItem orientation='vertical' />}
              sx={{
                alignItems: 'flex-start',
              }}
            >
              <Stack spacing={1}>
                <Typography
                  variant='h6'
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  Compressed image size
                </Typography>
                <Typography>{prettyBytes(modelImage.imageSize)}</Typography>
              </Stack>
              <Stack spacing={1}>
                <Typography
                  variant='h6'
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  Vulnerabilities
                </Typography>
                <Stack direction='row'>
                  <VulnerabilityResult scanResults={[modelImage]} />
                  <Tooltip title='Rerun image scan'>
                    <IconButton size='small' onClick={handleRescan} sx={{ mx: 1 }}>
                      <Refresh color='primary' />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </Stack>
              <Stack spacing={1}>
                <Typography
                  variant='h6'
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  Scanning tool
                </Typography>
                <Typography>{toolName}</Typography>
              </Stack>
            </Stack>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 0 }}>
                <Typography
                  variant='h6'
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  Vulnerability report
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Stack spacing={2}>
                  <Stack
                    direction='row'
                    spacing={1}
                    sx={{
                      alignItems: 'center',
                    }}
                  >
                    <Typography>Filters:</Typography>
                    {chipFilters}
                    {filterList.length > 0 && (
                      <Button
                        startIcon={<Clear />}
                        onClick={handleClearFiltersButton}
                        aria-label='Clear vulnerability table filters'
                      >
                        Clear
                      </Button>
                    )}
                    <Typography>{`(Showing ${plural(formattedData.length, 'result')})`}</Typography>
                  </Stack>
                  {formattedData.length === 0 && <EmptyBlob text='No vulnerabilities found' />}
                  {formattedData.length > 0 && (
                    <>
                      <Box sx={{ backgroundColor: theme.palette.container.main, p: 2, borderRadius: 1 }}>
                        <Table sx={{ minWidth: 650 }} size='small'>
                          <TableHead>
                            <TableRow>
                              <TableCell>CVE name</TableCell>
                              <TableCell>Severity</TableCell>
                              <TableCell>Package list</TableCell>
                              <TableCell>Description</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>{tableRows()}</TableBody>
                        </Table>
                      </Box>
                      <TablePagination
                        rowsPerPageOptions={[10]}
                        component='div'
                        count={formattedData.length}
                        rowsPerPage={rowsPerPage}
                        page={page}
                        onPageChange={handleChangePage}
                        onRowsPerPageChange={handleChangeRowsPerPage}
                      />
                    </>
                  )}
                </Stack>
              </AccordionDetails>
            </Accordion>
          </Stack>
        </Paper>
      </Container>
      <Dialog open={open} onClose={handleClose} aria-label='full-cve-description-dialog' maxWidth='lg'>
        <DialogTitle variant='h6' component='h2'>
          {modalTitle}
        </DialogTitle>
        <DialogContent>
          <MarkdownDisplay>{modelContent}</MarkdownDisplay>
        </DialogContent>
        <DialogActions>
          <Button aria-label='Close dialog button' variant='contained' onClick={handleClose}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

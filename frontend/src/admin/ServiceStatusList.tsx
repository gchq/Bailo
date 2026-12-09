import BlockOutlined from '@mui/icons-material/BlockOutlined'
import CheckCircleOutlineOutlined from '@mui/icons-material/CheckCircleOutlineOutlined'
import Done from '@mui/icons-material/Done'
import ErrorIcon from '@mui/icons-material/Error'
import ErrorOutlineOutlined from '@mui/icons-material/ErrorOutlineOutlined'
import InfoOutlined from '@mui/icons-material/InfoOutlined'
import Refresh from '@mui/icons-material/Refresh'
import WarningAmber from '@mui/icons-material/WarningAmber'
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { circularProgressClasses } from '@mui/material/CircularProgress'
import { visuallyHidden } from '@mui/utils'
import { getRefreshedServiceStatus, useGetServiceStatus } from 'actions/system'
import { useEffect, useMemo, useState } from 'react'
import EmptyBlob from 'src/common/EmptyBlob'
import LimitedTextField from 'src/common/LimitedTextField'
import renderQueryState from 'src/common/renderQueryState'
import MessageAlert from 'src/MessageAlert'
import { ServiceState, type ServiceStateKeys, type ServiceStatus } from 'types/types'
import { formatDateStringWithMinutes } from 'utils/dateUtils'
import { type ErrorInfo } from 'utils/fetcher'

const autoRefreshOptions: { valueMs: number; label: string }[] = [
  { valueMs: 0, label: 'Off' },
  { valueMs: 30 * 1000, label: '30 seconds' },
  { valueMs: 60 * 1000, label: '1 minute' },
  { valueMs: 5 * 60 * 1000, label: '5 minutes' },
  { valueMs: 15 * 60 * 1000, label: '15 minutes' },
]

// Spin the refresh icon only while a request is in progress
const spinningIconSx = {
  animation: 'service-status-spin 1s linear infinite',
  '@keyframes service-status-spin': {
    from: { transform: 'rotate(0deg)' },
    to: { transform: 'rotate(360deg)' },
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}

function formatCountdown(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Counts down to the next auto-refresh, and holds at zero while the refresh request runs */
function AutoRefreshCountdown({ intervalMs, isFetching }: { intervalMs: number; isFetching: boolean }) {
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    const startedAt = Date.now()
    const interval = setInterval(() => setElapsedMs(Math.min(Date.now() - startedAt, intervalMs)), 1000)
    return () => clearInterval(interval)
  }, [intervalMs])

  const displayedElapsedMs = isFetching ? intervalMs : elapsedMs
  const secondsRemaining = Math.ceil((intervalMs - displayedElapsedMs) / 1000)

  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }} data-test='autoRefreshCountdown'>
      <CircularProgress
        variant='determinate'
        sx={{
          // Match the transition to the 1 second tick so the ring fills continuously
          [`& .${circularProgressClasses.circle}`]: {
            transition: 'stroke-dashoffset 1s linear',
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          },
        }}
        value={(displayedElapsedMs / intervalMs) * 100}
        aria-label='Time until next auto-refresh'
        aria-valuetext={formatCountdown(secondsRemaining)}
      />
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography variant='caption' component='div' color='text.secondary'>
          {formatCountdown(secondsRemaining)}
        </Typography>
      </Box>
    </Box>
  )
}

const stateFilterOptions: { value: ServiceStateKeys; label: string }[] = [
  { value: ServiceState.Up, label: 'Up' },
  { value: ServiceState.Down, label: 'Down' },
  { value: ServiceState.Disabled, label: 'Disabled' },
]

const responseTimeRatings = {
  fast: { label: 'Fast', range: 'under 100 ms', color: 'success.main', Icon: CheckCircleOutlineOutlined },
  moderate: { label: 'Moderate', range: '100-499 ms', color: 'warning.main', Icon: WarningAmber },
  slow: { label: 'Slow', range: '500 ms or more', color: 'error.main', Icon: ErrorOutlineOutlined },
}

function getResponseTimeRating(responseTimeMs: number) {
  if (responseTimeMs >= 500) {
    return responseTimeRatings.slow
  }
  if (responseTimeMs >= 100) {
    return responseTimeRatings.moderate
  }
  return responseTimeRatings.fast
}

/** Only rates services that are up, as the time taken by a failed check does not reflect responsiveness */
function ResponseTimeDisplay({ responseTimeMs, state }: { responseTimeMs: number; state: ServiceStateKeys }) {
  if (state !== ServiceState.Up) {
    return <Typography variant='body2'>{`${responseTimeMs} ms`}</Typography>
  }

  const rating = getResponseTimeRating(responseTimeMs)
  return (
    <Stack direction='row' spacing={1} sx={{ alignItems: 'center', color: rating.color }}>
      <rating.Icon fontSize='small' />
      <Typography variant='body2'>
        {`${responseTimeMs} ms`}
        <Box component='span' sx={visuallyHidden}>
          {` (${rating.label})`}
        </Box>
      </Typography>
    </Stack>
  )
}

function ResponseTimeHeader() {
  return (
    <Stack direction='row' spacing={0.5} sx={{ alignItems: 'center' }}>
      <span>Response time</span>
      <Tooltip
        title={
          // Icons use the tooltip text colour, as the rating colours lack contrast on the tooltip background
          <Stack spacing={0.5}>
            {Object.values(responseTimeRatings).map((rating) => (
              <Stack key={rating.label} direction='row' spacing={0.5} sx={{ alignItems: 'center' }}>
                <rating.Icon fontSize='small' />
                <span>{`${rating.label} (${rating.range})`}</span>
              </Stack>
            ))}
          </Stack>
        }
      >
        <IconButton size='small' aria-label='Response time ratings'>
          <InfoOutlined fontSize='small' />
        </IconButton>
      </Tooltip>
    </Stack>
  )
}

function ServiceStateDisplay({ state }: { state: ServiceStatus['state'] }) {
  switch (state) {
    case ServiceState.Down:
      return <Chip size='small' color='error' icon={<ErrorIcon />} label='Down' />
    case ServiceState.Disabled:
      return (
        <Stack direction='row' spacing={1} sx={{ alignItems: 'center', color: 'text.secondary' }}>
          <BlockOutlined fontSize='small' />
          <Typography variant='body2'>Disabled</Typography>
        </Stack>
      )
    default:
      return (
        <Stack direction='row' spacing={1} sx={{ alignItems: 'center' }}>
          <Done fontSize='small' color='success' />
          <Typography variant='body2'>Up</Typography>
        </Stack>
      )
  }
}

export default function ServiceStatusList() {
  const [autoRefreshIntervalMs, setAutoRefreshIntervalMs] = useState(0)
  // Incremented after every refresh to restart the auto-refresh timer and countdown together
  const [refreshCycle, setRefreshCycle] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshErrorMessage, setRefreshErrorMessage] = useState('')
  const [stateFilters, setStateFilters] = useState<ServiceStateKeys[]>([])
  const [searchFilter, setSearchFilter] = useState('')

  const {
    services,
    checkedAt,
    isServiceStatusLoading,
    isServiceStatusValidating,
    isServiceStatusError,
    mutateServiceStatus,
  } = useGetServiceStatus()

  useEffect(() => {
    if (!autoRefreshIntervalMs) {
      return
    }
    let isCancelled = false
    const timeout = setTimeout(async () => {
      try {
        await mutateServiceStatus()
      } finally {
        // Restart only once the request has finished, so the bar stays full while it runs
        if (!isCancelled) {
          setRefreshCycle((cycle) => cycle + 1)
        }
      }
    }, autoRefreshIntervalMs)
    return () => {
      isCancelled = true
      clearTimeout(timeout)
    }
  }, [autoRefreshIntervalMs, refreshCycle, mutateServiceStatus])

  const isFetching = isRefreshing || isServiceStatusValidating

  const stateCounts = useMemo(() => {
    const counts: Record<ServiceStateKeys, number> = { up: 0, down: 0, disabled: 0 }
    for (const service of services) {
      counts[service.state] += 1
    }
    return counts
  }, [services])

  const filteredServicesByCategory = useMemo(() => {
    const search = searchFilter.trim().toLowerCase()
    const groups = new Map<string, ServiceStatus[]>()
    for (const service of services) {
      if (stateFilters.length > 0 && !stateFilters.includes(service.state)) {
        continue
      }
      if (search && !service.name.toLowerCase().includes(search) && !service.category.toLowerCase().includes(search)) {
        continue
      }
      groups.set(service.category, [...(groups.get(service.category) ?? []), service])
    }
    return groups
  }, [services, stateFilters, searchFilter])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    setRefreshErrorMessage('')
    try {
      await mutateServiceStatus(getRefreshedServiceStatus(), { revalidate: false })
    } catch (error) {
      setRefreshErrorMessage((error as ErrorInfo).info?.message ?? 'Unable to refresh the service status.')
    } finally {
      setIsRefreshing(false)
      setRefreshCycle((cycle) => cycle + 1)
    }
  }

  const queryState = renderQueryState([isServiceStatusError], isServiceStatusLoading)
  if (queryState) {
    return queryState
  }

  return (
    <Container sx={{ my: 2 }}>
      <Stack spacing={4}>
        <Stack
          direction={{ sm: 'column', md: 'row' }}
          spacing={2}
          sx={{ justifyContent: 'space-between', alignItems: { md: 'center' } }}
        >
          <Stack spacing={1}>
            <Typography variant='h6' component='h2' color='primary'>
              Service status
            </Typography>
            {checkedAt && (
              <Typography variant='caption' color='text.secondary'>
                Last checked {formatDateStringWithMinutes(checkedAt)}
              </Typography>
            )}
          </Stack>
          <Stack direction='row' spacing={1} sx={{ alignItems: 'center' }}>
            <Button
              variant='outlined'
              startIcon={<Refresh sx={isFetching ? spinningIconSx : undefined} />}
              disabled={isFetching}
              aria-busy={isFetching}
              onClick={handleRefresh}
            >
              Refresh
            </Button>
            <FormControl size='small' sx={{ minWidth: 160 }}>
              <InputLabel id='service-status-auto-refresh-label'>Auto-refresh</InputLabel>
              <Select
                labelId='service-status-auto-refresh-label'
                label='Auto-refresh'
                value={autoRefreshIntervalMs}
                onChange={(event) => setAutoRefreshIntervalMs(Number(event.target.value))}
              >
                {autoRefreshOptions.map((option) => (
                  <MenuItem key={option.valueMs} value={option.valueMs}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {autoRefreshIntervalMs > 0 && (
              <AutoRefreshCountdown
                key={`${autoRefreshIntervalMs}-${refreshCycle}`}
                intervalMs={autoRefreshIntervalMs}
                isFetching={isFetching}
              />
            )}
          </Stack>
        </Stack>
        {refreshErrorMessage && <MessageAlert message={refreshErrorMessage} severity='error' />}
        <Stack direction={{ sm: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
          <LimitedTextField
            size='small'
            label='Search services'
            value={searchFilter}
            onChange={(event) => setSearchFilter(event.target.value)}
          />
          <ToggleButtonGroup
            size='small'
            value={stateFilters}
            onChange={(_event, value: ServiceStateKeys[]) => setStateFilters(value)}
            aria-label='Filter by status'
          >
            {stateFilterOptions.map((option) => (
              <ToggleButton key={option.value} value={option.value}>
                {`${option.label} (${stateCounts[option.value]})`}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
        {services.length === 0 && <EmptyBlob text='No services to show' />}
        {services.length > 0 && filteredServicesByCategory.size === 0 && (
          <EmptyBlob text='No services match the filters' />
        )}
        {Array.from(filteredServicesByCategory.entries()).map(([category, categoryServices], categoryIndex) => (
          <Stack key={category} spacing={1}>
            <Typography variant='subtitle1' component='h3' sx={{ fontWeight: 'bold' }}>
              {category}
            </Typography>
            <TableContainer>
              <Table size='small' aria-label={`${category} services`}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: '35%' }}>Service</TableCell>
                    <TableCell sx={{ width: '15%' }}>Status</TableCell>
                    <TableCell sx={{ width: '15%' }}>
                      {/* The ratings only need explaining once, on the first table */}
                      {categoryIndex === 0 ? <ResponseTimeHeader /> : 'Response time'}
                    </TableCell>
                    <TableCell>Details</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {categoryServices.map((service) => (
                    <TableRow key={service.id} data-test={`serviceStatus-${service.id}`}>
                      <TableCell>{service.name}</TableCell>
                      <TableCell>
                        <ServiceStateDisplay state={service.state} />
                      </TableCell>
                      <TableCell>
                        {service.responseTimeMs !== undefined && (
                          <ResponseTimeDisplay responseTimeMs={service.responseTimeMs} state={service.state} />
                        )}
                      </TableCell>
                      <TableCell sx={{ wordBreak: 'break-word' }}>{service.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        ))}
      </Stack>
    </Container>
  )
}

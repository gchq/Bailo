import CloudQueue from '@mui/icons-material/CloudQueue'
import CorporateFare from '@mui/icons-material/CorporateFare'
import LaunchOutlined from '@mui/icons-material/LaunchOutlined'
import { Box, Button, Chip, Divider, Stack, Typography, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { type EntrySearchResult } from 'actions/entry'
import { type CSSProperties, useMemo, useState } from 'react'
import ChipSelector from 'src/common/ChipSelector'
import Link from 'src/Link'
import { EntryKind, type PeerConfigStatus } from 'types/types'
import { formatDateStringAsDayMonthAndYear } from 'utils/dateUtils'
import { getEntryUrl } from 'utils/peerUtils'
import { entryKindForRedirect } from 'utils/routerUtils'

interface EntryListItemProps {
  selectedChips: string[]
  onSelectedChipsChange: (chips: string[]) => void
  selectedOrganisations: string[]
  onSelectedOrganisationsChange: (organisations: string[]) => void
  selectedStates: string[]
  onSelectedStatesChange: (states: string[]) => void
  selectedPeers: string[]
  onSelectedPeersChange: (peers: string[]) => void
  entry: EntrySearchResult
  style: CSSProperties
  displayOrganisation?: boolean
  displayState?: boolean
  displayPeers?: boolean
  peers?: Map<string, PeerConfigStatus>
}

const descriptionTextLimit = 170

export default function EntryListItem({
  selectedChips,
  onSelectedChipsChange,
  selectedOrganisations,
  onSelectedOrganisationsChange,
  selectedStates,
  onSelectedStatesChange,
  selectedPeers,
  onSelectedPeersChange,
  entry,
  style,
  displayOrganisation = true,
  displayState = true,
  displayPeers = true,
  peers,
}: EntryListItemProps) {
  const theme = useTheme()
  const [expanded, setExpanded] = useState(false)
  const isSmOrLarger = useMediaQuery(theme.breakpoints.up('sm'))

  const organisationAvailable = displayOrganisation && entry.organisation

  const label = useMemo(() => {
    switch (entry.kind) {
      case EntryKind.MIRRORED_MODEL:
        return <Chip size='small' color='secondary' variant='outlined' label='Mirrored' />
      case EntryKind.UNTRUSTED_MODEL:
        return <Chip size='small' color='warning' variant='outlined' label='Untrusted' />
    }
  }, [entry])

  // Link to view this entry, defaults to 'this' instance
  let href = `${entryKindForRedirect(entry.kind)}/${entry.id}`

  // Handle the case where the entry must be viewed on a different peer
  const peerId = entry.peerId
  const isExternal = peerId !== undefined

  if (isExternal && peers && peers.has(peerId)) {
    const peer = peers.get(peerId)
    if (peer) {
      // Override link for peer URL
      href = getEntryUrl(peer.config, entry)
    }
  }

  return (
    <Box
      key={entry.id}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
        px: 2,
        py: 1,
        margin: 'auto',
        ...style,
      }}
    >
      <Stack
        direction={{ md: 'column', lg: 'row' }}
        sx={{ justifyContent: 'space-between', alignItems: 'center' }}
        spacing={0.5}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: 'center' }} spacing={0.5}>
          {organisationAvailable && (
            <ChipSelector
              chipTooltipTitle={'Filter by organisation'}
              options={[entry.organisation!]}
              expandThreshold={10}
              variant='outlined'
              multiple
              selectedChips={selectedOrganisations}
              onChange={onSelectedOrganisationsChange}
              size='small'
              ariaLabel='add tag to search filter'
              icon={<CorporateFare />}
              style={{ padding: 1 }}
              chipColour='primary'
            />
          )}
          {organisationAvailable && isSmOrLarger && <Typography>/</Typography>}
          <Link
            sx={{ textDecoration: 'none', overflow: 'hidden' }}
            href={href}
            target={isExternal ? '_blank' : '_self'}
          >
            <Typography
              component='h2'
              sx={{
                fontWeight: '500',
                textDecoration: 'none',
                color: theme.palette.primary.main,
                overflow: 'hidden',
                wordBreak: 'break-word',
                minWidth: 0,
                flex: 1,
              }}
            >
              {entry.name}
            </Typography>
          </Link>
        </Stack>
        <Stack spacing={0.5} direction='row' sx={{ alignItems: 'center' }}>
          {displayState && entry.state && (
            <ChipSelector
              chipTooltipTitle={'Filter by state'}
              options={[entry.state]}
              expandThreshold={10}
              variant='outlined'
              multiple
              selectedChips={selectedStates}
              onChange={onSelectedStatesChange}
              size='small'
              ariaLabel='add tag to search filter'
              style={{ padding: 1 }}
            />
          )}
          {label}
          {entry.visibility === 'private' && <Chip size='small' color='secondary' label='Private' />}
          {isExternal && <LaunchOutlined />}
        </Stack>
      </Stack>
      {displayPeers && isExternal && (
        <ChipSelector
          chipTooltipTitle={'Filter by external repository'}
          options={peers && entry?.peerId && peers.has(entry.peerId) ? [entry.peerId] : []}
          expandThreshold={10}
          variant='outlined'
          multiple
          selectedChips={selectedPeers}
          onChange={onSelectedPeersChange}
          size='small'
          ariaLabel='add external repository to search filter'
          style={{ padding: 1, marginLeft: 'auto' }}
          icon={<CloudQueue />}
        />
      )}
      <Divider flexItem sx={{ p: 0.5, mb: 1 }} />
      <>
        {!expanded && (
          <Typography
            variant='caption'
            sx={{ wordBreak: 'break-word' }}
          >{`${entry.description.slice(0, descriptionTextLimit)}${entry.description.length > descriptionTextLimit ? '...' : ''}`}</Typography>
        )}
        {expanded && <Typography sx={{ wordBreak: 'break-word' }}>{entry.description}</Typography>}
        {entry.description.length > descriptionTextLimit && (
          <Button sx={{ width: 'max-content' }} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show less' : 'Show more...'}
          </Button>
        )}
      </>
      <Stack
        direction='row'
        sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 'auto', minWidth: 0 }}
        spacing={2}
      >
        <Stack direction='row' sx={{ minWidth: 0, width: 0, flex: '1 1 0', overflow: 'hidden' }}>
          {entry.tags.length > 0 && (
            <ChipSelector
              chipTooltipTitle={'Filter by tag'}
              options={entry.tags.slice(0, 10)}
              expandThreshold={10}
              multiple
              selectedChips={selectedChips}
              onChange={onSelectedChipsChange}
              size='small'
              ariaLabel='add tag to search filter'
              style={{ maxWidth: '400px' }}
            />
          )}
        </Stack>
        <Typography variant='caption' sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
          Updated{' '}
          <span style={{ fontWeight: 'bold' }}>{formatDateStringAsDayMonthAndYear(entry.updatedAt.toString())}</span>
        </Typography>
      </Stack>
    </Box>
  )
}

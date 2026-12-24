import CloudQueue from '@mui/icons-material/CloudQueue'
import CorporateFare from '@mui/icons-material/CorporateFare'
import LaunchOutlined from '@mui/icons-material/LaunchOutlined'
import { Box, Button, Chip, Stack, Typography } from '@mui/material'
import { alpha, useTheme } from '@mui/material/styles'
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
        px: 1.5,
        py: 1.25,
        margin: 'auto',
        gap: 0.75,
        ...style,
        backgroundImage: `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.04)}, transparent 45%), linear-gradient(315deg, ${alpha(theme.palette.secondary.main, 0.03)}, transparent 55%)`,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        sx={{ justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'flex-start' }, minWidth: 0 }}
        spacing={0.75}
      >
        <Stack direction='row' sx={{ alignItems: 'center', minWidth: 0, flex: '1 1 auto' }} spacing={0.75}>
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
          <Link
            sx={{ textDecoration: 'none', overflow: 'hidden', minWidth: 0 }}
            href={href}
            target={isExternal ? '_blank' : '_self'}
          >
            <Typography
              component='h2'
              variant='subtitle1'
              sx={{
                fontWeight: 600,
                textDecoration: 'none',
                color: theme.palette.primary.main,
                overflow: 'hidden',
                wordBreak: 'break-word',
                textOverflow: 'ellipsis',
                whiteSpace: { sm: 'nowrap' },
                minWidth: 0,
              }}
            >
              {entry.name}
            </Typography>
          </Link>
        </Stack>
        <Stack
          spacing={0.5}
          direction='row'
          useFlexGap
          sx={{ alignItems: 'center', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, flexWrap: 'wrap' }}
        >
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
          {isExternal && <LaunchOutlined fontSize='small' titleAccess='External repository' />}
          {displayPeers && isExternal && (
            <ChipSelector
              chipTooltipTitle='Filter by external repository'
              options={peers && entry.peerId && peers.has(entry.peerId) ? [entry.peerId] : []}
              expandThreshold={10}
              variant='outlined'
              multiple
              selectedChips={selectedPeers}
              onChange={onSelectedPeersChange}
              size='small'
              ariaLabel='add external repository to search filter'
              style={{ padding: 1 }}
              icon={<CloudQueue />}
            />
          )}
        </Stack>
      </Stack>
      <Typography
        variant='body2'
        sx={{
          wordBreak: 'break-word',
          color: 'text.secondary',
          lineHeight: 1.4,
          display: expanded ? 'block' : '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: expanded ? 'unset' : 2,
          overflow: 'hidden',
        }}
      >
        {expanded
          ? entry.description
          : `${entry.description.slice(0, descriptionTextLimit)}${entry.description.length > descriptionTextLimit ? '...' : ''}`}
      </Typography>
      {entry.description.length > descriptionTextLimit && (
        <Button
          size='small'
          sx={{ alignSelf: 'flex-start', minHeight: 24, px: 0.5, py: 0, lineHeight: 1.2 }}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </Button>
      )}
      <Stack
        direction='row'
        sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0, mt: 'auto', pt: 0.25 }}
        spacing={1}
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
              style={{ maxWidth: '100%' }}
            />
          )}
        </Stack>
        <Typography variant='caption' color='text.secondary' sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
          Updated {formatDateStringAsDayMonthAndYear(entry.updatedAt.toString())}
        </Typography>
      </Stack>
    </Box>
  )
}

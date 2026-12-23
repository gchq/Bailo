import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { type EntrySearchResult, type EntrySortKind } from 'actions/entry'
import { useLayoutEffect, useState } from 'react'
import EmptyBlob from 'src/common/EmptyBlob'
import Paginate from 'src/common/Paginate'
import EntryListItem from 'src/marketplace/EntryListItem'
import MessageAlert from 'src/MessageAlert'
import { type PeerConfigStatus } from 'types/types'

interface EntryListProps {
  entries: EntrySearchResult[]
  selectedChips: string[]
  onSelectedChipsChange: (chips: string[]) => void
  selectedOrganisations: string[]
  onSelectedOrganisationsChange: (chips: string[]) => void
  selectedStates: string[]
  onSelectedStatesChange: (chips: string[]) => void
  selectedPeers: string[]
  onSelectedPeersChange: (chips: string[]) => void
  entriesErrorMessage?: string
  displayOrganisation?: boolean
  displayState?: boolean
  displayPeers?: boolean
  peers?: Map<string, PeerConfigStatus>
  sort: EntrySortKind
  onSortChange: (sort: EntrySortKind) => void
  hideSortingControls?: boolean
  hasMore?: boolean
  isLoadingMore?: boolean
  onLoadMore: () => void
}

export default function EntryList({
  entries,
  selectedChips,
  onSelectedChipsChange,
  selectedOrganisations,
  onSelectedOrganisationsChange,
  selectedStates,
  onSelectedStatesChange,
  selectedPeers,
  onSelectedPeersChange,
  entriesErrorMessage,
  displayOrganisation = true,
  displayState = true,
  displayPeers = true,
  peers,
  sort,
  onSortChange,
  hideSortingControls = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}: EntryListProps) {
  const [windowHeight, setWindowHeight] = useState(0)

  const theme = useTheme()

  useLayoutEffect(() => {
    function updateWindowHeight() {
      setWindowHeight(window.innerHeight)
    }
    window.addEventListener('resize', updateWindowHeight)
    updateWindowHeight()
    return () => window.removeEventListener('resize', updateWindowHeight)
  }, [])

  if (entriesErrorMessage) {
    return <MessageAlert message={entriesErrorMessage} severity='error' />
  }

  const Row = ({ data }) => (
    <EntryListItem
      selectedChips={selectedChips}
      onSelectedChipsChange={onSelectedChipsChange}
      selectedOrganisations={selectedOrganisations}
      onSelectedOrganisationsChange={onSelectedOrganisationsChange}
      selectedStates={selectedStates}
      onSelectedStatesChange={onSelectedStatesChange}
      selectedPeers={selectedPeers}
      onSelectedPeersChange={onSelectedPeersChange}
      entry={data}
      style={{
        border: `1px solid ${theme.palette.divider}`,
        borderRadius: theme.shape.borderRadius,
        height: '100%',
        boxSizing: 'border-box',
      }}
      displayOrganisation={displayOrganisation}
      displayState={displayState}
      displayPeers={displayPeers}
      peers={peers}
    />
  )

  if (entries.length === 0) {
    return (
      <EmptyBlob
        data-test='emptyEntryListBlob'
        text='No items found'
        style={{ height: windowHeight - 230, paddingTop: theme.spacing(5) }}
      />
    )
  }

  return (
    <Box sx={{ py: 2 }}>
      <Paginate
        list={entries}
        sortingProperties={[
          { value: 'createdAt', title: 'Date uploaded', iconKind: 'date' },
          { value: 'updatedAt', title: 'Date updated', iconKind: 'date' },
        ]}
        hideSearchInput
        hideSortingControls={hideSortingControls}
        displayGrid
        defaultSortProperty={sort}
        searchFilterProperty='createdAt'
        onSortChange={(value) => onSortChange(value as EntrySortKind)}
        onLoadMore={onLoadMore}
        hasMore={hasMore}
        isLoadingMore={isLoadingMore}
      >
        {Row}
      </Paginate>
    </Box>
  )
}

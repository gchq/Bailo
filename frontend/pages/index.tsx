import ExpandMore from '@mui/icons-material/ExpandMore'
import RestartAlt from '@mui/icons-material/RestartAlt'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Autocomplete,
  Box,
  Button,
  Container,
  Divider,
  FilledInput,
  FormControl,
  InputLabel,
  Paper,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material'
import { grey } from '@mui/material/colors'
import { useTheme } from '@mui/material/styles'
import { visuallyHidden } from '@mui/utils'
import { type EntrySortKind, useGetPopularEntryTags, useListEntriesInfinite } from 'actions/entry'
import { useGetReviewRoles } from 'actions/reviewRoles'
import { useGetPeers, useGetStatus } from 'actions/system'
import { useListEntities } from 'actions/user'
import _ from 'lodash'
import { debounce } from 'lodash-es'
import { useRouter } from 'next/router'
import React, {
  type ChangeEvent,
  type SyntheticEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import ChipSelector from 'src/common/ChipSelector'
import HelpDialog from 'src/common/HelpDialog'
import LimitedTextField from 'src/common/LimitedTextField'
import Loading from 'src/common/Loading'
import SearchInfo from 'src/common/SearchInfo'
import Title from 'src/common/Title'
import UiConfigContext from 'src/contexts/uiConfigContext'
import ErrorWrapper from 'src/errors/ErrorWrapper'
import MultipleErrorWrapper from 'src/errors/MultipleErrorWrapper'
import useDebounce from 'src/hooks/useDebounce'
import EntryList from 'src/marketplace/EntryList'
import { type EntityObject, EntryKind, type EntryKindKeys } from 'types/types'
import { fromEntity, toEntity } from 'utils/entityUtils'
import { TEXT_INPUT_MAX_LENGTH } from 'utils/inputLimits'
import { isEnabled, isReachable } from 'utils/peerUtils'
import { toKebabCase, toTitleCase } from 'utils/stringUtils'

interface KeyAndLabel {
  key: string
  label: string
}

const defaultRoleOptions: KeyAndLabel[] = [{ key: 'mine', label: 'Any role' }]
const ALL_KINDS = 'All'

export default function Marketplace() {
  const router = useRouter()
  const theme = useTheme()

  function parseQueryArray(value?: string | string[]): string[] {
    if (!value) {
      return []
    }
    return Array.isArray(value) ? [...value] : [value]
  }

  const [userListQuery, setUserListQuery] = useState('')
  const { users, isUsersLoading, isUsersError } = useListEntities(userListQuery)

  const uiConfig = useContext(UiConfigContext)
  const { peers, isPeersLoading, isPeersError } = useGetPeers()
  const { status, isStatusLoading, isStatusError } = useGetStatus()

  const isMirroredModelEnabled = !!uiConfig.modelMirror.import.enabled
  const isUntrustedModelEnabled = !!uiConfig.untrustedModel.enabled

  const [updatedUsers, setUpdatedUsers] = useState<Array<EntityObject>>([])
  const [selectedKinds, setSelectedKinds] = useState<EntryKindKeys[]>([])
  const [filter, setFilter] = useState('')
  const [selectedRoles, setSelectedRoles] = useState<string[]>([])
  const [selectedPeers, setSelectedPeers] = useState<string[]>([])
  const [selectedOrganisations, setSelectedOrganisations] = useState<string[]>([])
  const [selectedStates, setSelectedStates] = useState<string[]>([])
  const [selectedTab, setSelectedTab] = useState<EntryKindKeys>(EntryKind.MODEL)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [isFiltersHidden, setIsFiltersHidden] = useState(true)

  const availableModelKinds = useMemo(() => {
    const kinds: EntryKindKeys[] = [EntryKind.MODEL]
    if (isMirroredModelEnabled) {
      kinds.push(EntryKind.MIRRORED_MODEL)
    }
    if (isUntrustedModelEnabled) {
      kinds.push(EntryKind.UNTRUSTED_MODEL)
    }
    return kinds
  }, [isMirroredModelEnabled, isUntrustedModelEnabled])

  useEffect(() => {
    if (!router.isReady) {
      return
    }
    const {
      filter: filterFromQuery,
      peers: peersFromQuery,
      organisations: organisationsFromQuery,
      states: statesFromQuery,
      tags: tagsFromQuery,
      kinds: kindsFromQuery,
      users: usersFromQuery,
      roles: rolesFromQuery,
    } = router.query

    setFilter((filterFromQuery as string) || '')
    setSelectedPeers(parseQueryArray(peersFromQuery))
    setSelectedOrganisations(parseQueryArray(organisationsFromQuery))
    setSelectedStates(parseQueryArray(statesFromQuery))
    setSelectedTags(parseQueryArray(tagsFromQuery))
    setUpdatedUsers(parseQueryArray(usersFromQuery).map((user) => fromEntity(user)))
    setSelectedRoles(parseQueryArray(rolesFromQuery))
    if (kindsFromQuery) {
      setSelectedKinds(parseQueryArray(kindsFromQuery) as EntryKindKeys[])
    } else {
      setSelectedKinds(availableModelKinds)
    }
  }, [router.isReady, router.query, availableModelKinds])

  const debouncedFilter = useDebounce(filter, 250)

  const searchFilter = debouncedFilter.length >= 3 ? debouncedFilter : ''
  const isFilterTooShort = debouncedFilter.length > 0 && debouncedFilter.length < 3
  // shortcut: hardcodes MUI's 64px desktop top bar and the 32px banner, upgrade if either height changes
  const topBarBottom = 64 + (uiConfig.banner.enabled ? 32 : 0)
  const stickyGap = 16
  const stickyTop = topBarBottom + stickyGap

  const [sort, setSort] = useState<EntrySortKind>('updatedAt')

  const entrySearchFilters = {
    roles: selectedRoles,
    libraries: selectedTags,
    organisations: selectedOrganisations,
    states: selectedStates,
    peers: selectedPeers,
    search: searchFilter,
    users: updatedUsers.map((user) => toEntity(user.kind, user.id)),
    sort,
  }

  // Fetch each tab separately so a page of results is never split between models and data cards
  const models = useListEntriesInfinite({
    ...entrySearchFilters,
    kind: selectedKinds.filter((kind) => availableModelKinds.includes(kind)),
    // An empty kind list would match every kind, including data cards
    enabled: selectedKinds.some((kind) => availableModelKinds.includes(kind)),
  })
  const dataCards = useListEntriesInfinite({ ...entrySearchFilters, kind: EntryKind.DATA_CARD })

  const { reviewRoles, isReviewRolesLoading, isReviewRolesError } = useGetReviewRoles()
  const { tags, isTagsLoading, isTagsError } = useGetPopularEntryTags()

  const roleOptions = useMemo(() => {
    return [
      ...defaultRoleOptions,
      ...reviewRoles.map((role) => {
        return { key: role.shortName, label: `${role.name}` }
      }),
    ]
  }, [reviewRoles])

  const updateQueryParams = useCallback(
    (key: string, value: string | string[]) => {
      router.replace({
        query: { ...router.query, [key]: value },
      })
    },
    [router],
  )

  const handleSelectedRolesOnChange = useCallback(
    (selectedFilters: string[]) => {
      const filters = selectedFilters
        .map((selectedFilter) => roleOptions.find((roleOption) => roleOption.label === selectedFilter)?.key)
        .filter((key): key is string => key !== undefined)
      setSelectedRoles(filters)
      updateQueryParams('roles', filters)
    },
    [roleOptions, updateQueryParams],
  )

  const unreachablePeerList: string[] = useMemo(() => {
    if (!peers) {
      return []
    }
    return Array.from(peers.entries())
      .filter(([_key, value]) => isEnabled(value) && !isReachable(value))
      .map(([key]) => key)
  }, [peers])

  const modelKindOptions = useMemo((): string[] => {
    if (availableModelKinds.length <= 1) {
      return availableModelKinds.map(toTitleCase)
    }
    return [ALL_KINDS, ...availableModelKinds.map(toTitleCase)]
  }, [availableModelKinds])

  const handleFilterChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      setFilter(e.target.value)
      updateQueryParams('filter', e.target.value)
    },
    [updateQueryParams],
  )

  const handlePeersOnChange = useCallback(
    (peers: string[]) => {
      setSelectedPeers(peers)
      updateQueryParams('peers', peers)
    },
    [updateQueryParams],
  )

  const handleOrganisationsOnChange = useCallback(
    (organisations: string[]) => {
      setSelectedOrganisations(organisations)
      updateQueryParams('organisations', organisations)
    },
    [updateQueryParams],
  )

  const handleStatesOnChange = useCallback(
    (states: string[]) => {
      setSelectedStates(states)
      updateQueryParams('states', states)
    },
    [updateQueryParams],
  )

  const handleModelKindsOnChange = useCallback(
    (kinds: string[]) => {
      const wasAllSelected = selectedKinds.length === availableModelKinds.length
      const isAllNowSelected = kinds.includes(ALL_KINDS)
      if (isAllNowSelected && !wasAllSelected) {
        setSelectedKinds(availableModelKinds)
        updateQueryParams('kinds', availableModelKinds)
      } else if (!isAllNowSelected && wasAllSelected) {
        setSelectedKinds([])
        updateQueryParams('kinds', [])
      } else {
        const filteredKinds = kinds.filter((kind) => kind !== ALL_KINDS).map(toKebabCase) as EntryKindKeys[]
        setSelectedKinds(filteredKinds)
        updateQueryParams('kinds', filteredKinds)
      }
    },
    [updateQueryParams, selectedKinds, availableModelKinds],
  )

  const handlePopularTagsOnChange = useCallback(
    (selectedTags: string[]) => {
      setSelectedTags(selectedTags as string[])
      updateQueryParams('tags', selectedTags)
    },
    [updateQueryParams],
  )

  const handleUserChange = useCallback(
    (newValue: Array<EntityObject>) => {
      setUpdatedUsers(newValue)
      updateQueryParams(
        'users',
        newValue.map((user) => toEntity(user.kind, user.id)),
      )
    },
    [updateQueryParams],
  )

  const handleResetFilters = useCallback(() => {
    setSelectedOrganisations([])
    setSelectedTags([])
    setSelectedStates([])
    setSelectedRoles([])
    setSelectedPeers([])
    setUpdatedUsers([])
    setFilter('')
    setSelectedKinds(availableModelKinds)
    router.replace('/', undefined, { shallow: true })
  }, [availableModelKinds, router])

  const selectedList = selectedTab === EntryKind.DATA_CARD ? dataCards : models

  const debounceOnInputChange = useMemo(
    () =>
      debounce((_event: SyntheticEvent<Element, Event>, value: string) => {
        setUserListQuery(value)
      }, 500),
    [],
  )

  useEffect(() => () => debounceOnInputChange.cancel(), [debounceOnInputChange])

  if (isReviewRolesLoading || isTagsLoading || isPeersLoading || isStatusLoading) {
    return <Loading />
  }

  if (isPeersError) {
    return <ErrorWrapper message={isPeersError.info.message} />
  }

  if (isStatusError) {
    return <ErrorWrapper message={isStatusError.info.message} />
  }

  if (isReviewRolesError) {
    return <ErrorWrapper message={isReviewRolesError.info.message} />
  }

  if (isTagsError) {
    return <ErrorWrapper message={isTagsError.info.message} />
  }

  if (isUsersError) {
    return <ErrorWrapper message={isUsersError.info.message} />
  }

  // Only show peer/sources when not actively disabled
  const federationEnabled = 'disabled' != status?.federation?.state

  return (
    <>
      <Title text='Marketplace' />
      <Container maxWidth='xl'>
        <Stack direction='column' spacing={2}>
          <Box sx={{ mb: 2, width: '100%' }}>
            <Box
              sx={{
                backgroundColor: theme.palette.mode === 'light' ? grey[200] : grey[800],
                borderRadius: '8px',
                p: 2,
                width: '100%',
              }}
            >
              <FormControl
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                }}
                variant='filled'
              >
                <InputLabel htmlFor='entry-filter-input'>Search...</InputLabel>
                <FilledInput
                  sx={{
                    flex: 1,
                    backgroundColor: theme.palette.background.paper,
                    borderRadius: 2,
                    width: '100%',
                  }}
                  id='entry-filter-input'
                  value={filter}
                  disableUnderline
                  inputProps={{
                    spellCheck: 'false',
                    maxLength: TEXT_INPUT_MAX_LENGTH,
                    'aria-describedby': isFilterTooShort ? 'entry-filter-length-error' : undefined,
                  }}
                  onChange={handleFilterChange}
                />
                {isFilterTooShort && (
                  <Typography variant='caption' color='error' id='entry-filter-length-error'>
                    Please enter at least three characters
                  </Typography>
                )}
              </FormControl>
              <Stack direction='row' sx={{ justifyContent: 'space-between', width: '100%', my: 1 }}>
                <Stack direction='row' spacing={0.5} sx={{ justifyContent: 'left', alignItems: 'center' }}>
                  <HelpDialog title='Search Information' content={<SearchInfo />} />
                  <Button
                    size='small'
                    onClick={() => setIsFiltersHidden(!isFiltersHidden)}
                    aria-expanded={!isFiltersHidden}
                    aria-controls='marketplace-filters'
                  >
                    {isFiltersHidden ? 'Show advanced filters' : 'Hide advanced filters'}
                  </Button>
                  <Divider flexItem orientation='vertical' />
                  <Button onClick={handleResetFilters} startIcon={<RestartAlt />}>
                    Reset filters
                  </Button>
                </Stack>
              </Stack>
              <Box id='marketplace-filters' hidden={isFiltersHidden}>
                <Stack
                  direction='row'
                  useFlexGap
                  spacing={1}
                  sx={{
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  {uiConfig.modelDetails.organisations.length > 0 && (
                    <Box sx={{ flex: '1 1 240px', height: 'stretch', minWidth: { xs: '100%', sm: 240 } }}>
                      <ChipSelector
                        label='Organisations'
                        chipTooltipTitle={'Filter by organisation'}
                        options={uiConfig.modelDetails.organisations}
                        expandThreshold={10}
                        multiple
                        selectedChips={selectedOrganisations}
                        onChange={handleOrganisationsOnChange}
                        size='small'
                        ariaLabel='add organisation to search filter'
                        accordion
                        labelTextVariant='body1'
                      />
                    </Box>
                  )}
                  {uiConfig.modelDetails.states.length > 0 && (
                    <Box sx={{ flex: '1 1 240px', height: 'stretch', minWidth: { xs: '100%', sm: 240 } }}>
                      <ChipSelector
                        label='States'
                        chipTooltipTitle={'Filter by state'}
                        options={uiConfig.modelDetails.states}
                        expandThreshold={10}
                        multiple
                        selectedChips={selectedStates}
                        onChange={handleStatesOnChange}
                        size='small'
                        ariaLabel='add state to search filter'
                        accordion
                        labelTextVariant='body1'
                      />
                    </Box>
                  )}
                  {federationEnabled && peers && Array.from(peers.keys()).length > 0 && (
                    <Box sx={{ flex: '1 1 240px', height: 'stretch', minWidth: { xs: '100%', sm: 240 } }}>
                      <ChipSelector
                        label='External repositories'
                        chipTooltipTitle={'Include external repositories'}
                        options={Array.from(peers.keys())}
                        unreachableOptions={unreachablePeerList}
                        expandThreshold={10}
                        multiple
                        selectedChips={selectedPeers}
                        onChange={handlePeersOnChange}
                        size='small'
                        ariaLabel='add external repository to search filter'
                        accordion
                        labelTextVariant='body1'
                      />
                    </Box>
                  )}
                  <Box sx={{ flex: '1 1 240px', height: 'stretch', minWidth: { xs: '100%', sm: 240 } }}>
                    <ChipSelector
                      label='Popular tags'
                      subheading='(top 10)'
                      chipTooltipTitle={'Filter by frequently used tags'}
                      options={tags}
                      expandThreshold={10}
                      multiple
                      selectedChips={selectedTags}
                      onChange={handlePopularTagsOnChange}
                      size='small'
                      ariaLabel='add tag to search filter'
                      accordion
                      labelTextVariant='body1'
                    />
                  </Box>
                  {selectedTab !== EntryKind.DATA_CARD && availableModelKinds.length > 1 && (
                    <Box sx={{ flex: '1 1 240px', height: 'stretch', minWidth: { xs: '100%', sm: 240 } }}>
                      <ChipSelector
                        label='Model kinds'
                        chipTooltipTitle={'Filter by model kinds'}
                        options={modelKindOptions}
                        expandThreshold={10}
                        multiple
                        selectedChips={
                          selectedKinds.length === availableModelKinds.length
                            ? [ALL_KINDS, ...selectedKinds.map(toTitleCase)]
                            : selectedKinds.map(toTitleCase)
                        }
                        onChange={handleModelKindsOnChange}
                        size='small'
                        ariaLabel='add model kind to search filter'
                        accordion
                        labelTextVariant='body1'
                      />
                    </Box>
                  )}
                  <Accordion
                    disableGutters
                    sx={{
                      flex: '1 1 240px',
                      height: 'stretch',
                      minWidth: { xs: '100%', sm: 240 },
                      backgroundColor: 'transparent',
                      '&::before': { display: 'none' },
                    }}
                  >
                    <AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 0 }}>
                      <Typography component='h2' sx={{ px: 1, fontWeight: 'bold' }}>
                        Users and groups
                      </Typography>
                    </AccordionSummary>
                    <AccordionDetails sx={{ p: 0, pb: 1 }}>
                      <Autocomplete
                        multiple
                        size='small'
                        noOptionsText='No entries found'
                        onInputChange={debounceOnInputChange}
                        value={updatedUsers}
                        groupBy={(option) => option.kind.toUpperCase()}
                        getOptionLabel={(option) => option.id}
                        isOptionEqualToValue={(option, value) => option.id === value.id}
                        onChange={(_event, newValue) => {
                          handleUserChange(newValue)
                        }}
                        options={users}
                        filterOptions={(options) =>
                          options.filter((option) => !updatedUsers.find((user) => _.isEqual(user, option)))
                        }
                        loading={isUsersLoading && userListQuery.length >= 3}
                        renderInput={(params) => (
                          <LimitedTextField
                            {...params}
                            autoFocus
                            label={'Search for user or group'}
                            slotProps={{ ...params.slotProps }}
                          />
                        )}
                      />
                    </AccordionDetails>
                  </Accordion>
                  <Box sx={{ flex: '1 1 240px', minWidth: { xs: '100%', sm: 240 } }}>
                    <ChipSelector
                      label='My roles'
                      multiple
                      options={roleOptions.map((role) => role.label)}
                      onChange={handleSelectedRolesOnChange}
                      selectedChips={roleOptions
                        .filter((label) => selectedRoles.includes(label.key))
                        .map((type) => type.label)}
                      size='small'
                      labelTextVariant='body1'
                    />
                  </Box>
                </Stack>
              </Box>
            </Box>
          </Box>
          {/* clip rather than hidden, as hidden stops the tabs below from sticking */}
          <Box sx={{ overflow: 'clip', width: '100%' }}>
            <Paper>
              <Box
                sx={{
                  borderBottom: 1,
                  borderColor: 'divider',
                  // Stick level with the Create button in the filters column; mobile stacks the columns, so no sticking there
                  position: { md: 'sticky' },
                  top: { md: stickyTop },
                  zIndex: 1,
                  bgcolor: 'background.paper',
                  // Paint the gap under the nav bar in the page colour (set in Wrapper.tsx) so rows do not show through it
                  '&::before': {
                    content: '""',
                    display: { xs: 'none', md: 'block' },
                    position: 'absolute',
                    top: -stickyGap,
                    left: 0,
                    right: 0,
                    height: stickyGap,
                    bgcolor: theme.palette.mode === 'light' ? grey[100] : grey[900],
                  },
                }}
                data-test='indexPageTabs'
              >
                <Tabs
                  value={selectedTab}
                  indicatorColor='secondary'
                  allowScrollButtonsMobile
                  scrollButtons='auto'
                  variant='scrollable'
                >
                  <Tab label='Models' value={EntryKind.MODEL} onClick={() => setSelectedTab(EntryKind.MODEL)} />
                  <Tab
                    label='Data Cards'
                    value={EntryKind.DATA_CARD}
                    onClick={() => setSelectedTab(EntryKind.DATA_CARD)}
                  />
                </Tabs>
              </Box>
              {/* Announce result changes after filtering or loading more */}
              <Box aria-live='polite' sx={visuallyHidden}>
                {selectedList.isEntriesLoading
                  ? ''
                  : `Showing ${selectedList.entries.length}${selectedList.hasMore ? ' or more' : ''} ${
                      selectedTab === EntryKind.DATA_CARD ? 'data cards' : 'models'
                    }`}
              </Box>
              {selectedList.isEntriesLoading && <Loading />}
              {MultipleErrorWrapper('Error with search', selectedList.entryErrors)}
              {!selectedList.isEntriesLoading && (
                <div data-test={selectedTab === EntryKind.DATA_CARD ? 'dataCardListBox' : 'modelListBox'}>
                  <EntryList
                    entries={selectedList.entries}
                    entriesErrorMessage={selectedList.isEntriesError?.info.message}
                    sort={sort}
                    onSortChange={setSort}
                    hasMore={selectedList.hasMore}
                    isLoadingMore={selectedList.isLoadingMore}
                    onLoadMore={selectedList.loadMore}
                    selectedChips={selectedTags}
                    onSelectedChipsChange={handlePopularTagsOnChange}
                    selectedOrganisations={selectedOrganisations}
                    onSelectedOrganisationsChange={handleOrganisationsOnChange}
                    selectedStates={selectedStates}
                    onSelectedStatesChange={handleStatesOnChange}
                    selectedPeers={selectedPeers}
                    onSelectedPeersChange={handlePeersOnChange}
                    displayOrganisation={
                      selectedTab === EntryKind.DATA_CARD || uiConfig.modelDetails.organisations.length > 0
                    }
                    displayState={selectedTab === EntryKind.DATA_CARD || uiConfig.modelDetails.states.length > 0}
                    displayPeers={federationEnabled}
                    peers={peers}
                  />
                </div>
              )}
            </Paper>
          </Box>
        </Stack>
      </Container>
    </>
  )
}

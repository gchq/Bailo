import Add from '@mui/icons-material/Add'
import ExpandMore from '@mui/icons-material/ExpandMore'
import RestartAlt from '@mui/icons-material/RestartAlt'
import SubjectIcon from '@mui/icons-material/Subject'
import TitleIcon from '@mui/icons-material/Title'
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
  IconButton,
  InputLabel,
  Paper,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useMediaQuery,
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
import Link from 'next/link'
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
  const isSmOrLarger = useMediaQuery(theme.breakpoints.up('sm'))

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
  const [titleOnly, setTitleOnly] = useState(false)
  const [isFiltersHidden, setIsFiltersHidden] = useState(!isSmOrLarger)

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
    setIsFiltersHidden(!isSmOrLarger)
  }, [isSmOrLarger])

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
      titleOnly: titleOnlyFromQuery,
      kinds: kindsFromQuery,
      users: usersFromQuery,
      roles: rolesFromQuery,
    } = router.query

    setFilter((filterFromQuery as string) || '')
    setSelectedPeers(parseQueryArray(peersFromQuery))
    setSelectedOrganisations(parseQueryArray(organisationsFromQuery))
    setSelectedStates(parseQueryArray(statesFromQuery))
    setSelectedTags(parseQueryArray(tagsFromQuery))
    setTitleOnly(titleOnlyFromQuery === 'true')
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
  const stickyTop = topBarBottom + 16

  const [sort, setSort] = useState<EntrySortKind>('updatedAt')

  const entrySearchFilters = {
    roles: selectedRoles,
    libraries: selectedTags,
    organisations: selectedOrganisations,
    states: selectedStates,
    peers: selectedPeers,
    search: searchFilter,
    users: updatedUsers.map((user) => toEntity(user.kind, user.id)),
    titleOnly,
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

  const handleChangeTitleOnly = useCallback(() => {
    setTitleOnly(!titleOnly)
    updateQueryParams('titleOnly', (!titleOnly).toString())
  }, [updateQueryParams, titleOnly])

  const handleResetFilters = useCallback(() => {
    setSelectedOrganisations([])
    setSelectedTags([])
    setSelectedStates([])
    setSelectedRoles([])
    setSelectedPeers([])
    setUpdatedUsers([])
    setFilter('')
    setTitleOnly(false)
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
        <Stack direction={{ sm: 'column', md: 'row' }} spacing={2}>
          <Box
            sx={{
              mb: 2,
              // Keep filters in view below the fixed top bar while the results scroll
              alignSelf: { md: 'flex-start' },
              // Clipping overflow lets flex shrink this column below the panel width, so stop it shrinking
              flexShrink: { md: 0 },
              position: { md: 'sticky' },
              top: { md: stickyTop },
              maxHeight: { md: `calc(100dvh - ${stickyTop}px)` },
              overflowY: { md: 'auto' },
              // Reserve room for the vertical scrollbar so the fixed-width panel never overflows sideways
              overflowX: { md: 'hidden' },
              scrollbarGutter: { md: 'stable' },
            }}
          >
            <Stack spacing={2} sx={{ maxWidth: { sm: '100%', md: '350px' } }}>
              <Button component={Link} href='/entry/new' variant='contained' startIcon={<Add />}>
                Create
              </Button>
              <Box
                sx={{
                  backgroundColor: theme.palette.mode === 'light' ? grey[200] : grey[800],
                  borderRadius: '8px',
                  p: 2,
                  width: { sm: '100%', md: '350px' },
                }}
              >
                <Stack direction='row' sx={{ justifyContent: 'space-between', width: '100%', mb: 2 }}>
                  <Stack direction='row' spacing={0.5} sx={{ justifyContent: 'left', alignItems: 'center' }}>
                    <Typography component='h2' variant='h5' sx={{ fontWeight: 'bold' }}>
                      Filters
                    </Typography>
                    <HelpDialog title='Search Information' content={<SearchInfo />} />
                  </Stack>
                  {!isSmOrLarger && (
                    <Button
                      size='small'
                      onClick={() => setIsFiltersHidden(!isFiltersHidden)}
                      aria-expanded={!isFiltersHidden}
                      aria-controls='marketplace-filters'
                    >
                      {isFiltersHidden ? 'Show filters' : 'Hide filters'}
                    </Button>
                  )}
                </Stack>
                {!isFiltersHidden && (
                  <div id='marketplace-filters'>
                    <FormControl
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        maxWidth: { sm: 'unset', md: '400px' },
                      }}
                      variant='filled'
                    >
                      <InputLabel htmlFor='entry-filter-input'>
                        {titleOnly ? 'Search by name' : 'Search by full text'}
                      </InputLabel>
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
                        endAdornment={
                          <Tooltip title={titleOnly ? 'Name' : 'Full Text'}>
                            <IconButton
                              aria-label='Search names only'
                              aria-pressed={titleOnly}
                              onClick={handleChangeTitleOnly}
                              color='primary'
                            >
                              {titleOnly ? <TitleIcon /> : <SubjectIcon />}
                            </IconButton>
                          </Tooltip>
                        }
                      />
                      {isFilterTooShort && (
                        <Typography variant='caption' color='error' id='entry-filter-length-error'>
                          Please enter at least three characters
                        </Typography>
                      )}
                    </FormControl>
                    <Stack divider={<Divider flexItem />} spacing={0}>
                      {uiConfig.modelDetails.organisations.length > 0 && (
                        <Box>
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
                          />
                        </Box>
                      )}
                      {uiConfig.modelDetails.states.length > 0 && (
                        <Box>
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
                          />
                        </Box>
                      )}
                      {federationEnabled && peers && Array.from(peers.keys()).length > 0 && (
                        <Box>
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
                          />
                        </Box>
                      )}
                      <Box>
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
                        />
                      </Box>
                      {selectedTab !== EntryKind.DATA_CARD && availableModelKinds.length > 1 && (
                        <Box>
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
                          />
                        </Box>
                      )}
                      <Accordion disableGutters sx={{ backgroundColor: 'transparent' }}>
                        <AccordionSummary expandIcon={<ExpandMore />} sx={{ px: 0 }}>
                          <Typography component='h2' variant='h6' sx={{ px: 1 }}>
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
                      <Box>
                        <ChipSelector
                          label='My roles'
                          multiple
                          options={roleOptions.map((role) => role.label)}
                          onChange={handleSelectedRolesOnChange}
                          selectedChips={roleOptions
                            .filter((label) => selectedRoles.includes(label.key))
                            .map((type) => type.label)}
                          size='small'
                        />
                      </Box>
                    </Stack>
                    <Box
                      sx={{
                        justifySelf: 'center',
                        marginTop: 1,
                      }}
                    >
                      <Button onClick={handleResetFilters} startIcon={<RestartAlt />}>
                        Reset filters
                      </Button>
                    </Box>
                  </div>
                )}
              </Box>
            </Stack>
          </Box>
          {/* clip rather than hidden, as hidden stops the tabs below from sticking */}
          <Box sx={{ overflow: 'clip', width: '100%' }}>
            <Paper>
              <Box
                sx={{
                  borderBottom: 1,
                  borderColor: 'divider',
                  // Keep the tabs in view below the fixed top bar while the results scroll
                  position: 'sticky',
                  top: { xs: 56 + (uiConfig.banner.enabled ? 32 : 0), sm: topBarBottom },
                  zIndex: 1,
                  bgcolor: 'background.paper',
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

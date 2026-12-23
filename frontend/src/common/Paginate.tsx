import CalendarMonth from '@mui/icons-material/CalendarMonth'
import Check from '@mui/icons-material/Check'
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import LineWeight from '@mui/icons-material/LineWeight'
import Sort from '@mui/icons-material/Sort'
import SortByAlpha from '@mui/icons-material/SortByAlpha'
import {
  Box,
  Button,
  Divider,
  Grid,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Pagination,
  Stack,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { isArray } from 'lodash-es'
import { type MouseEvent, type ReactElement, useCallback, useEffect, useMemo, useState } from 'react'
import semver from 'semver'
import EmptyBlob from 'src/common/EmptyBlob'
import LimitedTextField from 'src/common/LimitedTextField'

interface PaginateProps<T> {
  list: Array<T>
  pageSize?: number
  emptyListText?: string
  sortingProperties: SortingProperty<T>[]
  searchFilterProperty: keyof T
  searchPlaceholderText?: string
  hideSearchInput?: boolean
  hideSortingControls?: boolean
  defaultSortProperty: keyof T
  defaultSortDirection?: SortingDirectionKeys
  prioritiseItems?: (a: T, b: T) => number
  hideBorders?: boolean
  hideDividers?: boolean
  displayGrid?: boolean
  groupByProperty?: keyof T
  onSearchChange?: (query: string) => void
  onSortChange?: (value: keyof T) => void
  // Replaces page numbers with a "Load more" button for lists fetched from the server in batches
  onLoadMore?: () => void
  hasMore?: boolean
  isLoadingMore?: boolean
  children: ({ data }: { data: T }) => ReactElement
}

export const SortingDirection = {
  ASC: 'Ascending',
  DESC: 'Descending',
} as const

export type SortingDirectionKeys = (typeof SortingDirection)[keyof typeof SortingDirection]

export interface SortingProperty<T> {
  value: keyof T
  title: string
  iconKind: 'text' | 'date' | 'size'
}

export default function Paginate<T>({
  list,
  pageSize = 10,
  emptyListText = 'No items found',
  sortingProperties,
  searchFilterProperty,
  searchPlaceholderText = 'Search...',
  hideSearchInput = false,
  hideSortingControls = false,
  defaultSortProperty,
  defaultSortDirection = SortingDirection.DESC,
  prioritiseItems,
  hideBorders = false,
  hideDividers = false,
  displayGrid = false,
  groupByProperty,
  onSearchChange,
  onSortChange,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false,
  children,
}: PaginateProps<T>) {
  const [page, setPage] = useState(1)
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const menuOpen = Boolean(anchorEl)
  const [orderByValue, setOrderByValue] = useState<keyof T>(defaultSortProperty)
  const [orderByButtonTitle, setOrderByButtonTitle] = useState('Order by')
  const [ascOrDesc, setAscOrDesc] = useState<SortingDirectionKeys>(defaultSortDirection)
  const [searchFilter, setSearchFilter] = useState('')

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchFilter(value)
      onSearchChange?.(value)
    },
    [onSearchChange],
  )

  const filteredList = list.filter((item: T) => {
    if (!searchFilterProperty) {
      return true
    }

    const value = item[searchFilterProperty as string]
    if (!value) {
      return false
    }

    return value.toLowerCase().includes(searchFilter.toLowerCase())
  })

  const theme = useTheme()

  const pageCount = useMemo(
    () => (isArray(filteredList) ? Math.ceil(filteredList.length / pageSize) : 10),
    [filteredList, pageSize],
  )
  const currentPage = Math.min(page, Math.max(pageCount, 1))

  useEffect(() => {
    setPage((currentPage) => Math.min(currentPage, Math.max(pageCount, 1)))
  }, [pageCount])

  useEffect(() => {
    setOrderByValue(defaultSortProperty)
  }, [defaultSortProperty])

  const handlePageOnChange = (_event: React.ChangeEvent<unknown>, value: number) => {
    setPage(value)
  }

  const sortByValue = useMemo(
    () => (a: T, b: T) => {
      // Group items by a primary key before applying the user-selected sort. Grouping is
      // deliberately independent of the sort direction: lower group values always come first
      // (e.g. folders before files, matching Windows Explorer), so reversing the sort reorders
      // items within each group rather than flipping the groups themselves.
      if (groupByProperty) {
        const groupA = a[groupByProperty]
        const groupB = b[groupByProperty]
        if (groupA !== groupB) {
          return groupA < groupB ? -1 : 1
        }
      }
      if (ascOrDesc === SortingDirection.ASC) {
        return a[orderByValue] < b[orderByValue] ? -1 : 1
      }
      return a[orderByValue] > b[orderByValue] ? -1 : 1
    },
    [ascOrDesc, orderByValue, groupByProperty],
  )

  const checkMenuOption = useCallback(
    (menuOption: string) => {
      return menuOption === orderByValue
    },
    [orderByValue],
  )

  function handleMenuButtonClick(event: MouseEvent<HTMLButtonElement>) {
    setAnchorEl(event.currentTarget)
  }

  const handleMenuButtonClose = () => {
    setAnchorEl(null)
  }

  const displaySortingKindIcon = useCallback((sortingKind: SortingProperty<T>['iconKind']) => {
    switch (sortingKind) {
      case 'text':
        return <SortByAlpha color='primary' />
      case 'date':
        return <CalendarMonth color='primary' />
      case 'size':
        return <LineWeight color='primary' />
      default:
        return <SortByAlpha color='primary' />
    }
  }, [])

  const compareSemanticVersions = useCallback(
    (a: T, b: T) => {
      const priority = prioritiseItems?.(a, b) ?? 0
      if (priority !== 0) {
        return priority
      }
      if (typeof a[orderByValue] !== 'string' || typeof b[orderByValue] !== 'string') {
        return 1
      }
      if (ascOrDesc === SortingDirection.ASC) {
        return semver.gt(a[orderByValue], b[orderByValue]) ? 1 : -1
      } else {
        return semver.gt(b[orderByValue], a[orderByValue]) ? 1 : -1
      }
    },
    [ascOrDesc, orderByValue, prioritiseItems],
  )

  const orderByMenuListItems = useCallback(
    (sortingProperty: SortingProperty<T>) => {
      return (
        <MenuItem
          onClick={() => {
            setOrderByValue(sortingProperty.value)
            setOrderByButtonTitle(sortingProperty.title)
            onSortChange?.(sortingProperty.value)
          }}
          sx={{ px: 2.5 }}
          selected={checkMenuOption(sortingProperty.value.toString())}
        >
          <Grid container sx={{ minWidth: '200px' }}>
            <Grid size={2}>
              {checkMenuOption(sortingProperty.value.toString()) ? (
                <Check sx={{ width: '100%' }} color='primary' />
              ) : (
                <Check sx={{ width: '100%' }} color='primary' opacity={0} />
              )}
            </Grid>
            <Grid size={2}>
              <ListItemIcon>{displaySortingKindIcon(sortingProperty.iconKind)}</ListItemIcon>
            </Grid>
            <Grid size={8}>
              <ListItemText>{sortingProperty.title}</ListItemText>
            </Grid>
          </Grid>
        </MenuItem>
      )
    },
    [checkMenuOption, displaySortingKindIcon, onSortChange],
  )

  const ascOrDescMenuListItems = (direction: SortingDirectionKeys) => (
    <MenuItem
      onClick={() => {
        setAscOrDesc(direction)
      }}
      sx={{ px: 2.5 }}
      selected={checkAscOrDesc(direction)}
    >
      <Grid container sx={{ minWidth: '200px' }}>
        <Grid size={2}>
          {checkAscOrDesc(direction) ? (
            <Check sx={{ width: '100%' }} color='primary' />
          ) : (
            <Check sx={{ width: '100%' }} color='primary' opacity={0} />
          )}
        </Grid>
        <Grid size={2}>
          <ListItemIcon>
            {direction === SortingDirection.DESC ? (
              <Sort color='primary' />
            ) : (
              <Sort sx={{ transform: 'scaleY(-1)' }} color='primary' />
            )}
          </ListItemIcon>
        </Grid>
        <Grid size={8}>
          <ListItemText>{direction}</ListItemText>
        </Grid>
      </Grid>
    </MenuItem>
  )

  const checkAscOrDesc = (value: string) => {
    return value === ascOrDesc
  }

  const sortingPropertyMenuItems = useMemo(() => {
    return sortingProperties.map((sortingProperty) => {
      return orderByMenuListItems(sortingProperty)
    })
  }, [sortingProperties, orderByMenuListItems])

  const listDisplay = useMemo(() => {
    let sortedList = filteredList.sort(orderByValue === 'semver' ? compareSemanticVersions : sortByValue)
    if (!onLoadMore) {
      sortedList = sortedList.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    }
    if (isArray(sortedList)) {
      return sortedList.map((item, index) => (
        <div key={item['key']} style={{ width: '100%', height: displayGrid ? '100%' : undefined }}>
          {children({ data: sortedList[index] })}
        </div>
      ))
    }
  }, [
    orderByValue,
    filteredList,
    compareSemanticVersions,
    sortByValue,
    currentPage,
    pageSize,
    children,
    onLoadMore,
    displayGrid,
  ])

  if (list.length === 0) {
    return <EmptyBlob text={emptyListText} />
  }

  return (
    <>
      {(!hideSearchInput || !hideSortingControls) && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{
            justifyContent: 'space-between',
            alignItems: 'center',
            pt: 1,
            pb: 2,
            width: '100%',
            px: 2,
          }}
        >
          {!hideSearchInput && (
            <LimitedTextField
              size='small'
              value={searchFilter}
              label={searchPlaceholderText}
              onChange={(e) => handleSearchChange(e.target.value)}
              // Filtering happens as you type and Enter must not submit an enclosing form
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              sx={{ maxWidth: '200px' }}
            />
          )}
          {!hideSortingControls && (
            <Button
              onClick={handleMenuButtonClick}
              endIcon={anchorEl ? <ExpandLess /> : <ExpandMore />}
              sx={{ maxWidth: '200px' }}
              fullWidth
            >
              <Stack
                direction='row'
                spacing={2}
                sx={{
                  justifyContent: 'space-evenly',
                  minWidth: '150px',
                }}
              >
                {checkAscOrDesc(SortingDirection.ASC) ? (
                  <Sort color='primary' />
                ) : (
                  <Sort sx={{ transform: 'scaleY(-1)' }} color='primary' />
                )}
                {orderByButtonTitle}
              </Stack>
            </Button>
          )}
          {!hideSortingControls && (
            <Menu open={menuOpen} anchorEl={anchorEl} onClose={handleMenuButtonClose} sx={{ minWidth: '200px' }}>
              {sortingPropertyMenuItems}
              {/* The server only sorts newest first, so direction cannot apply to unloaded items */}
              {!onLoadMore && <Divider />}
              {!onLoadMore && ascOrDescMenuListItems(SortingDirection.ASC)}
              {!onLoadMore && ascOrDescMenuListItems(SortingDirection.DESC)}
            </Menu>
          )}
        </Stack>
      )}
      <Box sx={{ px: 2, width: '100%' }}>
        {displayGrid ? (
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
              width: '100%',
              margin: 'auto',
            }}
          >
            {listDisplay}
          </Box>
        ) : (
          <Stack
            sx={{
              border: hideBorders ? 'none' : 'solid',
              borderWidth: '0.5px',
              width: '100%',
              margin: 'auto',
              borderColor: theme.palette.divider,
              borderRadius: 1,
            }}
            divider={hideDividers ? <></> : <Divider flexItem />}
          >
            {listDisplay}
          </Stack>
        )}
      </Box>
      <Stack
        sx={{
          alignItems: 'center',
          width: '100%',
          pt: 3,
          pb: 1,
        }}
      >
        {onLoadMore ? (
          hasMore && (
            <Button onClick={onLoadMore} loading={isLoadingMore}>
              Load more
            </Button>
          )
        ) : (
          <Pagination
            count={pageCount}
            color='secondary'
            page={currentPage}
            onChange={handlePageOnChange}
            aria-label='bottom page pagination navigation'
          />
        )}
      </Stack>
    </>
  )
}

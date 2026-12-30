import { Box, Button, Chip, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material'
import { grey } from '@mui/material/colors'
import { alpha } from '@mui/material/styles'
import { useRouter } from 'next/router'
import { type ParsedUrlQuery } from 'querystring'
import { type ReactElement, type SyntheticEvent, useContext, useMemo } from 'react'
import CopyToClipboardButton from 'src/common/CopyToClipboardButton'
import EntryFavouriteControls from 'src/common/EntryFavouriteControls'
import ExpandableTypography from 'src/common/ExpandableTypography'
import HelpDialog, { type HelpDialogProps } from 'src/common/HelpDialog'
import UnsavedChangesContext from 'src/contexts/unsavedChangesContext'

export interface PageTab {
  title: string
  path: string
  view: ReactElement
  disabled?: boolean
  hidden?: boolean
  datatest?: string
  disabledText?: string
}

interface PageWithTabsProps {
  title: string
  titlePrefix?: string
  subheading?: string
  additionalInfo?: string
  tabs: PageTab[]
  actionButtonTitle?: string
  displayActionButton?: boolean
  actionButtonOnClick?: () => void
  requiredUrlParams?: ParsedUrlQuery
  subheadingToCopy?: string
  additionalHeaderDisplay?: ReactElement
  actionButtonIcon?: ReactElement
  buttonHelpDialog?: HelpDialogProps
  entryKey?: string
}

export default function PageWithTabs({
  title,
  titlePrefix,
  subheading,
  additionalInfo,
  tabs,
  actionButtonTitle = '',
  displayActionButton = false,
  actionButtonOnClick,
  requiredUrlParams = {},
  subheadingToCopy = '',
  additionalHeaderDisplay,
  actionButtonIcon,
  buttonHelpDialog,
  entryKey,
}: PageWithTabsProps) {
  const router = useRouter()
  const { tab } = router.query

  const { unsavedChanges, setUnsavedChanges, sendWarning } = useContext(UnsavedChangesContext)

  const currentTab = useMemo(() => {
    if (!router.isReady) {
      return tabs.find((pageTab) => pageTab.path === tab)?.path ?? ''
    }
    return tabs.find((pageTab) => pageTab.path === tab)?.path ?? tabs[0]?.path ?? ''
  }, [tab, router.isReady, tabs])

  const tabsList = useMemo(
    () =>
      tabs.reduce<ReactElement[]>((visibleTabs, tab) => {
        if (!tab.hidden) {
          visibleTabs.push(
            tab.disabled ? (
              <Tooltip key={tab.title} title={tab.disabledText}>
                <span>
                  <Tab
                    disabled={tab.disabled}
                    value={tab.path}
                    data-test={`${tab.path}Tab`}
                    label={<span>{tab.title}</span>}
                  />
                </span>
              </Tooltip>
            ) : (
              <Tab
                key={tab.title}
                disabled={tab.disabled}
                value={tab.path}
                data-test={`${tab.path}Tab`}
                label={<span>{tab.title}</span>}
              />
            ),
          )
        }
        return visibleTabs
      }, []),
    [tabs],
  )

  const tabPanels = useMemo(
    () =>
      tabs.map((tab) => (
        <CustomTabPanel key={tab.title} currentTab={currentTab} tabKey={tab.path}>
          {tab.view}
        </CustomTabPanel>
      )),
    [currentTab, tabs],
  )

  function handleChange(_event: SyntheticEvent, newValue: string) {
    if (unsavedChanges) {
      if (sendWarning()) {
        continueNavigation(newValue)
      }
      // Do nothing if user does not confirm
    } else {
      continueNavigation(newValue)
    }
  }

  function continueNavigation(newTab: string) {
    setUnsavedChanges(false)
    router.replace({
      query: { ...requiredUrlParams, tab: newTab },
    })
  }

  return (
    <>
      <Stack
        spacing={1}
        sx={{
          pb: 2,
          px: 2,
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1}
          sx={{ alignItems: { xs: 'flex-start', md: 'center' } }}
        >
          <Stack
            direction='row'
            sx={{
              alignItems: 'center',
              gap: 0.5,
              flexWrap: { xs: 'wrap', md: 'nowrap' },
              width: { xs: '100%', md: 'auto' },
              minWidth: 0,
              flexGrow: 1,
            }}
          >
            {titlePrefix && (
              <Typography
                component='span'
                variant='h6'
                sx={(theme) => ({
                  color: alpha(theme.palette.primary.main, 0.65),
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                })}
              >
                {titlePrefix} /
              </Typography>
            )}
            <Tooltip title={title}>
              <Typography
                component='h1'
                color='primary'
                variant='h5'
                sx={(theme) => ({
                  fontSize: { xs: '1.375rem', md: theme.typography.h5.fontSize },
                  fontWeight: 600,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                })}
              >
                {title}
              </Typography>
            </Tooltip>
          </Stack>
          <Stack
            direction='row'
            sx={{
              gap: 1,
              alignItems: 'center',
              flexWrap: { xs: 'wrap', md: 'nowrap' },
              justifyContent: { xs: 'left', md: 'flex-end' },
              width: { xs: '100%', md: 'auto' },
            }}
          >
            {subheading && (
              <Chip
                size='small'
                sx={{
                  height: 30,
                  maxWidth: 240,
                  '& .MuiChip-label': { px: 0, minWidth: 0, display: 'flex' },
                  alignItems: 'center',
                }}
                label={
                  <Stack direction='row' sx={{ alignItems: 'center', minWidth: 0 }}>
                    <Typography variant='caption' sx={{ px: 1.25, borderRight: 1, borderColor: 'divider' }}>
                      ID
                    </Typography>
                    <Tooltip title={subheadingToCopy || subheading}>
                      <Typography variant='caption' noWrap sx={{ px: 1.25, minWidth: 0 }}>
                        {subheadingToCopy || subheading}
                      </Typography>
                    </Tooltip>
                    {subheadingToCopy && (
                      <Box sx={{ borderLeft: 1, borderColor: 'divider', px: 0.25, '& button': { p: 0.5 } }}>
                        <CopyToClipboardButton
                          textToCopy={subheadingToCopy}
                          notificationText='Copied ID to clipboard'
                          ariaLabel='copy ID to clipboard'
                        />
                      </Box>
                    )}
                  </Stack>
                }
              />
            )}
            {entryKey && <EntryFavouriteControls key={entryKey} />}
            {displayActionButton && (
              <Stack direction='row' sx={{ alignItems: 'center' }}>
                <Button
                  sx={{ minWidth: '154px' }}
                  variant='contained'
                  onClick={actionButtonOnClick}
                  startIcon={actionButtonIcon ? actionButtonIcon : <></>}
                  data-test='actionButton'
                >
                  {actionButtonTitle}
                </Button>
                {buttonHelpDialog && <HelpDialog title={buttonHelpDialog.title} content={buttonHelpDialog.content} />}
              </Stack>
            )}
          </Stack>
        </Stack>
        {additionalHeaderDisplay}
      </Stack>
      <Box
        sx={{
          px: 2,
          pb: 1,
          flexGrow: 1,
          minWidth: 0,
        }}
      >
        {additionalInfo && (
          <ExpandableTypography
            sx={{ wordBreak: 'break-word', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
            maxLines={2}
          >
            {additionalInfo}
          </ExpandableTypography>
        )}
      </Box>
      <Box sx={{ width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
        <Tabs
          value={currentTab || false}
          onChange={handleChange}
          aria-label='Tabbed view'
          indicatorColor='secondary'
          scrollButtons='auto'
          variant='scrollable'
          allowScrollButtonsMobile
          sx={{ height: '20px', width: '100%', maxWidth: '100%', minWidth: 0 }}
        >
          {tabsList}
        </Tabs>
      </Box>
      {tabPanels}
    </>
  )
}

interface TabPanelProps {
  children?: ReactElement
  tabKey: string
  currentTab: string
}

function CustomTabPanel(props: TabPanelProps) {
  const { children, tabKey, currentTab, ...other } = props

  return (
    <div role='tabpanel' hidden={currentTab !== tabKey} {...other}>
      {currentTab === tabKey && (
        <Box
          sx={(theme) => ({
            // TODO - use "theme.applyStyles" when implementing dark mode
            backgroundColor: grey[800],
            p: 2,
            mb: 2,
            ...theme.applyStyles('light', {
              backgroundColor: 'white',
            }),
          })}
        >
          {children}
        </Box>
      )}
    </div>
  )
}

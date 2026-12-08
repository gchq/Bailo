import { Badge, ListItem, ListItemButton, ListItemIcon, ListItemText, Tooltip } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { type ReactElement, useContext } from 'react'
import CurrentUserContext from 'src/contexts/currentUserContext'
import Link from 'src/Link'
import { type RoleKeys } from 'types/types'
import { hasSystemRole } from 'utils/roles'

interface NavMenuItemProps {
  menuPage: string
  selectedPage: string
  drawerOpen: boolean
  href: string
  icon: ReactElement
  primaryText: string
  title: string
  badgeCount?: number
  openLinkInNewTab?: boolean
  requiredRole?: RoleKeys
  isNew?: boolean
}
export function NavMenuItem({
  menuPage,
  drawerOpen,
  icon,
  href,
  primaryText,
  selectedPage,
  title,
  badgeCount = 0,
  openLinkInNewTab = false,
  requiredRole,
  isNew = false,
}: NavMenuItemProps) {
  const currentUser = useContext(CurrentUserContext)
  const theme = useTheme()

  if (requiredRole && !hasSystemRole(currentUser, requiredRole)) {
    return
  }

  const iconWithBadges = (
    <Badge badgeContent='New' color='success' invisible={!isNew}>
      <Badge badgeContent={badgeCount} color='secondary' invisible={badgeCount === 0}>
        {icon}
      </Badge>
    </Badge>
  )

  return (
    <ListItem disablePadding>
      <Link href={href} newTab={openLinkInNewTab} style={{ width: '100%', textDecoration: 'none' }}>
        <ListItemButton selected={selectedPage === menuPage}>
          <ListItemIcon sx={{ mr: 2 }}>
            {!drawerOpen ? (
              <Tooltip arrow title={title} placement='right'>
                {iconWithBadges}
              </Tooltip>
            ) : (
              iconWithBadges
            )}
          </ListItemIcon>
          <ListItemText primary={primaryText} sx={{ textDecoration: 'none', color: theme.palette.primary.main }} />
        </ListItemButton>
      </Link>
    </ListItem>
  )
}

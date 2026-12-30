import { keyframes } from '@emotion/react'
import Favorite from '@mui/icons-material/Favorite'
import FavoriteBorder from '@mui/icons-material/FavoriteBorder'
import { Box, IconButton, Stack, SvgIcon, Tooltip } from '@mui/material'
import { useState } from 'react'

const bellRing = keyframes`
  0%, 100% { transform: rotate(0deg); }
  16% { transform: rotate(27deg); }
  36% { transform: rotate(-21deg); }
  55% { transform: rotate(14deg); }
  72% { transform: rotate(-8deg); }
  87% { transform: rotate(3deg); }
`

const clapperRing = keyframes`
  0%, 12%, 100% { transform: rotate(0deg); }
  28% { transform: rotate(-30deg); }
  47% { transform: rotate(25deg); }
  65% { transform: rotate(-17deg); }
  82% { transform: rotate(9deg); }
`

const heartBeat = keyframes`
  0%, 100% { transform: scale(1); }
  20% { transform: scale(1.3); }
  38% { transform: scale(0.95); }
  55% { transform: scale(1.18); }
  75% { transform: scale(1); }
`

const breakLeft = keyframes`
  0% { transform: translate(0, 0) rotate(0); opacity: 1; }
  30% { transform: translate(-2px, -2px) rotate(-12deg); opacity: 1; }
  100% { transform: translate(-9px, 9px) rotate(-35deg); opacity: 0; }
`

const breakRight = keyframes`
  0% { transform: translate(0, 0) rotate(0); opacity: 1; }
  30% { transform: translate(2px, -2px) rotate(12deg); opacity: 1; }
  100% { transform: translate(9px, 9px) rotate(35deg); opacity: 0; }
`

const filledBellPath =
  'M6 16v-5c0-3.07 1.64-5.64 4.5-6.32V4c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v.68C16.36 5.36 18 7.93 18 11v5l2 2v1H4v-1z'

export default function EntryFavouriteControls() {
  const [favourite, setFavourite] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [ringCount, setRingCount] = useState(0)
  const [beatCount, setBeatCount] = useState(0)
  const [breaking, setBreaking] = useState(false)

  function update(favouriteValue: boolean, notificationValue: boolean) {
    setFavourite(favouriteValue)
    setNotifications(notificationValue)
    if (!favouriteValue) {
      setRingCount(0)
    }
  }

  return (
    <Stack direction='row' sx={{ alignItems: 'center' }}>
      <Tooltip title={favourite ? 'Remove from favourites' : 'Add to favourites'}>
        <IconButton
          disabled //remove this on API implementation
          aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={favourite}
          onClick={() => {
            setBreaking(favourite)
            update(!favourite, favourite ? false : notifications)
            setBeatCount((count) => count + 1)
          }}
          sx={{
            color: 'error.main',
            position: 'relative',
            '& > svg': favourite && beatCount > 0 ? { animation: `${heartBeat} 600ms ease-in-out` } : {},
            '& .heart-left': {
              clipPath: 'polygon(0 0, 50% 0, 45% 38%, 51% 50%, 46% 64%, 50% 100%, 0 100%)',
              animation: `${breakLeft} 650ms ease-in forwards`,
            },
            '& .heart-right': {
              clipPath: 'polygon(50% 0, 100% 0, 100% 100%, 50% 100%, 46% 64%, 51% 50%, 45% 38%)',
              animation: `${breakRight} 650ms ease-in forwards`,
            },
            '@media (prefers-reduced-motion: reduce)': {
              '& > svg': { animation: 'none' },
              '& .heartbreak': { display: 'none' },
            },
          }}
        >
          {favourite ? <Favorite key={beatCount} /> : <FavoriteBorder key={beatCount} />}
          {breaking && (
            <Box
              className='heartbreak'
              data-test='heartbreak-animation'
              aria-hidden='true'
              onAnimationEnd={() => setBreaking(false)}
              sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}
            >
              <Favorite className='heart-left' sx={{ gridArea: '1 / 1' }} />
              <Favorite className='heart-right' sx={{ gridArea: '1 / 1' }} />
            </Box>
          )}
        </IconButton>
      </Tooltip>
      <Tooltip
        title={
          favourite
            ? notifications
              ? 'Disable notifications'
              : 'Enable notifications'
            : 'Favourite to enable notifications'
        }
      >
        <span>
          <IconButton
            // disabled={!favourite} TODO: on API implementation, un-comment
            disabled // TODO: on API implementation, remove
            aria-label={notifications ? 'Disable notifications' : 'Enable notifications'}
            aria-pressed={notifications}
            onClick={() => {
              update(true, !notifications)
              if (!notifications) {
                setRingCount((count) => count + 1)
              }
            }}
            sx={{
              color: 'warning.main',
              '&.Mui-disabled': { color: 'action.disabled' },
              '& .bell-body': {
                transformBox: 'view-box',
                transformOrigin: '12px 4px',
                ...(notifications && ringCount > 0 && { animation: `${bellRing} 900ms ease-out` }),
              },
              '& .bell-clapper': {
                transformBox: 'view-box',
                transformOrigin: '12px 19px',
                ...(notifications && ringCount > 0 && { animation: `${clapperRing} 900ms ease-out` }),
              },
              '@media (prefers-reduced-motion: reduce)': {
                '& .bell-body, & .bell-clapper': { animation: 'none' },
              },
            }}
          >
            <SvgIcon key={ringCount} data-testid={notifications ? 'NotificationsIcon' : 'NotificationsNoneIcon'}>
              <path
                className='bell-body'
                d={
                  notifications
                    ? filledBellPath
                    : 'M18 16v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5z'
                }
              />
              <path className='bell-clapper' d='M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2' />
            </SvgIcon>
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
  )
}

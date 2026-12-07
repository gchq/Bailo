import CelebrationTwoTone from '@mui/icons-material/CelebrationTwoTone'
import FavoriteTwoTone from '@mui/icons-material/FavoriteTwoTone'
import InsertEmoticon from '@mui/icons-material/InsertEmoticon'
import ThumbDownTwoTone from '@mui/icons-material/ThumbDownTwoTone'
import ThumbUpTwoTone from '@mui/icons-material/ThumbUpTwoTone'
import { IconButton, Popover, Stack } from '@mui/material'
import { patchResponseReaction } from 'actions/response'
import { useCallback, useContext, useMemo, useState } from 'react'
import CurrentUserContext from 'src/contexts/currentUserContext'
import ReactionDisplay from 'src/reviews/ReactionDisplay'
import { ReactionKind, type ReactionKindKeys, type ResponseInterface } from 'types/types'
import { getErrorMessage } from 'utils/fetcher'

interface ReactionButtonsProps {
  response: ResponseInterface
  mutateResponses: () => void
  onError: (message: string) => void
}

const reactionIcons: Record<ReactionKindKeys, typeof ThumbUpTwoTone> = {
  [ReactionKind.LIKE]: ThumbUpTwoTone,
  [ReactionKind.DISLIKE]: ThumbDownTwoTone,
  [ReactionKind.HEART]: FavoriteTwoTone,
  [ReactionKind.CELEBRATE]: CelebrationTwoTone,
}
const reactionKinds = Object.keys(reactionIcons) as ReactionKindKeys[]

export default function ReactionButtons({ response, mutateResponses, onError }: ReactionButtonsProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null)
  const currentUser = useContext(CurrentUserContext)

  const handleReactionClick = useCallback(
    async (kind: ReactionKindKeys) => {
      const res = await patchResponseReaction(response._id, kind)
      if (!res.ok) {
        onError(await getErrorMessage(res))
      }
      mutateResponses()
      setAnchorEl(null)
    },
    [mutateResponses, onError, response],
  )

  const reactionsList = useMemo(
    () =>
      response.reactions
        ?.filter((reaction) => reaction.users.length > 0)
        .map(({ kind, users }) => {
          const Icon = reactionIcons[kind]
          return (
            <ReactionDisplay
              key={kind}
              kind={kind}
              icon={<Icon fontSize='small' />}
              users={users}
              onReactionClick={handleReactionClick}
            />
          )
        }) ?? [],
    [handleReactionClick, response.reactions],
  )

  const isReactionActive = (kind: ReactionKindKeys) => {
    if (!response.reactions) {
      return false
    }
    return !!response.reactions.find((reaction) => reaction.kind === kind)?.users.includes(currentUser.dn)
  }

  return (
    <>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        sx={{
          alignItems: 'center',
        }}
      >
        <IconButton aria-label='Add reaction' color='primary' onClick={(event) => setAnchorEl(event.currentTarget)}>
          <InsertEmoticon fontSize='small' />
        </IconButton>
        {reactionsList}
      </Stack>
      <Popover
        open={!!anchorEl}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
      >
        <Stack direction='row' spacing={1} sx={{ p: 1 }}>
          {reactionKinds.map((kind) => {
            const Icon = reactionIcons[kind]
            return (
              <IconButton key={kind} aria-label={kind} onClick={() => handleReactionClick(kind)}>
                <Icon fontSize='small' color={isReactionActive(kind) ? 'primary' : 'inherit'} />
              </IconButton>
            )
          })}
        </Stack>
      </Popover>
    </>
  )
}

import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import { Box, Divider, IconButton, Menu, MenuItem, Stack, Typography } from '@mui/material'
import { patchResponse } from 'actions/response'
import { useGetUserInformation } from 'actions/user'
import { useCallback, useMemo, useState } from 'react'
import Loading from 'src/common/Loading'
import UserAvatar from 'src/common/UserAvatar'
import UserDisplay from 'src/common/UserDisplay'
import MessageAlert from 'src/MessageAlert'
import EditableReviewComment from 'src/reviews/EditableReviewComment'
import { type EntityKind, type ResponseInterface, type UserV3 } from 'types/types'
import { formatDateString } from 'utils/dateUtils'
import { getErrorMessage } from 'utils/fetcher'

type ReviewCommentDisplayProps = {
  response: ResponseInterface
  onReplyButtonClick: (value: string) => void
  showReplyButton?: boolean
  currentUser: UserV3 | undefined
  mutateResponses: () => void
}

export default function ReviewCommentDisplay({
  response,
  onReplyButtonClick,
  showReplyButton = true,
  currentUser,
  mutateResponses,
}: ReviewCommentDisplayProps) {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const [isEditMode, setIsEditMode] = useState(false)
  const [comment, setComment] = useState(response.comment || '')
  const [errorMessage, setErrorMessage] = useState('')

  const [entityKind, username] = useMemo(() => response.entity.split(':'), [response.entity])

  const { userInformation, isUserInformationLoading, isUserInformationError } = useGetUserInformation(
    response.entity.split(':')[1],
  )

  const handleReactionsError = useCallback((message: string) => {
    setErrorMessage(message)
  }, [])

  const handleReplyOnClick = (value: string | undefined) => {
    setAnchorEl(null)
    if (value) {
      const username = userInformation ? userInformation.name : response.entity.split(':')[1]
      const originalComment = value.replace(/^/gm, '>')
      const quote = `> Replying to **${username}** on **${formatDateString(response.createdAt)}** \n>\n${originalComment}`
      onReplyButtonClick(quote)
    }
  }

  const handleEditOnClick = () => {
    setAnchorEl(null)
    setIsEditMode(true)
  }

  const handleEditOnCancel = () => {
    setIsEditMode(false)
    setErrorMessage('')
    setComment(response.comment || '')
  }

  const handleEditOnSave = async () => {
    setErrorMessage('')
    const res = await patchResponse(response._id, comment)
    if (!res.ok) {
      setErrorMessage(await getErrorMessage(res))
    } else {
      mutateResponses()
      setIsEditMode(false)
    }
  }

  if (isUserInformationError && isUserInformationError.status !== 404) {
    return <MessageAlert message={isUserInformationError.info.message} severity='error' />
  }

  if (isUserInformationLoading) {
    return <Loading />
  }

  return (
    <>
      <Stack
        direction='row'
        spacing={0.5}
        sx={{
          alignItems: 'flex-start',
        }}
      >
        <Box sx={{ pt: 2.5, pl: 2 }}>
          <UserAvatar entity={{ kind: entityKind as EntityKind, id: username }} />
        </Box>
        <Box
          sx={{
            width: '100%',
            p: 1,
          }}
        >
          <Stack
            direction='row'
            spacing={1}
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
            }}
          >
            <Stack direction='row' spacing={1}>
              <UserDisplay dn={username} />
              <span>{' has left a comment'}</span>
            </Stack>
            <Stack
              direction='row'
              spacing={1}
              sx={{
                alignItems: 'center',
              }}
            >
              <Typography
                sx={{
                  fontWeight: 'bold',
                }}
              >
                {formatDateString(response.createdAt)}
              </Typography>
              <IconButton onClick={(event) => setAnchorEl(event.currentTarget)} aria-label='Actions'>
                <MoreHorizIcon />
              </IconButton>
            </Stack>
          </Stack>
          <Divider sx={{ mb: 1 }} />
          <EditableReviewComment
            comment={comment}
            onCommentChange={setComment}
            response={response}
            isEditMode={isEditMode}
            onCancel={handleEditOnCancel}
            onSave={handleEditOnSave}
            onReactionsError={handleReactionsError}
            mutateResponses={mutateResponses}
          />
          <MessageAlert message={errorMessage} severity='error' />
        </Box>
      </Stack>
      <Menu anchorEl={anchorEl} open={!!anchorEl} onClose={() => setAnchorEl(null)}>
        {showReplyButton && <MenuItem onClick={() => handleReplyOnClick(comment)}>Reply</MenuItem>}
        {currentUser && currentUser.dn === username && <MenuItem onClick={handleEditOnClick}>Edit</MenuItem>}
      </Menu>
    </>
  )
}

import dayjs, { type Dayjs } from '@dayjs'
import { Box, Button, Divider, Stack, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { DatePicker } from '@mui/x-date-pickers'
import { type PickerValue } from '@mui/x-date-pickers/internals'
import { patchEntry } from 'actions/entry'
import { postGenericReviewResponse, postReview, useGetReviewRequestsForModel } from 'actions/review'
import { useCallback, useContext, useMemo, useState } from 'react'
import ConfirmationDialogue from 'src/common/ConfirmationDialogue'
import EntrySelect from 'src/common/EntrySelect'
import Loading from 'src/common/Loading'
import ReviewPopper from 'src/common/ReviewPopper'
import TagSelector from 'src/common/TagSelector'
import UserDisplay from 'src/common/UserDisplay'
import UiConfigContext from 'src/contexts/uiConfigContext'
import UserPermissionsContext from 'src/contexts/userPermissionsContext'
import EntryMessageButtons from 'src/entry/EntryMessageButtons'
import LastReviewOverviewDetails from 'src/entry/LastReviewOverviewDetails'
import EntryRolesDialog from 'src/entry/overview/EntryRolesDialog'
import ReviewHistoryDialog from 'src/entry/overview/ReviewHistoryDialog'
import ErrorWrapper from 'src/errors/ErrorWrapper'
import useNotification from 'src/hooks/useNotification'
import { Decision, type DecisionKeys, type EntryInterface, EntryKind, ReviewKind } from 'types/types'
import { sortByCreatedAtDescending } from 'utils/arrayUtils'
import {
  formatDateStringAsDayMonthAndYear,
  increaseCurrentDateByHumanInterval,
  utcStartOfCurrentDate,
} from 'utils/dateUtils'
import { getErrorMessage } from 'utils/fetcher'
import { toSentenceCase } from 'utils/stringUtils'

interface OrganisationAndStateDetailsProps {
  entry: EntryInterface
  mutateEntry: () => void
  dialogView?: boolean
}

export default function EntryOverviewDetails({
  entry,
  mutateEntry,
  dialogView = false,
}: OrganisationAndStateDetailsProps) {
  const [rolesDialogOpen, setRolesDialogOpen] = useState(false)
  const [entryTagUpdateErrorMessage, setEntryTagUpdateErrorMessage] = useState('')
  const [reviewHistoryOpen, setReviewHistoryOpen] = useState(false)
  const [reviewDate, setReviewDate] = useState<PickerValue>()
  const [reviewConfirmationOpen, setReviewConfirmationOpen] = useState(false)
  const [reviewErrorMessage, setReviewErrorMessage] = useState('')
  const [isReviewButtonLoading, setIsReviewButtonLoading] = useState(false)
  const [reviewComment, setReviewComment] = useState('')

  const sendNotification = useNotification()

  const { reviews, isReviewsLoading, isReviewsError, mutateReviews } = useGetReviewRequestsForModel({
    modelId: entry.id,
    kind: ReviewKind.LIFECYCLE,
    open: true,
  })
  const {
    reviews: archivedReviews,
    isReviewsLoading: isArchivedReviewsLoading,
    isReviewsError: isArchivedReviewsError,
    mutateReviews: mutateArchivedReviews,
  } = useGetReviewRequestsForModel({
    modelId: entry.id,
    kind: ReviewKind.LIFECYCLE,
    open: false,
  })
  const uiConfig = useContext(UiConfigContext)

  const { userPermissions } = useContext(UserPermissionsContext)
  const theme = useTheme()

  const collaboratorList = useMemo(() => {
    return (
      <Stack
        direction='row'
        spacing={1}
        sx={{
          alignItems: 'center',
        }}
      >
        {entry.collaborators.slice(0, 5).map((collaborator) => {
          return <UserDisplay key={collaborator.entity} dn={collaborator.entity} displayAsAvatar />
        })}
        {entry.collaborators.length > 5 && <Typography>...and {entry.collaborators.length - 5} more</Typography>}
      </Stack>
    )
  }, [entry])

  const updateEntryPermission = useMemo(() => userPermissions['editEntry'], [userPermissions])
  const isEditable = updateEntryPermission.hasPermission && !dialogView

  const handleEntryTagOnChange = async (newTags: string[]) => {
    setEntryTagUpdateErrorMessage('')
    const response = await patchEntry(entry.id, { tags: newTags })
    if (!response.ok) {
      setEntryTagUpdateErrorMessage(await getErrorMessage(response))
    } else {
      mutateEntry()
    }
  }

  const handleConfirmReviewDate = useCallback(async () => {
    const res = await postReview({ modelId: entry.id, kind: ReviewKind.LIFECYCLE, dueDate: reviewDate })
    if (res.ok) {
      sendNotification({ msg: 'Next model card review date set.', variant: 'success' })
      mutateArchivedReviews()
      mutateReviews()
    } else {
      sendNotification({ msg: await getErrorMessage(res), variant: 'error' })
    }
    setReviewConfirmationOpen(false)
  }, [entry.id, mutateArchivedReviews, mutateReviews, reviewDate, sendNotification])

  const handleReviewConfirmationModal = useCallback(async () => {
    if (reviewDate && reviewDate < utcStartOfCurrentDate()) {
      setReviewConfirmationOpen(true)
    } else {
      await handleConfirmReviewDate()
    }
  }, [handleConfirmReviewDate, reviewDate])

  async function handleSubmitReview(
    decision: DecisionKeys,
    comment: string,
    _role: string,
    dueDate: Dayjs | null | undefined,
  ) {
    setReviewErrorMessage('')
    if (!entry.id) {
      return setReviewErrorMessage('Could not find model ID')
    }
    if (!reviews[0]._id) {
      return setReviewErrorMessage('Could not find review ID')
    }
    if (decision === Decision.Approve && !dueDate) {
      return setReviewErrorMessage('Please provide a valid due date.')
    }

    setIsReviewButtonLoading(true)
    const res = await postGenericReviewResponse({
      kind: ReviewKind.LIFECYCLE,
      comment,
      decision,
      reviewId: reviews[0]._id,
      dueDate,
    })

    if (!res.ok) {
      setIsReviewButtonLoading(false)
      setReviewErrorMessage(await getErrorMessage(res))
    } else {
      mutateReviews()
    }
  }

  if (isReviewsLoading || isArchivedReviewsLoading) {
    return <Loading />
  }

  if (isReviewsError) {
    return <ErrorWrapper message={isReviewsError.info.message} />
  }

  if (isArchivedReviewsError) {
    return <ErrorWrapper message={isArchivedReviewsError.info.message} />
  }

  return (
    <>
      <Box>
        <Stack
          spacing={2}
          divider={<Divider flexItem />}
          sx={{ mr: 0, backgroundColor: theme.palette.container.main, p: 2, borderRadius: 1 }}
        >
          <Stack direction='row' sx={{ justifyContent: 'space-between' }} spacing={2}>
            <Typography color='primary' variant='h6' component='h2'>
              {`${toSentenceCase(entry.kind)} details`}
            </Typography>
            <EntryMessageButtons entry={entry} />
          </Stack>
          <Stack>
            {uiConfig.modelDetails.organisations.length > 0 && (
              <EntrySelect
                label='Organisation'
                editable={isEditable}
                value={entry.organisation}
                entryId={entry.id}
                field='organisation'
                mutate={mutateEntry}
                options={uiConfig.modelDetails.organisations}
              />
            )}
            {uiConfig.modelDetails.states.length > 0 && entry.card && (
              <EntrySelect
                label='State'
                editable={isEditable}
                value={entry.state}
                entryId={entry.id}
                field='state'
                mutate={mutateEntry}
                options={uiConfig.modelDetails.states}
                showWarningWhenUnset
              />
            )}
          </Stack>
          {entry.kind !== EntryKind.DATA_CARD && entry.card && (
            <Stack spacing={1}>
              <Typography color='primary' sx={{ fontWeight: 'bold' }}>
                Model card review
              </Typography>
              {isEditable && reviews.length === 0 && (
                <>
                  <DatePicker
                    value={reviewDate}
                    sx={{ backgroundColor: 'unset', borderRadius: 1, maxWidth: 'fit-content' }}
                    onChange={(newValue) => {
                      setReviewDate(newValue)
                    }}
                    minDate={dayjs('2000/01/01')}
                    maxDate={
                      uiConfig.lifecycle.maxReviewInterval === ''
                        ? undefined
                        : increaseCurrentDateByHumanInterval(uiConfig.lifecycle.maxReviewInterval)
                    }
                  />
                  <Button
                    disabled={!reviewDate}
                    sx={{ maxWidth: 'fit-content' }}
                    onClick={handleReviewConfirmationModal}
                  >
                    Confirm
                  </Button>
                </>
              )}
              {!updateEntryPermission.hasPermission && reviews.length === 0 && <em>No review date set</em>}
              <Stack
                direction={{ md: 'column', lg: 'row' }}
                spacing={1}
                sx={{ alignItems: 'center' }}
                divider={<Divider flexItem orientation='vertical' />}
              >
                {reviews.length > 0 && (
                  <Typography>
                    {reviews[0].dueDate
                      ? formatDateStringAsDayMonthAndYear(reviews[0].dueDate.toString())
                      : 'Invalid date'}
                  </Typography>
                )}
                {isEditable && reviews[0] && (
                  <>
                    <ReviewPopper
                      reviews={reviews}
                      onSubmit={handleSubmitReview}
                      isLoading={isReviewButtonLoading}
                      errorMessage={reviewErrorMessage}
                      reviewComment={reviewComment}
                      onReviewCommentChange={(comment) => setReviewComment(comment)}
                      buttonSize='small'
                      buttonVariant='outlined'
                      includeDueDate
                      buttonText='Review'
                      hideButtonIcon
                      hideRequestChangesButton
                      popperPlacement='right-end'
                    />
                  </>
                )}
                {!dialogView && archivedReviews.length > 0 && (
                  <Button
                    size='small'
                    onClick={() => {
                      setReviewHistoryOpen(true)
                    }}
                    variant='outlined'
                  >
                    History
                  </Button>
                )}
              </Stack>
              {archivedReviews.length > 0 && (
                <LastReviewOverviewDetails reviewId={archivedReviews.sort(sortByCreatedAtDescending)[0]._id} />
              )}
            </Stack>
          )}
          <Stack spacing={1}>
            <Button
              size='small'
              onClick={() => setRolesDialogOpen(true)}
              sx={{ width: 'max-content', fontWeight: 'bold' }}
            >
              View collaborators
            </Button>
            {collaboratorList}
          </Stack>
          <Stack spacing={1}>
            <Typography>
              <span style={{ fontWeight: 'bold', color: theme.palette.primary.main }}>Tags: </span>
            </Typography>
            <TagSelector
              onChange={handleEntryTagOnChange}
              errorText={entryTagUpdateErrorMessage}
              tags={entry.tags}
              restrictedToAction={'editEntry'}
            ></TagSelector>
          </Stack>
        </Stack>
        <EntryRolesDialog entry={entry} open={rolesDialogOpen} onClose={() => setRolesDialogOpen(false)} />
        <ReviewHistoryDialog
          open={reviewHistoryOpen}
          onClose={() => setReviewHistoryOpen(false)}
          entry={entry}
          mutateEntry={mutateEntry}
        />
      </Box>
      <ConfirmationDialogue
        open={reviewConfirmationOpen}
        title='Review date is in the past'
        onConfirm={handleConfirmReviewDate}
        onCancel={() => setReviewConfirmationOpen(false)}
        dialogMessage={
          'You have selected a date that has already passed. Please confirm whether you want to continue or choose a different review date.'
        }
      />
    </>
  )
}

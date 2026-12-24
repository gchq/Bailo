import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import FolderCopy from '@mui/icons-material/FolderCopy'
import Gavel from '@mui/icons-material/Gavel'
import Lock from '@mui/icons-material/Lock'
import LockOpen from '@mui/icons-material/LockOpen'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Divider,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  Typography,
} from '@mui/material'
import { postEntry, useGetEntryRoles } from 'actions/entry'
import { useRouter } from 'next/router'
import { type SyntheticEvent, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import Loading from 'src/common/Loading'
import CurrentUserContext from 'src/contexts/currentUserContext'
import EntryDescriptionInput from 'src/entry/EntryDescriptionInput'
import EntryNameInput from 'src/entry/EntryNameInput'
import EntryOrganisationInput from 'src/entry/EntryOrganisationInput'
import EntryAccessInput from 'src/entry/settings/EntryAccessInput'
import SourceModelInput from 'src/entry/SourceModelInput'
import ErrorWrapper from 'src/errors/ErrorWrapper'
import Link from 'src/Link'
import MessageAlert from 'src/MessageAlert'
import TagSelector from 'src/MuiForms/TagSelector'
import {
  type CollaboratorEntry,
  EntityKind,
  type EntryForm,
  EntryKind,
  type EntryKindKeys,
  EntryKindLabel,
  EntryVisibility,
} from 'types/types'
import { getErrorMessage } from 'utils/fetcher'

type CreateEntryProps = {
  createEntryKind: EntryKindKeys
  onFormStateChange: (state: { isFormValid: boolean; isSubmitting: boolean }) => void
}

export default function CreateEntry({ createEntryKind, onFormStateChange }: CreateEntryProps) {
  const router = useRouter()

  const currentUser = useContext(CurrentUserContext)

  const [name, setName] = useState('')
  const [sourceModelId, setSourceModelId] = useState('')
  const [description, setDescription] = useState('')
  const [organisation, setOrganisation] = useState<string>('')
  const [visibility, setVisibility] = useState<EntryForm['visibility']>(
    createEntryKind !== EntryKind.UNTRUSTED_MODEL ? EntryVisibility.Public : EntryVisibility.Private,
  )
  const { entryRoles, isEntryRolesLoading, isEntryRolesError } = useGetEntryRoles()
  const [collaborators, setCollaborators] = useState<CollaboratorEntry[]>([
    { entity: `${EntityKind.USER}:${currentUser.dn}`, roles: ['owner'] },
  ])
  const [ungovernedAccess, setUngovernedAccess] = useState(false)
  const [allowTemplating, setAllowTemplating] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [tags, setTags] = useState<string[]>([])

  const isFormValid = useMemo(
    () => name && description && (sourceModelId || createEntryKind !== EntryKind.MIRRORED_MODEL),
    [name, description, createEntryKind, sourceModelId],
  )

  useEffect(() => {
    onFormStateChange({ isFormValid: Boolean(isFormValid), isSubmitting: loading })
  }, [isFormValid, loading, onFormStateChange])

  const handleCollaboratorsChange = useCallback((updatedCollaborators: CollaboratorEntry[]) => {
    setCollaborators(updatedCollaborators)
  }, [])

  const entryKindForRedirect = useMemo(() => {
    return createEntryKind === EntryKind.MODEL ||
      createEntryKind === EntryKind.MIRRORED_MODEL ||
      createEntryKind === EntryKind.UNTRUSTED_MODEL
      ? EntryKind.MODEL
      : createEntryKind
  }, [createEntryKind])

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setErrorMessage('')

    const formData: EntryForm = {
      name,
      kind: createEntryKind,
      description,
      organisation,
      visibility,
      collaborators,
      tags,
      settings: {
        ungovernedAccess,
        allowTemplating,
        mirror: {
          sourceModelId,
        },
      },
    }
    const response = await postEntry(formData)

    if (!response.ok) {
      setErrorMessage(await getErrorMessage(response))
      setLoading(false)
    } else {
      const data = await response.json()
      router.push(`/${entryKindForRedirect}/${data.model.id}`)
    }
  }

  const privateLabel = useMemo(() => {
    return (
      <Stack
        direction='row'
        spacing={1}
        sx={{
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Lock />
        <Stack sx={{ my: 1 }}>
          <Typography
            sx={{
              fontWeight: 'bold',
            }}
          >
            Private
          </Typography>
          <Typography variant='caption'>
            {`Only named individuals will be able to view this ${EntryKindLabel[createEntryKind]}`}
          </Typography>
        </Stack>
      </Stack>
    )
  }, [createEntryKind])

  const publicLabel = useMemo(() => {
    return (
      <Stack
        direction='row'
        spacing={1}
        sx={{
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <LockOpen />
        <Stack sx={{ my: 1 }}>
          <Typography
            sx={{
              fontWeight: 'bold',
            }}
          >
            Public
          </Typography>
          <Typography variant='caption'>
            {`Any authorised user will be able to see this ${EntryKindLabel[createEntryKind]}`}
          </Typography>
        </Stack>
      </Stack>
    )
  }, [createEntryKind])

  const allowTemplatingLabel = useMemo(() => {
    return (
      <Stack
        direction='row'
        spacing={1}
        sx={{
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <FolderCopy />
        <Stack sx={{ my: 1 }}>
          <Typography
            sx={{
              fontWeight: 'bold',
            }}
          >
            Templating
          </Typography>
          <Typography variant='caption'>
            {`Allow this to be used as a template for another ${EntryKindLabel[createEntryKind]}`}
          </Typography>
        </Stack>
      </Stack>
    )
  }, [createEntryKind])

  const ungovernedAccessLabel = useMemo(() => {
    return (
      <Stack
        direction='row'
        spacing={1}
        sx={{
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Gavel />
        <Stack sx={{ my: 1 }}>
          <Typography
            sx={{
              fontWeight: 'bold',
            }}
          >
            Ungoverned Access Requests
          </Typography>
          <Typography variant='caption'>
            {`Allow users to request access without the need for authorisation from ${EntryKindLabel[createEntryKind]} owners`}
          </Typography>
        </Stack>
      </Stack>
    )
  }, [createEntryKind])

  if (isEntryRolesError) {
    return <ErrorWrapper message={isEntryRolesError.info.message} />
  }

  return (
    <>
      <Paper sx={{ p: 2, mb: 1 }}>
        <Box component='form' id='create-entry-form' onSubmit={handleSubmit}>
          <Stack divider={<Divider orientation='vertical' flexItem />} spacing={2}>
            <>
              <Typography component='h2' variant='h6'>
                Overview
              </Typography>
              <Stack spacing={2} direction={{ xs: 'column', sm: 'row' }}>
                <Box sx={{ width: '100%' }}>
                  <EntryNameInput autoFocus value={name} kind={createEntryKind} onChange={(value) => setName(value)} />
                </Box>
                <Box sx={{ width: '100%' }}>
                  <EntryOrganisationInput value={organisation} onChange={(value) => setOrganisation(value)} />
                </Box>
                {createEntryKind === EntryKind.MIRRORED_MODEL && (
                  <Box sx={{ width: '100%' }}>
                    <SourceModelInput onChange={(value) => setSourceModelId(value)} value={sourceModelId} />
                  </Box>
                )}
              </Stack>
              <EntryDescriptionInput value={description} onChange={(value) => setDescription(value)} />
            </>
            <Divider />
            <>
              <Typography component='h3' variant='h6'>
                Access control
              </Typography>
              {createEntryKind === EntryKind.UNTRUSTED_MODEL && (
                <Typography color='warning'>Untrusted models can only be private.</Typography>
              )}
              {createEntryKind !== EntryKind.UNTRUSTED_MODEL && (
                <RadioGroup
                  defaultValue='public'
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as EntryForm['visibility'])}
                >
                  <FormControlLabel
                    value='public'
                    control={<Radio />}
                    label={publicLabel}
                    data-test='publicButtonSelector'
                  />
                  <FormControlLabel
                    value='private'
                    control={<Radio />}
                    label={privateLabel}
                    data-test='privateButtonSelector'
                  />
                </RadioGroup>
              )}
            </>
            <Accordion sx={{ borderTop: 'none' }}>
              <AccordionSummary
                sx={{ pl: 0 }}
                expandIcon={<ExpandMoreIcon />}
                aria-controls='panel1-content'
                id='panel1-header'
              >
                <Typography component='h3' variant='h6'>
                  Advanced (optional)
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Stack spacing={2} divider={<Divider flexItem />}>
                  <Box>
                    <Typography variant='h6' component='h2'>
                      Manage access list
                    </Typography>
                    <Typography variant='caption'>
                      Please note that only{' '}
                      <Link href='/docs/getting-started/core-concepts#system-roles' target='_blank'>
                        system roles
                      </Link>{' '}
                      can be added at this stage, and review roles should be added once a schema has been selected.
                    </Typography>
                    <Box sx={{ my: 1 }}>
                      {isEntryRolesLoading ? (
                        <Loading />
                      ) : (
                        <EntryAccessInput
                          initialUsers={collaborators}
                          onChange={handleCollaboratorsChange}
                          entryKind={createEntryKind}
                          entryRoles={entryRoles}
                        />
                      )}
                    </Box>
                  </Box>
                  <Stack spacing={2}>
                    <Typography variant='h6' component='h2'>
                      Tags
                    </Typography>
                    <TagSelector
                      onChange={(newTags) => setTags(newTags)}
                      value={tags}
                      label=''
                      id='entry-tag-selector'
                      editable
                    />
                  </Stack>
                  {createEntryKind !== EntryKind.UNTRUSTED_MODEL && (
                    <Stack spacing={2}>
                      <Typography variant='h6' component='h2'>
                        Additional settings
                      </Typography>
                      <FormControlLabel
                        control={
                          <Switch
                            onChange={(e) => setUngovernedAccess(e.target.checked)}
                            checked={ungovernedAccess}
                            size='small'
                          />
                        }
                        label={ungovernedAccessLabel}
                      />
                      <FormControlLabel
                        control={
                          <Switch
                            onChange={(event) => setAllowTemplating(event.target.checked)}
                            checked={allowTemplating}
                            size='small'
                          />
                        }
                        label={allowTemplatingLabel}
                      />
                    </Stack>
                  )}
                </Stack>
              </AccordionDetails>
            </Accordion>
            <MessageAlert message={errorMessage} severity='error' />
          </Stack>
        </Box>
      </Paper>
    </>
  )
}

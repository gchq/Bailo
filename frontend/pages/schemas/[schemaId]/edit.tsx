import ArrowBack from '@mui/icons-material/ArrowBack'
import AutoFixHigh from '@mui/icons-material/AutoFixHigh'
import Create from '@mui/icons-material/Create'
import Restore from '@mui/icons-material/Restore'
import Save from '@mui/icons-material/Save'
import Visibility from '@mui/icons-material/Visibility'
import { Box, Button, Container, Paper, Stack, Typography } from '@mui/material'
import { type RJSFSchema } from '@rjsf/utils'
import { patchSchema, useGetSchema } from 'actions/schema'
import { useRouter } from 'next/router'
import { useContext, useEffect, useState } from 'react'
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued'
import ConfirmationDialogue from 'src/common/ConfirmationDialogue'
import Forbidden from 'src/common/Forbidden'
import Loading from 'src/common/Loading'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import Title from 'src/common/Title'
import CurrentUserContext from 'src/contexts/currentUserContext'
import JsonSchemaForm from 'src/Form/JsonSchemaForm'
import useNotification from 'src/hooks/useNotification'
import Link from 'src/Link'
import { type SplitSchemaNoRender } from 'types/types'
import { getErrorMessage } from 'utils/fetcher'
import { getStepsFromSchema } from 'utils/formUtils'
import { hasSystemRole, PageRequiredRoles } from 'utils/roles'
import { generateRandomValue, getSchemaDestructiveChanges } from 'utils/schemaUtils'

export default function EditSchema() {
  const router = useRouter()
  const currentUser = useContext(CurrentUserContext)
  const sendNotification = useNotification()
  const schemaId = typeof router.query.schemaId === 'string' ? router.query.schemaId : ''
  const { schema, isSchemaLoading, isSchemaError, mutateSchema } = useGetSchema(schemaId, undefined, true)
  const [jsonText, setJsonText] = useState('')
  const [jsonSchema, setJsonSchema] = useState<Record<string, unknown> | null>(null)
  const [splitSchema, setSplitSchema] = useState<SplitSchemaNoRender>({ reference: '', steps: [] })
  const [jsonErrorMessage, setJsonErrorMessage] = useState('')
  const [isPreviewEditMode, setIsPreviewEditMode] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDiffOpen, setIsDiffOpen] = useState(false)
  const [isWarningOpen, setIsWarningOpen] = useState(false)
  const [warningText, setWarningText] = useState('')

  useEffect(() => {
    if (isSchemaError || (!isSchemaLoading && schemaId && !schema)) {
      sendNotification({ msg: 'Unable to load the schema.', variant: 'error' })
    }
  }, [isSchemaError, isSchemaLoading, schema, schemaId, sendNotification])

  useEffect(() => {
    if (schema) {
      setJsonText(JSON.stringify(schema.jsonSchema, null, 2))
      setJsonSchema(schema.jsonSchema as Record<string, unknown>)
    }
  }, [schema])

  useEffect(() => {
    if (!schema || !jsonSchema) {
      setSplitSchema({ reference: '', steps: [] })
      return
    }

    const steps = getStepsFromSchema({ ...schema, jsonSchema }, {}, [])
    for (const step of steps) {
      step.steps = steps
    }
    setSplitSchema({ reference: schema.id, steps })
  }, [schema, jsonSchema])

  if (!hasSystemRole(currentUser, PageRequiredRoles.admin)) {
    return <Forbidden errorMessage='Only administrators can view this page.' />
  }

  if (isSchemaLoading || !schemaId) {
    return <Loading />
  }

  if (isSchemaError || !schema) {
    return null
  }

  const handleJsonChange = (value: string) => {
    setJsonText(value)
    setIsPreviewEditMode(false)
    try {
      const parsed = JSON.parse(value)
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
        throw new Error('The schema must be a JSON object.')
      }
      setJsonSchema(parsed)
      setJsonErrorMessage('')
    } catch (error) {
      setJsonSchema(null)
      const message = error instanceof SyntaxError ? 'The form JSON is not valid.' : (error as Error).message
      setJsonErrorMessage(message)
      sendNotification({ msg: message, variant: 'error' })
    }
  }

  const handleUndoChanges = () => {
    setJsonText(JSON.stringify(schema.jsonSchema, null, 2))
    setJsonSchema(schema.jsonSchema as Record<string, unknown>)
    setJsonErrorMessage('')
    setIsPreviewEditMode(false)
  }

  const handleGenerateRandomInput = () => {
    setSplitSchema((currentSplitSchema) => {
      const steps = currentSplitSchema.steps.map((step) => ({
        ...step,
        state: generateRandomValue(step.schema, step.schema),
      }))
      return {
        ...currentSplitSchema,
        steps: steps.map((step) => ({ ...step, steps })),
      }
    })
  }

  const saveSchema = async () => {
    if (!jsonSchema) {
      return
    }
    setIsSaving(true)
    const response = await patchSchema(schema.id, { jsonSchema })
    if (!response.ok) {
      sendNotification({ msg: await getErrorMessage(response), variant: 'error' })
    } else {
      setJsonText(JSON.stringify(jsonSchema, null, 2))
      sendNotification({ msg: 'Schema form updated.', variant: 'success' })
      await mutateSchema()
    }
    setIsSaving(false)
  }

  const handleSave = () => {
    if (!jsonSchema) {
      return
    }

    setIsDiffOpen(true)
  }

  const handleConfirmDiff = () => {
    setIsDiffOpen(false)

    const { removedQuestions, changedTypes } = getSchemaDestructiveChanges(
      schema.jsonSchema as RJSFSchema,
      jsonSchema as RJSFSchema,
    )
    if (removedQuestions.length > 0 || changedTypes.length > 0) {
      const warnings: string[] = []
      setIsWarningOpen(true)
      if (removedQuestions.length > 0) {
        {
          warnings.push('• A question has been removed')
        }
      }
      if (changedTypes.length > 0) {
        {
          warnings.push('• A question has had its type property changed')
        }
      }
      setWarningText(
        `The following changes could invalidate existing models using this schema: \n\n${warnings.join('\n\n')}\n\n Are you sure you want continue with these changes?`,
      )
      return
    }

    void saveSchema()
  }

  const storedJsonText = JSON.stringify(schema.jsonSchema, null, 2)
  const hasUnsavedChanges = jsonText !== storedJsonText

  return (
    <>
      <Title text={`Edit ${schema.name}`} />
      <Container maxWidth='xl' sx={{ my: 4 }}>
        <Paper sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Link href='/admin?section=schema-list'>
              <Button startIcon={<ArrowBack />} sx={{ width: 'fit-content' }}>
                Back to schema list
              </Button>
            </Link>
            <Stack>
              <Box>
                <Typography variant='h5' component='h1' color='primary'>
                  {schema.name}
                </Typography>
                <Typography variant='body2'>Edit the form definition as JSON.</Typography>
              </Box>
            </Stack>
            <ConfirmationDialogue
              open={isDiffOpen}
              title='Review schema changes'
              maxWidth='xl'
              dialogMessage='Review the changes below before saving the schema.'
              onCancel={() => setIsDiffOpen(false)}
              onConfirm={handleConfirmDiff}
            >
              <Box sx={{ maxHeight: '60vh', overflow: 'auto' }}>
                <ReactDiffViewer
                  oldValue={JSON.stringify(schema.jsonSchema, null, 2)}
                  newValue={JSON.stringify(jsonSchema, null, 2)}
                  splitView
                  compareMethod={DiffMethod.WORDS}
                />
              </Box>
            </ConfirmationDialogue>
            <ConfirmationDialogue
              open={isWarningOpen}
              title='Confirm schema changes'
              dialogMessage=''
              onCancel={() => setIsWarningOpen(false)}
              onConfirm={() => {
                setIsWarningOpen(false)
                void saveSchema()
              }}
              confirmLoading={isSaving}
            >
              <MarkdownDisplay>{warningText}</MarkdownDisplay>
            </ConfirmationDialogue>
            <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ alignItems: 'stretch' }}>
              <Paper
                variant='outlined'
                sx={{
                  flex: '1 1 0',
                  minWidth: 0,
                  p: 2,
                }}
              >
                <Stack direction='row' sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography variant='h6' component='h2' gutterBottom>
                    Form JSON
                  </Typography>
                  <Button
                    color='error'
                    startIcon={<Restore />}
                    disabled={!hasUnsavedChanges || isSaving}
                    onClick={handleUndoChanges}
                  >
                    Undo changes
                  </Button>
                </Stack>
                <Box
                  component='textarea'
                  aria-label='Form JSON'
                  value={jsonText}
                  onChange={(event) => handleJsonChange(event.target.value)}
                  spellCheck={false}
                  sx={{
                    display: 'block',
                    width: '100%',
                    minHeight: 600,
                    resize: 'vertical',
                    boxSizing: 'border-box',
                    p: 1.5,
                    fontFamily: 'monospace',
                    fontSize: '0.875rem',
                    border: 1,
                    borderColor: jsonErrorMessage ? 'error.main' : 'divider',
                    borderWidth: jsonErrorMessage ? 2 : 1,
                    borderRadius: 1,
                    '&:focus': {
                      borderColor: jsonErrorMessage ? 'error.main' : 'divider',
                      borderWidth: jsonErrorMessage ? 2 : 1,
                      outline: 'none',
                    },
                  }}
                />
              </Paper>
              <Stack sx={{ flex: '1 1 0', minWidth: 0 }}>
                <Paper variant='outlined' sx={{ flex: 1, minWidth: 0, p: 2, overflow: 'auto' }}>
                  <Stack direction='row' sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant='h6' component='h2' gutterBottom>
                      Form preview
                    </Typography>
                    {jsonSchema && (
                      <Stack direction='row' spacing={1}>
                        <Button
                          variant='outlined'
                          size='small'
                          startIcon={<AutoFixHigh />}
                          onClick={handleGenerateRandomInput}
                        >
                          Generate random input
                        </Button>
                        <Button
                          variant='outlined'
                          size='small'
                          startIcon={isPreviewEditMode ? <Visibility /> : <Create />}
                          onClick={() => setIsPreviewEditMode((isEditMode) => !isEditMode)}
                        >
                          {isPreviewEditMode ? 'View preview' : 'Edit preview'}
                        </Button>
                      </Stack>
                    )}
                  </Stack>
                  {jsonErrorMessage ? (
                    <Typography color='error'>{jsonErrorMessage}</Typography>
                  ) : jsonSchema ? (
                    <JsonSchemaForm
                      splitSchema={splitSchema}
                      setSplitSchema={setSplitSchema}
                      canEdit={isPreviewEditMode}
                      liveValidation={false}
                    />
                  ) : (
                    <Typography color='text.secondary'>Enter valid JSON to preview the form.</Typography>
                  )}
                </Paper>
              </Stack>
            </Stack>
            <Stack direction='row' sx={{ justifyContent: 'flex-end' }}>
              <Button
                variant='contained'
                startIcon={<Save />}
                size='small'
                loading={isSaving}
                disabled={!jsonSchema}
                onClick={handleSave}
              >
                Save changes
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Container>
    </>
  )
}

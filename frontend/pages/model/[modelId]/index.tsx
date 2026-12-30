import { Alert, Stack, Typography } from '@mui/material'
import { useGetModel } from 'actions/entry'
import { useRouter } from 'next/router'
import { useContext, useMemo } from 'react'
import Loading from 'src/common/Loading'
import PageWithTabs, { type PageTab } from 'src/common/PageWithTabs'
import Title from 'src/common/Title'
import UiConfigContext from 'src/contexts/uiConfigContext'
import UserPermissionsContext from 'src/contexts/userPermissionsContext'
import AccessRequests from 'src/entry/model/AccessRequests'
import DeploymentAssessments from 'src/entry/model/DeploymentAssessments'
import InferenceServices from 'src/entry/model/InferenceServices'
import SourceModelIdField from 'src/entry/model/mirroredModels/SourceModelIdField'
import ModelFileManagement from 'src/entry/model/ModelFileManagement'
import ModelImages from 'src/entry/model/ModelImages'
import Releases from 'src/entry/model/Releases'
import Overview from 'src/entry/Overview'
import Settings from 'src/entry/settings/Settings'
import MultipleErrorWrapper from 'src/errors/MultipleErrorWrapper'
import MessageAlert from 'src/MessageAlert'
import { EntryKind, EntryVisibility } from 'types/types'
import { toTitleCase } from 'utils/stringUtils'

export default function Model() {
  const router = useRouter()
  const { modelId: entryId }: { modelId?: string } = router.query
  const { entry, isEntryLoading, isEntryError, mutateEntry } = useGetModel(entryId)
  const uiConfig = useContext(UiConfigContext)

  const { userPermissions } = useContext(UserPermissionsContext)

  const settingsPermission = useMemo(() => userPermissions['editEntry'], [userPermissions])

  const tabs: PageTab[] = useMemo(
    () =>
      entry
        ? [
            {
              title: 'Overview',
              path: 'overview',
              view: <Overview entry={entry} mutateEntry={mutateEntry} />,
            },
            {
              title: 'Releases',
              path: 'releases',
              view: <Releases model={entry} readOnly={entry.kind === EntryKind.MIRRORED_MODEL} />,
              disabled: !entry.card,
              disabledText: 'Select a schema to view this tab.',
            },
            {
              title: 'Access requests',
              path: 'access',
              view: <AccessRequests model={entry} />,
              datatest: 'accessRequestTab',
              disabled: !entry.card || entry.kind === EntryKind.UNTRUSTED_MODEL,
              disabledText:
                entry.kind === EntryKind.UNTRUSTED_MODEL
                  ? 'Access requests are not available for untrusted models.'
                  : 'Select a schema to view this tab.',
            },
            {
              title: 'Deployment assessments',
              path: 'deployments',
              view: <DeploymentAssessments model={entry} />,
              datatest: 'deploymentAssessmentsTab',
              disabled:
                entry.visibility === EntryVisibility.Private ||
                (uiConfig.deploymentAssessments.deployableModelState !== null &&
                  entry.state !== uiConfig.deploymentAssessments.deployableModelState),
              disabledText:
                entry.visibility === EntryVisibility.Private
                  ? 'Deployment assessments are not available for private models.'
                  : uiConfig.deploymentAssessments.deployableModelState !== null
                    ? `This model's state must be set to ${uiConfig.deploymentAssessments.deployableModelState} in order for it to be included in Deployment Assessments.`
                    : undefined,
            },
            {
              title: 'Registry',
              path: 'registry',
              disabled: entry.kind === EntryKind.UNTRUSTED_MODEL,
              disabledText: 'The registry is not available for untrusted models.',
              view: <ModelImages model={entry} readOnly={entry.kind === EntryKind.MIRRORED_MODEL} />,
            },
            {
              title: 'File management',
              path: 'files',
              view: <ModelFileManagement model={entry} />,
            },
            {
              title: 'Inferencing',
              path: 'inferencing',
              view: <InferenceServices model={entry} />,
              hidden: !uiConfig.inference.enabled,
            },
            {
              title: 'Settings',
              path: 'settings',
              datatest: 'settingsTab',
              disabled: !settingsPermission.hasPermission,
              disabledText: settingsPermission.info,
              view: <Settings entry={entry} mutateEntry={mutateEntry} />,
            },
          ]
        : [],
    [entry, uiConfig, settingsPermission.hasPermission, settingsPermission.info, mutateEntry],
  )

  function requestAccess() {
    router.push(`/model/${entryId}/access-request/schema`)
  }

  function additionalHeaderDisplay() {
    if (!entry) {
      return undefined
    }
    if (entry.kind === EntryKind.MIRRORED_MODEL) {
      return (
        <Alert severity='info' sx={{ py: 0, borderRadius: 0, alignItems: 'center', '& .MuiAlert-message': { py: 0 } }}>
          <Stack direction='row' sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Typography variant='caption'>This is a mirrored model, some sections will be read-only.</Typography>
            <SourceModelIdField entry={entry} mutateEntry={mutateEntry} />
          </Stack>
        </Alert>
      )
    } else if (entry.kind === EntryKind.UNTRUSTED_MODEL) {
      return <MessageAlert message={'This is an untrusted model.'} severity='warning' style={{ margin: 0 }} />
    } else {
      return undefined
    }
  }

  const error = MultipleErrorWrapper(`Unable to load model page`, {
    isEntryError,
  })
  if (error) {
    return error
  }

  return (
    <>
      <Title text={entry ? entry.name : 'Loading...'} />
      {!entry || isEntryLoading ? (
        <Loading />
      ) : (
        <PageWithTabs
          title={entry.name}
          titlePrefix={toTitleCase(entry.kind)}
          subheading={entry.id}
          entryKey={`model:${entry.id}`}
          additionalInfo={entry.description}
          tabs={tabs}
          displayActionButton={entry.card !== undefined && entry.kind !== EntryKind.UNTRUSTED_MODEL}
          actionButtonTitle='Request access'
          actionButtonOnClick={requestAccess}
          requiredUrlParams={{ modelId: entry.id }}
          subheadingToCopy={entry.id}
          additionalHeaderDisplay={additionalHeaderDisplay()}
        />
      )}
    </>
  )
}

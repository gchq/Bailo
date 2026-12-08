import { uniqBy } from 'lodash-es'
import qs from 'querystring'
import { useMemo } from 'react'
import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'

import {
  type BailoError,
  type CollaboratorEntry,
  type EntryForm,
  type EntryInterface,
  EntryKind,
  type EntryKindKeys,
  type EntryRole,
  type EntryUserPermissions,
  type EntryVisibilityKeys,
  type FileInterface,
  MODEL_ENTRY_KINDS,
  type ModelImage,
  type ReleaseInterface,
} from '../types/types'
import { type ErrorInfo, fetcher } from '../utils/fetcher'

const emptyEntryList = []

export interface EntrySearchResult {
  id: string
  name: string
  description: string
  tags: Array<string>
  kind: EntryKindKeys
  organisation?: string
  collaborators?: CollaboratorEntry[]
  state?: string
  peerId?: string
  visibility: EntryVisibilityKeys
  createdAt: Date
  updatedAt: Date
  sourceModelId?: string
}

export interface ModelExportRequest {
  disclaimerAgreement: boolean
  semvers?: ReleaseInterface['semver'][]
}

interface UseListEntriesProps {
  kind?: EntryKindKeys[] | EntryKindKeys
  roles?: string[]
  task?: string
  libraries?: string[]
  organisations?: string[]
  states?: string[]
  peers?: string[]
  users?: string[]
  search?: string
  allowTemplating?: boolean
  schemaId?: string
  titleOnly?: boolean
  adminAccess?: boolean
  visibility?: EntryVisibilityKeys
  enabled?: boolean
}

export function useListEntries({
  kind = [EntryKind.MODEL, EntryKind.MIRRORED_MODEL, EntryKind.UNTRUSTED_MODEL, EntryKind.DATA_CARD],
  roles,
  task,
  libraries,
  organisations,
  states,
  peers,
  users,
  search,
  allowTemplating,
  schemaId,
  titleOnly,
  visibility,
  adminAccess,
  enabled = true,
}: UseListEntriesProps) {
  const queryParams = {
    ...(kind && { kind }),
    ...(roles && { filters: roles }),
    ...(task && { task }),
    ...(libraries && { libraries }),
    ...(organisations && { organisations }),
    ...(states && { states }),
    ...(peers && { peers }),
    ...(users && { users }),
    ...(search && { search }),
    ...(allowTemplating && { allowTemplating }),
    ...(schemaId && { schemaId }),
    ...(titleOnly && { titleOnly }),
    ...(adminAccess && { adminAccess }),
    ...(visibility && { visibility }),
  }
  const { data, isLoading, error, mutate } = useSWR<
    {
      models: EntrySearchResult[]
      errors: Record<string, BailoError>
    },
    ErrorInfo
  >(
    enabled && Object.entries(queryParams).length > 0 ? `/api/v2/models/search?${qs.stringify(queryParams)}` : null,
    fetcher,
  )

  return {
    mutateEntries: mutate,
    entries: data ? data.models : emptyEntryList,
    entryErrors: data ? data.errors : {},
    isEntriesLoading: isLoading,
    isEntriesError: error,
  }
}

export const ENTRY_PAGE_SIZE = 20

export type EntrySortKind = 'createdAt' | 'updatedAt'

interface EntrySearchPage {
  models: EntrySearchResult[]
  errors?: Record<string, BailoError>
  hasMore?: boolean
}

export function useListEntriesInfinite({
  kind,
  roles,
  libraries,
  organisations,
  states,
  peers,
  users,
  search,
  titleOnly,
  sort = 'updatedAt',
  enabled = true,
}: Pick<
  UseListEntriesProps,
  'kind' | 'roles' | 'libraries' | 'organisations' | 'states' | 'peers' | 'users' | 'search' | 'titleOnly' | 'enabled'
> & { sort?: EntrySortKind }) {
  const queryParams = {
    ...(kind && { kind }),
    ...(roles && { filters: roles }),
    ...(libraries && { libraries }),
    ...(organisations && { organisations }),
    ...(states && { states }),
    ...(peers && { peers }),
    ...(users && { users }),
    ...(search && { search }),
    ...(titleOnly && { titleOnly }),
    sort,
    // shortcut: peer results are trimmed when merged so later pages would skip entries, so fetch everything when
    // peers are selected; upgrade to per-source cursors if peer browsing gets slow
    ...(!peers?.length && { limit: ENTRY_PAGE_SIZE }),
  }

  const { data, isLoading, isValidating, error, size, setSize } = useSWRInfinite<EntrySearchPage, ErrorInfo>(
    // The v3 API treats cursor as a page index, not an item offset
    (pageIndex, previousPage: EntrySearchPage | null) =>
      enabled && (!previousPage || previousPage.hasMore)
        ? `/api/v3/models/search?${qs.stringify({ ...queryParams, cursor: pageIndex })}`
        : null,
    fetcher,
  )

  const entries = useMemo(() => {
    // An entry edited while browsing moves between pages, so drop repeats
    return uniqBy(data?.flatMap((page) => page.models) ?? [], (entry) => `${entry.peerId}:${entry.id}`)
  }, [data])
  const entryErrors = useMemo(() => Object.assign({}, ...(data ?? []).map((page) => page.errors ?? {})), [data])

  return {
    entries,
    entryErrors,
    hasMore: !!data?.[data.length - 1]?.hasMore,
    isEntriesLoading: isLoading,
    isLoadingMore: isValidating && size > (data?.length ?? 0),
    isEntriesError: error,
    loadMore: () => setSize(size + 1),
  }
}

export function useGetEntry(entryId: string | undefined | null, kind?: EntryKindKeys[] | EntryKindKeys) {
  const queryParams = {
    ...(kind && { kind }),
  }

  const { data, isLoading, error, mutate } = useSWR<
    {
      model: EntryInterface
    },
    ErrorInfo
  >(entryId ? `/api/v2/model/${entryId}?${qs.stringify(queryParams)}` : null, fetcher)

  return {
    mutateEntry: mutate,
    entry: data?.model,
    isEntryLoading: isLoading,
    isEntryError: error,
  }
}
export function useGetModel(entryId: string | undefined | null) {
  return useGetEntry(entryId, MODEL_ENTRY_KINDS)
}

const emptyRolesList = []

export function useGetEntryRoles(entryId?: string) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      roles: EntryRole[]
    },
    ErrorInfo
  >(entryId ? `/api/v2/roles?modelId=${entryId}` : `/api/v2/roles`, fetcher)

  return {
    mutateEntryRoles: mutate,
    entryRoles: data ? data.roles : emptyRolesList,
    isEntryRolesLoading: isLoading,
    isEntryRolesError: error,
  }
}

const emptyImageList = []

export function useGetModelImages(modelId?: string) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      images: ModelImage[]
    },
    ErrorInfo
  >(modelId ? `/api/v2/model/${modelId}/images` : null, fetcher)

  return {
    mutateModelImages: mutate,
    modelImages: data ? data.images : emptyImageList,
    isModelImagesLoading: isLoading,
    isModelImagesError: error,
  }
}

export function useGetCurrentUserPermissionsForEntry(entryId?: string) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      permissions: EntryUserPermissions
    },
    ErrorInfo
  >(entryId ? `/api/v2/model/${entryId}/permissions/mine` : null, fetcher)

  return {
    mutateEntryUserPermissions: mutate,
    entryUserPermissions: data?.permissions,
    isEntryUserPermissionsLoading: isLoading,
    isEntryUserPermissionsError: error,
  }
}

export function useGetModelFiles(modelId?: string) {
  const { data, isLoading, error, mutate } = useSWR<
    {
      files: Array<FileInterface>
    },
    ErrorInfo
  >(modelId ? `/api/v2/model/${modelId}/files` : null, fetcher)

  return {
    mutateModelFiles: mutate,
    modelFiles: data ? data.files : [],
    isModelFilesLoading: isLoading,
    isModelFilesError: error,
  }
}

export function deleteEntryFile(modelId: string, fileId: string) {
  return fetch(`/api/v2/model/${modelId}/file/${fileId}`, {
    method: `delete`,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function deleteEntryFiles(modelId: string, fileIds: string[]) {
  return fetch(`/api/v2/model/${modelId}/files`, {
    method: 'delete',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileIds }),
  })
}

export function deleteEntryImage(modelId: string, name: string, tag: string) {
  const encodedName = encodeURIComponent(name)
  const encodedTag = encodeURIComponent(tag)
  return fetch(`/api/v2/model/${modelId}/image/${encodedName}/${encodedTag}`, {
    method: `delete`,
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function postEntry(form: EntryForm) {
  return fetch(`/api/v2/models`, {
    method: 'post',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(form),
  })
}

export async function patchEntry(
  entryId: string,
  delta: Partial<
    Pick<
      EntryInterface,
      'name' | 'description' | 'collaborators' | 'visibility' | 'settings' | 'organisation' | 'state' | 'tags'
    >
  >,
) {
  return fetch(`/api/v2/model/${entryId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(delta),
  })
}

export async function deleteEntry(entryId: string) {
  return fetch(`/api/v2/model/${entryId}`, {
    method: 'delete',
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function postEntryExportToS3(entryId: string, modelExport: ModelExportRequest) {
  return fetch(`/api/v2/model/${entryId}/export/s3`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(modelExport),
  })
}

export function useGetPopularEntryTags() {
  const { data, isLoading, error, mutate } = useSWR<
    {
      tags: string[]
    },
    ErrorInfo
  >('/api/v2/models/tags', fetcher)

  return {
    mutateTags: mutate,
    tags: data ? data.tags : [],
    isTagsLoading: isLoading,
    isTagsError: error,
  }
}

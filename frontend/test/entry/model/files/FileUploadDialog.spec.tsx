import { ThemeProvider } from '@mui/material/styles'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { deleteEntryFile } from 'actions/entry'
import { postFileForModelId } from 'actions/file'
import UnsavedChangesContext from 'src/contexts/unsavedChangesContext'
import UserPermissionsContext from 'src/contexts/userPermissionsContext'
import FileUploadDialog from 'src/entry/model/files/FileUploadDialog'
import { defaultUserPermissions } from 'src/hooks/UserPermissionsHook'
import { lightTheme } from 'src/theme'
import { type FileInterface } from 'types/types'
import { testUiConfig, testV2Model } from 'utils/test/testModels'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('actions/file', () => ({
  postFileForModelId: vi.fn(),
}))

vi.mock('actions/entry', () => ({
  deleteEntryFile: vi.fn(),
  useGetPopularEntryTags: vi.fn(() => ({ tags: [], isTagsError: undefined })),
}))

// The tag editor renders AdditionalInformation, which fetches the UI config.
vi.mock('actions/uiConfig', () => ({
  useGetUiConfig: vi.fn(() => ({
    uiConfig: testUiConfig,
    isUiConfigLoading: false,
    isUiConfigError: undefined,
  })),
}))

function selectFile(fileName: string) {
  const fileInput = screen.getByTestId('uploadFileButton')
  fireEvent.change(fileInput, {
    target: { files: [new File(['test contents'], fileName, { type: 'text/plain' })] },
  })
}

// Mirrors what the browser does for a folder upload: each File carries its path relative to the
// selected folder in webkitRelativePath, which is read-only and so has to be defined explicitly.
function selectFolder(relativePaths: string[]) {
  const files = relativePaths.map((relativePath) => {
    const file = new File(['test contents'], relativePath.split('/').pop() as string, { type: 'text/plain' })
    Object.defineProperty(file, 'webkitRelativePath', { value: relativePath })
    return file
  })
  fireEvent.change(screen.getByTestId('uploadFolderButton'), { target: { files } })
}

function renderDialog(initialUploadPath: string) {
  return render(
    <FileUploadDialog
      model={testV2Model}
      open
      onDialogClose={vi.fn()}
      mutateModelFiles={vi.fn()}
      initialUploadPath={initialUploadPath}
    />,
  )
}

// The file tag editor sits behind a Restricted check, so it only renders with editEntry granted.
function renderDialogAsEditor() {
  return render(
    // TagSelector reads custom palette entries, so it needs the application theme.
    <ThemeProvider theme={lightTheme}>
      <UserPermissionsContext.Provider
        value={{
          userPermissions: { ...defaultUserPermissions, editEntry: { hasPermission: true } },
        }}
      >
        <FileUploadDialog
          model={testV2Model}
          open
          onDialogClose={vi.fn()}
          mutateModelFiles={vi.fn()}
          initialUploadPath=''
        />
      </UserPermissionsContext.Provider>
    </ThemeProvider>,
  )
}

function uploadedMetadataFor(uploadPath: string) {
  const call = vi.mocked(postFileForModelId).mock.calls.find((c) => c[4] === uploadPath)
  return call?.[3]
}

describe('FileUploadDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('files sharing a base name in different folders', () => {
    const siblings = ['weights/b/config.json', 'weights/c/config.json']

    it('removes only the file whose row was deleted', async () => {
      renderDialog('')

      selectFolder(siblings)
      await screen.findByText(siblings[0])

      fireEvent.click(screen.getByRole('button', { name: `remove ${siblings[0]} from files to upload` }))

      await waitFor(() => {
        expect(screen.queryByText(siblings[0])).toBeNull()
      })
      expect(screen.queryByText(siblings[1])).not.toBeNull()
    })

    it('applies a tag only to the file it was entered against', async () => {
      vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'abc' } } } as never)
      renderDialogAsEditor()

      selectFolder(siblings)
      await screen.findByText(siblings[0])

      // Each staged file is its own bordered Box (its inner layout uses Stacks), so the nearest
      // Box above the path text is that file's row, holding its own tag input.
      const firstRow = screen.getByText(siblings[0]).closest('.MuiBox-root') as HTMLElement
      const tagInput = within(firstRow).getByRole('combobox')
      // The Autocomplete only opens its option list once its input has focus.
      fireEvent.focus(tagInput)
      fireEvent.change(tagInput, { target: { value: 'alpha' } })
      fireEvent.click(await screen.findByRole('option', { name: 'alpha' }))

      fireEvent.click(await screen.findByText('Upload files'))

      await waitFor(() => {
        expect(vi.mocked(postFileForModelId)).toHaveBeenCalledTimes(2)
      })
      expect(uploadedMetadataFor(siblings[0])?.tags).toEqual(['alpha'])
      expect(uploadedMetadataFor(siblings[1])?.tags ?? []).toEqual([])
    })
  })

  it('defaults the destination to the path the user has navigated to in the file browser', async () => {
    renderDialog('models/v1/weights')

    const destinationInput = await screen.findByTestId('destinationPathInput')
    await waitFor(() => {
      expect(destinationInput.querySelector('input')?.value).toBe('models/v1/weights')
    })
  })

  it('uploads to the browsed path when the destination is left untouched', async () => {
    vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'abc' } } } as never)
    renderDialog('models/v1/weights')

    selectFile('example.txt')
    fireEvent.click(await screen.findByText('Upload files'))

    await waitFor(() => {
      expect(vi.mocked(postFileForModelId).mock.calls[0][4]).toBe('models/v1/weights/example.txt')
    })
  })

  it('applies a destination changed after the files were selected', async () => {
    vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'abc' } } } as never)
    renderDialog('models/v1/weights')

    selectFile('example.txt')
    const destinationInput = screen.getByTestId('destinationPathInput').querySelector('input') as HTMLInputElement
    fireEvent.change(destinationInput, { target: { value: 'models/v2/weights' } })
    fireEvent.click(await screen.findByText('Upload files'))

    await waitFor(() => {
      expect(vi.mocked(postFileForModelId).mock.calls[0][4]).toBe('models/v2/weights/example.txt')
    })
  })

  it('uploads to the root when the destination is cleared', async () => {
    vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'abc' } } } as never)
    renderDialog('models/v1/weights')

    selectFile('example.txt')
    const destinationInput = screen.getByTestId('destinationPathInput').querySelector('input') as HTMLInputElement
    fireEvent.change(destinationInput, { target: { value: '' } })
    fireEvent.click(await screen.findByText('Upload files'))

    await waitFor(() => {
      // Uploaded at the root, under its own name and with no destination prefixed.
      expect(vi.mocked(postFileForModelId).mock.calls[0][4]).toBe('example.txt')
    })
  })

  it('keeps the folder structure when a folder is uploaded to the root', async () => {
    vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'abc' } } } as never)
    renderDialog('')

    selectFolder(['weights/b/model.bin', 'weights/c/config.json'])
    fireEvent.click(await screen.findByText('Upload files'))

    await waitFor(() => {
      expect(vi.mocked(postFileForModelId)).toHaveBeenCalledTimes(2)
    })
    const uploadedNames = vi.mocked(postFileForModelId).mock.calls.map((call) => call[4])
    expect(uploadedNames).toContain('weights/b/model.bin')
    expect(uploadedNames).toContain('weights/c/config.json')
  })

  it('blocks uploading while the destination path is invalid', async () => {
    renderDialog('')

    selectFile('example.txt')
    const destinationInput = screen.getByTestId('destinationPathInput').querySelector('input') as HTMLInputElement
    fireEvent.change(destinationInput, { target: { value: '/models' } })

    const uploadButton = (await screen.findByText('Upload files')).closest('button')
    await waitFor(() => {
      expect(screen.getByText('Path should not start or end with a slash')).toBeTruthy()
      expect(uploadButton?.disabled).toBe(true)
    })
  })

  it('prevents further file selection while an upload is in progress', async () => {
    let resolveUpload: (value: unknown) => void = () => undefined
    vi.mocked(postFileForModelId).mockImplementation(() => new Promise((resolve) => (resolveUpload = resolve)) as never)
    renderDialog('')

    selectFile('example.txt')
    fireEvent.click(await screen.findByText('Upload files'))

    await waitFor(() => {
      expect((screen.getByTestId('uploadFileButton') as HTMLInputElement).disabled).toBe(true)
      expect((screen.getByTestId('uploadFolderButton') as HTMLInputElement).disabled).toBe(true)
      expect(screen.getByText('Select folder').closest('button')?.disabled).toBe(true)
    })

    resolveUpload({ data: { file: { _id: 'abc' } } })
  })

  it('rejects a staged file whose name the backend would not accept, before anything is sent', async () => {
    renderDialog('')

    selectFile('weights\\test')

    expect(await screen.findByText('Path should not contain backslashes')).toBeTruthy()
    const uploadButton = screen.getByText('Upload files').closest('button') as HTMLButtonElement
    expect(uploadButton.disabled).toBe(true)
    fireEvent.click(uploadButton)
    expect(postFileForModelId).not.toHaveBeenCalled()
  })

  it('allows the upload once the invalid file has been removed', async () => {
    renderDialog('')

    selectFile('weights\\test')
    selectFile('model.bin')
    fireEvent.click(await screen.findByLabelText('remove weights\\test from files to upload'))

    const uploadButton = screen.getByText('Upload files').closest('button') as HTMLButtonElement
    await waitFor(() => expect(uploadButton.disabled).toBe(false))
  })

  describe('while an upload is in progress', () => {
    // Each upload waits until the test resolves it, so progress can be checked between files
    function deferUploads() {
      const pending: { resolve: () => void; reportProgress: (loaded: number, total: number) => void }[] = []
      vi.mocked(postFileForModelId).mockImplementation(
        (_modelId, _file, onUploadProgress, _metadata, uploadName) =>
          new Promise((resolve) => {
            pending.push({
              resolve: () => resolve({ data: { file: { _id: uploadName, name: uploadName } } } as never),
              reportProgress: (loaded, total) =>
                onUploadProgress({ loaded, total, bytes: loaded, lengthComputable: true }),
            })
          }) as never,
      )
      return pending
    }

    it('keeps the total file count fixed as files finish uploading', async () => {
      const pending = deferUploads()
      renderDialog('')

      selectFolder(['weights/a.bin', 'weights/b.bin', 'weights/c.bin'])
      fireEvent.click(await screen.findByText('Upload files'))

      expect(await screen.findByText('File 1 / 3 -')).toBeTruthy()
      pending[0].resolve()
      expect(await screen.findByText('File 2 / 3 -')).toBeTruthy()
      pending[1].resolve()
      expect(await screen.findByText('File 3 / 3 -')).toBeTruthy()
      pending[2].resolve()
    })

    it('shows progress across the whole batch rather than the current file', async () => {
      const pending = deferUploads()
      renderDialog('')

      // Every test file holds 13 bytes ('test contents'), so each is a third of the batch
      selectFolder(['weights/a.bin', 'weights/b.bin', 'weights/c.bin'])
      fireEvent.click(await screen.findByText('Upload files'))

      await waitFor(() => expect(pending).toHaveLength(1))
      act(() => pending[0].reportProgress(13, 13))
      expect((await screen.findByTestId('overallUploadProgress')).textContent).toBe('33% complete')
      expect(screen.getByText('waiting for response from server...')).toBeTruthy()

      pending[0].resolve()
      await waitFor(() => expect(pending).toHaveLength(2))
      act(() => pending[1].reportProgress(13, 13))
      await waitFor(() => expect(screen.getByTestId('overallUploadProgress').textContent).toBe('66% complete'))

      pending[1].resolve()
      await waitFor(() => expect(pending).toHaveLength(3))
      pending[2].resolve()
    })

    it('cannot be closed until the upload finishes', async () => {
      const pending = deferUploads()
      const onDialogClose = vi.fn()
      render(
        <FileUploadDialog
          model={testV2Model}
          open
          onDialogClose={onDialogClose}
          mutateModelFiles={vi.fn()}
          initialUploadPath=''
        />,
      )

      selectFile('model.bin')
      fireEvent.click(await screen.findByText('Upload files'))
      await waitFor(() => expect(pending).toHaveLength(1))

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(onDialogClose).not.toHaveBeenCalled()

      pending[0].resolve()
      // A successful upload closes the dialog itself
      await waitFor(() => expect(onDialogClose).toHaveBeenCalledTimes(1))
    })

    function renderWithUnsavedChanges(unsavedChanges: boolean) {
      const setUnsavedChanges = vi.fn()
      render(
        <UnsavedChangesContext.Provider value={{ unsavedChanges, setUnsavedChanges, sendWarning: vi.fn() }}>
          <FileUploadDialog
            model={testV2Model}
            open
            onDialogClose={vi.fn()}
            mutateModelFiles={vi.fn()}
            initialUploadPath=''
          />
        </UnsavedChangesContext.Provider>,
      )
      return setUnsavedChanges
    }

    it('warns before leaving the page until the upload finishes', async () => {
      const pending = deferUploads()
      const setUnsavedChanges = renderWithUnsavedChanges(false)

      selectFile('model.bin')
      fireEvent.click(await screen.findByText('Upload files'))
      await waitFor(() => expect(pending).toHaveLength(1))
      expect(setUnsavedChanges).toHaveBeenLastCalledWith(true)

      pending[0].resolve()
      await waitFor(() => expect(setUnsavedChanges).toHaveBeenLastCalledWith(false))
    })

    it('keeps the warning for unsaved changes the page already had, such as a release being edited', async () => {
      const pending = deferUploads()
      const setUnsavedChanges = renderWithUnsavedChanges(true)

      selectFile('model.bin')
      fireEvent.click(await screen.findByText('Upload files'))
      await waitFor(() => expect(pending).toHaveLength(1))

      pending[0].resolve()
      await waitFor(() => expect(screen.queryByText('File 1 / 1 -')).toBeNull())
      expect(setUnsavedChanges).not.toHaveBeenCalledWith(false)
      expect(setUnsavedChanges).toHaveBeenLastCalledWith(true)
    })

    it('stops staged files being removed', async () => {
      deferUploads()
      renderDialog('')

      selectFile('model.bin')
      fireEvent.click(await screen.findByText('Upload files'))

      await waitFor(() =>
        expect((screen.getByLabelText('remove model.bin from files to upload') as HTMLButtonElement).disabled).toBe(
          true,
        ),
      )
    })
  })

  describe('uploading a file that already exists', () => {
    const existingFile = {
      _id: 'existing-file-id',
      name: 'example.txt',
      size: 1234,
      createdAt: new Date('2026-01-01'),
    } as unknown as FileInterface

    async function resolveConflictWith(action: 'Skip' | 'Keep both') {
      render(
        <FileUploadDialog
          model={testV2Model}
          open
          onDialogClose={vi.fn()}
          mutateModelFiles={vi.fn()}
          initialUploadPath=''
          existingFiles={[existingFile]}
        />,
      )

      selectFile('example.txt')
      fireEvent.click(await screen.findByText('Upload files'))
      fireEvent.click(await screen.findByText(action))
      fireEvent.click(await screen.findByText('Continue Upload'))
    }

    it('does not offer to overwrite the existing file', async () => {
      render(
        <FileUploadDialog
          model={testV2Model}
          open
          onDialogClose={vi.fn()}
          mutateModelFiles={vi.fn()}
          initialUploadPath=''
          existingFiles={[existingFile]}
        />,
      )

      selectFile('example.txt')
      fireEvent.click(await screen.findByText('Upload files'))

      expect(await screen.findByText('Keep both')).toBeDefined()
      expect(screen.queryByText('Overwrite')).toBeNull()
    })

    it('uploads the new file under the same name and leaves the existing file in place when keeping both', async () => {
      vi.mocked(postFileForModelId).mockResolvedValue({ data: { file: { _id: 'new-file-id' } } } as never)

      await resolveConflictWith('Keep both')

      await waitFor(() => {
        expect(vi.mocked(postFileForModelId).mock.calls[0][4]).toBe('example.txt')
      })
      expect(vi.mocked(deleteEntryFile)).not.toHaveBeenCalled()
    })

    it('does not upload the new file when skipping', async () => {
      await resolveConflictWith('Skip')

      await waitFor(() => {
        expect(screen.queryByText('Continue Upload')).toBeNull()
      })
      expect(vi.mocked(postFileForModelId)).not.toHaveBeenCalled()
      expect(vi.mocked(deleteEntryFile)).not.toHaveBeenCalled()
    })
  })
})

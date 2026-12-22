import styled from '@emotion/styled'
import FileUpload from '@mui/icons-material/FileUpload'
import FolderOpen from '@mui/icons-material/FolderOpen'
import { Alert, Box, Button, Dialog, DialogContent, Divider, Stack, Typography } from '@mui/material'
import { postFileForModelId } from 'actions/file'
import { type AxiosProgressEvent } from 'axios'
import { type ChangeEvent, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import EmptyBlob from 'src/common/EmptyBlob'
import FileUploadProgressDisplay, {
  type FailedFileUpload,
  type FileUploadProgress,
} from 'src/common/FileUploadProgressDisplay'
import LimitedTextField from 'src/common/LimitedTextField'
import { Transition } from 'src/common/Transition'
import UiConfigContext from 'src/contexts/uiConfigContext'
import UnsavedChangesContext from 'src/contexts/unsavedChangesContext'
import ConflictResolutionList, { type ConflictAction } from 'src/entry/model/files/ConflictResolutionList'
import FileToBeUploaded from 'src/entry/model/files/FileToBeUploaded'
import MessageAlert from 'src/MessageAlert'
import {
  type EntryInterface,
  EntryKind,
  type FileInterface,
  type FileUploadMetadata,
  type FileUploadWithMetadata,
} from 'types/types'
import {
  detectFileConflicts,
  type FileConflict,
  getFileUploadName,
  joinUploadPath,
  validateFolderPath,
  validateUploadPath,
} from 'utils/fileTreeUtils'
import { plural } from 'utils/stringUtils'

interface FileUploadDialogProps {
  model: EntryInterface
  open: boolean
  onDialogClose: () => void
  mutateModelFiles: () => void
  initialUploadPath?: string
  existingFiles?: FileInterface[]
  onFilesUploaded?: (files: FileInterface[]) => void
}

// Files are staged by their path relative to the chosen destination, so that changing the
// destination after selecting files still moves them.
type StagedFileUpload = {
  file: File
  metadata?: FileUploadMetadata
  relativePath: string
}

const Input = styled('input')({
  display: 'none',
})

export default function FileUploadDialog({
  open,
  onDialogClose,
  model,
  mutateModelFiles,
  initialUploadPath = '',
  existingFiles = [],
  onFilesUploaded,
}: FileUploadDialogProps) {
  const uiConfig = useContext(UiConfigContext)
  const { unsavedChanges, setUnsavedChanges } = useContext(UnsavedChangesContext)
  const [failedFileUploads, setFailedFileUploads] = useState<FailedFileUpload[]>([])
  const [isFilesUploading, setIsFilesUploading] = useState(false)
  const [stagedFiles, setStagedFiles] = useState<StagedFileUpload[]>([])
  const [uploadProgress, setUploadProgress] = useState<FileUploadProgress | undefined>(undefined)
  const [destinationPath, setDestinationPath] = useState(initialUploadPath)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const [showConflictStep, setShowConflictStep] = useState(false)
  const [detectedConflicts, setDetectedConflicts] = useState<FileConflict[]>([])
  const [conflictResolutions, setConflictResolutions] = useState<Map<string, ConflictAction>>(new Map())

  // Re-seed the destination from the browsing path each time the dialog is opened, so that
  // navigating elsewhere and reopening does not leave a stale destination behind.
  useEffect(() => {
    if (open) {
      setDestinationPath(initialUploadPath)
    }
  }, [open, initialUploadPath])

  const destinationPathError = useMemo(() => validateFolderPath(destinationPath), [destinationPath])

  // Validated against the path relative to the destination, as the destination is checked separately above
  const uploadPathErrors = useMemo(() => {
    const errors = new Map<string, string>()
    for (const { relativePath } of stagedFiles) {
      const error = validateUploadPath(relativePath)
      if (error) {
        errors.set(relativePath, error)
      }
    }
    return errors
  }, [stagedFiles])

  // Closing the dialog mid-upload would leave the upload running in the background while the files it is
  // writing can be deleted from the page, so the dialog stays open until the upload finishes.
  const handleDialogClose = useCallback(() => {
    if (!isFilesUploading) {
      onDialogClose()
    }
  }, [isFilesUploading, onDialogClose])

  // Used to stop the upload's end restoring the unsaved changes flag after the user has confirmed leaving the page
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const filesToBeUploaded: FileUploadWithMetadata[] = useMemo(
    () =>
      stagedFiles.map(({ file, metadata, relativePath }) => ({
        file,
        metadata,
        relativePath,
        uploadPath: joinUploadPath(destinationPath, relativePath),
      })),
    [stagedFiles, destinationPath],
  )

  const handleAddNewFiles = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      // For folder uploads, webkitRelativePath contains the path relative to the selected folder.
      const newFiles: StagedFileUpload[] = event.target.files
        ? Array.from(event.target.files).map((newFile) => ({
            file: newFile,
            relativePath: getFileUploadName(newFile),
          }))
        : []
      const filteredNewFiles = newFiles.filter(
        (newFile) =>
          stagedFiles.find((existingFile) => existingFile.relativePath === newFile.relativePath) === undefined,
      )

      setStagedFiles([...filteredNewFiles, ...stagedFiles])
      // Reset input value so re-selecting the same folder works
      event.target.value = ''
    },
    [stagedFiles],
  )

  const handleFileMetadataOnChange = useCallback((metadata: FileUploadMetadata, relativePath: string) => {
    setStagedFiles((prev) =>
      prev.map((stagedFile) =>
        stagedFile.relativePath === relativePath
          ? {
              ...stagedFile,
              metadata: {
                text: metadata.text,
                tags: metadata.tags,
              },
            }
          : stagedFile,
      ),
    )
  }, [])

  const handleFileUpload = useCallback(
    async (filesToProcess: FileUploadWithMetadata[]) => {
      const failedFiles: FailedFileUpload[] = []
      const successfulFiles: FileInterface[] = []
      setIsFilesUploading(true)
      setFailedFileUploads([])
      // Leaving the page mid-upload would leave only some of the files in Bailo, so warn on navigation and tab
      // close until it finishes. The flag is shared with the page (e.g. a release being edited), so put back
      // whatever it was set to before rather than clearing it.
      const hadUnsavedChanges = unsavedChanges
      setUnsavedChanges(true)

      // Fixed when the upload starts, so the count and the bar describe the whole batch even as
      // uploaded files are removed from the staged list
      const totalFiles = filesToProcess.length
      const totalBytes = filesToProcess.reduce((sum, fileItem) => sum + fileItem.file.size, 0)
      let completedBytes = 0
      const overallProgress = (bytesSent: number) =>
        totalBytes > 0 ? Math.min(100, Math.floor(((completedBytes + bytesSent) * 100) / totalBytes)) : 0

      for (const [index, fileItem] of filesToProcess.entries()) {
        const fileName = fileItem.uploadPath || fileItem.file.name
        const fileSize = fileItem.file.size
        setUploadProgress({
          fileName,
          fileNumber: index + 1,
          totalFiles,
          awaitingResponse: false,
          overallProgress: overallProgress(0),
        })
        const handleUploadProgress = (progressEvent: AxiosProgressEvent) => {
          const bytesSent = Math.min(progressEvent.loaded, fileSize)
          setUploadProgress({
            fileName,
            fileNumber: index + 1,
            totalFiles,
            awaitingResponse: progressEvent.total ? progressEvent.loaded >= progressEvent.total : false,
            overallProgress: overallProgress(bytesSent),
          })
        }

        try {
          const fileUploadResponse = await postFileForModelId(
            model.id,
            fileItem.file,
            handleUploadProgress,
            fileItem.metadata,
            fileItem.uploadPath,
          )
          if (fileUploadResponse) {
            successfulFiles.push(fileUploadResponse.data.file)
            setStagedFiles((prev) => prev.filter((f) => f.relativePath !== fileItem.relativePath))
            mutateModelFiles()
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Unknown upload error'
          const failed = { fileName, error: message }
          failedFiles.push(failed)
          setFailedFileUploads((prev) => [...prev, failed])
        }
        // A failed file still counts as processed, so the bar keeps moving towards the end of the batch
        completedBytes += fileSize
      }
      setUploadProgress(undefined)
      if (isMountedRef.current) {
        setUnsavedChanges(hadUnsavedChanges)
      }
      if (successfulFiles.length > 0) {
        onFilesUploaded?.(successfulFiles)
      }
      setFailedFileUploads(failedFiles)
      setIsFilesUploading(false)
      if (failedFiles.length === 0) {
        onDialogClose()
        setStagedFiles([])
      }
    },
    [model.id, mutateModelFiles, onDialogClose, onFilesUploaded, unsavedChanges, setUnsavedChanges],
  )

  const handleUploadClick = useCallback(() => {
    const { conflicts } = detectFileConflicts(filesToBeUploaded, existingFiles)
    if (conflicts.length > 0) {
      setDetectedConflicts(conflicts)
      const defaultResolutions = new Map<string, ConflictAction>()
      for (const conflict of conflicts) {
        const name = conflict.fileToUpload.uploadPath || conflict.fileToUpload.file.name
        defaultResolutions.set(name, 'skip')
      }
      setConflictResolutions(defaultResolutions)
      setShowConflictStep(true)
    } else {
      handleFileUpload(filesToBeUploaded)
    }
  }, [filesToBeUploaded, existingFiles, handleFileUpload])

  const handleConflictsResolved = useCallback(() => {
    const { nonConflicting } = detectFileConflicts(filesToBeUploaded, existingFiles)
    // Keeping both uploads the new file as an additional file of the same name, matching how uploads
    // behaved before conflicts were detected. The existing file, and any release using it, is untouched.
    const keepBothFiles = detectedConflicts
      .filter((c) => {
        const name = c.fileToUpload.uploadPath || c.fileToUpload.file.name
        return conflictResolutions.get(name) === 'keepBoth'
      })
      .map((c) => c.fileToUpload)
    setShowConflictStep(false)
    handleFileUpload([...nonConflicting, ...keepBothFiles])
  }, [filesToBeUploaded, existingFiles, detectedConflicts, conflictResolutions, handleFileUpload])

  const handleDeleteFileFromUploadList = useCallback((relativePath: string) => {
    setStagedFiles((prev) => prev.filter((file) => file.relativePath !== relativePath))
  }, [])

  const fileListToUpload = useMemo(() => {
    return filesToBeUploaded.map((fileWithMetadata) => (
      <FileToBeUploaded
        key={fileWithMetadata.uploadPath || fileWithMetadata.file.name}
        fileWithMetadata={fileWithMetadata}
        error={uploadPathErrors.get(fileWithMetadata.relativePath)}
        disabled={isFilesUploading}
        onFileMetadataChange={handleFileMetadataOnChange}
        onDelete={handleDeleteFileFromUploadList}
      />
    ))
  }, [
    filesToBeUploaded,
    uploadPathErrors,
    isFilesUploading,
    handleFileMetadataOnChange,
    handleDeleteFileFromUploadList,
  ])

  const failedFileList = useMemo(
    () =>
      failedFileUploads.map((file) => (
        <div key={file.fileName}>
          <Box
            component='span'
            sx={{
              fontWeight: 'bold',
            }}
          >
            {file.fileName}
          </Box>
          {` - ${file.error}`}
        </div>
      )),
    [failedFileUploads],
  )

  return (
    <Dialog open={open} onClose={handleDialogClose} maxWidth='md' fullWidth slots={{ transition: Transition }}>
      <DialogContent>
        <Stack spacing={2}>
          <LimitedTextField
            fullWidth
            size='small'
            label='Destination folder'
            placeholder='e.g. models/v2/weights'
            value={destinationPath}
            onChange={(e) => setDestinationPath(e.target.value)}
            error={!!destinationPathError}
            helperText={
              destinationPathError ||
              (destinationPath ? `Files will be uploaded to ${destinationPath}/` : 'Files will be uploaded to the root')
            }
            disabled={isFilesUploading}
            slotProps={{ inputLabel: { shrink: true } }}
            data-test='destinationPathInput'
          />
          <Stack direction='row' spacing={2} sx={{ justifyContent: 'center' }}>
            <label htmlFor='add-files-button'>
              <Button disabled={isFilesUploading} endIcon={<FileUpload />} component='span' variant='outlined'>
                Select files
              </Button>
            </label>
            <Button
              disabled={isFilesUploading}
              endIcon={<FolderOpen />}
              variant='outlined'
              onClick={() => folderInputRef.current?.click()}
            >
              Select folder
            </Button>
          </Stack>
          {model.kind === EntryKind.UNTRUSTED_MODEL && (
            <Box sx={{ display: 'flex', justifyContent: 'center' }}>
              <MessageAlert
                message={uiConfig.untrustedModel.fileUploadGuidance}
                severity='warning'
                style={{ width: 'fit-content' }}
              />
            </Box>
          )}
          <Input
            multiple
            id='add-files-button'
            type='file'
            onChange={handleAddNewFiles}
            disabled={isFilesUploading}
            data-test='uploadFileButton'
          />
          <input
            ref={(el) => {
              folderInputRef.current = el
              if (el) {
                el.setAttribute('webkitdirectory', '')
              }
            }}
            type='file'
            style={{ display: 'none' }}
            onChange={handleAddNewFiles}
            disabled={isFilesUploading}
            data-test='uploadFolderButton'
          />
          {showConflictStep ? (
            <>
              <ConflictResolutionList
                conflicts={detectedConflicts}
                resolutions={conflictResolutions}
                onResolutionChange={(name, action) => {
                  setConflictResolutions((prev) => new Map(prev).set(name, action))
                }}
                onApplyAll={(action) => {
                  const updated = new Map<string, ConflictAction>()
                  for (const conflict of detectedConflicts) {
                    const name = conflict.fileToUpload.uploadPath || conflict.fileToUpload.file.name
                    updated.set(name, action)
                  }
                  setConflictResolutions(updated)
                }}
              />
              <Stack direction='row' spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <Button variant='outlined' onClick={() => setShowConflictStep(false)}>
                  Back
                </Button>
                <Button variant='contained' onClick={handleConflictsResolved}>
                  Continue Upload
                </Button>
              </Stack>
            </>
          ) : (
            <>
              {filesToBeUploaded.length === 0 && <EmptyBlob text='No files selected.' />}
              {filesToBeUploaded.length > 0 && (
                <Typography
                  sx={{
                    fontWeight: 'bold',
                  }}
                >
                  Files to upload
                </Typography>
              )}
              <Stack divider={<Divider />} spacing={1}>
                {fileListToUpload}
              </Stack>
              {uploadProgress && <FileUploadProgressDisplay progress={uploadProgress} />}
              <Box sx={{ width: '100%' }}>
                <Button
                  disabled={filesToBeUploaded.length === 0 || !!destinationPathError || uploadPathErrors.size > 0}
                  loading={isFilesUploading}
                  onClick={handleUploadClick}
                  variant='contained'
                  color='primary'
                  sx={{ maxWidth: 'fit-content', float: 'right' }}
                  data-test='confirmFileUploadButton'
                >
                  Upload files
                </Button>
              </Box>
            </>
          )}
          {failedFileUploads.length > 0 && (
            <Alert severity='error' sx={{ my: 2 }}>
              <Stack spacing={1}>
                <Typography>{`Unable to upload the following ${plural(failedFileUploads.length, 'file')}:`}</Typography>
                {failedFileList}
              </Stack>
            </Alert>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}

import { LinearProgress, Stack, Typography } from '@mui/material'

export interface FileUploadProgress {
  // The file currently being sent, and its position in the batch counting from 1
  fileName: string
  fileNumber: number
  totalFiles: number
  // Whether every byte of the current file has been sent and the server has yet to respond
  awaitingResponse: boolean
  // Progress across the whole batch, from 0 to 100
  overallProgress: number
}

export interface FailedFileUpload {
  fileName: string
  error: string
}

interface FileUploadProgressDisplayProps {
  progress: FileUploadProgress
}

export default function FileUploadProgressDisplay({ progress }: FileUploadProgressDisplayProps) {
  return (
    <Stack spacing={1}>
      <LinearProgress variant='determinate' value={progress.overallProgress} aria-label='Upload progress' />
      <Stack direction='row' spacing={1} sx={{ justifyContent: 'space-between' }}>
        <Stack direction='row' spacing={1} sx={{ overflow: 'hidden' }}>
          <Typography sx={{ fontWeight: 'bold', whiteSpace: 'nowrap' }}>
            File {progress.fileNumber} / {progress.totalFiles} -
          </Typography>
          <Typography noWrap sx={{ fontWeight: 'bold' }}>
            {progress.fileName}
          </Typography>
          <Typography sx={{ whiteSpace: 'nowrap' }}>
            {progress.awaitingResponse ? 'waiting for response from server...' : 'uploading'}
          </Typography>
        </Stack>
        <Typography sx={{ whiteSpace: 'nowrap' }} data-test='overallUploadProgress'>
          {progress.overallProgress}% complete
        </Typography>
      </Stack>
    </Stack>
  )
}

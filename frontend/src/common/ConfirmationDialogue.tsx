import Button from '@mui/material/Button'
import Dialog, { type DialogProps } from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { type ReactNode } from 'react'
import { Transition } from 'src/common/Transition'
import MessageAlert from 'src/MessageAlert'

type ConfirmationDialogProps = {
  open: boolean
  title: string
  onCancel: () => void
  onConfirm: () => void
  dialogMessage?: string
  errorMessage?: string
  children?: ReactNode
  confirmDisabled?: boolean
  confirmLoading?: boolean
  maxWidth?: DialogProps['maxWidth']
}

export default function ConfirmationDialogue({
  open,
  title,
  onCancel,
  onConfirm,
  errorMessage = '',
  dialogMessage = 'Are you sure you want to perform this action?',
  children,
  confirmDisabled,
  confirmLoading,
  maxWidth,
}: ConfirmationDialogProps) {
  return (
    <Dialog fullWidth maxWidth={maxWidth} open={open} onClose={onCancel} slots={{ transition: Transition }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Typography>{dialogMessage}</Typography>
        <MessageAlert message={errorMessage} severity='error' />
        {children}
      </DialogContent>
      <DialogActions>
        <Button color='secondary' variant='outlined' onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant='contained'
          onClick={onConfirm}
          disabled={confirmDisabled}
          loading={confirmLoading}
          autoFocus
          data-test='confirmButton'
        >
          Confirm
        </Button>
      </DialogActions>
    </Dialog>
  )
}

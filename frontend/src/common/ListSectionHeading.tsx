import { Divider, Typography } from '@mui/material'

type ListSectionHeadingProps = {
  text: string
  divider?: boolean
}

export default function ListSectionHeading({ text, divider = false }: ListSectionHeadingProps) {
  return (
    <>
      {divider && <Divider component='li' aria-hidden sx={{ mb: 2, mt: 1 }} />}
      <Typography component='li' variant='caption'>
        {text}
      </Typography>
    </>
  )
}

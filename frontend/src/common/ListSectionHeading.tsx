import { Divider, Typography } from '@mui/material'

type ListSectionHeadingProps = {
  text: string
  divider?: boolean
}

// Rendered as <li> elements so a parent <List> only has list item children (WCAG 1.3.1)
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

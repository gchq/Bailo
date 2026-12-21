import { Button, Stack } from '@mui/material'
import { useMemo, useState } from 'react'
import MarkdownDisplay from 'src/common/MarkdownDisplay'
import { isMarkdownLongerThan } from 'utils/markdownUtils'

interface ExpandableMarkdownProps {
  children: string
  maxLength?: number
  showMoreDirection?: 'column' | 'row' | 'row-reverse' | 'column-reverse'
}

export default function ExpandableMarkdown({
  children: text,
  maxLength = 100,
  showMoreDirection = 'row',
}: ExpandableMarkdownProps) {
  const [expanded, setExpanded] = useState(false)

  const isTruncated = useMemo(() => isMarkdownLongerThan(text, maxLength), [maxLength, text])

  if (isTruncated) {
    return (
      <Stack sx={{ mb: 1 }} direction={expanded ? 'column' : showMoreDirection} spacing={1}>
        <MarkdownDisplay maxLength={expanded ? undefined : Math.max(0, maxLength)}>{text}</MarkdownDisplay>
        <Button size='small' onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : 'Show more'}
        </Button>
      </Stack>
    )
  } else {
    return <MarkdownDisplay>{text}</MarkdownDisplay>
  }
}

import SubjectIcon from '@mui/icons-material/Subject'
import TitleIcon from '@mui/icons-material/Title'
import { Box, Divider, Stack, Typography } from '@mui/material'
import { type ReactNode } from 'react'
import useIsMac from 'src/hooks/useIsMac'

type Term = {
  term: ReactNode
  description: ReactNode
}

function TermList({ terms }: { terms: Term[] }) {
  return (
    <Box component='dl' sx={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 3, rowGap: 1, m: 0 }}>
      {terms.map(({ term, description }, index) => (
        <Box key={index} sx={{ display: 'contents' }}>
          <Box component='dt' sx={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {term}
          </Box>
          <Box component='dd' sx={{ m: 0 }}>
            {description}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <Typography variant='h6' component='h3' color='primary'>
      {children}
    </Typography>
  )
}

export default function SearchInfo() {
  const isMac = useIsMac()

  return (
    <Stack spacing={2.5}>
      <Stack spacing={1.5}>
        <SectionHeading>Marketplace search</SectionHeading>
        <Typography>Searches the current tab (models or data cards).</Typography>
        <TermList
          terms={[
            {
              term: (
                <>
                  <SubjectIcon fontSize='small' color='primary' />
                  Full text
                </>
              ),
              description: 'The default. Searches names, descriptions, tags and model card contents.',
            },
            {
              term: (
                <>
                  <TitleIcon fontSize='small' color='primary' />
                  Name only
                </>
              ),
              description: 'Skips model card contents. Switch modes with the button in the search box.',
            },
            {
              term: 'Fuzzy matching',
              description: 'Close spellings and partial words still match, with the best matches listed first.',
            },
          ]}
        />
        <Typography variant='subtitle1' component='h4' color='primary' sx={{ fontWeight: 'bold', pt: 1 }}>
          Filters
        </Typography>
        <TermList
          terms={[
            { term: 'Organisations', description: 'The organisation that owns the item.' },
            { term: 'States', description: 'The current lifecycle state.' },
            { term: 'External repositories', description: 'Results from connected Bailo instances, where set up.' },
            { term: 'Popular tags', description: 'The 10 most used tags.' },
            {
              term: 'Users and groups',
              description: 'Items where the selected users or groups are collaborators.',
            },
            {
              term: 'My roles',
              description: 'Items where you hold the selected role. "Any role" includes everything you collaborate on.',
            },
            { term: 'Model kinds', description: 'Models tab only.' },
          ]}
        />
      </Stack>
      <Divider />
      <Stack spacing={1.5}>
        <SectionHeading>Top-right search</SectionHeading>
        <Typography>
          Searches models, data cards and documentation from any page. Open it with{' '}
          <Box
            component='kbd'
            sx={{
              px: 0.75,
              py: 0.25,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              fontFamily: 'monospace',
              fontSize: '0.875em',
            }}
          >
            {isMac ? '⌘K' : 'Ctrl + K'}
          </Box>
          .
        </Typography>
        <TermList
          terms={[
            {
              term: 'Fuzzy matching',
              description:
                'Models and data cards match close spellings and partial words. Documentation matches partial words.',
            },
            { term: 'Categories', description: 'Narrow results to models, data cards or documentation.' },
          ]}
        />
      </Stack>
    </Stack>
  )
}

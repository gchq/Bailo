import SentimentVeryDissatisfied from '@mui/icons-material/SentimentVeryDissatisfied'
import { Box, Button, Stack, Typography } from '@mui/material'
import Title from 'src/common/Title'
import Link from 'src/Link'

export default function NotFound() {
  return (
    <Stack
      sx={{
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
      }}
    >
      <Title text='Page not found' />
      <Box sx={{ m: 5, p: 2, width: 'fit-content' }}>
        <Stack
          spacing={2}
          sx={{
            alignItems: 'center',
          }}
        >
          <Stack
            direction='row'
            spacing={2}
            sx={{
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <SentimentVeryDissatisfied color='secondary' sx={{ fontSize: 75 }} />
            <Typography color='secondary' sx={{ fontSize: 75 }}>
              404
            </Typography>
          </Stack>
          <Typography
            component='h3'
            variant='h5'
            color='primary'
            sx={{
              fontWeight: 'bold',
            }}
          >
            Page not found
          </Typography>
          <Link href='/'>
            <Button>Go to Marketplace</Button>
          </Link>
        </Stack>
      </Box>
    </Stack>
  )
}

import { type TypographyProps } from '@mui/material'
import Box, { type BoxProps } from '@mui/material/Box'
import { grey } from '@mui/material/colors'
import Link from '@mui/material/Link'
import { type Theme, useTheme } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import { astToJSX, type MarkdownToJSX } from 'markdown-to-jsx/react'
import { createElement, type ReactNode, useMemo } from 'react'
import { sanitiseMarkdownUrl } from 'utils/markdownSanitiser'
import { parseMarkdown } from 'utils/markdownUtils'
import { useCanRenderHtml } from 'utils/useCanRenderHtml'

export type MarkdownDisplayProps = {
  children: string
  id?: string
  inline?: boolean
}

type MarkdownHeadingProps = {
  level: number
  children: ReactNode
  id?: string
  className?: string
}

const headingOptions = {
  1: {
    component: 'h1' as const,
    variant: 'h4' as const,
  },
  2: {
    component: 'h2' as const,
    variant: 'h5' as const,
  },
  3: {
    component: 'h3' as const,
    variant: 'h6' as const,
  },
  4: {
    component: 'h4' as const,
    variant: 'subtitle1' as const,
  },
}

export function MarkdownHeading({ level, children, id, className }: MarkdownHeadingProps) {
  const heading = headingOptions[level as keyof typeof headingOptions]

  if (!heading) {
    const component = level === 5 ? 'h5' : 'h6'
    return createElement(component, { id, className }, children)
  }

  return (
    <Typography
      id={id}
      className={className}
      gutterBottom
      variant={heading.variant}
      component={heading.component}
      sx={{
        wordWrap: 'break-word',
        ...(level === 4 ? { pb: 2 } : {}),
      }}
    >
      {children}
    </Typography>
  )
}

export function MarkdownParagraph({ children, ...props }: TypographyProps) {
  return (
    <Typography component='p' sx={{ wordWrap: 'break-word', py: 1 }} {...props}>
      {children}
    </Typography>
  )
}

export function MarkdownBlockquote({ children, ...props }: BoxProps) {
  return (
    <Box
      component='blockquote'
      sx={(theme) => ({
        fontStyle: 'italic',
        background: grey.A200,
        borderLeft: '2px solid',
        borderLeftColor: theme.palette.markdownBorder.main,
        pt: 2,
        pl: 1,
        pb: 0.5,
        pr: 1,
        ml: 2,
        mb: 2,
        wordWrap: 'break-word',
      })}
      {...props}
    >
      {children}
    </Box>
  )
}

export function createMarkdownOptions(theme: Theme, inline = false): MarkdownToJSX.Options {
  return {
    forceInline: inline,
    sanitizer: sanitiseMarkdownUrl,
    overrides: {
      h1: {
        component: ({ children, id, className }: TypographyProps) => (
          <MarkdownHeading level={1} id={id} className={className}>
            {children}
          </MarkdownHeading>
        ),
      },
      h2: {
        component: ({ children, id, className }: TypographyProps) => (
          <MarkdownHeading level={2} id={id} className={className}>
            {children}
          </MarkdownHeading>
        ),
      },
      h3: {
        component: ({ children, id, className }: TypographyProps) => (
          <MarkdownHeading level={3} id={id} className={className}>
            {children}
          </MarkdownHeading>
        ),
      },
      h4: {
        component: ({ children, id, className }: TypographyProps) => (
          <MarkdownHeading level={4} id={id} className={className}>
            {children}
          </MarkdownHeading>
        ),
      },
      p: {
        component: (props: TypographyProps) => <MarkdownParagraph {...props} />,
      },
      blockquote: {
        component: (props: BoxProps) => <MarkdownBlockquote {...props} />,
      },
      span: {
        component: (props: TypographyProps) => (
          <Typography component='span' sx={{ wordWrap: 'break-word' }} {...props} />
        ),
      },
      a: {
        component: (props: React.ComponentProps<typeof Link>) => <Link sx={{ wordWrap: 'break-word' }} {...props} />,
      },
      li: {
        component: (props: TypographyProps) => (
          <Box component='li' sx={{ mt: 1 }}>
            <Typography component='span' sx={{ wordWrap: 'break-word' }} {...props} />
          </Box>
        ),
      },
      pre: {
        component: (props: BoxProps<'pre'>) => (
          <Box
            component='pre'
            sx={{ overflowX: 'auto', backgroundColor: theme.palette.container.main, wordWrap: 'break-word' }}
            {...props}
          />
        ),
      },
      table: {
        component: (props: React.TableHTMLAttributes<HTMLTableElement>) => (
          <Box sx={{ overflowX: 'auto' }}>
            <table {...props} />
          </Box>
        ),
      },
      img: {
        component: (props: BoxProps<'img'>) => <Box component='img' sx={{ maxWidth: '100%' }} {...props} />,
      },
      video: {
        component: (props: BoxProps<'video'>) => <Box component='video' sx={{ maxWidth: '100%' }} {...props} />,
      },
      audio: {
        component: (props: BoxProps<'audio'>) => <Box component='audio' sx={{ maxWidth: '100%' }} {...props} />,
      },
      summary: {
        component: (props: BoxProps<'summary'>) => <Box component='summary' sx={{ cursor: 'pointer' }} {...props} />,
      },
      kbd: {
        component: (props: BoxProps<'kbd'>) => (
          <Box
            component='kbd'
            sx={{
              fontFamily: 'monospace',
              fontSize: '0.85em',
              px: 0.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              backgroundColor: theme.palette.container.main,
            }}
            {...props}
          />
        ),
      },
    },
  }
}

export default function MarkdownDisplay({ children, id, inline = false }: MarkdownDisplayProps) {
  const theme = useTheme()

  const html = useCanRenderHtml()

  const options = useMemo(() => createMarkdownOptions(theme, inline), [inline, theme])
  // Never pass raw Markdown to the renderer, which would parse it unsanitised
  const content = useMemo(
    () => astToJSX(parseMarkdown(children, { forceInline: inline, html }), options),
    [children, inline, html, options],
  )

  return (
    <Box
      component={inline ? 'span' : 'div'}
      id={id}
      sx={{
        display: inline ? 'inline' : 'block',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        whiteSpace: 'normal',
      }}
    >
      {content}
    </Box>
  )
}

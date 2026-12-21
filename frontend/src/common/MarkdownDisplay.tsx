import { type TypographyProps } from '@mui/material'
import Box, { type BoxProps } from '@mui/material/Box'
import { grey } from '@mui/material/colors'
import Link from '@mui/material/Link'
import { type Theme, useTheme } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import { createElement, type ReactNode, useMemo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import { getRehypePlugins, remarkPlugins, remarkRehypeOptions } from 'utils/markdownPlugins'
import { markdownParserOptions } from 'utils/markdownUtils'

export type MarkdownDisplayProps = {
  children: string
  id?: string
  inline?: boolean
  /** Shortens the content to this many characters of text. */
  maxLength?: number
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

export function createMarkdownOptions(theme: Theme, inline = false) {
  return {
    ...markdownParserOptions,
    forceInline: inline,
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
        component: (props: React.HTMLAttributes<HTMLPreElement>) => (
          <pre
            style={{
              overflowX: 'auto',
              backgroundColor: theme.palette.container.main,
              wordWrap: 'break-word',
            }}
            {...props}
          />
        ),
      },
      table: {
        component: (props: React.TableHTMLAttributes<HTMLTableElement>) => (
          <div style={{ overflowX: 'auto' }}>
            <table {...props} />
          </div>
        ),
      },
    },
  }
}

export function createMarkdownComponents(theme: Theme): Components {
  return {
    h1: ({ children, id, className }) => (
      <MarkdownHeading level={1} id={id} className={className}>
        {children}
      </MarkdownHeading>
    ),
    h2: ({ children, id, className }) => (
      <MarkdownHeading level={2} id={id} className={className}>
        {children}
      </MarkdownHeading>
    ),
    h3: ({ children, id, className }) => (
      <MarkdownHeading level={3} id={id} className={className}>
        {children}
      </MarkdownHeading>
    ),
    h4: ({ children, id, className }) => (
      <MarkdownHeading level={4} id={id} className={className}>
        {children}
      </MarkdownHeading>
    ),
    p: ({ node: _node, ...props }) => <MarkdownParagraph {...props} />,
    blockquote: ({ children, id, className }) => (
      <MarkdownBlockquote id={id} className={className}>
        {children}
      </MarkdownBlockquote>
    ),
    span: ({ node: _node, ...props }) => <Typography component='span' sx={{ wordWrap: 'break-word' }} {...props} />,
    a: ({ node: _node, ...props }) => <Link sx={{ wordWrap: 'break-word' }} {...props} />,
    li: ({ node: _node, className, ...props }) => (
      <Box component='li' className={className} sx={{ mt: 1 }}>
        <Typography component='span' sx={{ wordWrap: 'break-word' }} {...props} />
      </Box>
    ),
    pre: ({ node: _node, ...props }) => (
      <Box
        component='pre'
        sx={{ overflowX: 'auto', backgroundColor: theme.palette.container.main, wordWrap: 'break-word' }}
        {...props}
      />
    ),
    table: ({ node: _node, ...props }) => (
      <Box sx={{ overflowX: 'auto' }}>
        <table {...props} />
      </Box>
    ),
  }
}

export default function MarkdownDisplay({ children, id, inline = false, maxLength }: MarkdownDisplayProps) {
  const theme = useTheme()

  const components = useMemo(() => createMarkdownComponents(theme), [theme])
  const rehypePlugins = useMemo(() => getRehypePlugins(maxLength), [maxLength])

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
      <Markdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        remarkRehypeOptions={remarkRehypeOptions}
        components={components}
        // Inline content has no paragraphs, so it can sit inside other text
        disallowedElements={inline ? ['p'] : undefined}
        unwrapDisallowed={inline}
      >
        {children}
      </Markdown>
    </Box>
  )
}

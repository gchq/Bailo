import { cloneElement, type ComponentProps, isValidElement } from 'react'

// Code blocks scroll sideways, so keyboard users must be able to focus them (WCAG 2.1.1)
export default function CodeBlock({ children, ...props }: ComponentProps<'pre'>) {
  return (
    <pre {...props}>
      {isValidElement<{ tabIndex?: number }>(children) ? cloneElement(children, { tabIndex: 0 }) : children}
    </pre>
  )
}

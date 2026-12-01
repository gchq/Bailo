import { ThemeProvider } from '@mui/material/styles'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import mockRouter from 'next-router-mock'
import { type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import JsonSchemaForm from '../../src/Form/JsonSchemaForm'
import { lightTheme } from '../../src/theme'
import { type SplitSchemaNoRender } from '../../types/types'
import { getStepsFromSchema } from '../../utils/formUtils'

const testSchema = {
  id: 'test-schema',
  reference: 'test-schema',
  jsonSchema: {
    type: 'object',
    properties: {
      details: {
        type: 'object',
        title: 'Details',
        properties: {
          riskOwners: {
            type: 'array',
            title: 'Who is the risk owner?',
            items: { type: 'string' },
            minItems: 1,
          },
          name: { type: 'string', title: 'Name', minLength: 5 },
        },
        required: ['riskOwners', 'name'],
      },
      about: {
        type: 'object',
        title: 'About',
        properties: {
          summary: { type: 'string', title: 'Summary' },
        },
        required: ['summary'],
      },
    },
  },
}

function buildSplitSchema(state: any = {}): SplitSchemaNoRender {
  const steps = getStepsFromSchema(testSchema, {}, [], state)
  for (const step of steps) {
    step.steps = steps
  }
  return { reference: testSchema.id, steps }
}

function renderWithTheme(children: ReactNode) {
  return render(
    <ThemeProvider theme={lightTheme}>
      <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale='en-gb'>
        {children}
      </LocalizationProvider>
    </ThemeProvider>,
  )
}

function errorListText() {
  return screen.getAllByTestId('formErrorListItem').map((item) => item.textContent)
}

describe('JsonSchemaForm', () => {
  it('does not display validation errors when showValidation is not set', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit />)

    await waitFor(() => expect(screen.getByLabelText('Label for Name')).toBeDefined())
    expect(screen.queryByText('Please resolve the following errors')).toBe(null)
    expect(screen.queryByText('This field is required')).toBe(null)
  })

  it('displays validation errors at the top of the page and against the field when showValidation is set', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit showValidation />)

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    // Inline against the field, and prefixed with the field title in the list at the top of the page
    expect(screen.getAllByText('This field is required').length).toBeGreaterThan(0)
    expect(screen.getByText('Name: This field is required')).toBeDefined()
  })

  it('does not display validation errors when the required fields have been answered', async () => {
    renderWithTheme(
      <JsonSchemaForm
        splitSchema={buildSplitSchema({ details: { riskOwners: ['user:user'], name: 'A name' } })}
        setSplitSchema={vi.fn()}
        canEdit
        showValidation
      />,
    )

    await waitFor(() => expect(screen.getByLabelText('Label for Name')).toBeDefined())
    expect(screen.queryByText('Please resolve the following errors')).toBe(null)
    expect(screen.queryByText('This field is required')).toBe(null)
  })

  it('lists errors in question order, with a consistent order for a field with several errors', async () => {
    renderWithTheme(
      <JsonSchemaForm
        splitSchema={buildSplitSchema({ details: { name: 'abc' } })}
        setSplitSchema={vi.fn()}
        canEdit
        showValidation
      />,
    )

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(errorListText()).toEqual([
      'Who is the risk owner?: must NOT have fewer than 1 items',
      'Who is the risk owner?: This field is required',
      'Name: must NOT have fewer than 5 characters',
    ])
  })

  it('reports an empty required array against the question rather than against a hidden item', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit showValidation />)

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(errorListText()).toContain('Who is the risk owner?: must NOT have fewer than 1 items')
    expect(errorListText()).not.toContain('must be string')
    expect(screen.getByText('must NOT have fewer than 1 items')).toBeDefined()
  })

  it('uses the same errors when validation is switched on after mount, e.g. when publishing a draft', async () => {
    const splitSchema = buildSplitSchema()
    const { rerender } = renderWithTheme(
      <JsonSchemaForm splitSchema={splitSchema} setSplitSchema={vi.fn()} showValidation={false} />,
    )

    rerender(
      <ThemeProvider theme={lightTheme}>
        <JsonSchemaForm splitSchema={splitSchema} setSplitSchema={vi.fn()} showValidation />
      </ThemeProvider>,
    )

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(errorListText()).toEqual([
      'Who is the risk owner?: must NOT have fewer than 1 items',
      'Who is the risk owner?: This field is required',
      'Name: This field is required',
    ])
  })

  it('treats an array of blank values as an empty array', async () => {
    renderWithTheme(
      <JsonSchemaForm
        splitSchema={buildSplitSchema({ details: { riskOwners: [''], name: 'A name' } })}
        setSplitSchema={vi.fn()}
        canEdit
        showValidation
      />,
    )

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(errorListText()).toEqual([
      'Who is the risk owner?: must NOT have fewer than 1 items',
      'Who is the risk owner?: This field is required',
    ])
  })

  it('keeps the inline errors when navigating to another page', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit showValidation />)

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    await userEvent.click(screen.getByRole('button', { name: 'About' }))

    await waitFor(() => expect(screen.getByLabelText('Label for Summary')).toBeDefined())
    expect(errorListText()).toEqual(['Summary: This field is required'])
    expect(screen.getByText('This field is required')).toBeDefined()
  })

  it('links each error in the list at the top of the page to its question', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit showValidation />)

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())

    const nameError = screen.getByText('Name: This field is required')
    expect(nameError.closest('a')?.getAttribute('href')).toBe('#root_name-question')
    expect(document.getElementById('root_name-question')).toBeDefined()
  })

  it('keeps the focus on a field that is being typed into while it has an error', async () => {
    renderWithTheme(<JsonSchemaForm splitSchema={buildSplitSchema()} setSplitSchema={vi.fn()} canEdit showValidation />)

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    const nameInput = screen.getByLabelText('text input field for Name')

    await userEvent.type(nameInput, 'A name')

    expect(document.activeElement).toBe(nameInput)
  })

  it('lists the errors for missing answers in question order', async () => {
    const orderedSchema = {
      id: 'ordered-schema',
      reference: 'ordered-schema',
      jsonSchema: {
        type: 'object',
        properties: {
          section: {
            type: 'object',
            title: 'Section',
            properties: {
              firstQuestion: { type: 'string', title: 'First question' },
              secondQuestion: { type: 'string', title: 'Second question', format: 'date' },
              thirdQuestion: {
                type: 'array',
                title: 'Third question',
                widget: 'multiSelector',
                items: { type: 'string', enum: ['First option', 'Second option'] },
                minItems: 1,
              },
              fourthQuestion: { type: 'string', title: 'Fourth question' },
            },
            required: ['firstQuestion', 'secondQuestion', 'thirdQuestion', 'fourthQuestion'],
          },
        },
      },
    }
    const steps = getStepsFromSchema(orderedSchema, {}, [], {})
    for (const step of steps) {
      step.steps = steps
    }

    renderWithTheme(
      <JsonSchemaForm
        splitSchema={{ reference: orderedSchema.id, steps }}
        setSplitSchema={vi.fn()}
        canEdit
        showValidation
      />,
    )

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(errorListText()).toEqual([
      'First question: This field is required',
      'Second question: This field is required',
      'Third question: must NOT have fewer than 1 items',
      'Third question: This field is required',
      'Fourth question: This field is required',
    ])
  })

  it('marks every widget with an error as invalid for screen readers', async () => {
    const widgetSchema = {
      id: 'widget-schema',
      reference: 'widget-schema',
      jsonSchema: {
        type: 'object',
        properties: {
          details: {
            type: 'object',
            title: 'Details',
            properties: {
              name: { type: 'string', title: 'Name' },
              agreed: { type: 'boolean', title: 'Agreed' },
              tags: { type: 'array', title: 'Tags', items: { type: 'string' }, widget: 'tagSelector' },
            },
            required: ['name', 'agreed', 'tags'],
          },
        },
      },
    }
    const steps = getStepsFromSchema(widgetSchema, {}, [], {})
    for (const step of steps) {
      step.steps = steps
    }

    renderWithTheme(
      <JsonSchemaForm
        splitSchema={{ reference: widgetSchema.id, steps }}
        setSplitSchema={vi.fn()}
        canEdit
        showValidation
      />,
    )

    await waitFor(() => expect(screen.getByText('Please resolve the following errors')).toBeDefined())
    expect(screen.getByLabelText('text input field for Name').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByLabelText('radio input field for Agreed').getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById('root_tags')?.getAttribute('aria-invalid')).toBe('true')
  })

  it('leaves an unanswered required boolean unanswered rather than defaulting it to false', async () => {
    const booleanSchema = {
      id: 'boolean-schema',
      reference: 'boolean-schema',
      jsonSchema: {
        type: 'object',
        properties: {
          details: {
            type: 'object',
            title: 'Details',
            properties: {
              agreed: { type: 'boolean', title: 'Agreed' },
            },
            required: ['agreed'],
          },
        },
      },
    }
    const steps = getStepsFromSchema(booleanSchema, {}, [], {})
    for (const step of steps) {
      step.steps = steps
    }

    renderWithTheme(
      <JsonSchemaForm splitSchema={{ reference: booleanSchema.id, steps }} setSplitSchema={vi.fn()} canEdit />,
    )

    await waitFor(() => expect(screen.getByLabelText('radio input field for Agreed')).toBeDefined())
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Yes' }).checked).toBe(false)
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'No' }).checked).toBe(false)
  })
  describe('object and array descriptions', () => {
    const descriptionSchema = {
      id: 'description-schema',
      reference: 'description-schema',
      jsonSchema: {
        type: 'object',
        properties: {
          details: {
            type: 'object',
            title: 'Details',
            properties: {
              contact: {
                type: 'object',
                title: 'Contact',
                description: 'Object description',
                properties: { email: { type: 'string', title: 'Email' } },
              },
              owners: {
                type: 'array',
                title: 'Owners',
                description: 'Array description',
                items: { type: 'object', properties: { name: { type: 'string', title: 'Owner name' } } },
              },
            },
          },
        },
      },
    }

    function renderDescriptionForm(canEdit: boolean) {
      const steps = getStepsFromSchema(descriptionSchema, {}, [], {})
      for (const step of steps) {
        step.steps = steps
      }
      renderWithTheme(
        <JsonSchemaForm
          splitSchema={{ reference: descriptionSchema.id, steps }}
          setSplitSchema={vi.fn()}
          canEdit={canEdit}
        />,
      )
    }

    it('displays the descriptions of objects and arrays in edit mode', async () => {
      renderDescriptionForm(true)

      await waitFor(() => expect(screen.getByText('Object description')).toBeDefined())
      expect(screen.getByText('Array description')).toBeDefined()
    })

    it('does not display the descriptions of objects and arrays in read only mode', async () => {
      renderDescriptionForm(false)

      await waitFor(() => expect(screen.getByText('Owners')).toBeDefined())
      expect(screen.queryByText('Object description')).toBe(null)
      expect(screen.queryByText('Array description')).toBe(null)
    })
  })

  describe('inline live validation', () => {
    const textSchema = {
      id: 'text-schema',
      reference: 'text-schema',
      jsonSchema: {
        type: 'object',
        properties: {
          details: {
            type: 'object',
            title: 'Details',
            properties: {
              name: { type: 'string', title: 'Name', minLength: 5, requiredByModelStates: ['Development'] },
            },
          },
        },
      },
    }

    function renderTextForm() {
      const steps = getStepsFromSchema(textSchema, {}, [], {})
      for (const step of steps) {
        step.steps = steps
      }
      renderWithTheme(
        <JsonSchemaForm
          splitSchema={{ reference: textSchema.id, steps }}
          setSplitSchema={vi.fn()}
          canEdit
          stateList={['Development']}
        />,
      )
    }

    afterEach(() => {
      mockRouter.setCurrentUrl('/')
    })

    it('displays errors inline as the user types', async () => {
      renderTextForm()

      fireEvent.change(await screen.findByLabelText('text input field for Name'), { target: { value: 'abc' } })

      expect(await screen.findByText(/must NOT have fewer than 5 characters/)).toBeDefined()
    })

    it('does not display errors as the user types when live validation is disabled', async () => {
      const steps = getStepsFromSchema(textSchema, {}, [], {})
      for (const step of steps) {
        step.steps = steps
      }
      renderWithTheme(
        <JsonSchemaForm
          splitSchema={{ reference: textSchema.id, steps }}
          setSplitSchema={vi.fn()}
          canEdit
          liveValidation={false}
        />,
      )

      fireEvent.change(await screen.findByLabelText('text input field for Name'), { target: { value: 'abc' } })

      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(screen.queryByText(/must NOT have fewer than 5 characters/)).toBe(null)
    })

    it('displays errors inline when highlighting fields required by a model state', async () => {
      mockRouter.setCurrentUrl('/?requiredByModelState=Development')
      renderTextForm()

      fireEvent.change(await screen.findByLabelText('text input field for Name'), { target: { value: 'abc' } })

      expect(await screen.findByText(/must NOT have fewer than 5 characters/)).toBeDefined()
      expect(screen.getByText('Required for Development')).toBeDefined()
    })
  })
})

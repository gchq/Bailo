// @vitest-environment node

import { type RJSFSchema } from '@rjsf/utils'
import { getSchemaDestructiveChanges } from 'utils/schemaUtils'
import { describe, expect, it } from 'vitest'

describe('getSchemaDestructiveChanges', () => {
  const originalSchema: RJSFSchema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      details: {
        type: 'object',
        properties: {
          score: { type: 'number' },
        },
      },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
          },
        },
      },
    },
  }

  it('reports removed nested questions', () => {
    const updatedSchema = {
      ...originalSchema,
      properties: { ...originalSchema.properties, details: { type: 'object', properties: {} } },
    }

    expect(getSchemaDestructiveChanges(originalSchema, updatedSchema as RJSFSchema)).toEqual({
      removedQuestions: ['details.score'],
      changedTypes: [],
    })
  })

  it('reports questions whose type changed, including array item questions', () => {
    const updatedSchema = {
      ...originalSchema,
      properties: {
        ...originalSchema.properties,
        name: { type: 'number' },
        items: {
          type: 'array',
          items: { type: 'object', properties: { label: { type: 'number' } } },
        },
      },
    }

    expect(getSchemaDestructiveChanges(originalSchema, updatedSchema as RJSFSchema)).toEqual({
      removedQuestions: [],
      changedTypes: ['name', 'items.label'],
    })
  })

  it('does not report additions or metadata changes', () => {
    const updatedSchema = {
      ...originalSchema,
      title: 'Updated title',
      properties: { ...originalSchema.properties, added: { type: 'boolean' } },
    }

    expect(getSchemaDestructiveChanges(originalSchema, updatedSchema as RJSFSchema)).toEqual({
      removedQuestions: [],
      changedTypes: [],
    })
  })
})

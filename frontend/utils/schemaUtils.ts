import { type RJSFSchema } from '@rjsf/utils'

type SchemaQuestion = {
  path: string
  type?: RJSFSchema['type']
}

function randomInteger(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function randomString(length: number) {
  const characters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  return Array.from({ length }, () => characters[randomInteger(0, characters.length - 1)]).join('')
}

export function generateRandomValue(schema: any, rootSchema: any): any {
  if (!schema) {
    return undefined
  }

  if (schema.$ref) {
    const reference = schema.$ref.replace(/^#\/(definitions|\$defs)\//, '')
    const definitions = rootSchema.definitions ?? rootSchema.$defs ?? {}
    return generateRandomValue(definitions[reference], rootSchema)
  }

  if (schema.const !== undefined) {
    return schema.const
  }
  if (schema.enum?.length) {
    return schema.enum[randomInteger(0, schema.enum.length - 1)]
  }
  if (schema.anyOf?.length || schema.oneOf?.length) {
    const choices = schema.anyOf ?? schema.oneOf
    return generateRandomValue(choices[0], rootSchema)
  }

  switch (schema.type) {
    case 'object':
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([key, propertySchema]) => [
          key,
          generateRandomValue(propertySchema, rootSchema),
        ]),
      )
    case 'array': {
      const itemCount = Math.max(schema.minItems ?? 1, 1)
      return Array.from({ length: itemCount }, () => generateRandomValue(schema.items, rootSchema))
    }
    case 'string': {
      if (schema.format === 'date') {
        return new Date(Date.now() - randomInteger(0, 365) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      }
      if (schema.format === 'date-time') {
        return new Date(Date.now() - randomInteger(0, 365) * 24 * 60 * 60 * 1000).toISOString()
      }
      if (schema.format === 'email') {
        return `user${randomInteger(1, 9999)}@example.com`
      }
      if (schema.format === 'uri' || schema.format === 'uri-reference') {
        return `https://example.com/${randomString(8)}`
      }
      return randomString(Math.max(schema.minLength ?? 8, 1))
    }
    case 'number':
    case 'integer': {
      const minimum = schema.minimum ?? 0
      const maximum = schema.maximum ?? minimum + 100
      const value = Math.random() * (maximum - minimum) + minimum
      return schema.type === 'integer' ? Math.round(value) : Number(value.toFixed(2))
    }
    case 'boolean':
      return Math.random() >= 0.5
    case 'null':
      return null
    default:
      return ''
  }
}

function getQuestions(schema: RJSFSchema, parentPath = ''): SchemaQuestion[] {
  const properties = schema.properties
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
    return []
  }

  return Object.entries(properties).flatMap(([name, property]) => {
    if (!property || typeof property !== 'object' || Array.isArray(property)) {
      return []
    }

    const path = parentPath ? `${parentPath}.${name}` : name
    const question = { path, type: property.type }
    const nestedQuestions = getQuestions(property, path)

    if (property.items && typeof property.items === 'object' && !Array.isArray(property.items)) {
      nestedQuestions.push(...getQuestions(property.items, path))
    }

    return [question, ...nestedQuestions]
  })
}

export function getSchemaDestructiveChanges(originalSchema: RJSFSchema, updatedSchema: RJSFSchema) {
  const originalQuestions = new Map(getQuestions(originalSchema).map((question) => [question.path, question]))
  const updatedQuestions = new Map(getQuestions(updatedSchema).map((question) => [question.path, question]))

  const removedQuestions = [...originalQuestions.keys()].filter((path) => !updatedQuestions.has(path))
  const changedTypes = [...originalQuestions.keys()].filter((path) => {
    const originalQuestion = originalQuestions.get(path)
    const updatedQuestion = updatedQuestions.get(path)
    return updatedQuestion && JSON.stringify(originalQuestion?.type) !== JSON.stringify(updatedQuestion.type)
  })

  return { removedQuestions, changedTypes }
}

import { type RJSFSchema } from '@rjsf/utils'

type SchemaQuestion = {
  path: string
  type?: RJSFSchema['type']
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

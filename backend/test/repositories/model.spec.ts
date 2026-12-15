import { describe, expect, test, vi } from 'vitest'

import { findModelsCursor } from '../../src/repositories/model.js'
import { getTypedModelMock } from '../testUtils/setupMongooseModelMocks.js'

const ModelModelMock = getTypedModelMock('ModelModel')

const projection = {
  settings: false,
  card: false,
  deleted: false,
  _id: false,
  __v: false,
  deletedBy: false,
  deletedAt: false,
}

function entry(id: string, name: string, description = 'cats', tags: string[] = []) {
  return { id, name, description, tags }
}

describe('repositories > model', () => {
  describe('findModelsCursor', () => {
    test('streams a lean, sorted Mongoose cursor', async () => {
      const cursor = vi.fn().mockReturnValue([entry('a', 'A')])
      const lean = vi.fn().mockReturnValue({ cursor })
      const sort = vi.fn().mockReturnValue({ lean })
      ModelModelMock.find.mockReturnValueOnce({ sort })

      const result: unknown[] = []
      for await (const model of findModelsCursor({ organisations: ['organisation'], sort: 'updatedAt' })) {
        result.push(model)
      }

      expect(ModelModelMock.find).toHaveBeenCalledWith({ organisation: { $in: ['organisation'] } }, projection)
      expect(sort).toHaveBeenCalledWith({ updatedAt: -1 })
      expect(cursor).toHaveBeenCalled()
      expect(result).toStrictEqual([entry('a', 'A')])
    })

    test('titleOnly matches only the name, case-insensitively and escaped', async () => {
      const cursor = vi.fn().mockReturnValue([entry('a', 'Yolo (v4)')])
      const lean = vi.fn().mockReturnValue({ cursor })
      const sort = vi.fn().mockReturnValue({ lean })
      ModelModelMock.find.mockReturnValueOnce({ sort })

      const result: unknown[] = []
      for await (const model of findModelsCursor({ search: 'yolo (v4)', titleOnly: true, sort: 'createdAt' })) {
        result.push(model)
      }

      expect(ModelModelMock.find).toHaveBeenCalledTimes(1)
      expect(ModelModelMock.find).toHaveBeenCalledWith({ name: { $regex: 'yolo \\(v4\\)', $options: 'i' } }, projection)
      expect(sort).toHaveBeenCalledWith({ createdAt: -1 })
      expect(ModelModelMock.aggregate).not.toHaveBeenCalled()
      expect(result).toStrictEqual([entry('a', 'Yolo (v4)')])
    })

    test('without titleOnly runs the fuzzy then full text search, skipping duplicates', async () => {
      ModelModelMock.aggregate.mockReturnValueOnce({ cursor: () => [entry('a', 'yolo')] })
      const cursor = vi.fn().mockReturnValue([entry('a', 'yolo'), entry('b', 'other')])
      const lean = vi.fn().mockReturnValue({ cursor })
      const sort = vi.fn().mockReturnValue({ lean })
      ModelModelMock.find.mockReturnValueOnce({ sort })

      const result: unknown[] = []
      for await (const model of findModelsCursor({ search: 'yolo' })) {
        result.push(model)
      }

      expect(ModelModelMock.aggregate).toHaveBeenCalledTimes(1)
      expect(ModelModelMock.find).toHaveBeenCalledWith({ $text: { $search: 'yolo' } }, projection)
      expect(result).toStrictEqual([entry('a', 'yolo'), entry('b', 'other')])
    })
  })
})

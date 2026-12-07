import { faker } from '@faker-js/faker'
import supertest from 'supertest'
import { z } from 'zod'
import { fake, seed, setFaker } from 'zod-schema-faker/v4'

import { server } from '../../src/routes.js'
import { formatZodIssues } from '../../src/utils/validate.js'

setFaker(faker)
seed(1337)

type FixtureOverrides = Partial<Record<'body' | 'query' | 'params' | 'headers', Record<string, unknown>>>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unwrapObjectSchema(schema: z.ZodType): z.ZodObject | undefined {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return unwrapObjectSchema(schema.unwrap() as z.ZodType)
  }
  return schema instanceof z.ZodObject ? schema : undefined
}

/** Drops overridden keys so the faker does not generate values that are then overwritten. */
function omitOverriddenKeys(schema: z.ZodType, overrides: Record<string, unknown>): z.ZodType {
  const objectSchema = unwrapObjectSchema(schema)
  if (!objectSchema || Object.keys(overrides).length === 0) {
    return schema
  }

  const shape: Record<string, z.ZodType> = {}
  for (const [key, fieldSchema] of Object.entries(objectSchema.shape as Record<string, z.ZodType>)) {
    const override = overrides[key]
    if (!(key in overrides)) {
      shape[key] = fieldSchema
    } else if (isRecord(override) && unwrapObjectSchema(fieldSchema)) {
      shape[key] = omitOverriddenKeys(fieldSchema, override)
    }
  }
  // Refinements are dropped as `fake` ignores them and the full schema still validates the fixture
  return objectSchema.clone({ ...objectSchema._zod.def, shape, checks: [] })
}

function applyOverrides(fixture: unknown, overrides: Record<string, unknown>): unknown {
  if (!isRecord(fixture)) {
    return overrides
  }
  const merged = { ...fixture }
  for (const [key, override] of Object.entries(overrides)) {
    merged[key] = isRecord(override) && isRecord(merged[key]) ? applyOverrides(merged[key], override) : override
  }
  return merged
}

function omitEmptyQueryValues(fixture: unknown) {
  if (!isRecord(fixture) || !isRecord(fixture.query)) {
    return fixture
  }
  const presentEntries = Object.entries(fixture.query).filter(
    ([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0),
  )
  return { ...fixture, query: Object.fromEntries(presentEntries) }
}

/** Validates via `safeParse`, so refinements run: set `mock*Once` values used by refinements afterwards. */
export function createFixture<T extends z.ZodType>(schema: T, overrides: FixtureOverrides = {}): z.infer<T> {
  const fixture = omitEmptyQueryValues(applyOverrides(fake(omitOverriddenKeys(schema, overrides)), overrides))
  const result = schema.safeParse(fixture)
  if (!result.success) {
    throw new Error(`Generated fixture does not match schema: ${formatZodIssues(result.error.issues)}`)
  }
  return fixture as z.infer<T>
}

interface Fixture {
  body?: unknown
  query?: unknown
  path?: unknown
  headers?: Record<string, unknown>
}

function applyHeaders<T extends supertest.Test>(req: T, fixture: Fixture) {
  if (fixture.headers) {
    Object.entries(fixture.headers).forEach(([k, v]) => {
      req.set(k, String(v))
    })
  }
  return req
}

export function testDelete(path: string, fixture?: Fixture) {
  let request = supertest(server).delete(path)
  if (fixture) {
    request = applyHeaders(request, fixture)
    if (fixture.body) {
      return request.send(fixture.body as object)
    }
  }
  return request
}

export function testPost(path: string, fixture: Fixture) {
  let request = supertest(server).post(path)
  request = applyHeaders(request, fixture)
  return request.send(fixture.body as object)
}

export function testPatch(path: string, fixture: Fixture) {
  let request = supertest(server).patch(path)
  request = applyHeaders(request, fixture)
  return request.send(fixture.body as object)
}

export function testGet(path: string, fixture?: Fixture) {
  let request = supertest(server).get(path)
  if (fixture) {
    request = applyHeaders(request, fixture)
  }
  return request
}

export function testHead(path: string, fixture?: Fixture) {
  let request = supertest(server).head(path)
  if (fixture) {
    request = applyHeaders(request, fixture)
  }
  return request
}

export function testPut(path: string, fixture: Fixture) {
  let request = supertest(server).put(path)
  request = applyHeaders(request, fixture)
  return request.send(fixture.body as object)
}

import { readdir } from 'fs/promises'
import mongoose, { Types } from 'mongoose'
import { join } from 'path'

import log from '../services/log.js'
import { doesMigrationExist, markMigrationComplete } from '../services/migration.js'
import { type ServiceCheck } from '../types/types.js'
import config from './config.js'

export function getConnectionURI() {
  return config.mongo.pass
    ? `${config.mongo.uri.replace('://', `://${config.mongo.user}:${config.mongo.pass}@`)}`
    : config.mongo.uri
}

export async function connectToMongoose() {
  // is it already connected
  if (Number(mongoose.connection.readyState) === 1) {
    return
  }

  try {
    mongoose.set('strictQuery', false)
    mongoose.set('strictPopulate', false)
    mongoose.set('updatePipeline', true)

    await mongoose.connect(getConnectionURI())
    log.info('Connected to Mongoose')
  } catch (error) {
    log.error({ error }, 'Unable to connect to Mongoose')
    throw error
  }
}

export async function pingMongo() {
  if (Number(mongoose.connection.readyState) !== 1 || !mongoose.connection.db) {
    throw new Error('Not connected to MongoDB.')
  }
  await mongoose.connection.db.admin().ping()
}

export const mongoServiceCheck = {
  id: 'mongo',
  name: 'MongoDB',
  category: 'Database',
  isEnabled: () => true,
  check: pingMongo,
} satisfies ServiceCheck

export async function disconnectFromMongoose() {
  await mongoose.disconnect()
  log.info({ log: false }, 'Disconnected from Mongoose')
}

export async function runMigrations() {
  const base = join(import.meta.dirname, '../migrations/')
  const files = await readdir(base)
  files.sort()

  for (const file of files) {
    // Don't process non code files
    if (!file.endsWith('.js') && !file.endsWith('.ts')) {
      continue
    }

    // Don't process declaration files
    if (file.endsWith('.d.ts')) {
      continue
    }

    if (!(await doesMigrationExist(file))) {
      log.info({ file }, `Running migration ${file}`)

      // run migration
      const migration = await import(join(base, file))
      const runMigration = await migration.up()

      await markMigrationComplete(file, runMigration)

      log.info({ file }, `Finished migration ${file}`)
    }
  }

  log.info('Finished running all migrations')
}

export function isObjectId(value: unknown): value is Types.ObjectId {
  return value instanceof Types.ObjectId
}

/**
 * Check if app configuration allows the use of transactions
 *
 * @returns true if configuration allows transactions, otherwise false
 */
export function isTransactionsEnabled(): boolean {
  return config.mongo.transactions
}

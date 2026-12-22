import { create } from 'xmlbuilder2'

import { sendEvents } from '../clients/stroom.js'
import StroomEvent, { type StroomEventLean, type StroomEventObject } from '../models/StroomEvent.js'
import config from '../utils/config.js'
import { longId } from '../utils/id.js'
import log from './log.js'

const MAX_ATTEMPTS = 3
const XSI_NAMESPACE = 'http://www.w3.org/2001/XMLSchema-instance'

let inFlightBatch = false

export async function saveEvent(event: StroomEventObject): Promise<string> {
  log.debug({ event }, 'Saving STROOM audit event.')
  const stroomEvent = new StroomEvent({ event })

  const savedEvent = await stroomEvent.save()

  return savedEvent.id
}

export async function processBatch() {
  // This only guards against overlapping runs within a single process
  if (inFlightBatch) {
    log.debug('STROOM batch already in progress, skipping.')
    return
  }
  inFlightBatch = true
  try {
    await doProcessBatch()
  } finally {
    inFlightBatch = false
  }
}

async function doProcessBatch() {
  // Check for stuck events
  const failedEvents = await StroomEvent.countDocuments({ batchId: '', attempts: { $gt: MAX_ATTEMPTS } })
  if (failedEvents > 0) {
    log.error(
      { failedEvents },
      'Audit events have failed to send after maximum number of attempts. Please take action.',
    )
  }

  const batchId = longId()
  // Find events that haven't yet been batched.
  const candidateEvents = await StroomEvent.find({ batchId: '', inFlight: false, attempts: { $lte: MAX_ATTEMPTS } })
    .sort({ createdAt: 1 })
    .limit(config.stroom.batchSizeLimit)
    .select('event')
    .lean<Array<Pick<StroomEventLean, '_id' | 'event'>>>()
  if (candidateEvents.length === 0) {
    return
  }

  const updateResult = await StroomEvent.updateMany(
    { _id: { $in: candidateEvents.map((stroomEvent) => stroomEvent._id) }, batchId: '', inFlight: false },
    { batchId, inFlight: true },
  )
  if (updateResult.matchedCount === 0) {
    return
  }

  const batchEvents = await removeInvalidEvents(candidateEvents, batchId)
  if (batchEvents.length === 0) {
    return
  }

  try {
    const xml = buildBatchXml(batchEvents)
    await sendEvents(xml)
  } catch (error) {
    // Return the batch back to the DB
    await StroomEvent.updateMany({ batchId }, { batchId: '', inFlight: false, $inc: { attempts: 1 } })
    log.warn({ error }, 'Unable to send to STROOM. Incrementing attempts.')
    return
  }

  await StroomEvent.deleteMany({ batchId })

  const pendingEvents = await StroomEvent.countDocuments({ batchId: '', attempts: { $lte: MAX_ATTEMPTS } })
  if (pendingEvents === 0) {
    // still include `pendingEvents` as the key may be useful to filter logs on
    log.debug({ pendingEvents }, 'No events pending STROOM batch send.')
  } else {
    log.info({ pendingEvents }, 'Events pending STROOM batch send.')
  }
}

/** Builds the namespace-aware root so `xsi:schemaLocation` passes the well-formed check. */
function buildBatchXml(events: StroomEventObject[]): string {
  const root = create()
    .ele(config.stroom.xmlns, 'Events', { 'xmlns:stroom': 'stroom', Version: config.stroom.version })
    .att(XSI_NAMESPACE, 'xsi:schemaLocation', config.stroom.schemaLocation)
  for (const event of events) {
    root.ele({ Event: event })
  }
  return root.end({ wellFormed: true })
}

async function removeInvalidEvents(
  candidateEvents: Array<Pick<StroomEventLean, '_id' | 'event'>>,
  batchId: string,
): Promise<StroomEventObject[]> {
  const validEvents: StroomEventObject[] = []
  const invalidEventIds: StroomEventLean['_id'][] = []

  for (const stroomEvent of candidateEvents) {
    try {
      const parsedEvent: StroomEventObject = JSON.parse(stroomEvent.event)
      create({ Event: parsedEvent }).end({ wellFormed: true })
      validEvents.push(parsedEvent)
    } catch (error) {
      log.error({ error, stroomEventId: stroomEvent._id }, 'Invalid STROOM audit event. Removing it from the batch.')
      invalidEventIds.push(stroomEvent._id)
    }
  }

  if (invalidEventIds.length > 0) {
    await StroomEvent.updateMany(
      { _id: { $in: invalidEventIds }, batchId },
      { batchId: '', inFlight: false, attempts: MAX_ATTEMPTS + 1 },
    )
  }

  return validEvents
}

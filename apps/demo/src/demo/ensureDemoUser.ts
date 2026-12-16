import { randomBytes } from 'crypto'
import type { Payload } from 'payload'

import { DEMO_USER_EMAIL } from './settings'

/**
 * Creates the demo user if it doesn't exist. Its password is random and thrown away: visitors are
 * signed in by Payload's auto-login, which needs no password.
 */
export async function ensureDemoUser(payload: Payload): Promise<void> {
  const where = { email: { equals: DEMO_USER_EMAIL } }
  const { totalDocs } = await payload.count({ collection: 'users', where })
  if (totalDocs > 0) return

  try {
    await payload.create({
      collection: 'users',
      data: {
        name: 'Demo visitor',
        email: DEMO_USER_EMAIL,
        password: randomBytes(32).toString('hex'),
      },
    })
    payload.logger.info(`Created the demo user (${DEMO_USER_EMAIL}).`)
  } catch (error) {
    // Another server instance may have created it at the same moment.
    const { totalDocs: nowExisting } = await payload.count({ collection: 'users', where })
    if (nowExisting === 0) throw error
  }
}

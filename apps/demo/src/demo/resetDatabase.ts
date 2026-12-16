import { createLocalReq, type Payload } from 'payload'

import { seed } from '@/endpoints/seed'

import { ensureDemoUser } from './ensureDemoUser'

/**
 * Puts the sandbox back to the seed content: pages, posts, media, categories, forms and the
 * header and footer. Users are kept, and the demo user is recreated if it went missing.
 */
export async function resetDemoDatabase(payload: Payload): Promise<void> {
  const req = await createLocalReq({}, payload)

  payload.logger.info('Resetting the demo sandbox...')

  // The seed clears media rows straight from the database, which would leave the files behind in
  // storage. Deleting through the Local API runs the storage hooks, so the files go too.
  await payload.delete({
    collection: 'media',
    where: { id: { exists: true } },
    req,
  })

  // Edit locks from visitors' sessions would point at documents the seed replaces.
  await payload.db.deleteMany({ collection: 'payload-locked-documents', req, where: {} })

  await seed({ payload, req })
  await ensureDemoUser(payload)

  payload.logger.info('Demo sandbox reset.')
}

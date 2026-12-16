import config from '@payload-config'
import { getPayload } from 'payload'

import { isAuthorizedCronRequest } from '@/demo/cronAuth'
import { resetDemoDatabase } from '@/demo/resetDatabase'
import { isDemoMode } from '@/demo/settings'

/**
 * Resets the demo sandbox to the seed content. A Railway cron service calls it nightly (see
 * `railway-cron/`) with `Authorization: Bearer $CRON_SECRET`. It only exists when `DEMO_MODE=true`.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isDemoMode()) return new Response('Not found.', { status: 404 })

  if (!isAuthorizedCronRequest(request.headers, process.env.CRON_SECRET)) {
    return new Response('Unauthorized.', { status: 401 })
  }

  const payload = await getPayload({ config })

  try {
    await resetDemoDatabase(payload)
    return Response.json({ success: true })
  } catch (error) {
    payload.logger.error({ err: error, message: 'Error resetting the demo sandbox' })
    return new Response('Error resetting the demo sandbox.', { status: 500 })
  }
}

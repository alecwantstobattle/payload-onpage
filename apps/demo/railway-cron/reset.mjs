// Calls the demo's reset route once and exits, as a Railway cron service must.
// Railway runs it on the service's cron schedule; see ../DEPLOY.md for the setup.
//
// DEMO_URL     the demo's public URL, e.g. https://payload-onpage-demo.up.railway.app
// CRON_SECRET  the same secret the demo service has

const { CRON_SECRET, DEMO_URL } = process.env

if (!DEMO_URL || !CRON_SECRET) {
  console.error('Set DEMO_URL and CRON_SECRET on the cron service.')
  process.exit(1)
}

const url = new URL('/next/demo-reset', DEMO_URL)

try {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(5 * 60_000),
  })
  const body = (await response.text()).slice(0, 500)
  console.log(`GET ${url.pathname} -> ${response.status} ${body}`)
  process.exitCode = response.ok ? 0 : 1
} catch (error) {
  console.error(`GET ${url.pathname} failed:`, error)
  process.exitCode = 1
}

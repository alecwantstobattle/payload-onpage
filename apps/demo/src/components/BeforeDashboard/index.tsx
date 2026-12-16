import { Banner } from '@payloadcms/ui/elements/Banner'
import Link from 'next/link'
import React from 'react'

import { isDemoUser } from '@/demo/settings'

import { SeedButton } from './SeedButton'
import './index.scss'

const baseClass = 'before-dashboard'

const BeforeDashboard: React.FC<{ user?: unknown }> = ({ user }) => {
  if (isDemoUser(user)) return <DemoWelcome />

  return (
    <div className={baseClass}>
      <Banner className={`${baseClass}__banner`} type="success">
        <h4>Welcome to your dashboard!</h4>
      </Banner>
      Here&apos;s what to do next:
      <ul className={`${baseClass}__instructions`}>
        <li>
          <SeedButton />
          {' with a few pages, posts, and projects to jump-start your new site, then '}
          <a href="/" target="_blank">
            visit your website
          </a>
          {' to see the results.'}
        </li>
        <li>
          {'Modify your '}
          <a
            href="https://payloadcms.com/docs/configuration/collections"
            rel="noopener noreferrer"
            target="_blank"
          >
            collections
          </a>
          {' and add more '}
          <a
            href="https://payloadcms.com/docs/fields/overview"
            rel="noopener noreferrer"
            target="_blank"
          >
            fields
          </a>
          {' as needed. If you are new to Payload, we also recommend you check out the '}
          <a
            href="https://payloadcms.com/docs/getting-started/what-is-payload"
            rel="noopener noreferrer"
            target="_blank"
          >
            Getting Started
          </a>
          {' docs.'}
        </li>
        <li>
          Commit and push your changes to the repository to trigger a redeployment of your project.
        </li>
      </ul>
      {'Pro Tip: This block is a '}
      <a
        href="https://payloadcms.com/docs/custom-components/overview"
        rel="noopener noreferrer"
        target="_blank"
      >
        custom component
      </a>
      , you can remove it at any time by updating your <strong>payload.config</strong>.
    </div>
  )
}

/** What visitors to the public sandbox see: they're signed in as the shared demo user. */
const DemoWelcome: React.FC = () => (
  <div className={baseClass}>
    <Banner className={`${baseClass}__banner`} type="success">
      <h4>Welcome to the payload-onpage sandbox</h4>
    </Banner>
    You&apos;re signed in as a shared demo user, so there&apos;s nothing to set up.
    <ul className={`${baseClass}__instructions`}>
      <li>
        Open <Link href="/admin/collections/pages">Pages</Link> and pick a page. The Editor Pane
        shows the draft on a Canvas beside the form.
      </li>
      <li>
        Click Blocks on the Canvas to select them, then insert, move, duplicate or delete them.
        Changes save as drafts; publishing is turned off in the sandbox.
      </li>
      <li>Images come from a ready-made media library. Uploads are turned off.</li>
    </ul>
    Everyone shares this sandbox, and it resets to the original content every night.
  </div>
)

export default BeforeDashboard

# The Editor Pane replaces the Live Preview slot

The editor plugs into `views.edit.livePreview.Component` instead of adding its own document tab, because in Payload 3 each document tab is a separate route and only the default Edit view renders the `<Form>`. A custom tab would get no form state — unsaved changes wouldn't carry across tabs, and row operations, autosave and server-rendered field state would all need re-implementing. The Live Preview slot renders inside the Edit view's `<Form>`, so the editor shares form state, save, publish, autosave and versions for free.

## Considered Options

- **Custom "Visual" tab** (`views.edit.<key>`): rejected — no `<Form>`, separate route.
- **Replace the whole Edit view** (`views.edit.default`): full layout control, but means duplicating unexported Edit-view logic (`onChange` → `getFormState`, `onSave` → `reportUpdate`).
- **Button in the document controls driving the stock Live Preview iframe**: workable, but leaves no room for our own Canvas UI.

## Consequences

- Enabled collections must have `livePreview.url` set (the plugin sets it when absent), and visual editing opens via the Live Preview toggle rather than a tab.
- Payload's docs still describe Live Preview as a separate tab; that is stale as of 3.96 — trust the code.
- Because the slot replaces `LivePreviewWindow`, the pane must post the document event after saves itself (via `useDocumentEvents().mostRecentUpdate`).

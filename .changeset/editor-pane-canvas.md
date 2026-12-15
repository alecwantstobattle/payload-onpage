---
'payload-onpage': minor
---

Add the Editor Pane: the plugin replaces the Live Preview slot for enabled collections with a Canvas that renders the document's draft, with viewport presets (configurable via `breakpoints`). It points Live Preview at a new `/api/onpage/preview` endpoint (admin users only) that turns on draft mode and forwards the admin's locale, and fails at startup if an enabled collection lacks drafts with autosave.

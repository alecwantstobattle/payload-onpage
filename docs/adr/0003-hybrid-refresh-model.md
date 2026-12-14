# Hybrid refresh: instant DOM patches for inline text, autosave + router.refresh for everything else

Developers' blocks are usually React Server Components, so the Canvas can't re-render unsaved form data client-side without forcing previewed pages to become client components. We patch inline text edits straight into the DOM (instant) and route structural changes and form-column edits through autosave → `router.refresh()` (~0.5–1 s), with Placeholders covering the gap on insert. This requires `versions.drafts.autosave` on every enabled collection, and refreshes are held while an inline field has focus so the caret isn't clobbered.

## Considered Options

- **Client re-render from form data** (Payload's `useLivePreview` approach): instant, but forces client components on developers.
- **Server refresh only** (Payload's `RefreshRouteOnSave` approach): server components stay, but typing lags by a refresh per keystroke batch.

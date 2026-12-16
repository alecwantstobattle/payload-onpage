---
'payload-onpage': minor
---

Edit Inline Fields on the Canvas. Mark an element that shows a `text` or `textarea` field with `field()` from `payload-onpage/react` (`<h2 {...field(blockPath, 'heading')}>{heading}</h2>`); editors click it and type. Typing shows on the Canvas at once and goes into the Edit view's form state the way Payload's own inputs do, so the Form Column follows and autosave runs. While an Inline Field has focus, Canvas refreshes wait until it loses it, then run once, so the caret and text stay put. A marker whose element doesn't show the value verbatim, or that marks another field type, focuses the field in the Form Column instead and warns in development. The protocol gains `edit`, `editable` and `patch` messages behind an `inline` capability.

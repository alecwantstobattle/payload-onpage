---
'payload-onpage': minor
---

Show validation errors on the Canvas. When a save or publish fails validation, each Block holding an error is outlined with a badge counting its errors, and each errored Inline Field is highlighted. The errors are Payload's own, read from the Edit view's form state, and follow the Form Column: fixing a field clears its error. An error inside a nested Block shows on that Block. Clicking an errored Block selects it, so the Form Column shows the message. The protocol gains an `errors` message behind an `errors` capability.

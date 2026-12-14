# Native Payload blocks as the data model

Pages are ordinary Payload documents whose layout is a native `blocks` field; the editor only reads and writes existing fields, and nesting is blocks within blocks. We rejected storing a Puck-style JSON tree in a single field because it would bypass Payload's drafts, versions, localization, access control, field validation, APIs and the normal admin form — and would make the editor a lock-in rather than an optional layer that can be uninstalled without migrating data.

## Consequences

- The v2 builder must express every layout as nested blocks fields; arbitrary free-form nesting is not possible.
- Every editable thing is addressed by a generic path (`layout.2.columns.0.blocks.1`), so depth is never special-cased.

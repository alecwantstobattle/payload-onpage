---
'payload-onpage': minor
---

Add the Bridge and protocol. Render `<OnpageBridge />` from `payload-onpage/react` in draft mode; inside the Canvas it lazy-loads a small runtime that handshakes with the Editor Pane over a typed, versioned, runtime-validated `postMessage` protocol (capabilities advertised both ways, unknown message types ignored, other origins rejected) and refreshes the page after saves. Without a Bridge, the Editor Pane falls back to Payload's stock refresh event.

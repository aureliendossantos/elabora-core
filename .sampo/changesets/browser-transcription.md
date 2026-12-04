---
npm/elabora: minor (Added)
npm/@elabora/engine: minor (Added)
npm/@elabora/node: patch (Changed)
npm/@elabora/core: patch (Changed)
---

In a browser, the engine session can transcribe a line's recording through Elabora's server: given a `transcription` option, it offers the `transcribe` service (`transcribers`, `transcribeLine`). The line's text is sent beside the recording, with the recording's length, and the text that comes back keeps the line's own apostrophes. A recording that is not a line's yet is written by the window first.

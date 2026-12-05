---
npm/elabora: patch (Fixed)
npm/@elabora/core: minor (Changed)
npm/@elabora/node: patch (Fixed)
---

A recorded or generated line keeps the words said softly at its ends (D143): its silence is cut 6 dB above its own room's floor (between -70 and -50 dB, `lineSilence`), not at a fixed -50 dB, which cut off a sentence's soft end for the learner and for a transcription. The desktop now cuts by the core's `silenceTrim`, as a browser does, then encodes the samples kept. Lines already written do not change; on the examples' 190 narration files, the new rule keeps the same samples.

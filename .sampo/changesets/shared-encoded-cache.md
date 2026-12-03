---
npm/elabora: minor (Added)
npm/@elabora/node: minor (Added)
npm/@elabora/engine: patch (Changed)
npm/@elabora/cli: patch (Changed)
---

A package built on a computer from a folder linked to a project of a team shares what ffmpeg encodes with the team's builds service (D142): the renditions and narration tracks the hosting holds are taken into this computer's cache before the build, checked against their SHA-256, and what the hosting lacks is given after it; where another wrote other bytes first, those are taken and the package built once more, so that it is the same wherever it is built. `withEncoded` (`@elabora/node/cloud/encoded`) wraps the engine session's `build`, `elabora build` and `elabora_build_package`. A folder not linked, a copy held, another account than the link's, a server without a builds service or the hosting unreached: the build runs as before.

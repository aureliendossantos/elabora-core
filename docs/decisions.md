# Decisions

Generated from `docs/decisions/` by `pnpm run docs`. One file per decision: what was decided, why, and what would make us revisit it (*Revisit if*). Code, docs and changelog cite them by number (D24); a decision replaced or revised says by which one.

| | Decision | Date |
|---|---|---|
| [D1](decisions/D01.md) | JSON Schema 2020-12 is the source of truth |  |
| [D2](decisions/D02.md) | SCORM 1.2 only, one SCO, no sequencing |  |
| [D3](decisions/D03.md) | Session end without `unload` |  |
| [D4](decisions/D04.md) | Permanent state keys (`elabora.lock.json`) |  |
| [D5](decisions/D05.md) | Contract layer frozen by a hash; changes as JSON Patch (revised by D52) |  |
| [D6](decisions/D06.md) | Free objects: vanilla three.js r186, vendored, sandboxed, deterministic |  |
| [D7](decisions/D07.md) | Course data shipped as JavaScript |  |
| [D8](decisions/D08.md) | Deterministic packages |  |
| [D9](decisions/D09.md) | Executable LMS profiles |  |
| [D10](decisions/D10.md) | Agent interface: MCP + short skills + AGENTS.md |  |
| [D100](decisions/D100.md) | The session's base without Node, and a project's copy behind its store | 18 Nov 2026 |
| [D101](decisions/D101.md) | Where a session's changes come from and go, behind one interface | 18 Nov 2026 |
| [D102](decisions/D102.md) | A service a session does not have: not here, and which it has | 19 Nov 2026 |
| [D103](decisions/D103.md) | The browser engine: a session of the base, on a copy, in @elabora/engine | 19 Nov 2026 |
| [D104](decisions/D104.md) | A copy's journal: its numbers, its history, its undo | 19 Nov 2026 |
| [D105](decisions/D105.md) | The browser engine's relay: a port per route and host, given by `relayPort`; its canvas by events | 19 Nov 2026, revised 19 Nov 2026 |
| [D106](decisions/D106.md) | Media in a browser: a Worker of its own, the rules both hosts read in the core | 19 Nov 2026 |
| [D107](decisions/D107.md) | Media in a browser: Mediabunny, and AAC only where the browser has its encoder | 19 Nov 2026 |
| [D108](decisions/D108.md) | A browser's media service: its requests, the files that come beside them, what its commands are given | 19 Nov 2026 |
| [D11](decisions/D11.md) | LESSON.md for simple blocks |  |
| [D110](decisions/D110.md) | Every command in the table, each saying what it expects from its host | 19 Nov 2026 |
| [D111](decisions/D111.md) | A new module's files made by the core, from a template it carries | 19 Nov 2026 |
| [D112](decisions/D112.md) | A new module's files, the first change of an empty project | 19 Nov 2026 |
| [D113](decisions/D113.md) | Models in a browser: from the origin the host names, checked as they come, kept in the origin's private file system, refused where they cannot run | 20 Nov 2026 |
| [D114](decisions/D114.md) | A browser's models run in a Worker of their own, onnxruntime-web loaded by address, the code that reads numbers in the core | 20 Nov 2026 |
| [D115](decisions/D115.md) | What the canvas shows is asked of it by messages, not by scripts injected into its page | 18 Nov 2026 |
| [D116](decisions/D116.md) | Free objects' frames from an origin of their own, for a page served on the web | 18 Nov 2026 |
| [D117](decisions/D117.md) | A free object's code is bundled by a part that needs no Node, given esbuild and its libraries | 18 Nov 2026 |
| [D118](decisions/D118.md) | The relay's protocol: the questions a host answers about a module's files, and the messages that carry them | 19 Nov 2026 |
| [D119](decisions/D119.md) | The relay: one service worker for the canvas host and the frames host, a route per view of a module, and what its pages and a free object's code can and cannot do | 19 Nov 2026 |
| [D12](decisions/D12.md) | TypeScript workspace packages, run directly by Node | revised 6 Oct 2026 |
| [D120](decisions/D120.md) | The desktop's local canvas server answers the relay's questions from the project's folder | 19 Nov 2026 |
| [D121](decisions/D121.md) | The host of the editor canvas for a page: what links a window that has no local server to the canvas page and the relay | 19 Nov 2026 |
| [D122](decisions/D122.md) | What a canvas page or a relay page says is read as data, and what the host posts goes to one exact origin | 19 Nov 2026 |
| [D123](decisions/D123.md) | The renders reach a canvas page without a server as events of the engine, never through the relay | 19 Nov 2026 |
| [D124](decisions/D124.md) | A module made from a template in a browser: the template's files given to `create_course` | 26 Nov 2026 |
| [D125](decisions/D125.md) | A medium's facts go by its hash, beside the reference, in elabora-sync/1 | 19 Nov 2026 |
| [D126](decisions/D126.md) | A copy that holds a medium gives its facts: with the change that writes it, and in passing for those already there | 19 Nov 2026 |
| [D127](decisions/D127.md) | A browser's local voices: the desktop's generation in the core, the catalogue served by the app, the takes in the origin's private file system | 20 Nov 2026 |
| [D13](decisions/D13.md) | Free design, structured content (design layer prototype) |  |
| [D130](decisions/D130.md) | A miniature in a browser is a live frame of the canvas page, at most eight, asked for through one call of the host | 21 Nov 2026, revised 26 Nov |
| [D131](decisions/D131.md) | The relay keeps its host's own files, named by their SHA-256, so that the canvas opens without the network | 26 Nov 2026 |
| [D132](decisions/D132.md) | In a browser, a screen is measured in a frame kept in the view, and the Lecteur's preview is the canvas page with the player's bars in a frame that may open a link | 26 Nov 2026 |
| [D133](decisions/D133.md) | The miniatures' renders are four requests of the session's base, the canvas service's | 21 Nov 2026 |
| [D134](decisions/D134.md) | A block added without a slot goes in a slot that takes it | 26 Nov 2026 |
| [D135](decisions/D135.md) | The AAC encoder in wasm is distributed, with what the LGPL asks | 26 Nov 2026 |
| [D136](decisions/D136.md) | ElevenLabs in a browser: the core's provider, the key held by a page of its own | 26 Nov 2026 |
| [D137](decisions/D137.md) | A module in another module's charter, in a browser: the charter picked by the core | 26 Nov 2026 |
| [D138](decisions/D138.md) | « Éléments téléchargés » in a browser: the window's, with no session | 26 Nov 2026 |
| [D139](decisions/D139.md) | A miniature in a browser is an image a painter draws, kept by its version; the live frames are its fallback | 27 Nov 2026 |
| [D14](decisions/D14.md) | One component model, headless behaviours (prototype) |  |
| [D140](decisions/D140.md) | A browser's copy opens only for its account and as its project's; the window can read and erase them all | 27 Nov 2026 |
| [D141](decisions/D141.md) | A component template renders without what the validator refuses | 27 Nov 2026 |
| [D142](decisions/D142.md) | A linked folder's package shares what ffmpeg encodes with the team's builds service | 3 Dec 2026 |
| [D143](decisions/D143.md) | A recorded line's silence is cut at its own room's floor, not at a fixed -50 dB | 5 Dec 2026 |
| [D15](decisions/D15.md) | Files are the source of truth; every change is an operation | 6 Oct 2026 |
| [D16](decisions/D16.md) | Media inside the package, one master per file at the high preset | 6 Oct 2026 |
| [D17](decisions/D17.md) | Backups in a content-addressed version store, not git | 6 Oct 2026 |
| [D18](decisions/D18.md) | Desktop app: Electron, one engine, React | 6 Oct 2026 |
| [D19](decisions/D19.md) | A project library managed by the app, and project archives | 6 Oct 2026 |
| [D20](decisions/D20.md) | Format versions migrate; renaming is a command | 6 Oct 2026 |
| [D21](decisions/D21.md) | A GPL ffmpeg, run as a separate program | 7 Oct 2026 |
| [D22](decisions/D22.md) | Vetted fonts shipped with Elabora | 7 Oct 2026 |
| [D23](decisions/D23.md) | A project is watched once open | 7 Oct 2026 |
| [D24](decisions/D24.md) | The slide timeline: narration and timed steps | 8 Oct 2026 |
| [D25](decisions/D25.md) | Free local voices: Kyutai's Pocket TTS, run with ONNX Runtime | 8 Oct 2026 |
| [D26](decisions/D26.md) | The full app supplies the browser for agents and tests | 10 Oct 2026 |
| [D27](decisions/D27.md) | Word times by forced alignment: wav2vec2 character models and a Viterbi search in TypeScript | 12 Oct 2026 |
| [D28](decisions/D28.md) | The fine timeline: timed blocks, anchors to words, effects set to the time | 11 Oct 2026 |
| [D29](decisions/D29.md) | ElevenLabs voices with the author's key: stage directions, dialogue, credits asked before spending | 12 Oct 2026 |
| [D30](decisions/D30.md) | Paid AI services speak in shares of the author's quota, with one threshold | 13 Oct 2026 |
| [D31](decisions/D31.md) | Warnings the author ignores: in course.json, by a key that lapses | 13 Oct 2026 |
| [D32](decisions/D32.md) | The theme's rules are defaults under the components; overrides are said | 13 Oct 2026 |
| [D33](decisions/D33.md) | A figure's SVG in the page, rebuilt from an allowlist | 13 Oct 2026 |
| [D34](decisions/D34.md) | A course's rules for agents follow the Elabora that runs; an author's edits are never overwritten | 13 Oct 2026 |
| [D35](decisions/D35.md) | A plan never validated is a draft the agent writes; validated, it is the contract | 13 Oct 2026, replaced by D52 |
| [D36](decisions/D36.md) | What paid AI services charge is a ledger of measured requests, read only within its price period | 13 Oct 2026 |
| [D37](decisions/D37.md) | A local voices' model can be removed, never under a generation; the lines made stay | 13 Oct 2026 |
| [D38](decisions/D38.md) | Every optional download is listed, sized and removable in Elabora settings; removing it never touches a module | 13 Oct 2026 |
| [D39](decisions/D39.md) | The product is called Elabora | 13 Oct 2026 |
| [D40](decisions/D40.md) | The author's ElevenLabs key lives in one place; the keychain is used only after the author's gesture | 14 Oct 2026 |
| [D41](decisions/D41.md) | A web target beside SCORM 1.2: one build, a module for a plain web server | 14 Oct 2026 |
| [D42](decisions/D42.md) | The Revue talks to its module through a versioned postMessage bridge, shipped in review builds only | 14 Oct 2026 |
| [D43](decisions/D43.md) | The core is the client of Elabora's hosting; the author's AI reads review comments placed in the sources, and only people publish, share and resolve | 14 Oct 2026 |
| [D44](decisions/D44.md) | Everything is Apache-2.0, the sample projects' original content is CC0 | 14 Oct 2026 |
| [D45](decisions/D45.md) | The author's AI reads reviews with a read-only key of its own; the session stays the author's | 14 Oct 2026 |
| [D46](decisions/D46.md) | What a recording says, heard on this computer: NVIDIA's Parakeet TDT 0.6B v3, downloaded once; ElevenLabs' Scribe v2 only when the author asks | 15 Oct 2026 |
| [D47](decisions/D47.md) | Storyline and Rise modules are imported as Elabora modules: a slide is read, not traced; what has no block yet falls back to a text, a picture or a note | 15 Oct 2026, beta |
| [D48](decisions/D48.md) | The plan's document: one model for the app, Word and PDF; Word written by hand, the PDF printed by Chromium | 15 Oct 2026 |
| [D49](decisions/D49.md) | The author's sources live in sources/, outside the course, each with a readable version made on this computer | 15 Oct 2026 |
| [D50](decisions/D50.md) | The plan reads as an outline: parts, short names, a duration estimated from the screens, and screens that follow their items | 15 Oct 2026 |
| [D51](decisions/D51.md) | A new course keeps what the author said of it; the agent's draft says what it decided alone and asks one question at a time | 15 Oct 2026 |
| [D52](decisions/D52.md) | The plan is written at any time; its versions are made by hand, one is validated, and what changed is computed | 16 Oct 2026 |
| [D53](decisions/D53.md) | One agent operation catalogue, several transports and explicit workflow coverage | 17 Oct 2026 |
| [D54](decisions/D54.md) | Ship Intel Macs with media tools, without local AI | 17 Oct 2026 |
| [D55](decisions/D55.md) | Exact compatible model releases, background upgrades and one app status panel | 17 Oct 2026 |
| [D56](decisions/D56.md) | Changesets, release PRs and public release records | 17 Oct 2026 |
| [D57](decisions/D57.md) | Local models published by individuals are downloaded from Elabora's own copy on Hugging Face | 19 Oct 2026 |
| [D58](decisions/D58.md) | The learner's player: two configurable bars, resources, a glossary, an AI mention and credits | 19 Oct 2026 |
| [D59](decisions/D59.md) | One package in every approved language, which learners switch in place | 20 Oct 2026 |
| [D60](decisions/D60.md) | Charts and diagrams: blocks that each say one thing, drawn at build time, moved by the player, in step with the voice | 23 Oct 2026 |
| [D61](decisions/D61.md) | Branching dialogues: a block that holds its graph, one pure walk replayed from the choices, the first run scored | 23 Oct 2026 |
| [D62](decisions/D62.md) | Layer timelines and voice lines on every track of a screen | 23 Oct 2026 |
| [D63](decisions/D63.md) | Starter blocks for scroll courses: few blocks with presentations, three primitives, three activities | 24 Oct 2026 |
| [D64](decisions/D64.md) | Schemas have a patch version: additive changes are published as 0.1.1 | 26 Oct 2026 |
| [D65](decisions/D65.md) | Continuity between screens: a block that carries on from one screen to the next | 28 Oct 2026 |
| [D66](decisions/D66.md) | pnpm installs the checkouts, in npm's flat layout | 28 Oct 2026 |
| [D67](decisions/D67.md) | Sounds: interface sounds, sounds of the story, music and ambiences on one engine, CC0 in the core | 28 Oct 2026 |
| [D68](decisions/D68.md) | Module templates: a charter with placeholder screens, in templates/, copied by `init --template` | 28 Oct 2026 |
| [D69](decisions/D69.md) | A new module in another module's charter: the design layer copied, one screen to start | 3 Nov 2026 |
| [D70](decisions/D70.md) | The author approves a translated plan through their agent, who asks first | 5 Nov 2026 |
| [D71](decisions/D71.md) | The package's languages are the author's choice; a translation not approved goes in with a warning | 6 Nov 2026 |
| [D72](decisions/D72.md) | Blocks placed by hand: the flow first, a place where the author drops it, back in the flow below the minimum window | 6 Nov 2026 |
| [D73](decisions/D73.md) | Projects in the cloud: a server per project orders the changes, each copy shows what it confirmed with its own changes on top | 12 Nov 2026 |
| [D74](decisions/D74.md) | Rebase: the value before decides; a person's value wins, an agent's gives way; whole values merge three ways first | 12 Nov 2026 |
| [D75](decisions/D75.md) | A file written by an agent's own tools is computed from the version it most likely read | 12 Nov 2026 |
| [D76](decisions/D76.md) | A command runs on files in the core: files in, its change out | 12 Nov 2026 |
| [D77](decisions/D77.md) | Ids a command makes end with a short random suffix | 12 Nov 2026 |
| [D78](decisions/D78.md) | Authors: a person by a stable id and a name, an agent by the person who launched it | 12 Nov 2026 |
| [D79](decisions/D79.md) | ⌘Z takes back my last step only; an inverse left out stays in force | 12 Nov 2026 |
| [D80](decisions/D80.md) | Validation without code generation: the format's schemas compiled by `pnpm run gen`, inline schemas read by an interpreter | 12 Nov 2026 |
| [D81](decisions/D81.md) | The schemas a course writes: the keywords the interpreter reads, and a clear refusal for the others | 12 Nov 2026 |
| [D82](decisions/D82.md) | Where Ajv stays, and the proof in a Worker | 12 Nov 2026 |
| [D83](decisions/D83.md) | A folder linked to a project in the cloud: the engine's session syncs it; an agent's run goes as one change | 12 Nov 2026 |
| [D84](decisions/D84.md) | The commands by name, with the schema of their arguments, in the core, revised by D110 | 12 Nov 2026 |
| [D85](decisions/D85.md) | A room's refusals are named in the protocol | 12 Nov 2026 |
| [D86](decisions/D86.md) | A project's validation kept change by change, in the core | 12 Nov 2026 |
| [D87](decisions/D87.md) | An undo carries what it left out, through a project's server | 12 Nov 2026 |
| [D88](decisions/D88.md) | A first upload sends its media a few at a time, from a snapshot taken under the lock | 12 Nov 2026 |
| [D89](decisions/D89.md) | A field or an entry of a list changed by its path; a value given whole says what it took away | 12 Nov 2026 |
| [D90](decisions/D90.md) | What a copy is told when others' changes meet its own: who replaced a value written here, who kept one an agent wrote over, why a change was refused | 12 Nov 2026 |
| [D91](decisions/D91.md) | Where a person is, and when a copy ends: the view in the presence, the room's close codes, the folder unlinked | 12 Nov 2026 |
| [D92](decisions/D92.md) | Two warnings: a chart's item brought before its chart appears, a screen in a section of another part of the plan | 12 Nov 2026 |
| [D93](decisions/D93.md) | A role changed while connected: the room says it, the copy takes it | 12 Nov 2026 |
| [D94](decisions/D94.md) | The role in `welcome`: a copy knows it before sending anything | 12 Nov 2026 |

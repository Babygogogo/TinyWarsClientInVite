# TinyWarsClientInVite — Agent Rules

## Workspace Layout (Sibling Repos under `d:\Project\TinyWars\`)
- `TinyWarsClientInVite` (this repo): HTML5 client (Vite 8 + TypeScript 6, ESM).
- `../TinyWarsGameServerCs`: Game server (C# / .NET 10 + Microsoft Orleans 9.1.2).
- `../TinyWarsExternals`: Authoritative sources and generators (`utils/ProtoGenerator`, `utils/ConfigGenerator`, `utils/ErrorCodeGenerator`, `utils/UiSkinGenerator`, `utils/langTextGenerator`).

## Token & Safety Constraints
- **`../TinyWarsExternals/utils/langTextGenerator/`** is allowed for reading and editing, but **never read `src/CommonText.ts` whole** (~35k lines) — use targeted search or line-range reads (e.g. near the end of `A`/`B`/`F` sections), and run `publish.bat` (which runs publish-time validation) to regenerate `src/lang/TextType.ts` and flat per-locale `src/lang/CommonText.{0,1,2}.json` (the old monolithic `src/lang/CommonText.json` has been removed).
- **Do not scan/read** other `../TinyWarsExternals/utils/*` directories beyond `ProtoGenerator`, `ConfigGenerator`, `ErrorCodeGenerator`, `UiSkinGenerator`, and `langTextGenerator` (within `UiSkinGenerator`, restrict reads to `resource/skins/`, `resource/default.res.json`, `publish.bat`, `utils/skinConverter/`, and `utils/defaultResUpdater/`) unless explicitly requested.
- **`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`** (~7,788 lines, edition `2024`) is the single authoritative schema for networking, game config, and storage. **Never read it whole** — search or read only task-relevant sections via `.agents/skills/tinywars-proto-config-pipeline/references/common-proto-map.md`.
- **Never hand-edit generated outputs**: `src/proto/schema/` (wiped on generation), `src/networks/MessageCodes.ts`, `src/utils/ServerErrorCode.ts`, `src/utils/ClientErrorCode.ts`, `src/assets/resource/AllSkins.json`, `src/assets/resource/default.res.json`, `src/lang/TextType.ts`, `src/lang/CommonText.{0,1,2}.json` (and server counterparts). Note: `FullConfig*.bin` now lives only in the server single source of truth (`../TinyWarsGameServerCs/Resource/GameConfiguration/*.bin`, delivered to clients via HTTP `/api/config/{ver}.bin` + IndexedDB `StoreGameConfig`, and read by client tests via `tests/helpers/load-game-config.mjs` / `TW_GAME_CONFIG_DIR`).
- **Git & docs hygiene**: Inspect touched worktrees before editing and preserve unrelated staged/unstaged changes. Never edit root `README.md` or stage/commit unless explicitly requested. Keep temporary scripts, snapshots, and harnesses outside all repos and delete task-created temp files after validation. Update `AGENTS.md` or `.agents/skills/` when architecture or pipelines change.

## Client Conventions
- Application implementation imports use the tri-barrels (`Core ← Board ← Legacy`; export order is significant in all three: eager dependencies precede consumers), enforced by `tests/internal-modules.test.mjs`:
  - Core modules import only from `src/internal.ts` (never `src/internalBoard.ts` or `src/internalLegacy.ts`, including `import type`).
  - Board modules (Egret, stage hosts, base UI, board views/pools) import only from `src/internalBoard.ts` (starts with `export * from "./internal.ts";`; never `src/internalLegacy.ts`).
  - Legacy UI panels, widgets, and shell modules import only from `src/internalLegacy.ts` (starts with `export * from "./internalBoard.ts";`). Never add legacy panels or widgets back into `src/internal.ts` or `src/internalBoard.ts`.
  - Future React modules under `src/react/**/*.{ts,tsx}` are exempt from (and forbidden inside) all three barrels: they use standard ESM, may statically import only `src/react/**`, `src/internal.ts`, `src/proto/**`, or bare npm packages, must contain zero `Egret_*` identifiers, and may use dynamic `import("../internalBoard.ts")` / `import("../internalLegacy.ts")` for lazy bootstrap.
- Never hand-edit `src/assets/resource/AllSkins.json`. To modify a client UI skin, locate the target `.exml` path via `src/gamePanels/Dict.ts` (or `Ui_Utils_UiSkinHelpers.loadSkinByPath` for non-panel pages/renderers), edit the corresponding file under `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/`, and run `../TinyWarsExternals/utils/UiSkinGenerator/publish.bat` to regenerate `src/assets/resource/AllSkins.json`.
- Production builds (`vite.config.ts`) inline `Utils_ServerErrorCode.ServerErrorCode.*`, `Utils_ClientErrorCode.ClientErrorCode.*`, and `Lang_TextType.TextType.*` via `utils/vite/inlineConstantMaps.ts` and stub out those three runtime map objects. Always use static 3-segment member access (no aliasing, destructuring, dynamic subscripts, or bare namespace values); enforced by `tests/constant-map-inlining.test.mjs`.
- Verify changes with `npm run check` (`tsc --noEmit`) and focused tests (`node --experimental-vm-modules --test tests/<file>.test.mjs`).

## On-Demand Skills (`.agents/skills/`)
- `tinywars-proto-config-pipeline`: Protobuf (`CommonProto.proto`), Excel game configs (`ConfigGenerator`), error codes (`ErrorCodeGenerator`), multilingual texts (`langTextGenerator`), UI skins (`UiSkinGenerator` / `.exml` -> `AllSkins.json`), CO skill migrations, and cross-repo verification.
- `tinywars-war-architecture`: Single-player dual-war (`innerWar`/`outerWar`) vs. unified war architecture and war module map.
- `tinywars-local-dev`: Client/server build & test commands, Node VM test loader caveats, and Windows PowerShell generator invocation.

# TinyWarsClientInVite — Agent Rules

## Workspace Layout (Sibling Repos under `d:\Project\TinyWars\`)
- `TinyWarsClientInVite` (this repo): HTML5 client (Vite 8 + TypeScript 6, ESM).
- `../TinyWarsGameServerCs`: Game server (C# / .NET 10 + Microsoft Orleans 9.1.2).
- `../TinyWarsExternals`: Authoritative sources and generators (`utils/ProtoGenerator`, `utils/ConfigGenerator`, `utils/ErrorCodeGenerator`, `utils/UiSkinGenerator`, `utils/langTextGenerator`).

## Token & Safety Constraints
- **`../TinyWarsExternals/utils/langTextGenerator/`** is allowed for reading and editing, but **never read `src/CommonText.ts` whole** (~35k lines) — use targeted search or line-range reads (e.g. near the end of `A`/`B`/`F` sections), and run `publish.bat` to regenerate `src/lang/TextType.ts` and `src/lang/CommonText.json`.
- **Do not scan/read** other `../TinyWarsExternals/utils/*` directories beyond `ProtoGenerator`, `ConfigGenerator`, `ErrorCodeGenerator`, `UiSkinGenerator`, and `langTextGenerator` (within `UiSkinGenerator`, restrict reads to `resource/skins/`, `publish.bat`, and `utils/skinConverter/`) unless explicitly requested.
- **`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`** (~7,788 lines, edition `2024`) is the single authoritative schema for networking, game config, and storage. **Never read it whole** — search or read only task-relevant sections via `.agents/skills/tinywars-proto-config-pipeline/references/common-proto-map.md`.
- **Never hand-edit generated outputs**: `src/proto/schema/` (wiped on generation), `src/networks/MessageCodes.ts`, `src/utils/ServerErrorCode.ts`, `src/utils/ClientErrorCode.ts`, `src/assets/resource/config/*.bin`, `src/assets/resource/AllSkins.json`, `src/lang/TextType.ts`, `src/lang/CommonText.json` (and server counterparts).
- **Git & docs hygiene**: Inspect touched worktrees before editing and preserve unrelated staged/unstaged changes. Never edit root `README.md` or stage/commit unless explicitly requested. Keep temporary scripts, snapshots, and harnesses outside all repos and delete task-created temp files after validation. Update `AGENTS.md` or `.agents/skills/` when architecture or pipelines change.

## Client Conventions
- Application implementation imports must go through `src/internal.ts` (export order is significant: eager dependencies precede consumers).
- Never hand-edit `src/assets/resource/AllSkins.json`. To modify a client UI skin, locate the target `.exml` path via `src/gamePanels/Dict.ts` (or `Ui_Utils_UiSkinHelpers.loadSkinByPath` for non-panel pages/renderers), edit the corresponding file under `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/`, and run `../TinyWarsExternals/utils/UiSkinGenerator/publish.bat` to regenerate `src/assets/resource/AllSkins.json`.
- Verify changes with `npm run check` (`tsc --noEmit`) and focused tests (`node --experimental-vm-modules --test tests/<file>.test.mjs`).

## On-Demand Skills (`.agents/skills/`)
- `tinywars-proto-config-pipeline`: Protobuf (`CommonProto.proto`), Excel game configs (`ConfigGenerator`), error codes (`ErrorCodeGenerator`), multilingual texts (`langTextGenerator`), UI skins (`UiSkinGenerator` / `.exml` -> `AllSkins.json`), CO skill migrations, and cross-repo verification.
- `tinywars-war-architecture`: Single-player dual-war (`innerWar`/`outerWar`) vs. unified war architecture and war module map.
- `tinywars-local-dev`: Client/server build & test commands, Node VM test loader caveats, and Windows PowerShell generator invocation.

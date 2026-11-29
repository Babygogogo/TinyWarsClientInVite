# TinyWarsClientInVite — Agent Rules

## Workspace Layout (Sibling Repos under `d:\Project\TinyWars\`)
- `TinyWarsClientInVite` (this repo): HTML5 client (Vite 8 + TypeScript 6, ESM).
- `../TinyWarsGameServerCs`: Game server (C# / .NET 10 + Microsoft Orleans 9.1.2).
- `../TinyWarsExternals`: Authoritative sources and generators (`utils/ProtoGenerator`, `utils/ConfigGenerator`, `utils/ErrorCodeGenerator`).

## Token & Safety Constraints
- **Never read** `../TinyWarsExternals/utils/langTextGenerator/` (huge manual multilingual source) unless explicitly instructed.
- **Do not scan/read** other `../TinyWarsExternals/utils/*` directories beyond `ProtoGenerator`, `ConfigGenerator`, and `ErrorCodeGenerator` unless explicitly requested.
- **`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`** (~7,788 lines, edition `2024`) is the single authoritative schema for networking, game config, and storage. **Never read it whole** — search or read only task-relevant sections via `.agents/skills/tinywars-proto-config-pipeline/references/common-proto-map.md`.
- **Never hand-edit generated outputs**: `src/proto/schema/` (wiped on generation), `src/networks/MessageCodes.ts`, `src/utils/ServerErrorCode.ts`, `src/utils/ClientErrorCode.ts`, `src/assets/resource/config/*.bin` (and server counterparts).
- **Git & docs hygiene**: Inspect touched worktrees before editing and preserve unrelated staged/unstaged changes. Never edit root `README.md` or stage/commit unless explicitly requested. Keep temporary scripts, snapshots, and harnesses outside all repos and delete task-created temp files after validation. Update `AGENTS.md` or `.agents/skills/` when architecture or pipelines change.

## Client Conventions
- Application implementation imports must go through `src/internal.ts` (export order is significant: eager dependencies precede consumers).
- Verify changes with `npm run check` (`tsc --noEmit`) and focused tests (`node --experimental-vm-modules --test tests/<file>.test.mjs`).

## On-Demand Skills (`.agents/skills/`)
- `tinywars-proto-config-pipeline`: Protobuf (`CommonProto.proto`), Excel game configs (`ConfigGenerator`), error codes (`ErrorCodeGenerator`), CO skill migrations, and cross-repo verification.
- `tinywars-war-architecture`: Single-player dual-war (`innerWar`/`outerWar`) vs. unified war architecture and war module map.
- `tinywars-local-dev`: Client/server build & test commands, Node VM test loader caveats, and Windows PowerShell generator invocation.

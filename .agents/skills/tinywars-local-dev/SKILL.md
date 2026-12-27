---
name: tinywars-local-dev
description: >-
  Use when building, type-checking, running tests, debugging module imports or
  Node VM test loader issues, or executing generator batch scripts across
  TinyWarsClientInVite, TinyWarsGameServerCs, and TinyWarsExternals.
---

# TinyWars Local Development, Build, and Test Guide

## Client (`TinyWarsClientInVite` — Vite 8, TypeScript 6, ESM)
- **Type-check**: `npm run check` (`tsc --noEmit`)
- **Production build**: `npm run build` (`tsc && vite build`)
- **Dev server**: `npm run dev` (`vite --host`)
- **Tests**:
  - Focused test: `node --experimental-vm-modules --test tests/<name>.test.mjs`
  - Full suite: `npm test` | Egret circular-ref check: `npm run testEgretCircleRef`
  - Existing tests include: `co-skill-attack-range.test.mjs`, `co-skill-boarding.test.mjs`, `co-skill-boarding-cost.test.mjs`, `co-skill-fuel-consumption.test.mjs`, `co-skill-luck-range.test.mjs`, `co-skill-self-primary-ammo.test.mjs`, `co-skill-weather-immunity.test.mjs`, `single-player-dual-wars.test.mjs`, `outer-war-executors.test.mjs`, `roguelike-score-and-bonus.test.mjs`, `roguelike-dual-war.test.mjs`, `roguelike-map-validation.test.mjs`, `roguelike-m4-sync.test.mjs`, `roguelike-m5-ui.test.mjs`, `roguelike-m6-regression.test.mjs`.
- **Import convention**: Application implementation imports use the tri-barrels (`Core ← Board ← Legacy`) enforced by `tests/internal-modules.test.mjs` (export order is significant in all three: eager dependencies must precede consumers):
  - Core modules import only from `src/internal.ts` (never `src/internalBoard.ts` or `src/internalLegacy.ts`, including `import type`).
  - Board modules (Egret, stage hosts, base UI, board views/pools) import only from `src/internalBoard.ts` (re-exports `./internal.ts`; never `src/internalLegacy.ts`).
  - Legacy UI panels, widgets, and shell modules import only from `src/internalLegacy.ts` (re-exports `./internalBoard.ts`). Never add legacy panels/widgets back into `src/internal.ts` or `src/internalBoard.ts`.
  - Future React modules under `src/react/**/*.{ts,tsx}` are exempt from all three barrels: static imports are restricted to `src/react/**`, `src/internal.ts`, `src/proto/**`, or bare npm packages, with zero `Egret_*` identifiers (dynamic `import("../internalBoard.ts")` / `import("../internalLegacy.ts")` allowed).
- **Test module loaders**:
  - `loadInternalModules()` in `tests/helpers/load-modules.mjs` loads only `src/internal.ts` (fast Core-only default for unit tests).
  - `loadBoardInternalModules()` in `tests/helpers/load-modules.mjs` loads `src/internalBoard.ts` (Core + Egret + stage hosts + board views/pools).
  - `loadLegacyInternalModules()` in `tests/helpers/load-modules.mjs` (or `loadModules("internalLegacy.ts")` in `tests/module-loader.mjs`) loads `src/internalLegacy.ts` for tests that require legacy panels, widgets, or shell at runtime.
- **Node VM test loader caveat (`tests/module-loader.mjs`)**: Does not evaluate arbitrary Vite asset URL imports (such as `?url&no-inline`). If unrelated app initialization blocks a focused test, follow existing isolated source/schema-loading patterns in `tests/`, report the limitation, and never claim the full suite passed.

## Server (`TinyWarsGameServerCs` — .NET 10, Orleans 9.1.2)
- **Build command**: `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`
- Distinguish pre-existing NuGet warnings from new compilation or validation failures; never silently suppress failures.
- **Projects**: `Twgs.Common` (shared game logic, proto accessors/helpers, `GcData`), `Twgs.Grains.Interfaces`, `Twgs.Grains.Common`, `Twgs.MainServer` (copies `Resource/Certificate` and `Resource/GameConfiguration` on build).
- **Local dev server (with local MySQL)**: From `../TinyWarsGameServerCs/Twgs.MainServer`, run `dotnet run` (or `dotnet run --no-build` after building). Uses `appsettings.Development.json` (`DevelopmentA`: WebSocket on `ws://127.0.0.1:4000`, Orleans ports `11111`/`30001`, local MySQL on `3306` / `TinywarsLegacy`). Agents may start it as a background daemon for live E2E verification and must stop it when finished.
- **MySQL check caveat**: `Get-Service` may fail without SCM privileges on Windows; check TCP port `3306` via `Get-NetTCPConnection -State Listen` (or start `Twgs.MainServer` directly) to verify DB readiness.
- **Client → local server E2E (without editing repo files)**: Start Vite (`npx vite --host 127.0.0.1 --port 5173 --strictPort`), import `/src/internalLegacy.ts` in the browser, set `GameVersions_Constants.ConfigDict.get("Legacy").serverUrl = "ws://127.0.0.1:4000"` in memory, and call `Networks_Manager.init()`. Reuse a single guest `silentToken` (avoiding the 1/hour per-IP registration limit in `Utils.checkCanRegisterByIp`; never write tokens to repo files or docs), and remember `MaxConnectionsPerUser = 5` (multi-connection users only trigger `updateOnLogout` when their last connection closes).

## External Generator Scripts (Windows PowerShell)
- Run each `publish.bat` from its own directory using `& $env:ComSpec /c publish.bat` (working-directory changes do not persist across separate tool calls).
- `ProtoGenerator/publish.bat`, `ConfigGenerator/publish.bat`, and `UiSkinGenerator/publish.bat` (`utils/skinConverter/index.js`) execute `node index.js` directly — rebuild via `tsc` first if `index.ts` changed. `ErrorCodeGenerator/publish.bat` and `langTextGenerator/publish.bat` run `call tsc` automatically.

## Workspace Hygiene
- Inspect `git status` across touched repos before editing; preserve unrelated staged and unstaged changes.
- Keep temporary migration scripts, original snapshots, and validation harnesses outside the repos; delete only task-created temporary files after validation.
- Never update root `README.md` or stage/commit changes unless explicitly requested.

---
name: tinywars-war-architecture
description: >-
  Use when working on TinyWars war runtime architecture, single-player dual-war
  (innerWar/outerWar) vs. unified war modes, war operations/executors, saves,
  scoring, or campaign/single-ranked/single-custom/single-free war logic.
---

# TinyWars War Architecture

## Single-Player Dual-War Architecture (Campaign & Single-Ranked)
- Campaign and single-ranked wars use a viewless, authoritative `innerWar` paired with a visible `outerWar` restricted to the human players' shared team.
- Player requests, AI decisions, automatic operations, and scoring execute against `innerWar`. Team-filtered operation results update `outerWar` through the same executors used by multiplayer wars.
- A shared runner lock serializes player and automatic operations across inner calculation and outer playback. Runner and inner-executor locks are released on failure; results from unloaded war pairs are discarded.
- Saves and score validation retain the full authoritative state, random seed, and operation history. Loading a save regenerates the filtered `outerWar`.

## Unified War Modes
- Single-custom and single-free games continue to use a single unified war.

## Key Code Map
- **Client (`TinyWarsClientInVite/src/`)**:
  - Single-player & modes: `singlePlayerWars/{ProviderForDualWars.ts,ProviderForUnifiedWar.ts,LocalGateway.ts,War.ts}`, `singleRankedWars/`, `campaigns/wars/`, `singleCustomWars/`, `singleFreeWars/`
  - Shared war & combat: `baseWar/`, `multiPlayerWar/`, `warOperations/`, `coSkills/utils/{persistent,instantManual,instantMisc}/`, `units/Unit.ts`
- **Server (`TinyWarsGameServerCs/Twgs.Common/src/`)**:
  - Wars & operations: `BaseWar/`, `SinglePlayerWar/`, `MultiPlayerWar/`, `warOperations/`
  - CO skills & units: `coSkills/utils/{persistent,instantManual,instantMisc}/`, `units/Unit.cs`

## Relevant Tests
- `node --experimental-vm-modules --test tests/single-player-dual-wars.test.mjs`
- `node --experimental-vm-modules --test tests/outer-war-executors.test.mjs`

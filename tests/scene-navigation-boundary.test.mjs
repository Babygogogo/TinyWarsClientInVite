import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const srcDir = path.join(root, 'src')

const DIRECT_SCENE_PANEL_ALLOWLIST = new Set([
  'src/uiBridges/LegacyScenePanelSync.ts',
  'src/gamePanels/Dict.ts',
  'src/uiBridges/LegacyUiShell.ts',
  'src/internalLegacy.ts',
])

const ACTIVE_SCENE_PANEL_FILES = [
  'src/lobby/view/LobbyPanel.ts',
  'src/multiCustomRoom/view/McrMainMenuPanel.ts',
  'src/coopCustomRoom/view/CcrMainMenuPanel.ts',
  'src/multiFreeRoom/view/MfrMainMenuPanel.ts',
  'src/multiMatchRoom/view/MmrMainMenuPanel.ts',
  'src/multiRankRoom/view/MrrMainMenuPanel.ts',
  'src/autoTourneys/rooms/views/AtrMainMenuPanel.ts',
  'src/singlePlayerMode/view/SpmMainMenuPanel.ts',
  'src/watchWar/view/WwMainMenuPanel.ts',
  'src/multiPlayerWar/view/MpwMyWarListPanel.ts',
  'src/multiPlayerWar/view/MpwJoinRoomListPanel.ts',
  'src/multiPlayerWar/view/MpwMyRoomListPanel.ts',
  'src/multiCustomRoom/view/McrRoomInfoPanel.ts',
  'src/coopCustomRoom/view/CcrRoomInfoPanel.ts',
  'src/multiFreeRoom/view/MfrRoomInfoPanel.ts',
  'src/multiMatchRoom/view/MmrRoomInfoPanel.ts',
  'src/multiRankRoom/view/MrrRoomInfoPanel.ts',
  'src/autoTourneys/rooms/views/AtrRoomInfoPanel.ts',
  'src/multiCustomRoom/view/McrCreateMapListPanel.ts',
  'src/coopCustomRoom/view/CcrCreateMapListPanel.ts',
  'src/singleCustomRoom/view/ScrCreateMapListPanel.ts',
  'src/singleRankRoom/view/SrrCreateMapListPanel.ts',
  'src/multiCustomRoom/view/McrCreateSettingsPanel.ts',
  'src/coopCustomRoom/view/CcrCreateSettingsPanel.ts',
  'src/multiFreeRoom/view/MfrCreateSettingsPanel.ts',
  'src/singleCustomRoom/view/ScrCreateSettingsPanel.ts',
  'src/singleRankRoom/view/SrrCreateSettingsPanel.ts',
  'src/multiRankRoom/view/MrrPreviewMapListPanel.ts',
  'src/multiMatchRoom/view/MmrPreviewMapListPanel.ts',
  'src/autoTourneys/rooms/views/AtrPreviewMapListPanel.ts',
  'src/watchWar/view/WwOngoingWarsPanel.ts',
  'src/watchWar/view/WwMakeRequestWarsPanel.ts',
  'src/watchWar/view/WwHandleRequestWarsPanel.ts',
  'src/watchWar/view/WwDeleteWatcherWarsPanel.ts',
  'src/replayWar/view/RwReplayListPanel.ts',
  'src/singlePlayerMode/view/SpmWarListPanel.ts',
  'src/campaigns/views/CampaignCreateCampaignsPanel.ts',
  'src/campaigns/views/CampaignCreateMapsPanel.ts',
  'src/rogueLike/views/RlwCampaignListPanel.ts',
  'src/rogueLike/views/RlwCampPanel.ts',
]

function collectTsFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath)
    }
  }
  return files
}

function toPosixRelative(filePath) {
  return path.relative(root, filePath).split(path.sep).join('/')
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, match => ' '.repeat(match.length))
}

function getActiveScenePanelNames() {
  const dictSource = readFileSync(path.join(srcDir, 'gamePanels', 'Dict.ts'), 'utf8')
  const matches = [...dictSource.matchAll(/(\w+)\s*:\s*\{[^}]*DisplayLayerId\.Scene[^}]*\}/g)]
  const active = matches.map(m => m[1]).sort()
  assert.equal(active.length, 40, `Expected 40 active Scene panels in Dict.ts, got ${active.length}`)
  assert.equal(active.includes('BwWarPanel'), false, 'Deprecated BwWarPanel must not remain in Dict.ts')
  return active
}

function findLineNumber(text, index) {
  let line = 1
  for (let i = 0; i < index; ++i) {
    if (text.charCodeAt(i) === 10) {
      ++line
    }
  }
  return line
}

test('No module outside allowlist directly opens/closes active Scene or LobbyTop/Bottom panels', () => {
  const activeScenePanels = getActiveScenePanelNames()
  const protectedPanels = [...activeScenePanels, 'LobbyTopPanel', 'LobbyBottomPanel']
  const panelAlt = protectedPanels.join('|')
  const directCallRegex = new RegExp(
    `GamePanels_Manager\\.(?:openPanel|closePanel)\\s*\\(\\s*GamePanels_Dict\\.getDict\\(\\)\\.(${panelAlt})\\b`,
    'g',
  )
  const dictAliasRegex = new RegExp(
    `GamePanels_Manager\\.(?:openPanel|closePanel)\\s*\\(\\s*dict\\.(${panelAlt})\\b`,
    'g',
  )

  const violations = []
  for (const filePath of collectTsFiles(srcDir)) {
    const rel = toPosixRelative(filePath)
    if (DIRECT_SCENE_PANEL_ALLOWLIST.has(rel)) {
      continue
    }
    const stripped = stripComments(readFileSync(filePath, 'utf8'))
    for (const regex of [directCallRegex, dictAliasRegex]) {
      regex.lastIndex = 0
      for (const match of stripped.matchAll(regex)) {
        const line = findLineNumber(stripped, match.index ?? 0)
        violations.push(`${rel}:${line} directly manipulates ${match[1]}`)
      }
    }
  }

  assert.deepEqual(violations, [], `Unexpected direct Scene/Lobby chrome panel calls:\n${violations.join('\n')}`)
})

test('No src module retains legacy LobbyShell or unloadAllWarsAndOpenCommonPanels references', () => {
  const forbiddenRegex = /["']LobbyShell["']|\bunloadAllWarsAndOpenCommonPanels\b/g
  const violations = []
  for (const filePath of collectTsFiles(srcDir)) {
    const rel = toPosixRelative(filePath)
    const stripped = stripComments(readFileSync(filePath, 'utf8'))
    for (const match of stripped.matchAll(forbiddenRegex)) {
      const line = findLineNumber(stripped, match.index ?? 0)
      violations.push(`${rel}:${line} references ${match[0]}`)
    }
  }

  assert.deepEqual(violations, [], `Unexpected legacy navigation symbols:\n${violations.join('\n')}`)
})

test('No active Scene panel retains duplicate _enableKeyEscapeToClosePanel registration', () => {
  assert.equal(ACTIVE_SCENE_PANEL_FILES.length, 40)
  const violations = []
  for (const rel of ACTIVE_SCENE_PANEL_FILES) {
    const fullPath = path.join(root, rel)
    const stripped = stripComments(readFileSync(fullPath, 'utf8'))
    for (const match of stripped.matchAll(/\b_enableKeyEscapeToClosePanel\b/g)) {
      const line = findLineNumber(stripped, match.index ?? 0)
      violations.push(`${rel}:${line} retains _enableKeyEscapeToClosePanel`)
    }
  }

  assert.deepEqual(violations, [], `Active Scene panels must rely on NavigationBackController:\n${violations.join('\n')}`)
})

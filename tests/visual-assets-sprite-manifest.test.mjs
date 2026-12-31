import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const assetsDir = path.join(srcDir, 'assets')

function createSpyConsole() {
  const warnings = []
  const errors = []
  return {
    warnings,
    errors,
    console: {
      trace() {},
      debug() {},
      log() {},
      info() {},
      warn(...args) {
        warnings.push(args)
      },
      error(...args) {
        errors.push(args)
      },
      assert() {},
    },
  }
}

async function loadManifestWithSpy() {
  const spy = createSpyConsole()
  const load = await loadInternalModules({
    console: spy.console,
    window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console: spy.console },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  return {
    manifest: internal.VisualAssets_SpriteManifest,
    warnings: spy.warnings,
    errors: spy.errors,
  }
}

function createFsTransport(options = {}) {
  const fetchCounts = new Map()
  const resolveCounts = new Map()
  const transport = {
    resolveAssetUrl(virtualPath) {
      resolveCounts.set(virtualPath, (resolveCounts.get(virtualPath) ?? 0) + 1)
      if (options.resolveAssetUrl) {
        const overridden = options.resolveAssetUrl(virtualPath)
        if (overridden !== undefined) return overridden
      }
      const normalized = virtualPath.replace(/^\/+/, '')
      const fullPath = path.join(assetsDir, normalized)
      return existsSync(fullPath) ? `/virtual/${normalized}` : ''
    },
    async fetchJson(url) {
      fetchCounts.set(url, (fetchCounts.get(url) ?? 0) + 1)
      if (options.onFetchJson) {
        const result = await options.onFetchJson(url, () => readJsonFromVirtualUrl(url))
        if (result !== undefined) return result
      }
      return readJsonFromVirtualUrl(url)
    },
  }
  return { transport, fetchCounts, resolveCounts }
}

function readJsonFromVirtualUrl(url) {
  const prefix = '/virtual/'
  if (!url.startsWith(prefix)) return null
  const fullPath = path.join(assetsDir, url.slice(prefix.length))
  return JSON.parse(readFileSync(fullPath, 'utf8'))
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('VisualAssets_SpriteManifest is exported via internal.ts and degrades gracefully with empty default glob', async () => {
  const { manifest, warnings } = await loadManifestWithSpy()
  assert.ok(manifest)
  assert.equal(manifest.isInitialized(), false)

  const ok = await manifest.ensureInitialized()
  assert.equal(ok, false)
  assert.equal(manifest.isInitialized(), false)
  assert.ok(warnings.length >= 1)

  const resolved = await manifest.resolveSpriteAsync('c04_t03_s01_f01')
  assert.equal(resolved, null)
})

test('default transport fetchJson handles 200 OK, HTTP non-2xx, and network rejection', async () => {
  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'visualAssets', 'SpriteManifest.ts'), 'utf8'),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
      },
    },
  ).outputText

  const warnings = []
  const fetchQueue = []
  const context = vm.createContext({
    fetch: async url => {
      const next = fetchQueue.shift()
      if (!next) throw new Error(`Unexpected fetch for ${url}`)
      return next(url)
    },
  })
  const mod = new vm.SourceTextModule(compiled, {
    context,
    identifier: path.join(srcDir, 'visualAssets', 'SpriteManifest.ts'),
  })
  const urlMap = new Map([
    ['resource/default.res.json', '/assets/default.res.json'],
    ['resource/assets/texture/sheet.json', '/assets/sheet.json'],
    ['resource/assets/texture/sheet.webp', '/assets/sheet.webp'],
  ])
  const internalStub = new vm.SyntheticModule(['Helpers_AssetLoader', 'Logger'], function () {
    this.setExport('Helpers_AssetLoader', {
      getAssetUrl: p => urlMap.get(p) ?? '',
    })
    this.setExport('Logger', {
      warn: (...args) => warnings.push(args),
      error() {},
    })
  }, { context })
  await mod.link(() => internalStub)
  await mod.evaluate()

  // 1. HTTP 404 during init -> false, retryable (fetchJson warns + ensureInitialized warns)
  fetchQueue.push(() => ({ ok: false, status: 404, json: async () => ({}) }))
  assert.equal(await mod.namespace.ensureInitialized(), false)
  assert.equal(warnings.length, 2)

  // 2. Network rejection during init -> false, retryable (fetchJson warns + ensureInitialized warns)
  fetchQueue.push(() => Promise.reject(new Error('offline')))
  assert.equal(await mod.namespace.ensureInitialized(), false)
  assert.equal(warnings.length, 4)

  // 3. 200 OK during init + sheet load
  fetchQueue.push(() => ({
    ok: true,
    status: 200,
    json: async () => ({
      resources: [
        { name: 'sheet_json', type: 'sheet', url: 'assets/texture/sheet.json', subkeys: 'k1' },
      ],
    }),
  }))
  fetchQueue.push(() => ({
    ok: true,
    status: 200,
    json: async () => ({
      file: 'sheet.webp',
      frames: { k1: { x: 1, y: 2, w: 3, h: 4 } },
    }),
  }))
  assert.equal(await mod.namespace.ensureInitialized(), true)
  const desc = await mod.namespace.resolveSpriteAsync('k1')
  assert.deepEqual({ ...desc }, {
    kind: 'sheetFrame',
    key: 'k1',
    sheetName: 'sheet_json',
    sheetUrl: '/assets/sheet.json',
    imageUrl: '/assets/sheet.webp',
    x: 1,
    y: 2,
    w: 3,
    h: 4,
    offX: 0,
    offY: 0,
    sourceW: 3,
    sourceH: 4,
    sheetW: null,
    sheetH: null,
  })
})

test('reads real default.res.json, handles cross-sheet prefixes, all 3 image kinds, and frame normalization', async () => {
  const { manifest } = await loadManifestWithSpy()
  const { transport, fetchCounts } = createFsTransport()
  manifest.setAssetTransport(transport)

  assert.equal(manifest.isInitialized(), false)
  assert.equal(await manifest.ensureInitialized(), true)
  assert.equal(manifest.isInitialized(), true)

  // Cross-sheet same-prefix lookup: c04_t10_s04_f00 in common_json, c04_t10_s00_f00 in common2_json
  assert.equal(manifest.getSheetNameForKey('c04_t10_s04_f00'), 'common_json')
  assert.equal(manifest.getSheetNameForKey('c04_t10_s00_f00'), 'common2_json')

  // Lazy loading: sheet frame is null before its sheet is fetched
  assert.equal(manifest.hasKey('c04_t03_s01_f01'), true)
  assert.equal(manifest.getLoadedSprite('c04_t03_s01_f01'), null)
  assert.equal(fetchCounts.size, 1) // only default.res.json so far

  // Standalone image from default.res.json (bg_001, bg_002) resolves synchronously without sheet fetches
  assert.equal(manifest.hasKey('bg_001'), true)
  assert.equal(manifest.hasKey('bg_002'), true)
  const bg1 = manifest.getLoadedSprite('bg_001')
  assert.deepEqual({ ...bg1 }, {
    kind: 'standaloneImage',
    key: 'bg_001',
    imageUrl: '/virtual/resource/assets/texture/background/bg_001.png',
  })
  assert.equal(Object.isFrozen(bg1), true)
  const bg2 = await manifest.resolveSpriteAsync('bg_002')
  assert.deepEqual({ ...bg2 }, {
    kind: 'standaloneImage',
    key: 'bg_002',
    imageUrl: '/virtual/resource/assets/texture/background/bg_002.png',
  })
  assert.equal(fetchCounts.size, 1)

  // Direct path image not in default.res.json
  const directPath = 'resource/assets/texture/background/dialogueBackground0001.png'
  assert.equal(manifest.hasKey(directPath), true)
  const directDesc = manifest.getLoadedSprite(directPath)
  assert.deepEqual({ ...directDesc }, {
    kind: 'standaloneImage',
    key: directPath,
    imageUrl: `/virtual/${directPath}`,
  })
  assert.equal(Object.isFrozen(directDesc), true)
  assert.equal(await manifest.resolveSpriteAsync(directPath), directDesc)
  assert.equal(fetchCounts.size, 1)

  // Sheet frame with explicit offX/offY/sourceW/sourceH
  const frameWithOff = await manifest.resolveSpriteAsync('c04_t03_s02_f01')
  assert.deepEqual({ ...frameWithOff }, {
    kind: 'sheetFrame',
    key: 'c04_t03_s02_f01',
    sheetName: 'common_json',
    sheetUrl: '/virtual/resource/assets/texture/common/common.json',
    imageUrl: '/virtual/resource/assets/texture/common/common.webp',
    x: 1118,
    y: 49,
    w: 45,
    h: 45,
    offX: 15,
    offY: 15,
    sourceW: 72,
    sourceH: 72,
    sheetW: 1749,
    sheetH: 128,
  })
  assert.equal(Object.isFrozen(frameWithOff), true)

  // Sheet frame omitting offX/offY/sourceW/sourceH -> normalized defaults (already cached from common_json)
  const frameNoOff = manifest.getLoadedSprite('c04_t03_s01_f01')
  assert.deepEqual({ ...frameNoOff }, {
    kind: 'sheetFrame',
    key: 'c04_t03_s01_f01',
    sheetName: 'common_json',
    sheetUrl: '/virtual/resource/assets/texture/common/common.json',
    imageUrl: '/virtual/resource/assets/texture/common/common.webp',
    x: 1021,
    y: 52,
    w: 10,
    h: 10,
    offX: 0,
    offY: 0,
    sourceW: 10,
    sourceH: 10,
    sheetW: 1749,
    sheetH: 128,
  })
  assert.equal(Object.isFrozen(frameNoOff), true)
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common.json'), 1)

  // .png sheet resolution (tileDecoration_res01_ver01_json)
  const pngKey = 'tileDecoration_res01_ver01_theme00_type00_state00_shape00_skin00_frame00'
  assert.equal(manifest.getSheetNameForKey(pngKey), 'tileDecoration_res01_ver01_json')
  const pngFrame = await manifest.resolveSpriteAsync(pngKey)
  assert.ok(pngFrame)
  assert.equal(pngFrame.kind, 'sheetFrame')
  assert.equal(pngFrame.imageUrl, '/virtual/resource/assets/texture/tileDecoration/tileDecoration_res01_ver01.png')
  assert.equal(pngFrame.sheetW, 907)
  assert.equal(pngFrame.sheetH, 1023)
  assert.deepEqual(
    { x: pngFrame.x, y: pngFrame.y, w: pngFrame.w, h: pngFrame.h, offX: pngFrame.offX, offY: pngFrame.offY, sourceW: pngFrame.sourceW, sourceH: pngFrame.sourceH },
    { x: 872, y: 1019, w: 1, h: 1, offX: 0, offY: 0, sourceW: 24, sourceH: 24 },
  )

  manifest.resetForTest()
})

test('deduplicates concurrent init/sheet fetches and preloads unique sheets in parallel without blocking on failures', async () => {
  const { manifest, warnings } = await loadManifestWithSpy()
  const initDeferred = createDeferred()
  const commonDeferred = createDeferred()
  let failCommon2 = true

  const { transport, fetchCounts } = createFsTransport({
    async onFetchJson(url, readReal) {
      if (url.endsWith('default.res.json')) {
        await initDeferred.promise
        return readReal()
      }
      if (url.endsWith('/common.json')) {
        await commonDeferred.promise
        return readReal()
      }
      if (url.endsWith('/common2.json')) {
        if (failCommon2) return null
        return readReal()
      }
      return undefined
    },
  })
  manifest.setAssetTransport(transport)

  // Parallel ensureInitialized shares a single request
  const initPromises = [
    manifest.ensureInitialized(),
    manifest.ensureInitialized(),
    manifest.ensureInitialized(),
  ]
  assert.equal(fetchCounts.get('/virtual/resource/default.res.json'), 1)
  initDeferred.resolve()
  assert.deepEqual(await Promise.all(initPromises), [true, true, true])

  // Parallel resolveSpriteAsync for distinct keys in common_json shares a single sheet request
  const framePromises = [
    manifest.resolveSpriteAsync('c04_t03_s01_f01'),
    manifest.resolveSpriteAsync('c04_t03_s02_f01'),
    manifest.resolveSpriteAsync('c04_t10_s04_f00'),
  ]
  await Promise.resolve()
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common.json'), 1)
  commonDeferred.resolve()
  const [f1, f2, f3] = await Promise.all(framePromises)
  assert.equal(f1?.key, 'c04_t03_s01_f01')
  assert.equal(f2?.key, 'c04_t03_s02_f01')
  assert.equal(f3?.key, 'c04_t10_s04_f00')
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common.json'), 1)

  // Cached lookup performs 0 extra fetches
  assert.equal(await manifest.resolveSpriteAsync('c04_t03_s01_f01'), f1)
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common.json'), 1)

  // preloadSpriteKeys ignores empty/standalone/unknown, deduplicates sheets, and continues past failed sheet
  const warningsBefore = warnings.length
  await manifest.preloadSpriteKeys([
    '',
    'bg_001',
    'no_such_sprite_key',
    'c04_t10_s00_f00', // common2_json (fails this time)
    'c04_t10_s01_f00', // common2_json (deduplicated)
    'coHead0000', // coHead_json (succeeds)
    'coHead0001', // coHead_json (deduplicated)
  ])
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common2.json'), 1)
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/co/coHead.json'), 1)
  assert.equal(manifest.getLoadedSprite('coHead0000')?.kind, 'sheetFrame')
  assert.equal(manifest.getLoadedSprite('c04_t10_s00_f00'), null)
  assert.ok(warnings.length > warningsBefore)

  // Retry succeeds after common2_json recovers
  failCommon2 = false
  const recovered = await manifest.resolveSpriteAsync('c04_t10_s00_f00')
  assert.equal(recovered?.kind, 'sheetFrame')
  assert.equal(fetchCounts.get('/virtual/resource/assets/texture/common/common2.json'), 2)

  manifest.resetForTest()
})

test('handles empty/unknown keys gracefully and retries init and sheet loads after all failure modes', async () => {
  const { manifest, warnings } = await loadManifestWithSpy()

  let initMode = 'null'
  let sheetMode = 'null'
  let hideTextureUrl = false

  const { transport } = createFsTransport({
    resolveAssetUrl(virtualPath) {
      if (hideTextureUrl && virtualPath === 'resource/assets/texture/common/common.webp') {
        return ''
      }
      return undefined
    },
    async onFetchJson(url, readReal) {
      if (url.endsWith('default.res.json')) {
        if (initMode === 'null') return null
        if (initMode === 'throw') throw new Error('init boom')
        if (initMode === 'malformed') return { notResources: true }
        return readReal()
      }
      if (url.endsWith('/common.json')) {
        if (sheetMode === 'null') return null
        if (sheetMode === 'throw') throw new Error('sheet boom')
        if (sheetMode === 'malformed') return { file: '', frames: null }
        return readReal()
      }
      return undefined
    },
  })
  manifest.setAssetTransport(transport)

  // Empty string produces zero warnings
  const w0 = warnings.length
  assert.equal(manifest.hasKey(''), false)
  assert.equal(manifest.getSheetNameForKey(''), null)
  assert.equal(manifest.getLoadedSprite(''), null)
  assert.equal(await manifest.resolveSpriteAsync(''), null)
  assert.equal(warnings.length, w0)

  // Init failure modes are retryable
  for (const mode of ['null', 'throw', 'malformed']) {
    initMode = mode
    const before = warnings.length
    assert.equal(await manifest.ensureInitialized(), false)
    assert.equal(manifest.isInitialized(), false)
    assert.ok(warnings.length > before)
  }
  initMode = 'ok'
  assert.equal(await manifest.ensureInitialized(), true)

  // Unknown key warns and returns null
  const beforeUnknown = warnings.length
  assert.equal(manifest.hasKey('totally_unknown_sprite'), false)
  assert.equal(await manifest.resolveSpriteAsync('totally_unknown_sprite'), null)
  assert.ok(warnings.length > beforeUnknown)

  // Missing direct path image
  const missingDirect = 'resource/assets/texture/background/does_not_exist.png'
  assert.equal(manifest.hasKey(missingDirect), false)
  assert.equal(manifest.getLoadedSprite(missingDirect), null)
  const beforeMissingDirect = warnings.length
  assert.equal(await manifest.resolveSpriteAsync(missingDirect), null)
  assert.ok(warnings.length > beforeMissingDirect)

  // Sheet failure modes are retryable (including missing texture URL)
  for (const mode of ['null', 'throw', 'malformed']) {
    sheetMode = mode
    const before = warnings.length
    assert.equal(await manifest.resolveSpriteAsync('c04_t03_s01_f01'), null)
    assert.ok(warnings.length > before)
  }
  sheetMode = 'ok'
  hideTextureUrl = true
  const beforeMissingTex = warnings.length
  assert.equal(await manifest.resolveSpriteAsync('c04_t03_s01_f01'), null)
  assert.ok(warnings.length > beforeMissingTex)

  hideTextureUrl = false
  const okFrame = await manifest.resolveSpriteAsync('c04_t03_s01_f01')
  assert.equal(okFrame?.kind, 'sheetFrame')

  manifest.resetForTest()
})

test('resetForTest and setAssetTransport isolate state and ignore stale in-flight responses', async () => {
  const { manifest } = await loadManifestWithSpy()

  // Stale ensureInitialized ignored after transport swap
  const staleInitDeferred = createDeferred()
  manifest.setAssetTransport({
    resolveAssetUrl: p => `/stale/${p}`,
    fetchJson: async () => {
      await staleInitDeferred.promise
      return {
        resources: [
          { name: 'stale_sheet', type: 'sheet', url: 'assets/stale.json', subkeys: 'stale_key' },
        ],
      }
    },
  })
  const staleInitPromise = manifest.ensureInitialized()

  const realFs = createFsTransport()
  manifest.setAssetTransport(realFs.transport)
  assert.equal(manifest.isInitialized(), false)

  staleInitDeferred.resolve()
  assert.equal(await staleInitPromise, false)
  assert.equal(manifest.isInitialized(), false)
  assert.equal(manifest.hasKey('stale_key'), false)

  // Stale sheet load ignored after resetForTest
  const staleSheetDeferred = createDeferred()
  const slowSheetFs = createFsTransport({
    async onFetchJson(url, readReal) {
      if (url.endsWith('/common.json')) {
        await staleSheetDeferred.promise
        return readReal()
      }
      return undefined
    },
  })
  manifest.setAssetTransport(slowSheetFs.transport)
  assert.equal(await manifest.ensureInitialized(), true)
  const staleSheetPromise = manifest.resolveSpriteAsync('c04_t03_s01_f01')
  await Promise.resolve()

  manifest.resetForTest()
  staleSheetDeferred.resolve()
  assert.equal(await staleSheetPromise, null)
  assert.equal(manifest.isInitialized(), false)
  assert.equal(manifest.getLoadedSprite('c04_t03_s01_f01'), null)
  assert.equal(await manifest.ensureInitialized(), false)
})

test('resolveBoardSheetName and isStandardBoardSpriteKey cover all 10 standard prefixes, non-standard keys, and uninitialized invariant', async () => {
  const { manifest } = await loadManifestWithSpy()

  assert.equal(manifest.isInitialized(), false)

  const standardCases = [
    ['tileBase_res01_ver00_theme00_type00_state00_shape00_skin00_frame00', 'tileBase_res01_ver00_json'],
    ['tileDecoration_res02_ver01_theme00_type00_state00_shape00_skin00_frame00', 'tileDecoration_res02_ver01_json'],
    ['tileObject_res01_ver01_theme00_type00_state00_shape00_skin00_frame00', 'tileObject_res01_ver01_json'],
    ['tileBuff_res02_ver00_type0001_state00', 'tileObject_res02_ver00_json'],
    ['unit_res01_ver01_type00_state00_act00_skin01_frame00', 'unit_res01_ver01_json'],
    ['unitBuff_res02_ver00_type01_state00', 'unit_res02_ver00_json'],
    ['unitHp_res01_ver01_type00_state00', 'unit_res01_ver01_json'],
    ['unitYellowHp_res02_ver01_type00_state00', 'unit_res02_ver01_json'],
    ['unitPromotion_res01_ver00_type01_state00_skin01', 'unit_res01_ver00_json'],
    ['unitState_res02_ver00_type01_state00_skin01', 'unit_res02_ver00_json'],
  ]
  for (const [key, expectedSheet] of standardCases) {
    assert.equal(manifest.resolveBoardSheetName(key), expectedSheet, `Unexpected sheet for ${key}`)
    assert.equal(manifest.isStandardBoardSpriteKey(key), true, `Expected standard board key: ${key}`)
  }

  const nonStandardKeys = [
    '',
    'v00_c03_t99_s01_f00',
    'v01_c03_t99_s02_f01',
    'c04_t03_s01_f01',
    'coHead0000',
    'bg_001',
    'tileBase_res01_ver01',
    'unknownPrefix_res01_ver01_foo',
  ]
  for (const key of nonStandardKeys) {
    assert.equal(manifest.resolveBoardSheetName(key), null, `Expected null sheet for ${key}`)
    assert.equal(manifest.isStandardBoardSpriteKey(key), false, `Expected non-standard key: ${key}`)
  }

  // Uninitialized invariant: pure rule alone must not make hasKey/getSheetNameForKey claim a hit
  const sampleBoardKey = 'unit_res01_ver01_type00_state00_act00_skin01_frame00'
  assert.equal(manifest.hasKey(sampleBoardKey), false)
  assert.equal(manifest.getSheetNameForKey(sampleBoardKey), null)
})

test('slim manifest falls back to board rules, enforces explicit precedence, isolates unregistered sheets, handles dirty keys, and deduplicates preloadSpriteKeys', async () => {
  const { manifest, warnings } = await loadManifestWithSpy()
  const slimConfig = {
    resources: [
      {
        name: 'unit_res01_ver01_json',
        type: 'sheet',
        url: 'assets/texture/unit/unit_res01_ver01.json',
        subkeys: 'v01_c03_t99_s02_f01',
      },
      {
        name: 'tileObject_res02_ver00_json',
        type: 'sheet',
        url: 'assets/texture/tileObject/tileObject_res02_ver00.json',
      },
      {
        name: 'tileDecoration_res02_ver00_json',
        type: 'sheet',
        url: 'assets/texture/tileDecoration/tileDecoration_res02_ver00.json',
      },
      {
        name: 'common_json',
        type: 'sheet',
        url: 'assets/texture/common/common.json',
        subkeys: 'c04_t03_s01_f01,unit_res01_ver01_explicit_override',
      },
    ],
  }

  const { transport, fetchCounts } = createFsTransport({
    async onFetchJson(url) {
      if (url.endsWith('default.res.json')) {
        return slimConfig
      }
      return undefined
    },
  })
  manifest.setAssetTransport(transport)

  try {
    assert.equal(await manifest.ensureInitialized(), true)

    // Standard board keys for registered sheets resolve via rule without explicit subkeys
    const ruleCases = [
      ['unit_res01_ver01_type00_state00_act00_skin01_frame00', 'unit_res01_ver01_json'],
      ['unitHp_res01_ver01_type00_state00', 'unit_res01_ver01_json'],
      ['tileBuff_res02_ver00_type0001_state00', 'tileObject_res02_ver00_json'],
      ['tileDecoration_res02_ver00_theme00_type00_state00_shape00_skin00_frame00', 'tileDecoration_res02_ver00_json'],
    ]
    for (const [key, expectedSheet] of ruleCases) {
      assert.equal(manifest.hasKey(key), true, `Expected hasKey true for ${key}`)
      assert.equal(manifest.getSheetNameForKey(key), expectedSheet)
      const frame = await manifest.resolveSpriteAsync(key)
      assert.ok(frame, `Expected resolved frame for ${key}`)
      assert.equal(frame.kind, 'sheetFrame')
      assert.equal(frame.sheetName, expectedSheet)
      assert.equal(Object.isFrozen(frame), true)
    }

    // Legacy explicit key resolves through explicit subkeys
    const legacyKey = 'v01_c03_t99_s02_f01'
    assert.equal(manifest.hasKey(legacyKey), true)
    assert.equal(manifest.getSheetNameForKey(legacyKey), 'unit_res01_ver01_json')
    const legacyFrame = await manifest.resolveSpriteAsync(legacyKey)
    assert.ok(legacyFrame)
    assert.equal(legacyFrame.kind, 'sheetFrame')
    assert.equal(legacyFrame.sheetName, 'unit_res01_ver01_json')

    // Explicit subkeys take precedence over dynamic rule
    assert.equal(manifest.hasKey('unit_res01_ver01_explicit_override'), true)
    assert.equal(manifest.getSheetNameForKey('unit_res01_ver01_explicit_override'), 'common_json')

    // Unregistered board sheet key returns false/null and warns
    const unregisteredKey = 'tileBase_res01_ver00_theme00_type00_state00_shape00_skin00_frame00'
    assert.equal(manifest.hasKey(unregisteredKey), false)
    assert.equal(manifest.getSheetNameForKey(unregisteredKey), null)
    const warningsBeforeUnreg = warnings.length
    assert.equal(await manifest.resolveSpriteAsync(unregisteredKey), null)
    assert.ok(warnings.length > warningsBeforeUnreg)

    // Dirty key on a registered sheet reports hit via rule, then warns and returns null after sheet load
    const dirtyKey = 'unit_res01_ver01_nonexistent_frame'
    assert.equal(manifest.hasKey(dirtyKey), true)
    assert.equal(manifest.getSheetNameForKey(dirtyKey), 'unit_res01_ver01_json')
    const warningsBeforeDirty = warnings.length
    assert.equal(await manifest.resolveSpriteAsync(dirtyKey), null)
    assert.ok(warnings.length > warningsBeforeDirty)

    // preloadSpriteKeys deduplicates multiple standard board keys targeting tileObject_res02_ver00_json
    const tileObjKey = 'tileObject_res02_ver00_theme00_type00_state00_shape00_skin00_frame00'
    const tileBuffKey = 'tileBuff_res02_ver00_type0001_state00'
    fetchCounts.delete('/virtual/resource/assets/texture/tileObject/tileObject_res02_ver00.json')
    manifest.resetForTest()
    manifest.setAssetTransport(transport)
    assert.equal(await manifest.ensureInitialized(), true)
    await manifest.preloadSpriteKeys([tileObjKey, tileBuffKey])
    assert.equal(fetchCounts.get('/virtual/resource/assets/texture/tileObject/tileObject_res02_ver00.json'), 1)
    assert.equal(manifest.getLoadedSprite(tileObjKey)?.kind, 'sheetFrame')
    assert.equal(manifest.getLoadedSprite(tileBuffKey)?.kind, 'sheetFrame')
  } finally {
    manifest.resetForTest()
  }
})

function collectJsonFilesRelativeToResource(resourceRoot, currentDir = path.join(resourceRoot, 'assets', 'texture')) {
  const results = []
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectJsonFilesRelativeToResource(resourceRoot, fullPath))
    } else if (entry.name.endsWith('.json')) {
      results.push(path.relative(resourceRoot, fullPath).split(path.sep).join('/'))
    }
  }
  return results.sort()
}

test('real slim default.res.json passes size/uniqueness/drift guards across all 116 sheets and 74,882 frames', async () => {
  const resourceRoot = path.join(assetsDir, 'resource')
  const defaultResPath = path.join(resourceRoot, 'default.res.json')
  const rawText = readFileSync(defaultResPath, 'utf8')
  const bytes = Buffer.byteLength(rawText, 'utf8')
  assert.ok(bytes > 0 && bytes < 100 * 1024, `Expected slim default.res.json < 100 KiB, got ${bytes} bytes`)

  const defaultResConfig = JSON.parse(rawText)
  assert.ok(Array.isArray(defaultResConfig.resources) && defaultResConfig.resources.length > 0)

  const seenNames = new Map()
  for (let i = 0; i < defaultResConfig.resources.length; ++i) {
    const entry = defaultResConfig.resources[i]
    assert.ok(entry && typeof entry.name === 'string' && entry.name.length > 0 && entry.name === entry.name.trim(), `Invalid name at index ${i}`)
    assert.equal(seenNames.has(entry.name), false, `Duplicate resource name "${entry.name}" for "${entry.url}" (already used by "${seenNames.get(entry.name)}")`)
    seenNames.set(entry.name, entry.url)
  }

  assert.equal(seenNames.get('tileObject_res02_ver00_json'), 'assets/texture/tileObject/tileObject_res02_ver00.json')
  assert.equal(seenNames.get('tileDecoration_res02_ver00_json'), 'assets/texture/tileDecoration/tileDecoration_res02_ver00.json')

  const { manifest, warnings } = await loadManifestWithSpy()
  const { transport } = createFsTransport()
  manifest.setAssetTransport(transport)

  try {
    assert.equal(await manifest.ensureInitialized(), true)

    // Zero explicit standard board subkeys anywhere in the slim manifest
    const explicitStandardBoardKeys = []
    for (const entry of defaultResConfig.resources) {
      if (typeof entry.subkeys === 'string') {
        for (const rawKey of entry.subkeys.split(',')) {
          const subkey = rawKey.trim()
          if (subkey.length > 0 && manifest.isStandardBoardSpriteKey(subkey)) {
            explicitStandardBoardKeys.push(`${entry.name}:${subkey}`)
          }
        }
      }
    }
    assert.deepEqual(explicitStandardBoardKeys, [], `Found explicit standard board subkeys:\n${explicitStandardBoardKeys.slice(0, 20).join('\n')}`)

    // Exactly 16 board sheets; only unit_res01_ver00_json (96 v00_*) and unit_res01_ver01_json (96 v01_*) keep non-standard subkeys
    const boardSheetRegex = /^assets\/texture\/(unit|tileBase|tileObject|tileDecoration)\//
    const boardEntries = defaultResConfig.resources.filter(entry => boardSheetRegex.test(entry.url))
    assert.equal(boardEntries.length, 16)
    for (const entry of boardEntries) {
      if (entry.name === 'unit_res01_ver00_json' || entry.name === 'unit_res01_ver01_json') {
        const expectedPrefix = entry.name === 'unit_res01_ver00_json' ? 'v00_' : 'v01_'
        const subkeys = typeof entry.subkeys === 'string'
          ? entry.subkeys.split(',').map(k => k.trim()).filter(Boolean)
          : []
        assert.equal(subkeys.length, 96, `Expected 96 legacy subkeys in ${entry.name}, got ${subkeys.length}`)
        assert.ok(subkeys.every(k => k.startsWith(expectedPrefix)), `Expected all legacy subkeys in ${entry.name} to start with ${expectedPrefix}`)
      } else {
        assert.equal(entry.subkeys, undefined, `Expected board sheet ${entry.name} to omit subkeys`)
      }
    }

    // 1:1 set equality between manifest sheet entries and disk JSON files under assets/texture
    const sheetEntries = defaultResConfig.resources.filter(entry => entry.type === 'sheet')
    assert.ok(sheetEntries.length >= 116, `Expected at least 116 sheets, got ${sheetEntries.length}`)
    const diskJsonUrls = collectJsonFilesRelativeToResource(resourceRoot)
    const manifestSheetUrls = sheetEntries.map(entry => entry.url).sort()
    assert.deepEqual(manifestSheetUrls, diskJsonUrls)

    // Full scan across all 116 sheet JSONs and 74,882 frames
    let totalFrames = 0
    const seenFrameOwner = new Map()
    const dupFrames = []
    const mismatches = []
    for (const entry of sheetEntries) {
      const sheetJson = JSON.parse(readFileSync(path.join(resourceRoot, entry.url), 'utf8'))
      const frameKeys = Object.keys(sheetJson.frames || {})
      totalFrames += frameKeys.length
      for (const frameKey of frameKeys) {
        const previousOwner = seenFrameOwner.get(frameKey)
        if (previousOwner !== undefined) {
          dupFrames.push(`${frameKey} (${previousOwner} vs ${entry.name})`)
        } else {
          seenFrameOwner.set(frameKey, entry.name)
        }
        const exists = manifest.hasKey(frameKey)
        const resolvedSheet = manifest.getSheetNameForKey(frameKey)
        if (!exists || resolvedSheet !== entry.name) {
          mismatches.push(`${frameKey}: expected=${entry.name}, hasKey=${exists}, actual=${resolvedSheet}`)
        }
      }
    }
    assert.ok(totalFrames >= 74882, `Expected at least 74,882 frames, got ${totalFrames}`)
    assert.deepEqual(dupFrames, [], `Duplicate frame keys:\n${dupFrames.slice(0, 20).join('\n')}`)
    assert.deepEqual(mismatches, [], `Manifest resolution mismatches:\n${mismatches.slice(0, 20).join('\n')}`)

    // AllSkins.json cross-version and legacy static references resolve to frozen sheetFrame descriptors
    const allSkinsStaticRefs = [
      ['v01_c03_t99_s02_f01', 'unit_res01_ver01_json'],
      ['v01_c03_t99_s02_f02', 'unit_res01_ver01_json'],
      ['v01_c03_t99_s02_f03', 'unit_res01_ver01_json'],
      ['tileObject_res01_ver00_theme00_type17_state00_shape00_skin00_frame00', 'tileObject_res01_ver00_json'],
      ['unit_res01_ver00_type01_state00_act00_skin01_frame01', 'unit_res01_ver00_json'],
      ['unit_res01_ver01_type06_state00_act00_skin01_frame00', 'unit_res01_ver01_json'],
      ['tileObject_res01_ver01_theme00_type16_state00_shape00_skin01_frame01', 'tileObject_res01_ver01_json'],
    ]
    for (const [key, expectedSheet] of allSkinsStaticRefs) {
      assert.equal(manifest.hasKey(key), true, `Expected AllSkins ref ${key} to exist`)
      assert.equal(manifest.getSheetNameForKey(key), expectedSheet)
      const descriptor = await manifest.resolveSpriteAsync(key)
      assert.ok(descriptor, `Expected descriptor for ${key}`)
      assert.equal(descriptor.kind, 'sheetFrame')
      assert.equal(descriptor.sheetName, expectedSheet)
      assert.equal(Object.isFrozen(descriptor), true)
    }

    // Dirty board key on real manifest reports hit via rule, then warns and returns null after loading sheet
    const dirtyKey = 'unit_res01_ver01_nonexistent_frame'
    assert.equal(manifest.hasKey(dirtyKey), true)
    assert.equal(manifest.getSheetNameForKey(dirtyKey), 'unit_res01_ver01_json')
    const warningsBeforeDirty = warnings.length
    assert.equal(await manifest.resolveSpriteAsync(dirtyKey), null)
    assert.ok(warnings.length > warningsBeforeDirty)
  } finally {
    manifest.resetForTest()
  }
})

test('BOARD_SPRITE_KEY_REGEX stays in sync with upstream defaultResUpdater STANDARD_BOARD_KEY_REGEX', () => {
  const clientSource = readFileSync(path.join(srcDir, 'visualAssets', 'SpriteManifest.ts'), 'utf8')
  const clientMatch = /const\s+BOARD_SPRITE_KEY_REGEX\s*=\s*(\/[^\r\n]+\/[gimsuy]*)\s*;/.exec(clientSource)
  assert.ok(clientMatch, 'Failed to locate BOARD_SPRITE_KEY_REGEX in SpriteManifest.ts')

  const upstreamPath = path.resolve(root, '..', 'TinyWarsExternals', 'utils', 'UiSkinGenerator', 'utils', 'defaultResUpdater', 'index.js')
  if (!existsSync(upstreamPath)) {
    return
  }

  const upstreamSource = readFileSync(upstreamPath, 'utf8')
  const upstreamMatch = /const\s+STANDARD_BOARD_KEY_REGEX\s*=\s*(\/[^\r\n]+\/[gimsuy]*)\s*;/.exec(upstreamSource)
  assert.ok(upstreamMatch, 'Failed to locate STANDARD_BOARD_KEY_REGEX in defaultResUpdater/index.js')
  assert.equal(upstreamMatch[1], clientMatch[1])
})

test('parses valid meta.sheetsize and safely degrades missing or malformed values to null', async () => {
  const { manifest } = await loadManifestWithSpy()
  const cases = [
    { name: 'valid_trimmed_upper', meta: { sheetsize: ' 288 X 385 ' }, expectedW: 288, expectedH: 385 },
    { name: 'missing_meta', meta: undefined, expectedW: null, expectedH: null },
    { name: 'empty_string', meta: { sheetsize: '' }, expectedW: null, expectedH: null },
    { name: 'zero_width', meta: { sheetsize: '0x10' }, expectedW: null, expectedH: null },
    { name: 'zero_height', meta: { sheetsize: '10x0' }, expectedW: null, expectedH: null },
    { name: 'negative_width', meta: { sheetsize: '-5x10' }, expectedW: null, expectedH: null },
    { name: 'alphabetic', meta: { sheetsize: 'abc' }, expectedW: null, expectedH: null },
    { name: 'fractional', meta: { sheetsize: '12.5x20' }, expectedW: null, expectedH: null },
    { name: 'number_type', meta: { sheetsize: 123 }, expectedW: null, expectedH: null },
    { name: 'null_type', meta: { sheetsize: null }, expectedW: null, expectedH: null },
    { name: 'unsafe_int', meta: { sheetsize: '9007199254740993x10' }, expectedW: null, expectedH: null },
  ]

  const resources = cases.map(c => ({
    name: `${c.name}_json`,
    type: 'sheet',
    url: `assets/texture/${c.name}.json`,
    subkeys: `key_${c.name}`,
  }))

  manifest.setAssetTransport({
    resolveAssetUrl: p => `/synthetic/${p}`,
    fetchJson: async url => {
      if (url.endsWith('default.res.json')) {
        return { resources }
      }
      const found = cases.find(c => url.endsWith(`/${c.name}.json`))
      assert.ok(found, `Unexpected URL: ${url}`)
      const payload = {
        file: `${found.name}.webp`,
        frames: { [`key_${found.name}`]: { x: 0, y: 0, w: 16, h: 16 } },
      }
      if (found.meta !== undefined) {
        payload.meta = found.meta
      }
      return payload
    },
  })

  try {
    assert.equal(await manifest.ensureInitialized(), true)
    for (const c of cases) {
      const frame = await manifest.resolveSpriteAsync(`key_${c.name}`)
      assert.ok(frame, `Expected frame for ${c.name}`)
      assert.equal(frame.kind, 'sheetFrame')
      assert.equal(frame.sheetW, c.expectedW, `sheetW mismatch for ${c.name}`)
      assert.equal(frame.sheetH, c.expectedH, `sheetH mismatch for ${c.name}`)
      assert.equal(Object.isFrozen(frame), true)
    }
  } finally {
    manifest.resetForTest()
  }
})

test('getSnapshot and subscribe track init/sheet loads, deduplicate no-ops, preserve listeners on transport swap, and reset cleanly', async () => {
  const { manifest } = await loadManifestWithSpy()

  const initial = manifest.getSnapshot()
  assert.deepEqual({ ...initial }, { isInitialized: false, loadedSheetCount: 0, revision: 0 })
  assert.equal(Object.isFrozen(initial), true)

  const seen = []
  const unsub1 = manifest.subscribe(snap => seen.push(snap))
  let count2 = 0
  const unsub2 = manifest.subscribe(() => {
    ++count2
    unsub2()
  })

  let failSheet2 = true
  manifest.setAssetTransport({
    resolveAssetUrl: p => `/mock/${p}`,
    fetchJson: async url => {
      if (url.endsWith('default.res.json')) {
        return {
          resources: [
            { name: 's1_json', type: 'sheet', url: 'assets/s1.json', subkeys: 's1_k1' },
            { name: 's2_json', type: 'sheet', url: 'assets/s2.json', subkeys: 's2_k1' },
          ],
        }
      }
      if (url.endsWith('/s1.json')) {
        return {
          file: 's1.webp',
          frames: { s1_k1: { x: 0, y: 0, w: 8, h: 8 } },
          meta: { sheetsize: '64x32' },
        }
      }
      if (url.endsWith('/s2.json')) {
        if (failSheet2) return null
        return {
          file: 's2.webp',
          frames: { s2_k1: { x: 0, y: 0, w: 8, h: 8 } },
          meta: { sheetsize: '128x64' },
        }
      }
      return null
    },
  })

  // Swapping transport while still uninitialized/empty emits zero notifications
  assert.equal(seen.length, 0)
  assert.equal(manifest.getSnapshot().revision, 0)

  // ensureInitialized() notifies exactly once; repeat call is a no-op
  assert.equal(await manifest.ensureInitialized(), true)
  assert.equal(await manifest.ensureInitialized(), true)
  assert.equal(seen.length, 1)
  assert.equal(count2, 1)
  assert.deepEqual({ ...seen[0] }, { isInitialized: true, loadedSheetCount: 0, revision: 1 })
  assert.equal(Object.isFrozen(seen[0]), true)

  // Failed sheet load emits zero notifications
  assert.equal(await manifest.resolveSpriteAsync('s2_k1'), null)
  assert.equal(seen.length, 1)

  // Loading s1 increments loadedSheetCount & revision once; repeat load is a no-op
  assert.equal((await manifest.resolveSpriteAsync('s1_k1'))?.sheetW, 64)
  assert.equal((await manifest.resolveSpriteAsync('s1_k1'))?.sheetH, 32)
  assert.equal(seen.length, 2)
  assert.deepEqual({ ...seen[1] }, { isInitialized: true, loadedSheetCount: 1, revision: 2 })

  // Idempotent unsubscribe on unsub2
  unsub2()
  failSheet2 = false
  assert.equal((await manifest.resolveSpriteAsync('s2_k1'))?.sheetW, 128)
  assert.equal(seen.length, 3)
  assert.equal(count2, 1)
  assert.deepEqual({ ...seen[2] }, { isInitialized: true, loadedSheetCount: 2, revision: 3 })

  // setAssetTransport after loading preserves listeners and notifies reset to empty state once
  manifest.setAssetTransport({
    resolveAssetUrl: p => `/mock2/${p}`,
    fetchJson: async () => null,
  })
  assert.equal(seen.length, 4)
  assert.deepEqual({ ...seen[3] }, { isInitialized: false, loadedSheetCount: 0, revision: 4 })

  // Second transport swap while already empty emits zero redundant notifications
  manifest.setAssetTransport(null)
  assert.equal(seen.length, 4)

  // resetForTest resets snapshot to revision 0 and clears listeners; stale unsub1 is harmless
  manifest.resetForTest()
  assert.deepEqual({ ...manifest.getSnapshot() }, { isInitialized: false, loadedSheetCount: 0, revision: 0 })

  const freshSeen = []
  const unsubFresh = manifest.subscribe(snap => freshSeen.push(snap))
  unsub1()
  unsub1()
  manifest.setAssetTransport({
    resolveAssetUrl: p => `/mock3/${p}`,
    fetchJson: async () => ({ resources: [] }),
  })
  assert.equal(await manifest.ensureInitialized(), true)
  assert.equal(seen.length, 4)
  assert.equal(freshSeen.length, 1)
  assert.deepEqual({ ...freshSeen[0] }, { isInitialized: true, loadedSheetCount: 0, revision: 1 })
  unsubFresh()
  manifest.resetForTest()
})

test('all 116 real sprite sheets parse meta.sheetsize into positive integer sheetW/sheetH matching disk JSON', async () => {
  const resourceRoot = path.join(assetsDir, 'resource')
  const defaultResConfig = JSON.parse(readFileSync(path.join(resourceRoot, 'default.res.json'), 'utf8'))
  const sheetEntries = defaultResConfig.resources.filter(entry => entry.type === 'sheet')
  assert.equal(sheetEntries.length, 116)

  const expectedSizes = new Map()
  const firstFrameKeyBySheet = new Map()
  const sizeRegex = /^\s*([1-9]\d*)\s*x\s*([1-9]\d*)\s*$/i
  for (const entry of sheetEntries) {
    const sheetJson = JSON.parse(readFileSync(path.join(resourceRoot, entry.url), 'utf8'))
    const match = sizeRegex.exec(sheetJson.meta?.sheetsize)
    assert.ok(match, `Missing or invalid meta.sheetsize in ${entry.url}`)
    expectedSizes.set(entry.name, { sheetW: Number(match[1]), sheetH: Number(match[2]) })
    const firstFrameKey = Object.keys(sheetJson.frames)[0]
    assert.ok(firstFrameKey, `Expected at least one frame in ${entry.url}`)
    firstFrameKeyBySheet.set(entry.name, firstFrameKey)
  }

  const { manifest } = await loadManifestWithSpy()
  const { transport } = createFsTransport()
  manifest.setAssetTransport(transport)

  try {
    assert.equal(await manifest.ensureInitialized(), true)
    await manifest.preloadSheets(sheetEntries.map(entry => entry.name))
    assert.deepEqual({ ...manifest.getSnapshot() }, {
      isInitialized: true,
      loadedSheetCount: 116,
      revision: 117,
    })

    for (const entry of sheetEntries) {
      const frame = manifest.getLoadedSprite(firstFrameKeyBySheet.get(entry.name))
      const expected = expectedSizes.get(entry.name)
      assert.ok(frame && frame.kind === 'sheetFrame', `Expected loaded frame for ${entry.name}`)
      assert.equal(frame.sheetW, expected.sheetW, `sheetW mismatch for ${entry.name}`)
      assert.equal(frame.sheetH, expected.sheetH, `sheetH mismatch for ${entry.name}`)
      assert.equal(Number.isSafeInteger(frame.sheetW) && frame.sheetW > 0, true)
      assert.equal(Number.isSafeInteger(frame.sheetH) && frame.sheetH > 0, true)
    }
  } finally {
    manifest.resetForTest()
  }
})

test('computeSpriteFrameCssLayout computes exact trimmed-frame CSS geometry, fit modes, null sheetsize fallback, and negative-zero normalization', async () => {
  const { manifest } = await loadManifestWithSpy()
  const trimmed = {
    kind: 'sheetFrame',
    key: 'c04_t03_s02_f01',
    sheetName: 'common_json',
    sheetUrl: '/assets/common.json',
    imageUrl: '/assets/common.webp',
    x: 1118,
    y: 49,
    w: 45,
    h: 45,
    offX: 15,
    offY: 15,
    sourceW: 72,
    sourceH: 72,
    sheetW: 1749,
    sheetH: 128,
  }

  // Default scale = 1
  const l1 = manifest.computeSpriteFrameCssLayout(trimmed)
  assert.equal(Object.isFrozen(l1), true)
  assert.deepEqual({ ...l1 }, {
    outerWidth: 72,
    outerHeight: 72,
    innerLeft: 15,
    innerTop: 15,
    innerWidth: 45,
    innerHeight: 45,
    backgroundImage: 'url("/assets/common.webp")',
    backgroundPositionX: -1118,
    backgroundPositionY: -49,
    backgroundSizeWidth: 1749,
    backgroundSizeHeight: 128,
    scaleX: 1,
    scaleY: 1,
    imageRendering: 'auto',
  })

  // Explicit scale = 2 + pixelated
  const l2 = manifest.computeSpriteFrameCssLayout(trimmed, { scale: 2, pixelated: true })
  assert.equal(l2.outerWidth, 144)
  assert.equal(l2.outerHeight, 144)
  assert.equal(l2.innerLeft, 30)
  assert.equal(l2.innerTop, 30)
  assert.equal(l2.innerWidth, 90)
  assert.equal(l2.innerHeight, 90)
  assert.equal(l2.backgroundPositionX, -2236)
  assert.equal(l2.backgroundPositionY, -98)
  assert.equal(l2.backgroundSizeWidth, 3498)
  assert.equal(l2.backgroundSizeHeight, 256)
  assert.equal(l2.imageRendering, 'pixelated')

  // Non-square frame for contain / cover / stretch + single-axis scaling
  const rect = { ...trimmed, x: 0, y: 0, w: 40, h: 20, offX: 0, offY: 0, sourceW: 80, sourceH: 40, sheetW: 200, sheetH: 100 }
  const contain = manifest.computeSpriteFrameCssLayout(rect, { targetWidth: 160, targetHeight: 160 })
  assert.equal(contain.scaleX, 2)
  assert.equal(contain.scaleY, 2)
  assert.equal(contain.outerWidth, 160)
  assert.equal(contain.outerHeight, 80)
  assert.equal(Object.is(contain.backgroundPositionX, 0), true)
  assert.equal(Object.is(contain.backgroundPositionY, 0), true)

  const cover = manifest.computeSpriteFrameCssLayout(rect, { targetWidth: 160, targetHeight: 160, fit: 'cover' })
  assert.equal(cover.scaleX, 4)
  assert.equal(cover.scaleY, 4)
  assert.equal(cover.outerWidth, 320)
  assert.equal(cover.outerHeight, 160)

  const stretch = manifest.computeSpriteFrameCssLayout(rect, { targetWidth: 160, targetHeight: 160, fit: 'stretch' })
  assert.equal(stretch.scaleX, 2)
  assert.equal(stretch.scaleY, 4)
  assert.equal(stretch.outerWidth, 160)
  assert.equal(stretch.outerHeight, 160)

  const widthOnly = manifest.computeSpriteFrameCssLayout(rect, { targetWidth: 40 })
  assert.equal(widthOnly.scaleX, 0.5)
  assert.equal(widthOnly.scaleY, 0.5)
  assert.equal(widthOnly.outerHeight, 20)

  const heightOnly = manifest.computeSpriteFrameCssLayout(rect, { targetHeight: 20 })
  assert.equal(heightOnly.scaleX, 0.5)
  assert.equal(heightOnly.scaleY, 0.5)
  assert.equal(heightOnly.outerWidth, 40)

  // Missing sheetW / sheetH -> null
  const noSheet = manifest.computeSpriteFrameCssLayout({ ...rect, sheetW: null, sheetH: null })
  assert.equal(noSheet.backgroundSizeWidth, null)
  assert.equal(noSheet.backgroundSizeHeight, null)

  // Invalid / degenerate inputs never throw or emit NaN / Infinity / -0
  const degenerate = manifest.computeSpriteFrameCssLayout(
    {
      ...rect,
      x: 0,
      y: NaN,
      w: -5,
      h: Infinity,
      offX: NaN,
      offY: -Infinity,
      sourceW: 0,
      sourceH: -1,
      sheetW: 0,
      sheetH: NaN,
    },
    { scale: -2, targetWidth: NaN, targetHeight: 0 },
  )
  assert.equal(Object.is(degenerate.backgroundPositionX, 0), true)
  assert.equal(Object.is(degenerate.backgroundPositionY, 0), true)
  assert.equal(degenerate.outerWidth, 0)
  assert.equal(degenerate.outerHeight, 0)
  assert.equal(degenerate.scaleX, 1)
  assert.equal(degenerate.scaleY, 1)
  assert.equal(degenerate.backgroundSizeWidth, null)
  assert.equal(degenerate.backgroundSizeHeight, null)
})

test('computeSpriteFrameCssLayout works under SyntheticModule([Helpers_AssetLoader, Logger]), with real trimmed frames, and on degenerate/zero-source edges', async () => {
  // 1. Zero extra module dependencies via SyntheticModule(['Helpers_AssetLoader', 'Logger'])
  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'visualAssets', 'SpriteManifest.ts'), 'utf8'),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
      },
    },
  ).outputText
  const context = vm.createContext({ fetch: async () => { throw new Error('unused') } })
  const mod = new vm.SourceTextModule(compiled, {
    context,
    identifier: path.join(srcDir, 'visualAssets', 'SpriteManifest.ts'),
  })
  const internalStub = new vm.SyntheticModule(['Helpers_AssetLoader', 'Logger'], function () {
    this.setExport('Helpers_AssetLoader', { getAssetUrl: () => '' })
    this.setExport('Logger', { warn() {}, error() {} })
  }, { context })
  await mod.link(() => internalStub)
  await mod.evaluate()

  const synthLayout = mod.namespace.computeSpriteFrameCssLayout({
    kind: 'sheetFrame',
    key: 'synth',
    sheetName: 'synth_json',
    sheetUrl: '/assets/synth.json',
    imageUrl: '/assets/synth.webp',
    x: 10,
    y: 20,
    w: 30,
    h: 40,
    offX: 5,
    offY: 6,
    sourceW: 50,
    sourceH: 60,
    sheetW: 256,
    sheetH: 128,
  }, { scale: 2 })
  assert.equal(Object.isFrozen(synthLayout), true)
  assert.equal(synthLayout.outerWidth, 100)
  assert.equal(synthLayout.outerHeight, 120)
  assert.equal(synthLayout.innerLeft, 10)
  assert.equal(synthLayout.innerTop, 12)
  assert.equal(synthLayout.backgroundPositionX, -20)
  assert.equal(synthLayout.backgroundPositionY, -40)
  assert.equal(synthLayout.backgroundSizeWidth, 512)
  assert.equal(synthLayout.backgroundSizeHeight, 256)

  // 2. sourceW/sourceH fallback to w/h, degenerate 0x0 targets across fit modes, and -0 normalization
  const fallbackSource = mod.namespace.computeSpriteFrameCssLayout({
    kind: 'sheetFrame',
    key: 'fb',
    sheetName: 's',
    sheetUrl: '/s.json',
    imageUrl: '/s.webp',
    x: -0,
    y: -0,
    w: 30,
    h: 15,
    offX: -0,
    offY: -0,
    sourceW: 0,
    sourceH: 0,
    sheetW: 100,
    sheetH: 50,
  })
  assert.equal(fallbackSource.outerWidth, 30)
  assert.equal(fallbackSource.outerHeight, 15)
  assert.equal(Object.is(fallbackSource.backgroundPositionX, 0), true)
  assert.equal(Object.is(fallbackSource.backgroundPositionY, 0), true)
  assert.equal(Object.is(fallbackSource.innerLeft, 0), true)
  assert.equal(Object.is(fallbackSource.innerTop, 0), true)

  for (const fit of ['contain', 'cover', 'stretch']) {
    const zeroFit = mod.namespace.computeSpriteFrameCssLayout({
      kind: 'sheetFrame',
      key: 'z',
      sheetName: 's',
      sheetUrl: '/s.json',
      imageUrl: '/s.webp',
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      offX: 0,
      offY: 0,
      sourceW: 0,
      sourceH: 0,
      sheetW: 64,
      sheetH: 64,
    }, { targetWidth: 64, targetHeight: 64, fit })
    assert.equal(zeroFit.scaleX, 1, `fit=${fit}`)
    assert.equal(zeroFit.scaleY, 1, `fit=${fit}`)
    assert.equal(zeroFit.outerWidth, 0, `fit=${fit}`)
    assert.equal(zeroFit.outerHeight, 0, `fit=${fit}`)
    assert.equal(Number.isFinite(zeroFit.backgroundPositionX), true, `fit=${fit}`)
    assert.equal(Number.isFinite(zeroFit.backgroundPositionY), true, `fit=${fit}`)
  }

  // 3. Real parsed trimmed sprite frame from src/assets/resource/default.res.json
  const { manifest } = await loadManifestWithSpy()
  const { transport } = createFsTransport()
  manifest.setAssetTransport(transport)
  try {
    assert.equal(await manifest.ensureInitialized(), true)
    const defaultRes = JSON.parse(readFileSync(path.join(assetsDir, 'resource', 'default.res.json'), 'utf8'))
    const sheetResources = defaultRes.resources.filter(r => r.type === 'sheet' && r.subkeys)
    let trimmedFrame = null
    for (const res of sheetResources) {
      const firstKey = String(res.subkeys).split(',').map(k => k.trim()).find(Boolean)
      if (!firstKey) continue
      const candidate = await manifest.resolveSpriteAsync(firstKey)
      if (candidate && candidate.kind === 'sheetFrame' && (candidate.offX > 0 || candidate.offY > 0 || candidate.w < candidate.sourceW || candidate.h < candidate.sourceH)) {
        trimmedFrame = candidate
        break
      }
      if (!trimmedFrame && candidate && candidate.kind === 'sheetFrame') {
        const allKeys = String(res.subkeys).split(',').map(k => k.trim()).filter(Boolean)
        for (const k of allKeys.slice(1, 50)) {
          const inner = await manifest.resolveSpriteAsync(k)
          if (inner && inner.kind === 'sheetFrame' && (inner.offX > 0 || inner.offY > 0 || inner.w < inner.sourceW || inner.h < inner.sourceH)) {
            trimmedFrame = inner
            break
          }
        }
        if (trimmedFrame) break
      }
    }
    assert.ok(trimmedFrame, 'Expected at least one real trimmed sprite frame in default.res.json sheets')
    const realLayout = manifest.computeSpriteFrameCssLayout(trimmedFrame, {
      targetWidth: 48,
      targetHeight: 48,
      fit: 'contain',
      pixelated: true,
    })
    assert.equal(Object.isFrozen(realLayout), true)
    assert.ok(realLayout.innerLeft + realLayout.innerWidth <= realLayout.outerWidth + 1e-9)
    assert.ok(realLayout.innerTop + realLayout.innerHeight <= realLayout.outerHeight + 1e-9)
    assert.equal(realLayout.backgroundSizeWidth, trimmedFrame.sheetW * realLayout.scaleX)
    assert.equal(realLayout.backgroundSizeHeight, trimmedFrame.sheetH * realLayout.scaleY)
    assert.equal(realLayout.imageRendering, 'pixelated')
    for (const [k, v] of Object.entries(realLayout)) {
      if (typeof v === 'number') {
        assert.equal(Number.isNaN(v), false, `${k} must not be NaN`)
        assert.equal(Object.is(v, -0), false, `${k} must not be -0`)
      }
    }
  } finally {
    manifest.resetForTest()
  }
})

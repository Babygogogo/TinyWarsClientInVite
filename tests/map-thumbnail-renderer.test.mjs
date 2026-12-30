import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const assetsDir = path.join(srcDir, 'assets')

function toPlain(value) {
  if (Array.isArray(value)) {
    return Array.from(value, toPlain)
  }
  if (value != null && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = toPlain(v)
    }
    return out
  }
  return value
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

function createFsTransport() {
  const transport = {
    resolveAssetUrl(virtualPath) {
      const normalized = virtualPath.replace(/^\/+/, '')
      const fullPath = path.join(assetsDir, normalized)
      return existsSync(fullPath) ? `/virtual/${normalized}` : ''
    },
    async fetchJson(url) {
      const prefix = '/virtual/'
      if (!url.startsWith(prefix)) return null
      const fullPath = path.join(assetsDir, url.slice(prefix.length))
      return JSON.parse(readFileSync(fullPath, 'utf8'))
    },
  }
  return transport
}

function createFakeBackend(options = {}) {
  const createdCanvases = []
  const loadedUrls = []
  const createdUrls = []
  const revokedUrls = []
  let urlSeq = 0

  const backend = {
    createCanvas(width, height) {
      const ops = []
      const state = {
        transformStack: [],
        tx: 0,
        ty: 0,
        sx: 1,
        sy: 1,
        alpha: 1,
      }
      const ctx = {
        fillStyle: '',
        strokeStyle: '',
        globalAlpha: 1,
        lineWidth: 1,
        imageSmoothingEnabled: true,
        save() {
          state.transformStack.push({
            tx: state.tx,
            ty: state.ty,
            sx: state.sx,
            sy: state.sy,
            alpha: this.globalAlpha,
          })
          ops.push({ op: 'save' })
        },
        restore() {
          const prev = state.transformStack.pop()
          if (prev) {
            state.tx = prev.tx
            state.ty = prev.ty
            state.sx = prev.sx
            state.sy = prev.sy
            this.globalAlpha = prev.alpha
          }
          ops.push({ op: 'restore' })
        },
        translate(x, y) {
          state.tx += x * state.sx
          state.ty += y * state.sy
          ops.push({ op: 'translate', x, y })
        },
        scale(x, y) {
          state.sx *= x
          state.sy *= y
          ops.push({ op: 'scale', x, y })
        },
        fillRect(x, y, w, h) {
          ops.push({ op: 'fillRect', x, y, w, h, fillStyle: this.fillStyle })
        },
        beginPath() {
          ops.push({ op: 'beginPath' })
        },
        moveTo(x, y) {
          ops.push({ op: 'moveTo', x, y })
        },
        lineTo(x, y) {
          ops.push({ op: 'lineTo', x, y })
        },
        stroke() {
          ops.push({ op: 'stroke', strokeStyle: this.strokeStyle, globalAlpha: this.globalAlpha, lineWidth: this.lineWidth })
        },
        drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh) {
          ops.push({
            op: 'drawImage',
            imageUrl: image.url,
            sx,
            sy,
            sw,
            sh,
            dx,
            dy,
            dw,
            dh,
            tx: state.tx,
            ty: state.ty,
            scaleX: state.sx,
            scaleY: state.sy,
            alpha: this.globalAlpha,
          })
        },
      }

      const canvas = {
        width,
        height,
        ops,
        ctx,
        getContext(type) {
          return type === '2d' ? ctx : null
        },
        async convertToBlob(opts) {
          if (options.beforeConvertToBlob) {
            await options.beforeConvertToBlob(width, height, ops)
          }
          return { type: opts?.type ?? 'image/png', width, height }
        },
      }
      createdCanvases.push(canvas)
      return canvas
    },
    async loadImage(url) {
      loadedUrls.push(url)
      if (options.loadImage) {
        return options.loadImage(url)
      }
      return { url, width: 512, height: 512 }
    },
    createUrl(blob) {
      const url = `blob:mock-${++urlSeq}-${blob.width}x${blob.height}`
      createdUrls.push(url)
      return url
    },
    revokeUrl(url) {
      revokedUrls.push(url)
    },
  }

  return {
    backend,
    createdCanvases,
    loadedUrls,
    createdUrls,
    revokedUrls,
  }
}

function makeFakeTile({
  x = 0,
  y = 0,
  baseType = 1,
  baseShapeId = 0,
  decorationType = -1,
  decorationShapeId = -1,
  objectType = -1,
  objectShapeId = -1,
  playerIndex = 0,
} = {}) {
  return {
    getGridIndex: () => ({ getX: () => x, getY: () => y }),
    getBaseType: () => baseType,
    getBaseShapeId: () => baseShapeId,
    getDecorationType: () => decorationType,
    getDecorationShapeId: () => decorationShapeId,
    getObjectType: () => objectType,
    getObjectShapeId: () => objectShapeId,
    getPlayerIndex: () => playerIndex,
  }
}

function makeFakeUnit({
  unitId = 1,
  unitType = 0,
  x = 0,
  y = 0,
  playerIndex = 1,
  loaderUnitId = null,
  currentHp = 100,
  actionState = 0,
  isCoOnboard = false,
  isDiving = false,
  promotion = 0,
} = {}) {
  return {
    getUnitId: () => unitId,
    getUnitType: () => unitType,
    getGridIndex: () => ({ getX: () => x, getY: () => y }),
    getPlayerIndex: () => playerIndex,
    getLoaderUnitId: () => loaderUnitId,
    getCurrentHp: () => currentHp,
    getActionState: () => actionState,
    getCurrentFuel: () => 99,
    getPrimaryWeaponCurrentAmmo: () => 9,
    getFlareCurrentAmmo: () => null,
    getCurrentProduceMaterial: () => null,
    getCurrentBuildMaterial: () => null,
    getCurrentPromotion: () => promotion,
    getIsCoOnboard: () => isCoOnboard,
    getIsDiving: () => isDiving,
    getBuffArray: () => [],
  }
}

function makeFakePlayer(playerIndex, skinId, coUsingSkillType = 0) {
  return {
    getPlayerIndex: () => playerIndex,
    getUnitAndTileSkinId: () => skinId,
    getCoUsingSkillType: () => coUsingSkillType,
  }
}

function makeFakeGameConfig(unitsConstants) {
  const layerByUnitType = new Map([
    [0, unitsConstants.DisplayLayerId.Ground], // Infantry
    [10, unitsConstants.DisplayLayerId.Ground], // APC
    [18, unitsConstants.DisplayLayerId.Air], // Air unit (valid AnimationCfgDict key 0..25)
    [24, unitsConstants.DisplayLayerId.Sea], // Sea unit (valid AnimationCfgDict key 0..25)
  ])
  return {
    getUnitTemplateCfg(unitTypeId) {
      const layer = layerByUnitType.get(unitTypeId)
      if (layer == null) return null
      return {
        getLayer: () => layer,
        getMaxFuel: () => 99,
        getPrimaryWeaponMaxAmmo: () => 9,
        getFlareMaxAmmo: () => 0,
        getMaxProduceMaterial: () => 0,
        getMaxBuildMaterial: () => 0,
      }
    },
  }
}

function makeFakeMapRawData({
  normalMapId = 0,
  modifiedTime = 0,
  width = 3,
  height = 2,
  tiles = [],
  units = [],
  campaignMapData = null,
  rogueLikeMapData = null,
} = {}) {
  return {
    getNormalMapId: () => normalMapId,
    getModifiedTime: () => modifiedTime,
    getMapWidth: () => width,
    getMapHeight: () => height,
    getTileDataArray: () => tiles,
    getUnitDataArray: () => units,
    getCampaignMapData: () => campaignMapData,
    getRogueLikeMapData: () => rogueLikeMapData,
  }
}

function makeFakeWarData({
  warId = null,
  modifiedTime = 0,
  configVersion = '1',
  width = 2,
  height = 2,
  tiles = [],
  units = [],
  players = [],
  settingsForSfw = null,
  settingsForMfw = null,
  settingsForCaw = null,
  settingsForRlw = null,
  normalMapId = null,
} = {}) {
  return {
    getWarId: () => warId,
    getModifiedTime: () => modifiedTime,
    getSettingsForCommon: () => ({
      getConfigVersion: () => configVersion,
      getInstanceWarRule: () => ({}),
    }),
    getSettingsForSfw: () => settingsForSfw,
    getSettingsForMfw: () => settingsForMfw,
    getSettingsForCaw: () => settingsForCaw,
    getSettingsForRlw: () => settingsForRlw,
    getSettingsForMcw: () => (normalMapId != null ? { getMapId: () => normalMapId } : null),
    getSettingsForScw: () => null,
    getSettingsForMrw: () => null,
    getSettingsForMmw: () => null,
    getSettingsForCcw: () => null,
    getSettingsForAtw: () => null,
    getSettingsForSrw: () => null,
    getField: () => ({
      getTileMap: () => ({
        getMapWidth: () => width,
        getMapHeight: () => height,
        getTiles: () => tiles,
      }),
      getUnitMap: () => ({
        getUnits: () => units,
      }),
    }),
    getPlayerManager: () => ({
      getPlayers: () => players,
    }),
  }
}

async function loadRendererEnv() {
  const win = { URL, Number, CLIENT_VERSION: 'DEVELOP', console }
  const load = await loadInternalModules({ window: win })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const manifest = internal.VisualAssets_SpriteManifest
  const renderer = internal.VisualAssets_MapThumbnailRenderer
  manifest.setAssetTransport(createFsTransport())
  renderer.resetForTest()
  return {
    internal,
    manifest,
    renderer,
    graphicsConstants: internal.Graphics_Constants,
    geometriesConstants: internal.Geometries_Constants,
    unitsConstants: internal.Units_Constants,
    gameConfigsProvider: internal.GameConfigs_Provider,
    campaignsProvider: internal.Campaigns_Mains_Provider,
    rogueLikeProvider: internal.RogueLike_Mains_Provider,
    normalMapModel: internal.NormalMap_Model_NormalMapModel,
    serialWarHelpers: internal.Helpers_ProtoSchema_WarSerialization_SerialWar,
  }
}

test('MapThumbnailRenderer renders MapRawData with overflowTop, layer ordering, loaded-unit exclusion, flips, grid borders, and scaling', async () => {
  const env = await loadRendererEnv()
  const { renderer, graphicsConstants, geometriesConstants, unitsConstants, manifest } = env
  const fb = createFakeBackend()
  renderer.setBackendForTest(fb.backend)

  try {
    const gameConfig = makeFakeGameConfig(unitsConstants)
    const resolutionId = graphicsConstants.TextureResolutionId.Dor // 24x24
    const version = graphicsConstants.TextureVersionId.V0

    // Row-0 tall object at (0,0) and (1,0), plus (0,1)
    const tiles = [
      makeFakeTile({ x: 1, y: 0, baseType: 1, objectType: 2, objectShapeId: 0, playerIndex: 0 }),
      makeFakeTile({ x: 0, y: 1, baseType: 1, objectType: 2, objectShapeId: 0, playerIndex: 0 }),
      makeFakeTile({ x: 0, y: 0, baseType: 1, objectType: 2, objectShapeId: 0, playerIndex: 0 }),
    ]

    // Air, Ground, Sea units in scrambled order + loaded unit inside loader unitId=10
    const units = [
      makeFakeUnit({ unitId: 1, unitType: 18, x: 0, y: 1, playerIndex: 1 }), // Air
      makeFakeUnit({ unitId: 2, unitType: 0, x: 1, y: 0, playerIndex: 2 }), // Ground (even player -> flipped X)
      makeFakeUnit({ unitId: 3, unitType: 24, x: 0, y: 0, playerIndex: 1 }), // Sea
      makeFakeUnit({ unitId: 10, unitType: 10, x: 0, y: 0, playerIndex: 1 }), // Ground loader
      makeFakeUnit({ unitId: 11, unitType: 0, x: 0, y: 0, playerIndex: 1, loaderUnitId: 10 }), // Loaded -> excluded
    ]

    const mapRawData = makeFakeMapRawData({
      normalMapId: 42,
      modifiedTime: 100,
      width: 2,
      height: 2,
      tiles,
      units,
    })

    const overridingPlayers = [makeFakePlayer(1, 3), makeFakePlayer(2, 4)]

    const result = await renderer.renderMapRawDataThumbnail(mapRawData, gameConfig, overridingPlayers, {
      resolutionId,
      version,
      showGridBorder: true,
      showUnits: true,
      backgroundHex: '#112233',
      maxWidth: 96,
      maxHeight: 36, // raw is 48 x (48 + 24) = 48 x 72 -> scale 0.5 -> 24 x 36
    })

    assert.ok(result)
    assert.equal(result.width, 24)
    assert.equal(result.height, 36)
    assert.equal(Object.isFrozen(result), true)
    assert.equal(fb.createdCanvases.length, 1)

    const canvas = fb.createdCanvases[0]
    assert.equal(canvas.width, 24)
    assert.equal(canvas.height, 36)

    // Background fill drawn first at output size
    const bgOp = canvas.ops[0]
    assert.equal(bgOp.op, 'fillRect')
    assert.equal(bgOp.fillStyle, '#112233')
    assert.equal(bgOp.w, 24)
    assert.equal(bgOp.h, 36)

    // Check grid border stroke happened
    const strokeIndex = canvas.ops.findIndex(o => o.op === 'stroke')
    assert.ok(strokeIndex > 0)
    assert.equal(canvas.ops[strokeIndex].strokeStyle, '#000000')
    assert.equal(canvas.ops[strokeIndex].globalAlpha, 0.3)

    const draws = canvas.ops.filter(o => o.op === 'drawImage')
    // 3 base + 3 object + (Sea 1 + Ground 2 + Air 1) + 1 corner icon on loader unit 10 = 11 draws
    assert.ok(draws.length >= 10, `expected at least 10 drawImage calls, got ${draws.length}`)

    // First 3 draws are tile bases shifted by overflowTop (24) in raw coordinates (scaled by 0.5 -> ty >= 12)
    const firstBase = draws[0]
    assert.ok(firstBase.ty >= 12, `expected base shifted down by overflowTop, got ty=${firstBase.ty}`)

    // Even player unit (playerIndex 2, ground) has negative scaleX
    const hasFlippedUnit = draws.some(d => d.scaleX < 0)
    assert.equal(hasFlippedUnit, true)

    // Verify all base draws happen before grid border, and all objects/units after grid border
    const opsBeforeStroke = canvas.ops.slice(0, strokeIndex).filter(o => o.op === 'drawImage').length
    assert.equal(opsBeforeStroke, 3)

    // Verify showUnits: false omits unit draws
    const noUnitsResult = await renderer.renderMapRawDataThumbnail(mapRawData, gameConfig, overridingPlayers, {
      resolutionId,
      version,
      showUnits: false,
      transformId: geometriesConstants.BoardViewTransformId.Rotate90,
      scale: 1,
    })
    assert.ok(noUnitsResult)
    const noUnitsCanvas = fb.createdCanvases[1]
    assert.equal(noUnitsCanvas.width, 48)
    assert.equal(noUnitsCanvas.height, 72)
    const noUnitDraws = noUnitsCanvas.ops.filter(o => o.op === 'drawImage')
    assert.equal(noUnitDraws.length, 6) // 3 bases + 3 objects only

    // Verify same image URL was only loaded once across both renders via image cache
    const urlCounts = new Map()
    for (const url of fb.loadedUrls) {
      urlCounts.set(url, (urlCounts.get(url) ?? 0) + 1)
    }
    for (const [url, count] of urlCounts) {
      assert.equal(count, 1, `expected image "${url}" to be loaded once, got ${count}`)
    }
  } finally {
    renderer.resetForTest()
    manifest.resetForTest()
  }
})

test('MapThumbnailRenderer resolves SerialWar showInitialWarData branches without self-deadlocking on explicit cacheKey', async () => {
  const env = await loadRendererEnv()
  const {
    internal,
    manifest,
    graphicsConstants,
    unitsConstants,
  } = env
  const fb = createFakeBackend()

  const gameConfig = makeFakeGameConfig(unitsConstants)
  const makeTile = (x, y) => [makeFakeTile({ x, y, baseType: 1 })]

  const stubInternal = new Proxy(internal, {
    get(target, prop) {
      if (prop === 'GameConfigs_Provider') {
        return { getGameConfig: async () => gameConfig }
      }
      if (prop === 'Campaigns_Mains_Provider') {
        return {
          getCampaignMapRawData: async () => makeFakeMapRawData({
            width: 3,
            height: 1,
            tiles: makeTile(0, 0),
            campaignMapData: { getCampaignId: () => 1, getCampaignMapId: () => 2, getRevision: () => 5 },
          }),
        }
      }
      if (prop === 'RogueLike_Mains_Provider') {
        return {
          getLevelMapRawData: async () => makeFakeMapRawData({
            width: 4,
            height: 1,
            tiles: makeTile(0, 0),
            rogueLikeMapData: { getRlwCampaignId: () => 7, getLevelId: () => 8, getRevision: () => 9 },
          }),
        }
      }
      if (prop === 'NormalMap_Model_NormalMapModel') {
        return {
          getRawData: async () => makeFakeMapRawData({
            normalMapId: 99,
            width: 5,
            height: 1,
            tiles: makeTile(0, 0),
          }),
        }
      }
      if (prop === 'Helpers_ProtoSchema_WarSerialization_SerialWar') {
        return {
          getNormalMapId: war => war.getSettingsForMcw()?.getMapId() ?? null,
        }
      }
      return target[prop]
    },
  })

  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'visualAssets/MapThumbnailRenderer.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    console,
    URL,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return stubInternal
    },
  }
  vm.runInNewContext(compiled, ctx)
  const renderer = ctx.exports
  renderer.setBackendForTest(fb.backend)

  const opts = {
    resolutionId: graphicsConstants.TextureResolutionId.Dor, // 24x24
    version: graphicsConstants.TextureVersionId.V0,
  }

  try {
    // 1. showInitialWarData = false renders current warData (2x1 -> 48x48)
    const directRes = await renderer.renderWarDataThumbnail(
      makeFakeWarData({ width: 2, height: 1, tiles: makeTile(1, 0) }),
      false,
      undefined,
      { ...opts, cacheKey: 'war-direct' },
    )
    assert.equal(directRes.width, 48)
    assert.equal(directRes.height, 48)

    // 2. settingsForSfw uses initialWarData (3x1 -> 72x48)
    const sfwRes = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        width: 2,
        height: 1,
        tiles: makeTile(1, 0),
        settingsForSfw: {
          getInitialWarData: () => makeFakeWarData({ width: 3, height: 1, tiles: makeTile(2, 0) }),
        },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-sfw' },
    )
    assert.equal(sfwRes.width, 72)

    // 3. settingsForMfw uses initialWarData (4x1 -> 96x48)
    const mfwRes = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        width: 2,
        height: 1,
        tiles: makeTile(1, 0),
        settingsForMfw: {
          getInitialWarData: () => makeFakeWarData({ width: 4, height: 1, tiles: makeTile(3, 0) }),
        },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-mfw' },
    )
    assert.equal(mfwRes.width, 96)

    // 4. settingsForCaw matching revision -> 3x1 (72); mismatching -> null
    const cawMatch = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        settingsForCaw: { getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 5 },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-caw-ok' },
    )
    assert.equal(cawMatch.width, 72)

    const cawMismatch = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        settingsForCaw: { getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 999 },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-caw-bad' },
    )
    assert.equal(cawMismatch, null)

    // 5. settingsForRlw matching revision -> 4x1 (96); mismatching -> null
    const rlwMatch = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        settingsForRlw: { getRlwCampaignId: () => 7, getLevelId: () => 8, getLevelRevision: () => 9 },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-rlw-ok' },
    )
    assert.equal(rlwMatch.width, 96)

    const rlwMismatch = await renderer.renderWarDataThumbnail(
      makeFakeWarData({
        settingsForRlw: { getRlwCampaignId: () => 7, getLevelId: () => 8, getLevelRevision: () => 123 },
      }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-rlw-bad' },
    )
    assert.equal(rlwMismatch, null)

    // 6. normalMapId fallback -> 5x1 (120) — explicit cacheKey must NOT self-deadlock
    const normalRes = await renderer.renderWarDataThumbnail(
      makeFakeWarData({ normalMapId: 99 }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-normal-no-deadlock' },
    )
    assert.equal(normalRes.width, 120)

    // 7. Fallback -> direct warData (2x1 -> 48)
    const fallbackRes = await renderer.renderWarDataThumbnail(
      makeFakeWarData({ width: 2, height: 1, tiles: makeTile(1, 0) }),
      true,
      undefined,
      { ...opts, cacheKey: 'war-fallback' },
    )
    assert.equal(fallbackRes.width, 48)
  } finally {
    renderer.resetForTest()
    manifest.resetForTest()
  }
})

test('MapThumbnailRenderer supports LRU eviction with revokeUrl, in-flight dedup, clearCache cancellation, and ephemeral maps', async () => {
  const env = await loadRendererEnv()
  const { renderer, manifest, graphicsConstants, unitsConstants } = env
  const gameConfig = makeFakeGameConfig(unitsConstants)
  const opts = {
    resolutionId: graphicsConstants.TextureResolutionId.Dor,
    version: graphicsConstants.TextureVersionId.V0,
  }

  // Part 1: LRU hit promotion, eviction, setMaxCacheEntries, clearCache
  const fb = createFakeBackend()
  renderer.setBackendForTest(fb.backend)
  renderer.setMaxCacheEntries(2)

  try {
    const map1 = makeFakeMapRawData({ normalMapId: 1, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const map2 = makeFakeMapRawData({ normalMapId: 2, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const map3 = makeFakeMapRawData({ normalMapId: 3, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })

    const r1 = await renderer.renderMapRawDataThumbnail(map1, gameConfig, undefined, opts)
    const r2 = await renderer.renderMapRawDataThumbnail(map2, gameConfig, undefined, opts)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 2, maxEntries: 2 })

    // Touch map1 -> map2 becomes oldest
    const r1Hit = await renderer.renderMapRawDataThumbnail(map1, gameConfig, undefined, opts)
    assert.equal(r1Hit, r1)
    assert.equal(fb.createdCanvases.length, 2)

    // Inserting map3 evicts map2
    const r3 = await renderer.renderMapRawDataThumbnail(map3, gameConfig, undefined, opts)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 2, maxEntries: 2 })
    assert.deepEqual(fb.revokedUrls, [r2.url])

    // Shrinking maxEntries to 1 evicts map1
    renderer.setMaxCacheEntries(1)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 1, maxEntries: 1 })
    assert.deepEqual(fb.revokedUrls, [r2.url, r1.url])

    // clearCache revokes r3
    renderer.clearCache()
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 0, maxEntries: 1 })
    assert.deepEqual(fb.revokedUrls, [r2.url, r1.url, r3.url])

    // Ephemeral map without ID or cacheKey bypasses cache
    const eph = makeFakeMapRawData({ width: 1, height: 1, tiles: [makeFakeTile()] })
    const re1 = await renderer.renderMapRawDataThumbnail(eph, gameConfig, undefined, opts)
    const re2 = await renderer.renderMapRawDataThumbnail(eph, gameConfig, undefined, opts)
    assert.equal(re1.key, '')
    assert.notEqual(re1.url, re2.url)
    assert.equal(renderer.getCacheStats().size, 0)
  } finally {
    renderer.resetForTest()
  }

  // Part 2: In-flight deduplication and stale generation discard on clearCache
  const gate = createDeferred()
  const fb2 = createFakeBackend({
    beforeConvertToBlob: () => gate.promise,
  })
  renderer.setBackendForTest(fb2.backend)

  try {
    const map = makeFakeMapRawData({ normalMapId: 77, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const p1 = renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'dedup' })
    const p2 = renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'dedup' })
    assert.equal(p1, p2)

    gate.resolve()
    const [res1, res2] = await Promise.all([p1, p2])
    assert.equal(res1, res2)
    assert.equal(fb2.createdCanvases.length, 1)
    assert.equal(renderer.getCacheStats().size, 1)

    // Stale generation in-flight render returns null and does not cache
    const gate2 = createDeferred()
    const fb3 = createFakeBackend({
      beforeConvertToBlob: () => gate2.promise,
    })
    renderer.setBackendForTest(fb3.backend)
    const pendingStale = renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'stale' })
    await new Promise(resolve => setImmediate(resolve))
    renderer.clearCache()
    gate2.resolve()
    const staleResult = await pendingStale
    assert.equal(staleResult, null)
    assert.equal(renderer.getCacheStats().size, 0)
  } finally {
    renderer.resetForTest()
    manifest.resetForTest()
  }
})

test('MapThumbnailRenderer keeps returned URL live when maxEntries is 0 and clears failed _imageInFlight after clearCache', async () => {
  const env = await loadRendererEnv()
  const { renderer, manifest, graphicsConstants, unitsConstants } = env
  const gameConfig = makeFakeGameConfig(unitsConstants)
  const opts = {
    resolutionId: graphicsConstants.TextureResolutionId.Dor,
    version: graphicsConstants.TextureVersionId.V0,
  }
  const map = makeFakeMapRawData({ normalMapId: 88, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })

  // Part 1: maxEntries === 0 disables caching without revoking the returned URL
  const fbNoCache = createFakeBackend()
  renderer.setBackendForTest(fbNoCache.backend)
  renderer.setMaxCacheEntries(0)

  try {
    const res = await renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'disabled-cache' })
    assert.ok(res)
    assert.equal(res.key, 'disabled-cache')
    assert.equal(fbNoCache.createdUrls.includes(res.url), true)
    assert.equal(fbNoCache.revokedUrls.includes(res.url), false)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 0, maxEntries: 0 })
  } finally {
    renderer.resetForTest()
  }

  // Part 2: clearCache() during an in-flight failing image load must not wedge _imageInFlight
  const imgGate = createDeferred()
  let loadAttempt = 0
  const fbRetry = createFakeBackend({
    loadImage: async url => {
      ++loadAttempt
      if (loadAttempt === 1) {
        await imgGate.promise
        return null
      }
      return { url, width: 512, height: 512 }
    },
  })
  renderer.setBackendForTest(fbRetry.backend)

  try {
    const firstPending = renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'img-retry-1' })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(loadAttempt, 1)

    renderer.clearCache()
    imgGate.resolve()
    const firstResult = await firstPending
    assert.equal(firstResult, null)

    const secondResult = await renderer.renderMapRawDataThumbnail(map, gameConfig, undefined, { ...opts, cacheKey: 'img-retry-2' })
    assert.ok(secondResult)
    assert.equal(loadAttempt, 2)
    const secondCanvas = fbRetry.createdCanvases[fbRetry.createdCanvases.length - 1]
    assert.ok(secondCanvas.ops.some(op => op.op === 'drawImage'))
  } finally {
    renderer.resetForTest()
    manifest.resetForTest()
  }
})

test('MapThumbnailRenderer lease API protects active URLs across LRU overflow, clearCache, backfill eviction, zero-cache, ephemeral maps, concurrency, and backend swap', async () => {
  const env = await loadRendererEnv()
  const { renderer, manifest, graphicsConstants, unitsConstants } = env
  const gameConfig = makeFakeGameConfig(unitsConstants)
  const opts = {
    resolutionId: graphicsConstants.TextureResolutionId.Dor,
    version: graphicsConstants.TextureVersionId.V0,
  }

  // Part 1: LRU skip, all-active non-infinite loop, idempotent release, backfill eviction, deferred clearCache revoke
  const fb = createFakeBackend()
  renderer.setBackendForTest(fb.backend)
  renderer.setMaxCacheEntries(1)
  try {
    const map1 = makeFakeMapRawData({ normalMapId: 101, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const map2 = makeFakeMapRawData({ normalMapId: 102, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const map3 = makeFakeMapRawData({ normalMapId: 103, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })

    const lease1a = await renderer.acquireMapRawDataThumbnail(map1, gameConfig, undefined, opts)
    const lease1b = await renderer.acquireMapRawDataThumbnail(map1, gameConfig, undefined, opts)
    assert.ok(lease1a && lease1b)
    assert.equal(lease1a.url, lease1b.url)
    assert.equal(Object.isFrozen(lease1a), true)
    assert.equal(renderer.getActiveLeaseCount(lease1a.url), 2)
    assert.equal(renderer.getActiveLeaseCount(), 2)

    // LRU overflow skips leased map1 (cache temporarily exceeds maxEntries=1 without looping).
    const lease2 = await renderer.acquireMapRawDataThumbnail(map2, gameConfig, undefined, opts)
    assert.ok(lease2)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 2, maxEntries: 1 })
    assert.deepEqual(fb.revokedUrls, [])

    // Double release of lease1a is strictly idempotent and must not drop lease1b.
    lease1a.release()
    lease1a.release()
    assert.equal(renderer.getActiveLeaseCount(lease1a.url), 1)
    assert.deepEqual(fb.revokedUrls, [])

    // Releasing lease1b drops map1 to 0 and triggers backfill eviction since cache.size (2) > maxEntries (1).
    lease1b.release()
    assert.equal(renderer.getActiveLeaseCount(lease1a.url), 0)
    assert.deepEqual(fb.revokedUrls, [lease1a.url])
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 1, maxEntries: 1 })

    // Insert unleased map3 while map2 is leased -> protected from self-eviction so render* returns a live URL.
    const res3 = await renderer.renderMapRawDataThumbnail(map3, gameConfig, undefined, opts)
    assert.ok(res3)
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 2, maxEntries: 1 })
    assert.equal(fb.revokedUrls.includes(res3.url), false)

    // clearCache() revokes unleased map3 immediately and defers leased map2 until release().
    renderer.clearCache()
    assert.deepEqual(toPlain(renderer.getCacheStats()), { size: 0, maxEntries: 1 })
    assert.deepEqual(fb.revokedUrls, [lease1a.url, res3.url])

    lease2.release()
    assert.deepEqual(fb.revokedUrls, [lease1a.url, res3.url, lease2.url])
    assert.equal(renderer.getActiveLeaseCount(), 0)
  } finally {
    renderer.resetForTest()
  }

  // Part 2: maxEntries === 0 and ephemeral leases revoke on final release; unleased render* stays live
  const fbZero = createFakeBackend()
  renderer.setBackendForTest(fbZero.backend)
  renderer.setMaxCacheEntries(0)
  try {
    const mapZ = makeFakeMapRawData({ normalMapId: 104, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const leaseZ = await renderer.acquireMapRawDataThumbnail(mapZ, gameConfig, undefined, { ...opts, cacheKey: 'zero-lease' })
    assert.ok(leaseZ)
    assert.equal(fbZero.revokedUrls.length, 0)
    leaseZ.release()
    assert.deepEqual(fbZero.revokedUrls, [leaseZ.url])

    const unleasedZ = await renderer.renderMapRawDataThumbnail(mapZ, gameConfig, undefined, { ...opts, cacheKey: 'zero-render' })
    assert.ok(unleasedZ)
    assert.equal(fbZero.revokedUrls.includes(unleasedZ.url), false)

    const eph = makeFakeMapRawData({ width: 1, height: 1, tiles: [makeFakeTile()] })
    const ephLease = await renderer.acquireMapRawDataThumbnail(eph, gameConfig, undefined, opts)
    assert.ok(ephLease)
    assert.equal(ephLease.key, '')
    assert.equal(fbZero.revokedUrls.includes(ephLease.url), false)
    ephLease.release()
    assert.equal(fbZero.revokedUrls.includes(ephLease.url), true)
  } finally {
    renderer.resetForTest()
  }

  // Part 3: Concurrent acquire* dedup, acquireWarDataThumbnail, and zero-TOCTOU clearCache + backend swap
  const gate = createDeferred()
  const fbConcurrent = createFakeBackend({
    beforeConvertToBlob: () => gate.promise,
  })
  const fbOther = createFakeBackend()
  const stubInternal = new Proxy(env.internal, {
    get(target, prop) {
      if (prop === 'GameConfigs_Provider') {
        return { getGameConfig: async () => gameConfig }
      }
      return target[prop]
    },
  })
  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'visualAssets/MapThumbnailRenderer.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    console,
    URL,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return stubInternal
    },
  }
  vm.runInNewContext(compiled, ctx)
  const warRenderer = ctx.exports
  warRenderer.setBackendForTest(fbConcurrent.backend)
  try {
    const war = makeFakeWarData({ warId: 500, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const pA = warRenderer.acquireWarDataThumbnail(war, false, undefined, { ...opts, cacheKey: 'war-lease' })
    const pB = warRenderer.acquireWarDataThumbnail(war, false, undefined, { ...opts, cacheKey: 'war-lease' })
    gate.resolve()
    const [lA, lB] = await Promise.all([pA, pB])
    assert.ok(lA && lB)
    assert.equal(lA.url, lB.url)
    assert.equal(fbConcurrent.createdCanvases.length, 1)
    assert.equal(warRenderer.getActiveLeaseCount(lA.url), 2)

    // Swapping backend calls clearCache() -> defers revoke on ORIGINAL backend (fbConcurrent), not fbOther.
    warRenderer.setBackendForTest(fbOther.backend)
    assert.deepEqual(fbConcurrent.revokedUrls, [])
    assert.deepEqual(fbOther.revokedUrls, [])
    lA.release()
    assert.deepEqual(fbConcurrent.revokedUrls, [])
    lB.release()
    assert.deepEqual(fbConcurrent.revokedUrls, [lA.url])
    assert.deepEqual(fbOther.revokedUrls, [])

    // Retain helper on render* result and empty string no-op
    const rendered = await warRenderer.renderMapRawDataThumbnail(
      makeFakeMapRawData({ normalMapId: 201, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] }),
      gameConfig,
      undefined,
      opts,
    )
    const releaseEmpty = warRenderer.retainThumbnail('')
    releaseEmpty()
    const releaseRetainedObj = warRenderer.retainThumbnail(rendered)
    const releaseRetainedUrl = warRenderer.retainThumbnail(rendered.url)
    assert.equal(warRenderer.getActiveLeaseCount(rendered.url), 2)
    warRenderer.clearCache()
    assert.deepEqual(fbOther.revokedUrls, [])
    releaseRetainedObj()
    assert.deepEqual(fbOther.revokedUrls, [])
    releaseRetainedUrl()
    assert.deepEqual(fbOther.revokedUrls, [rendered.url])

    // Immediate clearCache() right after cache-hit acquire* must not revoke before release()
    const cachedMap = makeFakeMapRawData({ normalMapId: 202, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const primed = await warRenderer.renderMapRawDataThumbnail(cachedMap, gameConfig, undefined, opts)
    const hitPromise = warRenderer.acquireMapRawDataThumbnail(cachedMap, gameConfig, undefined, opts)
    warRenderer.clearCache()
    const hitLease = await hitPromise
    assert.equal(hitLease.url, primed.url)
    assert.equal(fbOther.revokedUrls.includes(primed.url), false)
    hitLease.release()
    assert.equal(fbOther.revokedUrls.includes(primed.url), true)

    // resetForTest() revokes leased pending URLs and ignores stale post-reset release()
    const resetMap = makeFakeMapRawData({ normalMapId: 203, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const resetLease = await warRenderer.acquireMapRawDataThumbnail(resetMap, gameConfig, undefined, opts)
    warRenderer.resetForTest()
    assert.equal(fbOther.revokedUrls.includes(resetLease.url), true)
    assert.equal(warRenderer.getActiveLeaseCount(), 0)
    resetLease.release()
    assert.equal(warRenderer.getActiveLeaseCount(), 0)

    // In-flight clearCache() during acquireMapRawDataThumbnail (keyed and ephemeral) resolves null without leaking blob URLs.
    const inFlightGate = createDeferred()
    const bothEnteredBlob = createDeferred()
    let enteredBlobCount = 0
    const fbInFlight = createFakeBackend({
      beforeConvertToBlob: () => {
        if (++enteredBlobCount === 2) {
          bothEnteredBlob.resolve()
        }
        return inFlightGate.promise
      },
    })
    warRenderer.setBackendForTest(fbInFlight.backend)
    const keyedInFlightMap = makeFakeMapRawData({ normalMapId: 204, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const keyedInFlightPromise = warRenderer.acquireMapRawDataThumbnail(keyedInFlightMap, gameConfig, undefined, { ...opts, cacheKey: 'inflight-clear-keyed' })
    const ephInFlightMap = makeFakeMapRawData({ width: 1, height: 1, tiles: [makeFakeTile()] })
    const ephInFlightPromise = warRenderer.acquireMapRawDataThumbnail(ephInFlightMap, gameConfig, undefined, opts)
    await bothEnteredBlob.promise
    assert.equal(fbInFlight.createdCanvases.length, 2)
    warRenderer.clearCache()
    inFlightGate.resolve()
    const [keyedInFlightResult, ephInFlightResult] = await Promise.all([keyedInFlightPromise, ephInFlightPromise])
    assert.equal(keyedInFlightResult, null)
    assert.equal(ephInFlightResult, null)
    assert.deepEqual(fbInFlight.createdUrls, [])
    assert.deepEqual(fbInFlight.revokedUrls, [])
    assert.equal(warRenderer.getActiveLeaseCount(), 0)

    // setMaxCacheEntries(0) shrink while leased defers eviction/revoke until each lease releases.
    const fbShrink = createFakeBackend()
    warRenderer.setBackendForTest(fbShrink.backend)
    warRenderer.setMaxCacheEntries(2)
    const shrinkMap1 = makeFakeMapRawData({ normalMapId: 205, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const shrinkMap2 = makeFakeMapRawData({ normalMapId: 206, modifiedTime: 1, width: 1, height: 1, tiles: [makeFakeTile()] })
    const shrinkLease1 = await warRenderer.acquireMapRawDataThumbnail(shrinkMap1, gameConfig, undefined, opts)
    const shrinkLease2 = await warRenderer.acquireMapRawDataThumbnail(shrinkMap2, gameConfig, undefined, opts)
    assert.ok(shrinkLease1 && shrinkLease2)
    assert.deepEqual(toPlain(warRenderer.getCacheStats()), { size: 2, maxEntries: 2 })
    warRenderer.setMaxCacheEntries(0)
    assert.deepEqual(fbShrink.revokedUrls, [])
    assert.deepEqual(toPlain(warRenderer.getCacheStats()), { size: 2, maxEntries: 0 })
    shrinkLease1.release()
    assert.deepEqual(fbShrink.revokedUrls, [shrinkLease1.url])
    assert.deepEqual(toPlain(warRenderer.getCacheStats()), { size: 1, maxEntries: 0 })
    shrinkLease2.release()
    assert.deepEqual(fbShrink.revokedUrls, [shrinkLease1.url, shrinkLease2.url])
    assert.deepEqual(toPlain(warRenderer.getCacheStats()), { size: 0, maxEntries: 0 })
    assert.equal(warRenderer.getActiveLeaseCount(), 0)
  } finally {
    warRenderer.resetForTest()
    renderer.resetForTest()
    manifest.resetForTest()
  }
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function loadTsModule(relPath, deps) {
  const source = readFileSync(new URL(`../src/${relPath}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    Math,
    Set,
    Map,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Promise,
    require(specifier) {
      assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
      return deps
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

class FakeGridIndex {
  constructor(x = 0, y = 0) {
    this._x = x
    this._y = y
  }
  getX() { return this._x }
  getY() { return this._y }
  checkIsInsideMap(size) {
    return this._x >= 0 && this._y >= 0 && this._x < size.w && this._y < size.h
  }
}

class FakeMapSize {
  constructor(w = 10, h = 10) {
    this.w = w
    this.h = h
  }
  clone() {
    return new FakeMapSize(this.w, this.h)
  }
}

function createMeTopPanelEnv() {
  let currentMeWar = null
  let hoverGrid = null
  let showAutoAdjustToggle = true
  const locationTexts = []
  const hoverTexts = []
  const labelMouseHover = {
    visible: false,
    setIsVisible(v) { this.visible = v },
    setText(t) { hoverTexts.push(t) },
  }
  const labelLocation = {
    setText(t) { locationTexts.push(t) },
  }

  class UiPanel {}
  class UiListItemRenderer {}

  const deps = {
    AppSessions_MeEditorStore: {},
    AuxiliaryTypes_ChatToTarget: {},
    FloatText: {},
    ForceSkins_Utils: {},
    GamePanels_Dict: {},
    GamePanels_Manager: {},
    Helpers_Compatibility: { isPc: true },
    Helpers_Misc: {
      getExisted(v) {
        if (v == null) {
          throw new Error('Empty value')
        }
        return v
      },
    },
    Lang_TextType: { TextType: { Location: 1, B1112: 2 } },
    Lang_Utils: {
      getText(id) {
        return id === 1 ? 'Location' : 'Hover'
      },
    },
    LocalData_Storage: {
      getShowMapEditorAutoAdjustToggle: () => showAutoAdjustToggle,
    },
    MapEditor_Models_MeDrawer: {},
    MapEditor_Models_MeHelpers: {},
    MapEditor_Models_MeModel: {
      getWar: () => currentMeWar,
    },
    MapEditors_Constants: {
      DrawerMode: {
        Preview: 0,
        DrawTileBase: 1,
        DrawTileDecoration: 2,
        DrawTileObject: 3,
        DrawUnit: 4,
        DeleteTileDecoration: 5,
        DeleteTileObject: 6,
        DeleteUnit: 7,
        AddTileToLocation: 8,
        DeleteTileFromLocation: 9,
        PasteTile: 10,
        PasteUnit: 11,
      },
    },
    Maps_Constants: {},
    NormalMap_Model_NormalMapProxy: {},
    Players_Constants: { PlayerIndex: { Neutral: 0 } },
    Sounds_Constants: {},
    Sounds_SoundPlayer: {},
    Tiles_TileViewBox: {},
    Tiles_TileViewBoxPool: {},
    Ui_Components_UiListItemRenderer: { UiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel },
    UiBridges_BoardCameraBridge: {
      getHoverSnapshot: () => ({ gridIndex: hoverGrid }),
    },
    Units_UnitView: {},
    Units_UnitViewPool: {},
    Users_Model: {},
  }

  const mod = loadTsModule('mapEditors/views/MeTopPanel.ts', deps)
  const panel = Object.create(mod.Panel.prototype)
  const makeVisibleObj = () => ({ visible: undefined, setIsVisible(v) { this.visible = v } })
  const makeWidthObj = () => ({ width: undefined, setUnscaledManualWidth(w) { this.width = w } })
  Object.assign(panel, {
    _labelLocation: labelLocation,
    _labelMouseHover: labelMouseHover,
    _groupRight: makeVisibleObj(),
    _conTileView: makeVisibleObj(),
    _conUnitView: makeVisibleObj(),
    _btnAutoAdjustToggleOn: makeVisibleObj(),
    _btnAutoAdjustToggleOff: makeVisibleObj(),
    _groupModePreview: makeWidthObj(),
    _groupModeDrawTileBase: makeWidthObj(),
    _groupModeDrawTileDecorator: makeWidthObj(),
    _groupModeDeleteTileDecorator: makeWidthObj(),
    _groupModeDrawTileObject: makeWidthObj(),
    _groupModeDeleteTileObject: makeWidthObj(),
    _groupModeDrawUnit: makeWidthObj(),
    _groupModeDeleteUnit: makeWidthObj(),
    _groupModeDrawLocation: makeWidthObj(),
    _groupModeDeleteLocation: makeWidthObj(),
    _groupModePasteTile: makeWidthObj(),
    _groupModePasteUnit: makeWidthObj(),
    _groupModeButton: { arrangeItems() {} },
  })

  const makeMeWar = ({ isRunning = true, cursorGrid = new FakeGridIndex(2, 3), locations = new Map() } = {}) => {
    const cursor = { getGridIndex: () => cursorGrid }
    const drawer = {
      getMode: () => deps.MapEditors_Constants.DrawerMode.Preview,
      getIsRealTimeAdjust: () => true,
    }
    const mapSize = new FakeMapSize(10, 10)
    return {
      _cursor: cursor,
      _drawer: drawer,
      getIsRunning: () => isRunning,
      getIsReviewingMap: () => false,
      getCursor: () => cursor,
      getDrawer: () => drawer,
      getTileMap: () => ({
        getMapSize: () => mapSize,
        getTile: g => ({ getLocationIdList: () => locations.get(`${g.getX()},${g.getY()}`) ?? [] }),
      }),
    }
  }

  return {
    panel,
    locationTexts,
    hoverTexts,
    labelMouseHover,
    makeMeWar,
    setCurrentMeWar: war => { currentMeWar = war },
    setHoverGrid: g => { hoverGrid = g },
    setShowAutoAdjustToggle: v => { showAutoAdjustToggle = v },
  }
}

test('MeTopPanel guards cursor, tile location, drawer mode, and auto-adjust notifications when MeModel war is null or foreign', () => {
  const env = createMeTopPanelEnv()

  // Null war: none of the notification handlers should throw.
  env.setCurrentMeWar(null)
  assert.doesNotThrow(() => env.panel._onNotifyBwCursorGridIndexChanged({ cursor: {} }))
  assert.doesNotThrow(() => env.panel._onNotifyBwTileLocationFlatSet({ tile: { getWar: () => ({}) } }))
  assert.doesNotThrow(() => env.panel._onNotifyMeDrawerModeChanged())
  assert.doesNotThrow(() => env.panel._onNotifyMeAutoAdjustToggleVisibilityChanged())
  assert.doesNotThrow(() => env.panel._onNotifyMeRealTimeAdjustChanged())
  assert.equal(env.locationTexts.length, 0)
  assert.equal(env.hoverTexts.length, 0)

  // Active MeWar (even while stopped during re-init): foreign cursor/tile ignored, matching cursor/tile updates.
  const activeMeWar = env.makeMeWar({
    isRunning: false,
    cursorGrid: new FakeGridIndex(0, 0),
    locations: new Map([['0,0', [1, 4]], ['2,3', [7]]]),
  })
  const foreignWar = env.makeMeWar()
  env.setCurrentMeWar(activeMeWar)
  env.setHoverGrid(new FakeGridIndex(2, 3))

  env.panel._onNotifyBwCursorGridIndexChanged({ cursor: foreignWar.getCursor() })
  assert.equal(env.locationTexts.length, 0)

  env.panel._onNotifyBwCursorGridIndexChanged({ cursor: activeMeWar.getCursor() })
  assert.deepEqual(env.locationTexts, ['x0 y0 Location: 1 4'])

  env.panel._onNotifyBwTileLocationFlatSet({ tile: { getWar: () => foreignWar } })
  assert.equal(env.locationTexts.length, 1)
  assert.equal(env.hoverTexts.length, 0)

  env.panel._onNotifyBwTileLocationFlatSet({ tile: { getWar: () => activeMeWar } })
  assert.deepEqual(env.locationTexts, ['x0 y0 Location: 1 4', 'x0 y0 Location: 1 4'])
  assert.deepEqual(env.hoverTexts, ['Hover: x2 y3, Location: 7'])
  assert.equal(env.labelMouseHover.visible, true)

  // Out-of-bounds cursor grid index should safely skip label update.
  const oobWar = env.makeMeWar({ cursorGrid: new FakeGridIndex(99, 99) })
  env.setCurrentMeWar(oobWar)
  assert.doesNotThrow(() => env.panel._onNotifyBwCursorGridIndexChanged({ cursor: oobWar.getCursor() }))
  assert.equal(env.locationTexts.length, 2)

  // Auto-adjust toggle update works when war is present and skips when cleared.
  env.setShowAutoAdjustToggle(true)
  env.panel._onNotifyMeAutoAdjustToggleVisibilityChanged()
  assert.equal(env.panel._btnAutoAdjustToggleOn.visible, true)
  assert.equal(env.panel._btnAutoAdjustToggleOff.visible, false)
})

test('BwCursor suppresses BwCursorGridIndexChanged during initial init, dispatches on re-init after startRunning+stopRunning, and dispatches on direct setGridIndex', () => {
  const dispatched = []
  const cursorView = {
    init() {},
    fastInit() {},
    startRunningView() {},
    stopRunningView() {},
    updateView() {},
    setIsVisible() {},
    getIsVisible: () => true,
  }
  const deps = {
    AuxiliaryTypes_GridIndex: { GridIndex: FakeGridIndex },
    Helpers_Misc: { getExisted: v => v },
    Notifications_Dispatcher: {
      dispatch: (type, data) => dispatched.push({ type, data }),
      addEventListeners: () => {},
      removeEventListeners: () => {},
    },
    ReplayWar_Model_RwWarBase: { RwWarBase: class {} },
    Sounds_Constants: { ShortSfxCode: { CursorMove01: 0 } },
    Sounds_SoundPlayer: { playShortSfx: () => {} },
    UiBridges_BoardViewFactory: {
      requireFactory: () => ({ createCursorView: () => cursorView }),
    },
  }

  const mod = loadTsModule('baseWar/model/BwCursor.ts', deps)
  const cursor = new mod.BwCursor()
  const mapSize = new FakeMapSize(8, 8)

  // Initial construction: _war is unset, so init resets grid to (0,0) without dispatching.
  cursor.setGridIndex(new FakeGridIndex(3, 4), false)
  cursor.init(mapSize)
  assert.equal(cursor.getGridX(), 0)
  assert.equal(cursor.getGridY(), 0)
  assert.equal(dispatched.length, 0)

  // Direct setGridIndex dispatches by default.
  cursor.setGridIndex(new FakeGridIndex(2, 5))
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwCursorGridIndexChanged')
  assert.equal(dispatched[0].data.cursor, cursor)

  // After startRunning(war) + stopRunning(), _war remains set so re-init DOES dispatch.
  dispatched.length = 0
  cursor.startRunning({ id: 'me-war' })
  cursor.stopRunning()
  cursor.init(mapSize)
  assert.equal(cursor.getGridX(), 0)
  assert.equal(cursor.getGridY(), 0)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwCursorGridIndexChanged')
  assert.equal(dispatched[0].data.cursor, cursor)
})

test('BwUnitBriefPanel filters foreign cursors in _onNotifyBwCursorGridIndexChanged', () => {
  class UiPanel {}
  class UiContainer {}

  const deps = {
    ActionPlanners_Constants: { StateId: {} },
    BaseWar_Model_BwHudHelpers: {},
    GamePanels_Dict: {},
    GamePanels_Manager: {},
    GameVersions_Utils: {},
    Graphics_Constants: { TextureResolutionId: {} },
    Helpers_Misc: {},
    Helpers_PointerInput: { MouseStyleType: {}, PointerEventType: {} },
    Helpers_Text: {},
    Lang_Constants: {},
    Lang_Utils: {},
    MapEditor_Models_MeWar: { MeWar: class {} },
    MultiPlayerWar_Model_MpwWar: { MpwWar: class {} },
    SinglePlayerWars_War: { War: class {} },
    Sounds_Constants: {},
    Sounds_SoundPlayer: {},
    Timer_TimerModel: {},
    Tween_Executor: {},
    Ui_Components_UiContainer: { UiContainer },
    Ui_Components_UiPanel: { UiPanel },
    Ui_Utils_UiSkinHelpers: {},
    Units_UnitViewPool: {},
  }

  const mod = loadTsModule('baseWar/view/BwUnitBriefPanel.ts', deps)
  const ownCursor = {}
  const foreignCursor = {}
  let openData = { war: { getCursor: () => ownCursor } }
  let updateCount = 0

  const panel = Object.create(mod.Panel.prototype)
  panel.getOpenData = () => openData
  panel._updateView = () => { ++updateCount }

  panel._onNotifyBwCursorGridIndexChanged({ cursor: foreignCursor })
  assert.equal(updateCount, 0)

  panel._onNotifyBwCursorGridIndexChanged({ cursor: ownCursor })
  assert.equal(updateCount, 1)

  openData = undefined
  panel._onNotifyBwCursorGridIndexChanged({ cursor: ownCursor })
  assert.equal(updateCount, 1)
})

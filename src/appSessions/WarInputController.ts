import {
    ActionPlanners_Constants,
    ActionPlanners_States_Idle,
    ActionPlanners_States_RequestingPlayerEndTurn,
    AppSessions_ActiveWarStore,
    AppSessions_NavigationBackController,
    AppSessions_WarSessionController,
    AuxiliaryTypes_GridIndex,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Keyboard_KbManager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Logger,
    MapEditors_Constants,
    Notifications_Dispatcher,
    Numbers_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    UiBridges_AppUiBridge,
    UiBridges_BoardCameraBridge,
    UiBridges_MapPreviewBridge,
    type ActionPlanners_IActionPlanner,
    type AppSessions_NavigationTypes,
    type BaseWar_Model_War,
    type ReplayWar_Model_RwWarBase,
} from "../internal.ts";

export const KEYBOARD_LISTENER_PRIORITY        = -1;
export const MANUAL_SAVE_DEBOUNCE_MS           = 500;
export const MANUAL_SAVE_COOLDOWN_MS           = 10_000;
export const DIRECTION_INITIAL_REPEAT_DELAY_MS = 300;
export const DIRECTION_REPEAT_INTERVAL_MS      = 80;

export interface WarInputControllerRuntimeAdapter {
    gridToStageRect              : (gridIndex: AuxiliaryTypes_GridIndex.GridIndex) => UiBridges_BoardCameraBridge.Rect2D | null;
    zoomAtStagePoint             : (stageX: number, stageY: number, isZoomIn: boolean) => void;
    getNow                       : () => number;
    playShortSfx                 : (code: Sounds_Constants.ShortSfxCode) => void;
    applyIdleState               : (planner: ActionPlanners_IActionPlanner.IActionPlanner) => void;
    applyRequestingPlayerEndTurn : (planner: ActionPlanners_IActionPlanner.IActionPlanner) => void;
    saveActiveMapEditorMap       : (mode: "auto" | "manual") => Promise<boolean>;
    replayRewindAction           : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayRewindTurn             : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayRewindBegin            : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardAction          : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardTurn            : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayForwardEnd             : (war: ReplayWar_Model_RwWarBase.RwWarBase) => Promise<boolean>;
    replayTogglePlayPause        : (war: ReplayWar_Model_RwWarBase.RwWarBase) => void;
    replayPlaySingleAction       : (war: ReplayWar_Model_RwWarBase.RwWarBase) => boolean;
    getText                      : (textType: Lang_TextType.TextType) => string;
    showToast                    : (text: string) => void;
    showToastLang                : (textType: Lang_TextType.TextType) => void;
    showConfirm                  : (options: UiBridges_AppUiBridge.ConfirmOptions) => void;
    setWarBackHandler            : (handler: AppSessions_NavigationBackController.WarBackHandler | null) => () => void;
    addKeyboardListener          : (callback: Keyboard_KbTypes.KeyCallback, priority: number) => () => void;
    addRightClickListener        : (callback: () => void) => () => void;
    dispatchCursorTapped         : (current: AuxiliaryTypes_GridIndex.GridIndex, tappedOn: AuxiliaryTypes_GridIndex.GridIndex) => void;
    dispatchCursorDragged        : (current: AuxiliaryTypes_GridIndex.GridIndex, draggedTo: AuxiliaryTypes_GridIndex.GridIndex) => void;
    isMapPreviewOpen             : () => boolean;
}

const _defaultRuntimeAdapter: WarInputControllerRuntimeAdapter = {
    gridToStageRect              : gridIndex => UiBridges_BoardCameraBridge.gridToStageRect(gridIndex),
    zoomAtStagePoint             : (stageX, stageY, isZoomIn) => UiBridges_BoardCameraBridge.zoomAtStagePoint(stageX, stageY, isZoomIn),
    getNow                       : () => Date.now(),
    playShortSfx                 : code => Sounds_SoundPlayer.playShortSfx(code),
    applyIdleState               : planner => ActionPlanners_States_Idle.Idle.getInstance().apply(planner),
    applyRequestingPlayerEndTurn : planner => ActionPlanners_States_RequestingPlayerEndTurn.RequestingPlayerEndTurn.getInstance().doApplyOnChooseAction(planner),
    saveActiveMapEditorMap       : mode => AppSessions_WarSessionController.saveActiveMapEditorMap(mode),
    replayRewindAction           : war => AppSessions_WarSessionController.replayRewindAction(war),
    replayRewindTurn             : war => AppSessions_WarSessionController.replayRewindTurn(war),
    replayRewindBegin            : war => AppSessions_WarSessionController.replayRewindBegin(war),
    replayForwardAction          : war => AppSessions_WarSessionController.replayForwardAction(war),
    replayForwardTurn            : war => AppSessions_WarSessionController.replayForwardTurn(war),
    replayForwardEnd             : war => AppSessions_WarSessionController.replayForwardEnd(war),
    replayTogglePlayPause        : war => AppSessions_WarSessionController.replayTogglePlayPause(war),
    replayPlaySingleAction       : war => AppSessions_WarSessionController.replayPlaySingleAction(war),
    getText                      : textType => Lang_Utils.getText(textType),
    showToast                    : text => UiBridges_AppUiBridge.showToast(text),
    showToastLang                : textType => UiBridges_AppUiBridge.showToastLang(textType),
    showConfirm                  : options => UiBridges_AppUiBridge.showConfirm(options),
    setWarBackHandler            : handler => AppSessions_NavigationBackController.setWarBackHandler(handler),
    addKeyboardListener          : (callback, priority) => Keyboard_KbManager.addListener(callback, null, priority),
    addRightClickListener        : callback => Notifications_Dispatcher.addEventListener("MouseRightButtonClicked", callback, null),
    dispatchCursorTapped         : (current, tappedOn) => Notifications_Dispatcher.dispatch("BwCursorTapped", { current : current, tappedOn : tappedOn }),
    dispatchCursorDragged        : (current, draggedTo) => Notifications_Dispatcher.dispatch("BwCursorDragged", { current : current, draggedTo : draggedTo }),
    isMapPreviewOpen             : () => UiBridges_MapPreviewBridge.getSnapshot().isOpen,
};

let _runtimeAdapter          : WarInputControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall               : (() => void) | null = null;
let _activeEntry             : AppSessions_NavigationTypes.ActiveWarEntry | null = null;
let _detachModeListeners     : (() => void) | null = null;
let _lastNewDirectionKeyTime = 0;
let _lastAllDirectionKeyTime = 0;
let _lastManualSaveMapTime   : number | null = null;

function _canControlActiveWarTurn(entry: AppSessions_NavigationTypes.ActiveWarEntry): boolean {
    if (entry.kind === "SinglePlayerWar") {
        return entry.war.getPlayerInTurn().getUserId() != null;
    }
    if (entry.kind === "MultiPlayerWar") {
        return entry.war.getPlayerIndexLoggedIn() === entry.war.getPlayerIndexInTurn();
    }
    return false;
}

function _runReplayCommandFromKeyboard(promise: Promise<boolean>): void {
    promise.catch(error => {
        Logger.warn("WarInputController replay keyboard command failed.", error);
    });
}

function _onWarBack(source: AppSessions_NavigationTypes.BackSource): AppSessions_NavigationBackController.WarBackResult {
    const entry = _activeEntry;
    if ((entry == null) || (!entry.war.getIsRunning()) || (entry.war.getIsEnded())) {
        return "none";
    }

    if (entry.kind === "MapEditorWar") {
        const drawer = entry.war.getDrawer();
        if (drawer.getMode() !== MapEditors_Constants.DrawerMode.Preview) {
            drawer.setModePreview();
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            return "consumed";
        }
        return "none";
    }

    const actionPlanner = entry.war.getActionPlanner();
    if (actionPlanner == null) {
        return "none";
    }
    if (entry.war.getIsExecutingAction() || actionPlanner.checkIsStateRequesting()) {
        return source === "escape" ? "blocked" : "none";
    }
    if (actionPlanner.getStateId() !== ActionPlanners_Constants.StateId.Idle) {
        actionPlanner.cancelCurrentState();
        return "consumed";
    }
    return "none";
}

function _onNotifyMouseRightButtonClicked(): void {
    if (_runtimeAdapter.isMapPreviewOpen()) {
        return;
    }
    if ((_activeEntry == null) || ((_activeEntry.kind !== "MultiPlayerWar") && (_activeEntry.kind !== "SinglePlayerWar"))) {
        return;
    }

    const war     = _activeEntry.war;
    const planner = war.getActionPlanner();
    if (planner == null) {
        return;
    }

    if ((!war.getIsExecutingAction()) && (!planner.checkIsStateRequesting())) {
        _runtimeAdapter.applyIdleState(planner);
    }
}

function _focusIdleGrid(
    entry         : AppSessions_NavigationTypes.ActiveWarEntry,
    actionPlanner : ActionPlanners_IActionPlanner.IActionPlanner,
    getGridIndex  : (war: BaseWar_Model_War.War) => AuxiliaryTypes_GridIndex.GridIndex | null | undefined,
): void {
    if (!_canControlActiveWarTurn(entry)) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    const war = entry.war;
    _runtimeAdapter.applyIdleState(actionPlanner);

    const gridIndex = getGridIndex(war);
    if (!gridIndex) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    const cursor = war.getCursor();
    if (cursor == null) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        return;
    }

    cursor.setGridIndex(gridIndex);
    cursor.updateView();
    war.getView()?.tweenGridToCentralArea(gridIndex);
    war.getGridVisualEffect()?.showEffectAiming(gridIndex, 800);
    _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
}

function _onKeyboard(data: Keyboard_KbTypes.EventData): void {
    const entry = _activeEntry;
    if (data.isHandled || (entry == null)) {
        return;
    }

    const newKeys      = data.newKeys;
    const allKeys      = data.allKeys;
    const hasKeyCtrl   = allKeys.has(Keyboard_KbTypes.KeyCode.Control);
    const hasKeyAlt    = allKeys.has(Keyboard_KbTypes.KeyCode.Alt);
    const hasCtrlOrAlt = hasKeyCtrl || hasKeyAlt;

    if ((entry.kind === "ReplayWar") || (entry.kind === "HalfwayReplayWar")) {
        const replayWar = entry.war;
        if ((!hasKeyCtrl) && newKeys.has(Keyboard_KbTypes.KeyCode.Num3)) {
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            data.isHandled = true;
            if (hasKeyAlt) {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayRewindBegin(replayWar));
            } else {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayForwardEnd(replayWar));
            }
            return;
        }
        if ((!hasKeyCtrl) && newKeys.has(Keyboard_KbTypes.KeyCode.Num2)) {
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            data.isHandled = true;
            if (hasKeyAlt) {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayRewindTurn(replayWar));
            } else {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayForwardTurn(replayWar));
            }
            return;
        }
        if ((!hasKeyCtrl) && newKeys.has(Keyboard_KbTypes.KeyCode.Num1)) {
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            data.isHandled = true;
            if (hasKeyAlt) {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayRewindAction(replayWar));
            } else {
                _runReplayCommandFromKeyboard(_runtimeAdapter.replayForwardAction(replayWar));
            }
            return;
        }
        if ((!hasCtrlOrAlt) && newKeys.has(Keyboard_KbTypes.KeyCode.Whitespace)) {
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            data.isHandled = true;
            if (allKeys.has(Keyboard_KbTypes.KeyCode.Shift)) {
                _runtimeAdapter.replayPlaySingleAction(replayWar);
            } else {
                _runtimeAdapter.replayTogglePlayPause(replayWar);
            }
            return;
        }
    }

    const war           = entry.war;
    const cursor        = war.getCursor();
    const actionPlanner = war.getActionPlanner();
    if (
        (cursor == null)
        || (actionPlanner == null)
        || actionPlanner.checkIsStateRequesting()
        || war.getIsExecutingAction()
        || war.getIsEnded()
        || (!war.getIsRunning())
    ) {
        return;
    }

    const cursorGridIndex = cursor.getGridIndex();

    if ((!hasCtrlOrAlt) && (newKeys.has(Keyboard_KbTypes.KeyCode.J) || newKeys.has(Keyboard_KbTypes.KeyCode.Enter))) {
        data.isHandled = true;
        _runtimeAdapter.dispatchCursorTapped(cursorGridIndex, cursorGridIndex);

    } else if ((!hasCtrlOrAlt) && newKeys.has(Keyboard_KbTypes.KeyCode.K)) {
        data.isHandled = true;
        actionPlanner.cancelCurrentState();

    } else if (newKeys.has(Keyboard_KbTypes.KeyCode.S) && hasKeyCtrl && (!hasKeyAlt)) {
        if (entry.kind === "MapEditorWar") {
            data.isHandled = true;

            const now = _runtimeAdapter.getNow();
            if (_lastManualSaveMapTime != null) {
                const deltaTime = now - _lastManualSaveMapTime;
                if (deltaTime < MANUAL_SAVE_DEBOUNCE_MS) {
                    return;
                }
                if (deltaTime < MANUAL_SAVE_COOLDOWN_MS) {
                    _runtimeAdapter.showToastLang(Lang_TextType.TextType.A0421);
                    return;
                }
            }

            _lastManualSaveMapTime = now;
            void _runtimeAdapter.saveActiveMapEditorMap("manual").catch(error => {
                Logger.warn("WarInputController manual save failed.", error);
            });
        }

    } else if ((!hasCtrlOrAlt) && newKeys.has(Keyboard_KbTypes.KeyCode.I)) {
        data.isHandled = true;
        _focusIdleGrid(entry, actionPlanner, w => w.getIdleBuildingGridIndex());

    } else if ((!hasCtrlOrAlt) && newKeys.has(Keyboard_KbTypes.KeyCode.U)) {
        data.isHandled = true;
        _focusIdleGrid(entry, actionPlanner, w => w.getIdleUnitGridIndex());

    } else if ((!hasCtrlOrAlt) && newKeys.has(Keyboard_KbTypes.KeyCode.Y)) {
        data.isHandled = true;
        if (_canControlActiveWarTurn(entry)) {
            if (war.getDrawVoteManager().checkNeedVoteBeforeEndTurn(war.getPlayerIndexInTurn())) {
                _runtimeAdapter.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0034));
                _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            } else {
                _runtimeAdapter.showConfirm({
                    getTitle   : () => _runtimeAdapter.getText(Lang_TextType.TextType.B0036),
                    getContent : () => war.getHintForEndTurn(),
                    callback   : () => _runtimeAdapter.applyRequestingPlayerEndTurn(actionPlanner),
                });
                _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.CursorConfirm01);
            }
        } else {
            _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        }

    } else if ((!hasCtrlOrAlt) && (allKeys.has(Keyboard_KbTypes.KeyCode.Q) || allKeys.has(Keyboard_KbTypes.KeyCode.E))) {
        data.isHandled = true;

        const zoomOut = allKeys.has(Keyboard_KbTypes.KeyCode.Q);
        const zoomIn  = allKeys.has(Keyboard_KbTypes.KeyCode.E);
        if (zoomOut !== zoomIn) {
            const rect = _runtimeAdapter.gridToStageRect(cursorGridIndex);
            if (rect != null) {
                _runtimeAdapter.zoomAtStagePoint(
                    rect.x + rect.width / 2,
                    rect.y + rect.height / 2,
                    zoomIn,
                );
            }
        }

    } else if ((!hasCtrlOrAlt) && Keyboard_KbManager.checkHasDirectionKeys(allKeys)) {
        data.isHandled = true;

        const time               = _runtimeAdapter.getNow();
        const hasNewDirectionKey = Keyboard_KbManager.checkHasDirectionKeys(newKeys);
        if (
            hasNewDirectionKey
            || (
                ((time - _lastNewDirectionKeyTime) > DIRECTION_INITIAL_REPEAT_DELAY_MS)
                && ((time - _lastAllDirectionKeyTime) > DIRECTION_REPEAT_INTERVAL_MS)
            )
        ) {
            _lastAllDirectionKeyTime = time;
            if (hasNewDirectionKey) {
                _lastNewDirectionKeyTime = time;
            }

            const mapSize        = war.getTileMap().getMapSize();
            const transformId    = war.getView()?.getBoardViewTransformId() ?? Geometries_Constants.BoardViewTransformId.Identity;
            const visualMapSize  = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
            const visualCursor   = Geometries_Utils_BoardViewTransform.getVisualGridIndex(cursorGridIndex, mapSize, transformId);
            const keys           = hasNewDirectionKey ? newKeys : allKeys;
            const newVisualIndex = new AuxiliaryTypes_GridIndex.GridIndex(
                Numbers_Utils.getValueInRange({
                    minValue : 0,
                    maxValue : visualMapSize.getWidth() - 1,
                    rawValue : visualCursor.getX()
                        + (keys.has(Keyboard_KbTypes.KeyCode.A) ? -1 : 0)
                        + (keys.has(Keyboard_KbTypes.KeyCode.D) ? 1 : 0),
                }),
                Numbers_Utils.getValueInRange({
                    minValue : 0,
                    maxValue : visualMapSize.getHeight() - 1,
                    rawValue : visualCursor.getY()
                        + (keys.has(Keyboard_KbTypes.KeyCode.W) ? -1 : 0)
                        + (keys.has(Keyboard_KbTypes.KeyCode.S) ? 1 : 0),
                }),
            );
            const newGridIndex = Geometries_Utils_BoardViewTransform.getLogicalGridIndex(newVisualIndex, mapSize, transformId);

            if (!newGridIndex.checkIsEqual(cursorGridIndex)) {
                _runtimeAdapter.dispatchCursorDragged(cursorGridIndex, newGridIndex);
            }
        }
    }
}

function _attachModeListeners(entry: AppSessions_NavigationTypes.ActiveWarEntry): () => void {
    const detachKeyboard = _runtimeAdapter.addKeyboardListener(_onKeyboard, KEYBOARD_LISTENER_PRIORITY);
    if ((entry.kind === "MultiPlayerWar") || (entry.kind === "SinglePlayerWar")) {
        const detachRightClick = _runtimeAdapter.addRightClickListener(_onNotifyMouseRightButtonClicked);
        return () => {
            detachKeyboard();
            detachRightClick();
        };
    }
    return detachKeyboard;
}

function _clearActiveEntry(): void {
    _lastNewDirectionKeyTime = 0;
    _lastAllDirectionKeyTime = 0;
    _lastManualSaveMapTime   = null;
    const detach = _detachModeListeners;
    _detachModeListeners = null;
    _activeEntry         = null;
    detach?.();
}

function _syncActiveWar(nextEntry: AppSessions_NavigationTypes.ActiveWarEntry | null): void {
    if ((nextEntry?.kind === _activeEntry?.kind) && (nextEntry?.war === _activeEntry?.war)) {
        return;
    }

    _clearActiveEntry();
    if (nextEntry == null) {
        return;
    }

    _activeEntry         = nextEntry;
    _detachModeListeners = _attachModeListeners(nextEntry);
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const unsubscribeActiveWar = AppSessions_ActiveWarStore.subscribe(snapshot => {
        _syncActiveWar(snapshot.activeWar);
    });
    const releaseWarBackHandler = _runtimeAdapter.setWarBackHandler(_onWarBack);
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        unsubscribeActiveWar();
        releaseWarBackHandler();
        _clearActiveEntry();
    };
    _uninstall = uninstall;

    _syncActiveWar(AppSessions_ActiveWarStore.getActiveWar());
    return uninstall;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function getActiveWar(): BaseWar_Model_War.War | null {
    return _activeEntry?.war ?? null;
}

export function setRuntimeAdapterForTest(adapter: Partial<WarInputControllerRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _clearActiveEntry();
    _runtimeAdapter = _defaultRuntimeAdapter;
}

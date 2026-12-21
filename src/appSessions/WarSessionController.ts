import {
    ActionPlanners_States_Idle,
    AppSessions_SceneStore,
    Keyboard_KbManager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Logger,
    MapEditor_Models_MeHelpers,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    MultiPlayerWar_Model_MpwProxy,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Model,
    type ActionPlanners_IActionPlanner,
    type AppSessions_SceneTypes,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type HalfwayReplayWar_Model_HrwWar,
    type MapEditor_Models_MeWar,
    type MultiPlayerWar_Model_MpwWar,
    type ReplayWar_Model_RwWar,
    type ReplayWar_Model_RwWarBase,
    type SinglePlayerWars_War,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";

export interface WarSessionControllerRuntimeAdapter {
    reqMpwCommonHandleBoot            : (warId: number) => void;
    getSelfMapEditorAutoSaveTime      : () => AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    getServerTimestamp                : () => number;
    getReviewingMapSlotIndex          : () => Promise<number | null>;
    getCriticalErrorCodeForMapRawData : (mapRawData: MapRawData) => Promise<number>;
    reqMeSubmitNormalMap              : (data: Parameters<typeof MapEditor_Models_MeProxy.reqMeSubmitNormalMap>[0]) => void;
    getSelfSettingsCoBgmCodeArray     : (coCategoryId: number) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>;
    playCoBgmWithWar                  : (params: {
        war                            : BaseWar_Model_War.War;
        force                          : boolean;
        coBgmCodeArrayFromUserSettings : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>;
    }) => void;
    playShortSfx                      : (code: Sounds_Constants.ShortSfxCode) => void;
    checkAndCallLater                 : () => Promise<void>;
    applyIdleState                    : (planner: ActionPlanners_IActionPlanner.IActionPlanner) => void;
    getText                           : (textType: Lang_TextType.TextType) => string;
}

type ActiveWarScene =
    | { readonly type : "MultiPlayerWar";   readonly war : MultiPlayerWar_Model_MpwWar.MpwWar }
    | { readonly type : "SinglePlayerWar";  readonly war : SinglePlayerWars_War.War }
    | { readonly type : "ReplayWar";        readonly war : ReplayWar_Model_RwWar.RwWar }
    | { readonly type : "HalfwayReplayWar"; readonly war : HalfwayReplayWar_Model_HrwWar.HrwWar }
    | { readonly type : "MapEditorWar";     readonly war : MapEditor_Models_MeWar.MeWar };

const _defaultRuntimeAdapter: WarSessionControllerRuntimeAdapter = {
    reqMpwCommonHandleBoot            : warId => MultiPlayerWar_Model_MpwProxy.reqMpwCommonHandleBoot(warId),
    getSelfMapEditorAutoSaveTime      : () => Users_Model.getSelfMapEditorAutoSaveTime(),
    getServerTimestamp                : () => Timer_TimerModel.getServerTimestamp(),
    getReviewingMapSlotIndex          : () => MapEditor_Models_MeModel.getReviewingMapSlotIndex(),
    getCriticalErrorCodeForMapRawData : mapRawData => MapEditor_Models_MeHelpers.getCriticalErrorCodeForMapRawData(mapRawData),
    reqMeSubmitNormalMap              : data => MapEditor_Models_MeProxy.reqMeSubmitNormalMap(data),
    getSelfSettingsCoBgmCodeArray     : coCategoryId => Users_Model.getSelfSettingsCoBgmCodeArray(coCategoryId),
    playCoBgmWithWar                  : params => Sounds_SoundPlayer.playCoBgmWithWar(params),
    playShortSfx                      : code => Sounds_SoundPlayer.playShortSfx(code),
    checkAndCallLater                 : () => Timer_TimerModel.checkAndCallLater(),
    applyIdleState                    : planner => ActionPlanners_States_Idle.Idle.getInstance().apply(planner),
    getText                           : textType => Lang_Utils.getText(textType),
};

let _runtimeAdapter                           : WarSessionControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall                                : (() => void) | null = null;
let _activeScene                              : ActiveWarScene | null = null;
let _sceneGeneration                          = 0;
let _detachModeListeners                      : (() => void) | null = null;
let _activeAutoSaveToken                      : number | null = null;
let _nextAutoSaveToken                        = 0;

function _extractActiveWarScene(scene: AppSessions_SceneTypes.AppScene): ActiveWarScene | null {
    switch (scene.type) {
        case "MultiPlayerWar":
        case "SinglePlayerWar":
        case "ReplayWar":
        case "HalfwayReplayWar":
        case "MapEditorWar":
            return scene;
        default:
            return null;
    }
}

function _isCurrentMapEditorWar(war: MapEditor_Models_MeWar.MeWar, generation: number): boolean {
    return (generation === _sceneGeneration)
        && (_activeScene?.type === "MapEditorWar")
        && (_activeScene.war === war);
}

function _onNotifyTimeTickForMpw(): void {
    if (_activeScene?.type !== "MultiPlayerWar") {
        return;
    }

    const war   = _activeScene.war;
    const warId = war.getWarId();
    if ((warId != null) && (!war.getIsExecutingAction()) && (war.checkIsBoot())) {
        _runtimeAdapter.reqMpwCommonHandleBoot(warId);
    }
}

async function _onNotifyTimeTickForMapEditor(): Promise<void> {
    if (_activeAutoSaveToken != null) {
        return;
    }
    if (_activeScene?.type !== "MapEditorWar") {
        return;
    }

    const autoSaveTime = _runtimeAdapter.getSelfMapEditorAutoSaveTime();
    if ((autoSaveTime == null) || (autoSaveTime <= 0) || (_runtimeAdapter.getServerTimestamp() % autoSaveTime !== 0)) {
        return;
    }

    const war = _activeScene.war;
    if ((!war.getIsMapModified()) || (war.getIsReviewingMap())) {
        return;
    }

    const generation = _sceneGeneration;
    const slotIndex  = war.getMapSlotIndex();
    const token      = ++_nextAutoSaveToken;
    _activeAutoSaveToken = token;

    try {
        const reviewingSlotIndex = await _runtimeAdapter.getReviewingMapSlotIndex();
        if (!_isCurrentMapEditorWar(war, generation)) {
            return;
        }
        if (slotIndex === reviewingSlotIndex) {
            return;
        }

        const mapRawData = await war.serializeForMap();
        if (!_isCurrentMapEditorWar(war, generation)) {
            return;
        }

        const errorCode = await _runtimeAdapter.getCriticalErrorCodeForMapRawData(mapRawData);
        if (!_isCurrentMapEditorWar(war, generation)) {
            return;
        }

        if (errorCode) {
            UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0304));
        } else {
            _runtimeAdapter.reqMeSubmitNormalMap({
                slotIndex                 : slotIndex,
                mapRawData                : mapRawData,
                needReview                : false,
                srcNormalMapIdForAddEvent : war.getSrcNormalMapIdForAddEvent(),
                gridMarkData              : war.getGridMarkData(),
            });
        }
    } catch (error) {
        Logger.warn("WarSessionController map editor auto-save failed.", error);
    } finally {
        if (_activeAutoSaveToken === token) {
            _activeAutoSaveToken = null;
        }
    }
}

function _onNotifyMouseRightButtonClicked(): void {
    if ((_activeScene == null) || ((_activeScene.type !== "MultiPlayerWar") && (_activeScene.type !== "SinglePlayerWar"))) {
        return;
    }

    const war     = _activeScene.war;
    const planner = war.getActionPlanner();
    if (planner == null) {
        return;
    }

    if ((!war.getIsExecutingAction()) && (!planner.checkIsStateRequesting())) {
        _runtimeAdapter.applyIdleState(planner);
    }
}

function _playCoBgmForActiveWar(): void {
    if ((_activeScene == null) || (_activeScene.type === "MapEditorWar")) {
        return;
    }

    const war = _activeScene.war;
    _runtimeAdapter.playCoBgmWithWar({
        war                            : war,
        force                          : false,
        coBgmCodeArrayFromUserSettings : _runtimeAdapter.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}

function _checkCanRunReplayRewind(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean {
    war.setIsAutoReplay(false);

    if (!war.getIsRunning()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0040));
        return false;
    }
    if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0044));
        return false;
    }
    if (war.checkIsInBeginning()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0042));
        return false;
    }
    if (war.getIsTickingReplay()) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        return false;
    }
    return true;
}

function _checkCanRunReplayForward(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean {
    war.setIsAutoReplay(false);

    if (!war.getIsRunning()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0040));
        return false;
    }
    if (war.getIsExecutingAction()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0044));
        return false;
    }
    if (war.checkIsInEnd()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0043));
        return false;
    }
    if (war.getIsTickingReplay()) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
        return false;
    }
    return true;
}

export async function replayRewindAction(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayRewind(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();
    await war.loadPreviousAction();
    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export async function replayRewindTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayRewind(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();
    await war.loadPreviousCheckpoint();
    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export async function replayRewindBegin(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayRewind(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();
    await war.loadCheckpoint(0);
    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export async function replayForwardAction(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayForward(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();
    await war.loadNextAction();
    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export async function replayForwardTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayForward(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();
    await war.loadNextCheckpoint();
    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export async function replayForwardEnd(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean> {
    if (!_checkCanRunReplayForward(war)) {
        return false;
    }

    await _runtimeAdapter.checkAndCallLater();

    UiBridges_AppUiBridge.openBlock({
        title   : _runtimeAdapter.getText(Lang_TextType.TextType.B0088),
        content : _runtimeAdapter.getText(Lang_TextType.TextType.A0040),
    });
    try {
        await war.loadCheckpoint(war.getAllCheckpointInfoArray().length - 1);
    } finally {
        UiBridges_AppUiBridge.closeBlock();
    }

    await _runtimeAdapter.checkAndCallLater();
    return true;
}

export function replayPlay(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean {
    if (war.checkIsInEnd()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0041));
        return false;
    }

    war.setIsAutoReplay(true);
    return true;
}

export function replayPause(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    war.setIsAutoReplay(false);
}

export function replayTogglePlayPause(war: ReplayWar_Model_RwWarBase.RwWarBase): void {
    if (!war.getIsAutoReplay()) {
        replayPlay(war);
    } else {
        replayPause(war);
    }
}

export function replayPlaySingleAction(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean {
    if (war.checkIsInEnd()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0041));
        return false;
    }

    war.setIsAutoReplay(true);
    war.setIsAutoReplay(false);
    return true;
}

function _runReplayCommandFromKeyboard(promise: Promise<boolean>): void {
    promise.catch(error => {
        Logger.warn("WarSessionController replay keyboard command failed.", error);
    });
}

function _onReplayKeyboard(data: Keyboard_KbTypes.EventData): void {
    if (data.isHandled) {
        return;
    }
    if ((_activeScene == null) || ((_activeScene.type !== "ReplayWar") && (_activeScene.type !== "HalfwayReplayWar"))) {
        return;
    }

    const war       = _activeScene.war;
    const newKeys   = data.newKeys;
    const hasKeyAlt = data.allKeys.has(Keyboard_KbTypes.KeyCode.Alt);
    if (newKeys.has(Keyboard_KbTypes.KeyCode.Num3)) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        data.isHandled = true;

        if (hasKeyAlt) {
            _runReplayCommandFromKeyboard(replayRewindBegin(war));
        } else {
            _runReplayCommandFromKeyboard(replayForwardEnd(war));
        }
    } else if (newKeys.has(Keyboard_KbTypes.KeyCode.Num2)) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        data.isHandled = true;

        if (hasKeyAlt) {
            _runReplayCommandFromKeyboard(replayRewindTurn(war));
        } else {
            _runReplayCommandFromKeyboard(replayForwardTurn(war));
        }
    } else if (newKeys.has(Keyboard_KbTypes.KeyCode.Num1)) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        data.isHandled = true;

        if (hasKeyAlt) {
            _runReplayCommandFromKeyboard(replayRewindAction(war));
        } else {
            _runReplayCommandFromKeyboard(replayForwardAction(war));
        }
    } else if (newKeys.has(Keyboard_KbTypes.KeyCode.Whitespace)) {
        _runtimeAdapter.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        data.isHandled = true;

        if (data.allKeys.has(Keyboard_KbTypes.KeyCode.Shift)) {
            replayPlaySingleAction(war);
        } else {
            replayTogglePlayPause(war);
        }
    }
}

function _attachModeListeners(scene: ActiveWarScene): () => void {
    switch (scene.type) {
        case "MultiPlayerWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "TimeTick",                   callback : _onNotifyTimeTickForMpw },
                { type : "MouseRightButtonClicked",    callback : _onNotifyMouseRightButtonClicked },
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
            ], null);
        case "SinglePlayerWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "MouseRightButtonClicked",    callback : _onNotifyMouseRightButtonClicked },
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
                { type : "SpwRetractStateLoaded",      callback : _playCoBgmForActiveWar },
            ], null);
        case "ReplayWar":
        case "HalfwayReplayWar": {
            const detachNotify = Notifications_Dispatcher.addEventListeners([
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
            ], null);
            const detachKeyboard = Keyboard_KbManager.addListener(_onReplayKeyboard, null, 1);
            return () => {
                detachNotify();
                detachKeyboard();
            };
        }
        case "MapEditorWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "TimeTick", callback : _onNotifyTimeTickForMapEditor },
            ], null);
    }
}

function _clearActiveScene(): void {
    ++_sceneGeneration;
    _activeAutoSaveToken = null;
    const detach = _detachModeListeners;
    _detachModeListeners = null;
    _activeScene         = null;
    detach?.();
}

function _syncScene(scene: AppSessions_SceneTypes.AppScene): void {
    const nextActiveScene = _extractActiveWarScene(scene);
    if ((nextActiveScene?.type === _activeScene?.type) && (nextActiveScene?.war === _activeScene?.war)) {
        return;
    }

    _clearActiveScene();
    if (nextActiveScene == null) {
        return;
    }

    _activeScene         = nextActiveScene;
    _detachModeListeners = _attachModeListeners(nextActiveScene);
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const unsubscribeScene = AppSessions_SceneStore.subscribe(snapshot => {
        _syncScene(snapshot.scene);
    });
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        unsubscribeScene();
        _clearActiveScene();
    };
    _uninstall = uninstall;

    _syncScene(AppSessions_SceneStore.getCurrentScene());
    return uninstall;
}

export function getActiveWar(): BaseWar_Model_War.War | null {
    return _activeScene?.war ?? null;
}

export function setRuntimeAdapterForTest(adapter: Partial<WarSessionControllerRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _clearActiveScene();
    _runtimeAdapter = _defaultRuntimeAdapter;
}

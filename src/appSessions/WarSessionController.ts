import {
    AppSessions_ActiveWarStore,
    Geometries_Utils_BoardViewTransform,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    Logger,
    MapEditor_Models_MeHelpers,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    MultiPlayerWar_Model_MpwProxy,
    Notifications_Dispatcher,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Model,
    WarTypes_Constants,
    type AppSessions_NavigationTypes,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type Geometries_Constants,
    type MapEditor_Models_MeWar,
    type Notifications_Mapping,
    type ReplayWar_Model_RwWarBase,
    type Utils_ClientErrorCode,
    type Utils_ServerErrorCode,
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
    checkAndCallLater                 : () => Promise<void>;
    getText                           : (textType: Lang_TextType.TextType) => string;
    getErrorText                      : (errorCode: Utils_ServerErrorCode.ServerErrorCode | Utils_ClientErrorCode.ClientErrorCode) => string;
    saveBoardViewTransformId          : (war: BaseWar_Model_War.War, transformId: Geometries_Constants.BoardViewTransformId) => void;
    gotoLobby                         : () => void;
    gotoMyWarListPanel                : (warType: WarTypes_Constants.WarTypeId) => void;
}

const _defaultRuntimeAdapter: WarSessionControllerRuntimeAdapter = {
    reqMpwCommonHandleBoot            : warId => MultiPlayerWar_Model_MpwProxy.reqMpwCommonHandleBoot(warId),
    getSelfMapEditorAutoSaveTime      : () => Users_Model.getSelfMapEditorAutoSaveTime(),
    getServerTimestamp                : () => Timer_TimerModel.getServerTimestamp(),
    getReviewingMapSlotIndex          : () => MapEditor_Models_MeModel.getReviewingMapSlotIndex(),
    getCriticalErrorCodeForMapRawData : mapRawData => MapEditor_Models_MeHelpers.getCriticalErrorCodeForMapRawData(mapRawData),
    reqMeSubmitNormalMap              : data => MapEditor_Models_MeProxy.reqMeSubmitNormalMap(data),
    getSelfSettingsCoBgmCodeArray     : coCategoryId => Users_Model.getSelfSettingsCoBgmCodeArray(coCategoryId),
    playCoBgmWithWar                  : params => Sounds_SoundPlayer.playCoBgmWithWar(params),
    checkAndCallLater                 : () => Timer_TimerModel.checkAndCallLater(),
    getText                           : textType => Lang_Utils.getText(textType),
    getErrorText                      : errorCode => Lang_Utils.getErrorText(errorCode),
    saveBoardViewTransformId          : (war, transformId) => Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, transformId),
    gotoLobby                         : () => Helpers_GameFlow.gotoLobby(),
    gotoMyWarListPanel                : warType => Helpers_GameFlow.gotoMyWarListPanel(warType),
};

let _runtimeAdapter                           : WarSessionControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall                                : (() => void) | null = null;
let _activeEntry                              : AppSessions_NavigationTypes.ActiveWarEntry | null = null;
let _entryGeneration                          = 0;
let _detachModeListeners                      : (() => void) | null = null;
let _activeMapSaveToken                       : number | null = null;
let _nextMapSaveToken                         = 0;

function _isCurrentMapEditorWar(war: MapEditor_Models_MeWar.MeWar, generation: number): boolean {
    return (generation === _entryGeneration)
        && (_activeEntry?.kind === "MapEditorWar")
        && (_activeEntry.war === war);
}

function _onNotifyTimeTickForMpw(): void {
    if (_activeEntry?.kind !== "MultiPlayerWar") {
        return;
    }

    const war   = _activeEntry.war;
    const warId = war.getWarId();
    if ((warId != null) && (!war.getIsExecutingAction()) && (war.checkIsBoot())) {
        _runtimeAdapter.reqMpwCommonHandleBoot(warId);
    }
}

export async function saveActiveMapEditorMap(mode: "auto" | "manual"): Promise<boolean> {
    if (_activeMapSaveToken != null) {
        return false;
    }
    if (_activeEntry?.kind !== "MapEditorWar") {
        return false;
    }

    const war = _activeEntry.war;
    if (mode === "auto") {
        const autoSaveTime = _runtimeAdapter.getSelfMapEditorAutoSaveTime();
        if ((autoSaveTime == null) || (autoSaveTime <= 0) || (_runtimeAdapter.getServerTimestamp() % autoSaveTime !== 0)) {
            return false;
        }
        if ((!war.getIsMapModified()) || (war.getIsReviewingMap())) {
            return false;
        }
    } else {
        if (war.getIsReviewingMap()) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0273);
            return false;
        }
    }

    const generation = _entryGeneration;
    const slotIndex  = war.getMapSlotIndex();
    const token      = ++_nextMapSaveToken;
    _activeMapSaveToken = token;

    try {
        const reviewingSlotIndex = await _runtimeAdapter.getReviewingMapSlotIndex();
        if (!_isCurrentMapEditorWar(war, generation)) {
            return false;
        }
        if (slotIndex === reviewingSlotIndex) {
            if (mode === "manual") {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0422);
            }
            return false;
        }

        const mapRawData = await war.serializeForMap();
        if (!_isCurrentMapEditorWar(war, generation)) {
            return false;
        }

        const errorCode = await _runtimeAdapter.getCriticalErrorCodeForMapRawData(mapRawData);
        if (!_isCurrentMapEditorWar(war, generation)) {
            return false;
        }

        if (errorCode) {
            UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0304));
            return false;
        }

        _runtimeAdapter.reqMeSubmitNormalMap({
            slotIndex                 : slotIndex,
            mapRawData                : mapRawData,
            needReview                : false,
            srcNormalMapIdForAddEvent : war.getSrcNormalMapIdForAddEvent(),
            gridMarkData              : war.getGridMarkData(),
        });
        return true;
    } catch (error) {
        if (mode === "auto") {
            Logger.warn("WarSessionController map editor auto-save failed.", error);
        } else {
            Logger.warn("WarSessionController map editor manual save failed.", error);
        }
        return false;
    } finally {
        if (_activeMapSaveToken === token) {
            _activeMapSaveToken = null;
        }
    }
}

function _onNotifyTimeTickForMapEditor(): void {
    void saveActiveMapEditorMap("auto");
}

function _onNotifyMsgSpmCreateSfw(payload: Notifications_Mapping.Mapping["MsgSpmCreateSfw"]): void {
    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);

    if (_activeEntry?.kind !== "SinglePlayerWar") {
        return;
    }

    const war  = _activeEntry.war;
    const data = payload.msg;
    if (war.getSaveSlotIndex() == null) {
        war.setSaveSlotIndex(Helpers_Misc.getExisted(data.getSlotIndex()));
        const warView = war.getView();
        if (warView != null) {
            _runtimeAdapter.saveBoardViewTransformId(war, warView.getBoardViewTransformId());
        }

        if (war.getSaveSlotExtraData() == null) {
            war.setSaveSlotExtraData(data.getExtraData() ?? null);
        }
    }
}

function _onNotifySpwSaveWarSucceeded(): void {
    UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0073));
}

function _onNotifyMsgMeSubmitNormalMap(payload: Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]): void {
    if (_activeEntry?.kind !== "MapEditorWar") {
        return;
    }

    const war       = _activeEntry.war;
    const data      = payload.msg;
    const slotIndex = data.getSlotIndex();
    if ((slotIndex != null) && (slotIndex !== war.getMapSlotIndex())) {
        return;
    }

    if (!data.getNeedReview()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0085));
    } else {
        const errorCode = data.getMapRawDataErrorCode();
        if (errorCode) {
            UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0197));
            UiBridges_AppUiBridge.showToast(_runtimeAdapter.getErrorText(errorCode as Utils_ClientErrorCode.ClientErrorCode));
        } else {
            UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0244));
        }
    }

    war.setIsMapModified(false);
}

function _onNotifyMsgMmReviewMap(payload: Notifications_Mapping.Mapping["MsgMmReviewMap"]): void {
    if (_activeEntry?.kind !== "MapEditorWar") {
        return;
    }

    const data = payload.msg;
    if (data.getIsAccept()) {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0092));
    } else {
        UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0093));
    }
    _runtimeAdapter.gotoLobby();
}

function _onNotifyMsgMeDeleteSlot(): void {
    if (_activeEntry?.kind !== "MapEditorWar") {
        return;
    }

    UiBridges_AppUiBridge.showToast(_runtimeAdapter.getText(Lang_TextType.TextType.A0081));
    _runtimeAdapter.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me);
}

function _onNotifyMeMapRawDataSaved(): void {
    if (_activeEntry?.kind !== "MapEditorWar") {
        return;
    }

    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
}

function _playCoBgmForActiveWar(): void {
    if ((_activeEntry == null) || (_activeEntry.kind === "MapEditorWar")) {
        return;
    }

    const war = _activeEntry.war;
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

function _attachModeListeners(entry: AppSessions_NavigationTypes.ActiveWarEntry): () => void {
    switch (entry.kind) {
        case "MultiPlayerWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "TimeTick",                   callback : _onNotifyTimeTickForMpw },
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
            ], null);
        case "SinglePlayerWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
                { type : "SpwRetractStateLoaded",      callback : _playCoBgmForActiveWar },
                { type : "MsgSpmCreateSfw",            callback : _onNotifyMsgSpmCreateSfw },
                { type : "MsgSpmSaveScw",              callback : _onNotifySpwSaveWarSucceeded },
                { type : "MsgSpmSaveSfw",              callback : _onNotifySpwSaveWarSucceeded },
                { type : "MsgSpmSaveSrw",              callback : _onNotifySpwSaveWarSucceeded },
                { type : "MsgCampaignSaveWar",         callback : _onNotifySpwSaveWarSucceeded },
                { type : "MsgRlwSaveWar",              callback : _onNotifySpwSaveWarSucceeded },
            ], null);
        case "ReplayWar":
        case "HalfwayReplayWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "BwPlayerIndexInTurnChanged", callback : _playCoBgmForActiveWar },
                { type : "BwCoUsingSkillTypeChanged",  callback : _playCoBgmForActiveWar },
            ], null);
        case "MapEditorWar":
            return Notifications_Dispatcher.addEventListeners([
                { type : "TimeTick",                   callback : _onNotifyTimeTickForMapEditor },
                { type : "MsgMeSubmitNormalMap",       callback : _onNotifyMsgMeSubmitNormalMap },
                { type : "MsgMmReviewMap",             callback : _onNotifyMsgMmReviewMap },
                { type : "MsgMeDeleteSlot",            callback : _onNotifyMsgMeDeleteSlot },
                { type : "MsgCmSetCampaignMapRawData", callback : _onNotifyMeMapRawDataSaved },
                { type : "MsgRmSetLevelMapRawData",    callback : _onNotifyMeMapRawDataSaved },
            ], null);
    }
}

function _clearActiveEntry(): void {
    ++_entryGeneration;
    _activeMapSaveToken = null;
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
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        unsubscribeActiveWar();
        _clearActiveEntry();
    };
    _uninstall = uninstall;

    _syncActiveWar(AppSessions_ActiveWarStore.getActiveWar());
    return uninstall;
}

export function getActiveWar(): BaseWar_Model_War.War | null {
    return _activeEntry?.war ?? null;
}

export function setRuntimeAdapterForTest(adapter: Partial<WarSessionControllerRuntimeAdapter> | null): void {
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

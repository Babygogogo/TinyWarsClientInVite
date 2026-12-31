import {
    Networks_Manager,
    Notifications_Dispatcher,
    Helpers_Misc,
    Networks_MessageCodes,
    Wars_Constants,
    MultiPlayerWar_Model_MpwModel,
    type BaseWar_Model_War,
} from "../../internal.ts";
import type { GridIdAndMarkTypeId } from "../../proto/schema/CommonProto/Structure/GridIdAndMarkTypeId.ts";
import type { WoContainer } from "../../proto/schema/CommonProto/WarOperation/WoContainer.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwCommonGetWarTimestamp,             callback : _onPushMsgMpwCommonGetWarTimestamp },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwCommonBroadcastGameStart,          callback : _onPushMsgMpwCommonBroadcastGameStart },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwCommonMarkGrid,                    callback : _onPushMsgMpwCommonMarkGrid },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwCommonSetHiddenGridMarkTypeIdList, callback : _onPushMsgMpwCommonSetHiddenGridMarkTypeIdList },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwCommonSetGridMarkList,             callback : _onPushMsgMpwCommonSetGridMarkList },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwExecuteWarOperation,               callback : _onPushMsgMpwExecuteWarOperation },
    ], null);
}

export async function reqMpwCommonGetJoinedMpwIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetJoinedMpwIdArray"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetJoinedMpwIdArray", () => {}, options);
    if (res.ok) {
        MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetJoinedMpwIdArray(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonGetJoinedMpwIdArray", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonGetWarTimestamp(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarTimestamp"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetWarTimestamp", c => {
        c.setWarId(warId);
    }, options);
    if (res.ok) {
        _applyMsgMpwCommonGetWarTimestamp(res.data);
    }
    return res;
}
function _applyMsgMpwCommonGetWarTimestamp(data: Networks_Manager.ResponseMapping["MsgMpwCommonGetWarTimestamp"]): void {
    MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetWarTimestamp(data);
    Notifications_Dispatcher.dispatch("MsgMpwCommonGetWarTimestamp", { msg: data });
}
function _onPushMsgMpwCommonGetWarTimestamp(data: Networks_Manager.ResponseMapping["MsgMpwCommonGetWarTimestamp"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwCommonGetWarTimestamp(data);
    }
}

async function _onPushMsgMpwCommonBroadcastGameStart(data: Networks_Manager.ResponseMapping["MsgMpwCommonBroadcastGameStart"]): Promise<void> {
    Notifications_Dispatcher.dispatch("MsgMpwCommonBroadcastGameStart", { msg : data });
    await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonBroadcastGameStart(data);
}

export async function reqMpwCommonGetWarTimestampArray(warIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarTimestampArray"]>> {
    return Networks_Manager.request("MsgMpwCommonGetWarTimestampArray", c => {
        c.setWarIdArray([...warIdArray]);
    }, options);
}

export async function reqMpwCommonGetWarSettingsArray(warIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarSettingsArray"]>> {
    return Networks_Manager.request("MsgMpwCommonGetWarSettingsArray", c => {
        c.setWarIdArray([...warIdArray]);
    }, options);
}

export async function reqMpwCommonGetWarProgressInfoArray(warIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarProgressInfoArray"]>> {
    return Networks_Manager.request("MsgMpwCommonGetWarProgressInfoArray", c => {
        c.setWarIdArray([...warIdArray]);
    }, options);
}

export async function reqMpwCommonContinueWar(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonContinueWar"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonContinueWar", c => {
        c.setWarId(warId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonContinueWar(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonContinueWar", { msg: res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMpwCommonContinueWarFailed", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonSyncWar(war: BaseWar_Model_War.War, requestType: Wars_Constants.SyncRequestTypeId, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonSyncWar"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonSyncWar", c => {
        c.setWarId(war.getWarId());
        c.setExecutedActionsCount(war.getExecutedOperationManager().getExecutedOperationsCount());
        c.setRequestType(requestType);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        MultiPlayerWar_Model_MpwModel.updateOnPlayerSyncWar(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonSyncWar", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonGetWarSettings(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarSettings"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetWarSettings", c => {
        c.setWarId(warId);
    }, options);
    if (res.ok) {
        await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetWarSettings(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonGetWarSettings", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonGetWarProgressInfo(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarProgressInfo"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetWarProgressInfo", c => {
        c.setWarId(warId);
    }, options);
    if (res.ok) {
        await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetWarProgressInfo(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonGetWarProgressInfo", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonMarkGrid(warId: number, gridIdArrayForAddMark: number[], gridIdArrayForDeleteMark: number[], markTypeId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonMarkGrid"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonMarkGrid", c => {
        c.setWarId(warId);
        c.setGridIdArrayForAddMark(gridIdArrayForAddMark);
        c.setGridIdArrayForDeleteMark(gridIdArrayForDeleteMark);
        c.setMarkTypeId(markTypeId);
    }, options);
    if (res.ok) {
        _applyMsgMpwCommonMarkGrid(res.data);
    }
    return res;
}
function _applyMsgMpwCommonMarkGrid(data: Networks_Manager.ResponseMapping["MsgMpwCommonMarkGrid"]): void {
    MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonMarkGrid(data);
    Notifications_Dispatcher.dispatch("MsgMpwCommonMarkTile", { msg: data });
}
function _onPushMsgMpwCommonMarkGrid(data: Networks_Manager.ResponseMapping["MsgMpwCommonMarkGrid"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwCommonMarkGrid(data);
    }
}

export async function reqMpwCommonSetHiddenGridMarkTypeIdList(warId: number, hiddenGridMarkTypeIdList: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonSetHiddenGridMarkTypeIdList"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonSetHiddenGridMarkTypeIdList", c => {
        c.setWarId(warId);
        c.setHiddenGridMarkTypeIdList(hiddenGridMarkTypeIdList);
    }, options);
    if (res.ok) {
        _applyMsgMpwCommonSetHiddenGridMarkTypeIdList(res.data);
    }
    return res;
}
function _applyMsgMpwCommonSetHiddenGridMarkTypeIdList(data: Networks_Manager.ResponseMapping["MsgMpwCommonSetHiddenGridMarkTypeIdList"]): void {
    MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonSetHiddenGridMarkTypeIdList(data);
    Notifications_Dispatcher.dispatch("MsgMpwCommonSetPlayerIndexesForShowMarkedGrid", { msg: data });
}
function _onPushMsgMpwCommonSetHiddenGridMarkTypeIdList(data: Networks_Manager.ResponseMapping["MsgMpwCommonSetHiddenGridMarkTypeIdList"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwCommonSetHiddenGridMarkTypeIdList(data);
    }
}

export async function reqMpwCommonSetGridMarkList(warId: number, list: GridIdAndMarkTypeId[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonSetGridMarkList"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonSetGridMarkList", c => {
        c.setWarId(warId);
        c.setGridMarkList(list);
    }, options);
    if (res.ok) {
        _applyMsgMpwCommonSetGridMarkList(res.data);
    }
    return res;
}
function _applyMsgMpwCommonSetGridMarkList(data: Networks_Manager.ResponseMapping["MsgMpwCommonSetGridMarkList"]): void {
    MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonSetGridMarkList(data);
    Notifications_Dispatcher.dispatch("MsgMpwCommonSetGridMarkList", { msg: data });
}
function _onPushMsgMpwCommonSetGridMarkList(data: Networks_Manager.ResponseMapping["MsgMpwCommonSetGridMarkList"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwCommonSetGridMarkList(data);
    }
}

export async function reqMpwCommonGetHalfwayReplayData(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetHalfwayReplayData"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetHalfwayReplayData", c => {
        c.setWarId(warId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetHalfwayReplayData(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwGetHalfwayReplayData", { msg: res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMpwGetHalfwayReplayDataFailed", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonGetUnitStatistics(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetUnitStatistics"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonGetUnitStatistics", c => {
        c.setWarId(warId);
    }, options);
    if (res.ok) {
        await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetUnitStatistics(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwCommonGetUnitStatistics", { msg: res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMpwCommonGetUnitStatisticsFailed", { msg: res.data });
    }
    return res;
}

export async function reqMpwCommonHandleBoot(warId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonHandleBoot"]>> {
    const res = await Networks_Manager.request("MsgMpwCommonHandleBoot", c => {
        c.setWarId(warId);
    }, Networks_Manager.mergeRpcRequestOptions({ silentErrorToast : true }, options));
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMpwCommonHandleBoot", { msg: res.data });
    }
    return res;
}

export async function reqMpwExecuteWarOperation(war: BaseWar_Model_War.War, actionContainer: WoContainer, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwExecuteWarOperation"]>> {
    const res = await Networks_Manager.request("MsgMpwExecuteWarOperation", c => {
        c.setWarId(war.getWarId());
        c.setActionContainer(actionContainer);
    }, options);
    if (res.ok) {
        _applyMsgMpwExecuteWarOperation(res.data);
    }
    return res;
}
function _applyMsgMpwExecuteWarOperation(data: Networks_Manager.ResponseMapping["MsgMpwExecuteWarOperation"]): void {
    MultiPlayerWar_Model_MpwModel.updateOnMsgMpwExecuteWarOperation(Helpers_Misc.getExisted(data.getActionContainer()), Helpers_Misc.getExisted(data.getWarId()));
    Notifications_Dispatcher.dispatch("MsgMpwExecuteWarOperation", { msg: data });
}
function _onPushMsgMpwExecuteWarOperation(data: Networks_Manager.ResponseMapping["MsgMpwExecuteWarOperation"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwExecuteWarOperation(data);
    }
}

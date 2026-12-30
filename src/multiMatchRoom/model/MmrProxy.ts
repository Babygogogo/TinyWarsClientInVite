import {
    Networks_Manager,
    Notifications_Dispatcher,
    Helpers_Misc,
    Networks_MessageCodes,
    MultiMatchRoom_Model_MmrModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrGetMaxConcurrentCount,     callback : _onPushMsgMmrGetMaxConcurrentCount },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrGetRoomPublicInfo,         callback : _onPushMsgMmrGetRoomPublicInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrGetJoinedRoomIdArray,      callback : _onPushMsgMmrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrSetBannedCoIdArray,        callback : _onPushMsgMmrSetBannedCoIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrSetMaxConcurrentCount,     callback : _onPushMsgMmrSetMaxConcurrentCount },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrGetBannedNormalMapIdArray, callback : _onPushMsgMmrGetBannedNormalMapIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrSetBannedNormalMapIdArray, callback : _onPushMsgMmrSetBannedNormalMapIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrGetBootTimerDaysRange,     callback : _onPushMsgMmrGetBootTimerDaysRange },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrSetBootTimerDaysRange,     callback : _onPushMsgMmrSetBootTimerDaysRange },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrSetSelfSettings,           callback : _onPushMsgMmrSetSelfSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMmrDeleteRoomByServer,        callback : _onPushMsgMmrDeleteRoomByServer },
    ]);
}

export async function reqMmrGetMaxConcurrentCount(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetMaxConcurrentCount"]>> {
    const res = await Networks_Manager.request("MsgMmrGetMaxConcurrentCount", () => {}, options);
    if (res.ok) {
        _applyMsgMmrGetMaxConcurrentCount(res.data);
    }
    return res;
}
function _applyMsgMmrGetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMmrGetMaxConcurrentCount"]): void {
    MultiMatchRoom_Model_MmrModel.setMaxConcurrentCount(false, Helpers_Misc.getExisted(data.getMaxCountForStd()));
    MultiMatchRoom_Model_MmrModel.setMaxConcurrentCount(true, Helpers_Misc.getExisted(data.getMaxCountForFog()));
    Notifications_Dispatcher.dispatch("MsgMmrGetMaxConcurrentCount", { msg: data });
}
function _onPushMsgMmrGetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMmrGetMaxConcurrentCount"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrGetMaxConcurrentCount(data);
    }
}

export async function reqMmrGetBootTimerDaysRange(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetBootTimerDaysRange"]>> {
    const res = await Networks_Manager.request("MsgMmrGetBootTimerDaysRange", () => {}, options);
    if (res.ok) {
        _applyMsgMmrGetBootTimerDaysRange(res.data);
    }
    return res;
}
function _applyMsgMmrGetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMmrGetBootTimerDaysRange"]): void {
    MultiMatchRoom_Model_MmrModel.updateOnMsgMmrGetBootTimerDaysRange(data);
    Notifications_Dispatcher.dispatch("MsgMmrGetBootTimerDaysRange", { msg: data });
}
function _onPushMsgMmrGetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMmrGetBootTimerDaysRange"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrGetBootTimerDaysRange(data);
    }
}

export async function reqMmrSetBootTimerDaysRange(rangeForStd: number[], rangeForFog: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrSetBootTimerDaysRange"]>> {
    const res = await Networks_Manager.request("MsgMmrSetBootTimerDaysRange", c => {
        c.setRangeForStd(rangeForStd);
        c.setRangeForFog(rangeForFog);
    }, options);
    if (res.ok) {
        _applyMsgMmrSetBootTimerDaysRange(res.data);
    }
    return res;
}
function _applyMsgMmrSetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMmrSetBootTimerDaysRange"]): void {
    MultiMatchRoom_Model_MmrModel.updateOnMsgMmrSetBootTimerDaysRange(data);
    Notifications_Dispatcher.dispatch("MsgMmrSetBootTimerDaysRange", { msg: data });
}
function _onPushMsgMmrSetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMmrSetBootTimerDaysRange"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrSetBootTimerDaysRange(data);
    }
}

export async function reqMmrGetRoomPublicInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetRoomPublicInfoArray"]>> {
    return Networks_Manager.request("MsgMmrGetRoomPublicInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMmrGetRoomPublicInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetRoomPublicInfo"]>> {
    const res = await Networks_Manager.request("MsgMmrGetRoomPublicInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgMmrGetRoomPublicInfo(res.data);
    }
    return res;
}
async function _applyMsgMmrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgMmrGetRoomPublicInfo"]): Promise<void> {
    await MultiMatchRoom_Model_MmrModel.updateOnMsgMmrGetRoomPublicInfo(data);
    Notifications_Dispatcher.dispatch("MsgMmrGetRoomPublicInfo", { msg: data });
}
async function _onPushMsgMmrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgMmrGetRoomPublicInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMmrGetRoomPublicInfo(data);
    }
}

export async function reqMmrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMmrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMmrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgMmrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMmrGetJoinedRoomIdArray"]): void {
    MultiMatchRoom_Model_MmrModel.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgMmrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgMmrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMmrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrGetJoinedRoomIdArray(data);
    }
}

export async function reqMmrSetBannedCoIdArray(roomId: number, bannedCoIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrSetBannedCoIdArray"]>> {
    const res = await Networks_Manager.request("MsgMmrSetBannedCoIdArray", c => {
        c.setRoomId(roomId);
        c.setBannedCoIdArray(bannedCoIdArray);
    }, options);
    if (res.ok) {
        await _applyMsgMmrSetBannedCoIdArray(res.data);
    }
    return res;
}
async function _applyMsgMmrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgMmrSetBannedCoIdArray"]): Promise<void> {
    await MultiMatchRoom_Model_MmrModel.updateOnMsgMmrSetBannedCoIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMmrSetBannedCoIdArray", { msg: data });
}
async function _onPushMsgMmrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgMmrSetBannedCoIdArray"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMmrSetBannedCoIdArray(data);
    }
}

export async function reqMmrSetMaxConcurrentCount(maxCountForStd: number, maxCountForFog: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrSetMaxConcurrentCount"]>> {
    const res = await Networks_Manager.request("MsgMmrSetMaxConcurrentCount", c => {
        c.setMaxCountForStd(maxCountForStd);
        c.setMaxCountForFog(maxCountForFog);
    }, options);
    if (res.ok) {
        _applyMsgMmrSetMaxConcurrentCount(res.data);
    }
    return res;
}
function _applyMsgMmrSetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMmrSetMaxConcurrentCount"]): void {
    MultiMatchRoom_Model_MmrModel.setMaxConcurrentCount(false, Helpers_Misc.getExisted(data.getMaxCountForStd()));
    MultiMatchRoom_Model_MmrModel.setMaxConcurrentCount(true, Helpers_Misc.getExisted(data.getMaxCountForFog()));
    Notifications_Dispatcher.dispatch("MsgMmrSetMaxConcurrentCount", { msg: data });
}
function _onPushMsgMmrSetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMmrSetMaxConcurrentCount"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrSetMaxConcurrentCount(data);
    }
}

export async function reqMmrGetBannedNormalMapIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrGetBannedNormalMapIdArray"]>> {
    const res = await Networks_Manager.request("MsgMmrGetBannedNormalMapIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMmrGetBannedNormalMapIdArray(res.data);
    }
    return res;
}
function _applyMsgMmrGetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMmrGetBannedNormalMapIdArray"]): void {
    MultiMatchRoom_Model_MmrModel.updateOnMsgMmrGetBannedNormalMapIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMmrGetBannedNormalMapIdArray", { msg: data });
}
function _onPushMsgMmrGetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMmrGetBannedNormalMapIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrGetBannedNormalMapIdArray(data);
    }
}

export async function reqMmrSetBannedNormalMapIdArray(normalMapIdArrayForStd: number[], normalMapIdArrayForFog: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrSetBannedNormalMapIdArray"]>> {
    const res = await Networks_Manager.request("MsgMmrSetBannedNormalMapIdArray", c => {
        c.setBannedNormalMapIdArrayForStd(normalMapIdArrayForStd);
        c.setBannedNormalMapIdArrayForFog(normalMapIdArrayForFog);
    }, options);
    if (res.ok) {
        _applyMsgMmrSetBannedNormalMapIdArray(res.data);
    }
    return res;
}
function _applyMsgMmrSetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMmrSetBannedNormalMapIdArray"]): void {
    MultiMatchRoom_Model_MmrModel.updateOnMsgMmrSetBannedNormalMapIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMmrSetBannedNormalMapIdArray", { msg: data });
}
function _onPushMsgMmrSetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMmrSetBannedNormalMapIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMmrSetBannedNormalMapIdArray(data);
    }
}

export async function reqMmrSetSelfSettings(roomId: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgMmrSetSelfSettings", c => {
        c.setRoomId(roomId);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        await _applyMsgMmrSetSelfSettings(res.data);
    }
    return res;
}
async function _applyMsgMmrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgMmrSetSelfSettings"]): Promise<void> {
    await MultiMatchRoom_Model_MmrModel.updateOnMsgMmrSetSelfSettings(data);
    Notifications_Dispatcher.dispatch("MsgMmrSetSelfSettings", { msg: data });
}
async function _onPushMsgMmrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgMmrSetSelfSettings"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMmrSetSelfSettings(data);
    }
}

function _onPushMsgMmrDeleteRoomByServer(data: Networks_Manager.ResponseMapping["MsgMmrDeleteRoomByServer"]): void {
    MultiMatchRoom_Model_MmrModel.updateOnMsgMmrDeleteRoomByServer(data);
    Notifications_Dispatcher.dispatch("MsgMmrDeleteRoomByServer", { msg: data });
}

import {
    Networks_Manager,
    Notifications_Dispatcher,
    Helpers_Misc,
    Networks_MessageCodes,
    MultiRankRoom_Model_MrrModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrGetMaxConcurrentCount,     callback : _onPushMsgMrrGetMaxConcurrentCount },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrGetRoomPublicInfo,         callback : _onPushMsgMrrGetRoomPublicInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrGetJoinedRoomIdArray,      callback : _onPushMsgMrrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrSetBannedCoIdArray,        callback : _onPushMsgMrrSetBannedCoIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrSetMaxConcurrentCount,     callback : _onPushMsgMrrSetMaxConcurrentCount },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrGetBannedNormalMapIdArray, callback : _onPushMsgMrrGetBannedNormalMapIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrSetBannedNormalMapIdArray, callback : _onPushMsgMrrSetBannedNormalMapIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrGetBootTimerDaysRange,     callback : _onPushMsgMrrGetBootTimerDaysRange },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrSetBootTimerDaysRange,     callback : _onPushMsgMrrSetBootTimerDaysRange },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrSetSelfSettings,           callback : _onPushMsgMrrSetSelfSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMrrDeleteRoomByServer,        callback : _onPushMsgMrrDeleteRoomByServer },
    ]);
}

export async function reqMrrGetMaxConcurrentCount(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetMaxConcurrentCount"]>> {
    const res = await Networks_Manager.request("MsgMrrGetMaxConcurrentCount", () => {}, options);
    if (res.ok) {
        _applyMsgMrrGetMaxConcurrentCount(res.data);
    }
    return res;
}
function _applyMsgMrrGetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMrrGetMaxConcurrentCount"]): void {
    MultiRankRoom_Model_MrrModel.setMaxConcurrentCount(false, Helpers_Misc.getExisted(data.getMaxCountForStd()));
    MultiRankRoom_Model_MrrModel.setMaxConcurrentCount(true, Helpers_Misc.getExisted(data.getMaxCountForFog()));
    MultiRankRoom_Model_MrrModel.setAdditionalMaxDifferenceInScore(false, data.getAdditionalMaxDifferenceInScoreForStd() ?? 0);
    MultiRankRoom_Model_MrrModel.setAdditionalMaxDifferenceInScore(true, data.getAdditionalMaxDifferenceInScoreForFog() ?? 0);
    Notifications_Dispatcher.dispatch("MsgMrrGetMaxConcurrentCount", { msg: data });
}
function _onPushMsgMrrGetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMrrGetMaxConcurrentCount"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrGetMaxConcurrentCount(data);
    }
}

export async function reqMrrGetBootTimerDaysRange(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetBootTimerDaysRange"]>> {
    const res = await Networks_Manager.request("MsgMrrGetBootTimerDaysRange", () => {}, options);
    if (res.ok) {
        _applyMsgMrrGetBootTimerDaysRange(res.data);
    }
    return res;
}
function _applyMsgMrrGetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMrrGetBootTimerDaysRange"]): void {
    MultiRankRoom_Model_MrrModel.updateOnMsgMrrGetBootTimerDaysRange(data);
    Notifications_Dispatcher.dispatch("MsgMrrGetBootTimerDaysRange", { msg: data });
}
function _onPushMsgMrrGetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMrrGetBootTimerDaysRange"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrGetBootTimerDaysRange(data);
    }
}

export async function reqMrrSetBootTimerDaysRange(rangeForStd: number[], rangeForFog: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrSetBootTimerDaysRange"]>> {
    const res = await Networks_Manager.request("MsgMrrSetBootTimerDaysRange", c => {
        c.setRangeForStd(rangeForStd);
        c.setRangeForFog(rangeForFog);
    }, options);
    if (res.ok) {
        _applyMsgMrrSetBootTimerDaysRange(res.data);
    }
    return res;
}
function _applyMsgMrrSetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMrrSetBootTimerDaysRange"]): void {
    MultiRankRoom_Model_MrrModel.updateOnMsgMrrSetBootTimerDaysRange(data);
    Notifications_Dispatcher.dispatch("MsgMrrSetBootTimerDaysRange", { msg: data });
}
function _onPushMsgMrrSetBootTimerDaysRange(data: Networks_Manager.ResponseMapping["MsgMrrSetBootTimerDaysRange"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrSetBootTimerDaysRange(data);
    }
}

export async function reqMrrGetRoomPublicInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetRoomPublicInfoArray"]>> {
    return Networks_Manager.request("MsgMrrGetRoomPublicInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMrrGetRoomPublicInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetRoomPublicInfo"]>> {
    const res = await Networks_Manager.request("MsgMrrGetRoomPublicInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgMrrGetRoomPublicInfo(res.data);
    }
    return res;
}
async function _applyMsgMrrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgMrrGetRoomPublicInfo"]): Promise<void> {
    await MultiRankRoom_Model_MrrModel.updateOnMsgMrrGetRoomPublicInfo(data);
    Notifications_Dispatcher.dispatch("MsgMrrGetRoomPublicInfo", { msg: data });
}
async function _onPushMsgMrrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgMrrGetRoomPublicInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMrrGetRoomPublicInfo(data);
    }
}

export async function reqMrrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMrrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMrrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgMrrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMrrGetJoinedRoomIdArray"]): void {
    MultiRankRoom_Model_MrrModel.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgMrrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgMrrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMrrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrGetJoinedRoomIdArray(data);
    }
}

export async function reqMrrSetBannedCoIdArray(roomId: number, bannedCoIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrSetBannedCoIdArray"]>> {
    const res = await Networks_Manager.request("MsgMrrSetBannedCoIdArray", c => {
        c.setRoomId(roomId);
        c.setBannedCoIdArray(bannedCoIdArray);
    }, options);
    if (res.ok) {
        await _applyMsgMrrSetBannedCoIdArray(res.data);
    }
    return res;
}
async function _applyMsgMrrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgMrrSetBannedCoIdArray"]): Promise<void> {
    await MultiRankRoom_Model_MrrModel.updateOnMsgMrrSetBannedCoIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMrrSetBannedCoIdArray", { msg: data });
}
async function _onPushMsgMrrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgMrrSetBannedCoIdArray"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMrrSetBannedCoIdArray(data);
    }
}

export async function reqMrrSetMaxConcurrentCount({ maxCountForStd, maxCountForFog, additionalMaxDifferenceInScoreForStd, additionalMaxDifferenceInScoreForFog }: {
    maxCountForStd                          : number;
    maxCountForFog                          : number;
    additionalMaxDifferenceInScoreForStd    : number;
    additionalMaxDifferenceInScoreForFog    : number;
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrSetMaxConcurrentCount"]>> {
    const res = await Networks_Manager.request("MsgMrrSetMaxConcurrentCount", c => {
        c.setMaxCountForStd(maxCountForStd);
        c.setMaxCountForFog(maxCountForFog);
        c.setAdditionalMaxDifferenceInScoreForStd(additionalMaxDifferenceInScoreForStd);
        c.setAdditionalMaxDifferenceInScoreForFog(additionalMaxDifferenceInScoreForFog);
    }, options);
    if (res.ok) {
        _applyMsgMrrSetMaxConcurrentCount(res.data);
    }
    return res;
}
function _applyMsgMrrSetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMrrSetMaxConcurrentCount"]): void {
    MultiRankRoom_Model_MrrModel.setMaxConcurrentCount(false, Helpers_Misc.getExisted(data.getMaxCountForStd()));
    MultiRankRoom_Model_MrrModel.setMaxConcurrentCount(true, Helpers_Misc.getExisted(data.getMaxCountForFog()));
    MultiRankRoom_Model_MrrModel.setAdditionalMaxDifferenceInScore(false, data.getAdditionalMaxDifferenceInScoreForStd() ?? 0);
    MultiRankRoom_Model_MrrModel.setAdditionalMaxDifferenceInScore(true, data.getAdditionalMaxDifferenceInScoreForFog() ?? 0);
    Notifications_Dispatcher.dispatch("MsgMrrSetMaxConcurrentCount", { msg: data });
}
function _onPushMsgMrrSetMaxConcurrentCount(data: Networks_Manager.ResponseMapping["MsgMrrSetMaxConcurrentCount"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrSetMaxConcurrentCount(data);
    }
}

export async function reqMrrGetBannedNormalMapIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrGetBannedNormalMapIdArray"]>> {
    const res = await Networks_Manager.request("MsgMrrGetBannedNormalMapIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMrrGetBannedNormalMapIdArray(res.data);
    }
    return res;
}
function _applyMsgMrrGetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMrrGetBannedNormalMapIdArray"]): void {
    MultiRankRoom_Model_MrrModel.updateOnMsgMrrGetBannedNormalMapIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMrrGetBannedNormalMapIdArray", { msg: data });
}
function _onPushMsgMrrGetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMrrGetBannedNormalMapIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrGetBannedNormalMapIdArray(data);
    }
}

export async function reqMrrSetBannedNormalMapIdArray(normalMapIdArrayForStd: number[], normalMapIdArrayForFog: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrSetBannedNormalMapIdArray"]>> {
    const res = await Networks_Manager.request("MsgMrrSetBannedNormalMapIdArray", c => {
        c.setBannedNormalMapIdArrayForStd(normalMapIdArrayForStd);
        c.setBannedNormalMapIdArrayForFog(normalMapIdArrayForFog);
    }, options);
    if (res.ok) {
        _applyMsgMrrSetBannedNormalMapIdArray(res.data);
    }
    return res;
}
function _applyMsgMrrSetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMrrSetBannedNormalMapIdArray"]): void {
    MultiRankRoom_Model_MrrModel.updateOnMsgMrrSetBannedNormalMapIdArray(data);
    Notifications_Dispatcher.dispatch("MsgMrrSetBannedNormalMapIdArray", { msg: data });
}
function _onPushMsgMrrSetBannedNormalMapIdArray(data: Networks_Manager.ResponseMapping["MsgMrrSetBannedNormalMapIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMrrSetBannedNormalMapIdArray(data);
    }
}

export async function reqMrrSetSelfSettings(roomId: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMrrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgMrrSetSelfSettings", c => {
        c.setRoomId(roomId);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        await _applyMsgMrrSetSelfSettings(res.data);
    }
    return res;
}
async function _applyMsgMrrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgMrrSetSelfSettings"]): Promise<void> {
    await MultiRankRoom_Model_MrrModel.updateOnMsgMrrSetSelfSettings(data);
    Notifications_Dispatcher.dispatch("MsgMrrSetSelfSettings", { msg: data });
}
async function _onPushMsgMrrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgMrrSetSelfSettings"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMrrSetSelfSettings(data);
    }
}

function _onPushMsgMrrDeleteRoomByServer(data: Networks_Manager.ResponseMapping["MsgMrrDeleteRoomByServer"]): void {
    MultiRankRoom_Model_MrrModel.updateOnMsgMrrDeleteRoomByServer(data);
    Notifications_Dispatcher.dispatch("MsgMrrDeleteRoomByServer", { msg: data });
}

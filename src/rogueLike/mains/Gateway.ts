import {
    Helpers_Gzip,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    SinglePlayerWars_ProviderForDualWars,
    type RogueLike_War,
    type SinglePlayerWars_War,
} from "../../internal.ts";
import { S as RlwSubmitLevelClearResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwSubmitLevelClear/S.ts";
import type { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapTimestamp,     callback : _onPushMsgRlwGetMapTimestamp },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwLevelClearValidated, callback : _onPushMsgRlwLevelClearValidated },
    ]);
}

export async function reqRlwGetCampaignInfoArray(rlwCampaignIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetCampaignInfoArray"]>> {
    return Networks_Manager.request("MsgRlwGetCampaignInfoArray", c => {
        c.setRlwCampaignIdArray([...rlwCampaignIdArray]);
    }, options);
}

export async function reqRlwGetCampaignInfo(rlwCampaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetCampaignInfo"]>> {
    const res = await Networks_Manager.request("MsgRlwGetCampaignInfo", c => {
        c.setRlwCampaignId(rlwCampaignId);
    }, options);
    if (res.ok) {
        RogueLike_Mains_Provider.updateOnMsgRlwGetCampaignInfo(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwGetCampaignInfo", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetEnabledCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetEnabledCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgRlwGetEnabledCampaignIdArray", () => {}, options);
    if (res.ok) {
        RogueLike_Mains_Provider.updateOnMsgRlwGetEnabledCampaignIdArray(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwGetEnabledCampaignIdArray", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetMapRawData(rlwCampaignId: number, levelId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetMapRawData"]>> {
    const res = await Networks_Manager.request("MsgRlwGetMapRawData", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetMapRawData(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwGetMapRawData", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetMapRawDataArray(rlwCampaignId: number, levelIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetMapRawDataArray"]>> {
    return Networks_Manager.request("MsgRlwGetMapRawDataArray", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelIdArray([...levelIdArray]);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
}

export async function reqRlwGetMapTimestamp(rlwCampaignId: number, levelId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetMapTimestamp"]>> {
    const res = await Networks_Manager.request("MsgRlwGetMapTimestamp", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
    }, options);
    if (res.ok) {
        await _applyMsgRlwGetMapTimestamp(res.data);
    }
    return res;
}
async function _applyMsgRlwGetMapTimestamp(data: Networks_Manager.ResponseMapping["MsgRlwGetMapTimestamp"]): Promise<void> {
    await RogueLike_Mains_Provider.updateOnMsgRlwGetMapTimestamp(data);
    Notifications_Dispatcher.dispatch("MsgRlwGetMapTimestamp", { msg : data });
}
async function _onPushMsgRlwGetMapTimestamp(data: Networks_Manager.ResponseMapping["MsgRlwGetMapTimestamp"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgRlwGetMapTimestamp(data);
    }
}

export async function reqRlwGetAllMapTimestampArray(rlwCampaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetAllMapTimestampArray"]>> {
    const res = await Networks_Manager.request("MsgRlwGetAllMapTimestampArray", c => {
        c.setRlwCampaignId(rlwCampaignId);
    }, options);
    if (res.ok) {
        const syncRes = await RogueLike_Mains_Provider.updateOnMsgRlwGetAllMapTimestampArray(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgRlwGetAllMapTimestampArray", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetLeaderboard(rlwCampaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetLeaderboard"]>> {
    const res = await Networks_Manager.request("MsgRlwGetLeaderboard", c => {
        c.setRlwCampaignId(rlwCampaignId);
    }, options);
    if (res.ok) {
        RogueLike_Mains_Provider.updateOnMsgRlwGetLeaderboard(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwGetLeaderboard", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetUserSaveTimestamps(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetUserSaveTimestamps"]>> {
    const res = await Networks_Manager.request("MsgRlwGetUserSaveTimestamps", () => {}, options);
    if (res.ok) {
        const syncRes = await RogueLike_Mains_Provider.updateOnMsgRlwGetUserSaveTimestamps(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgRlwGetUserSaveTimestamps", { msg : res.data });
    }
    return res;
}

export async function reqRlwGetUserSaveFullData(needWorldSave: boolean, needWarSave: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwGetUserSaveFullData"]>> {
    const res = await Networks_Manager.request("MsgRlwGetUserSaveFullData", c => {
        c.setNeedWorldSave(needWorldSave);
        c.setNeedWarSave(needWarSave);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetUserSaveFullData(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwGetUserSaveFullData", { msg : res.data });
    }
    return res;
}

export async function reqRlwStartRun(rlwCampaignId: number, coId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwStartRun"]>> {
    const res = await Networks_Manager.request("MsgRlwStartRun", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setCoId(coId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwStartRun(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwStartRun", { msg : res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgRlwStartRunFailed", { msg : res.data });
    }
    return res;
}

export async function reqRlwAbandonRun(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwAbandonRun"]>> {
    const res = await Networks_Manager.request("MsgRlwAbandonRun", () => {}, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwAbandonRun(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwAbandonRun", { msg : res.data });
    }
    return res;
}

export async function reqRlwStartLevel({ levelId, difficultyId, unitAndTileSkinIdArray, slotExtraData }: {
    levelId?               : number;
    difficultyId           : number;
    unitAndTileSkinIdArray : number[];
    slotExtraData?         : SpmWarSaveSlotExtraData;
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwStartLevel"]>> {
    const res = await Networks_Manager.request("MsgRlwStartLevel", c => {
        c.setLevelId(levelId);
        c.setDifficultyId(difficultyId);
        c.setUnitAndTileSkinIdArray(unitAndTileSkinIdArray);
        c.setSlotExtraData(slotExtraData);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwStartLevel(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwStartLevel", { msg : res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgRlwStartLevelFailed", { msg : res.data });
    }
    return res;
}

export async function reqRlwSaveWar(war: SinglePlayerWars_War.War, extraData: SpmWarSaveSlotExtraData, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwSaveWar"]>> {
    const innerWar          = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
    const compressedWarData = Helpers_Gzip.compress((innerWar ?? war).serialize().encode());
    RogueLike_Mains_Provider.setPendingSaveWarPayload(compressedWarData);
    const res = await Networks_Manager.request("MsgRlwSaveWar", c => {
        c.setCompressedWarData(compressedWarData);
        c.setExtraData(extraData);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwSaveWar(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwSaveWar", { msg : res.data });
    } else {
        RogueLike_Mains_Provider.clearPendingSaveWarPayload();
        if (res.data != null) {
            Notifications_Dispatcher.dispatch("MsgRlwSaveWarFailed", { msg : res.data });
        }
    }
    return res;
}

export async function reqRlwSubmitLevelClear(war: RogueLike_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwSubmitLevelClear"]>> {
    const innerWar = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war) as RogueLike_War.War | null;
    RogueLike_Mains_Provider.setIsAwaitingValidation(true);
    const res = await Networks_Manager.request("MsgRlwSubmitLevelClear", c => {
        c.setWarData((innerWar ?? war).serializeForValidation());
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgRlwSubmitLevelClear", { msg : res.data });
    } else if (res.reason === "disconnected") {
        // Leave _isAwaitingValidation = true so recoverOnReconnect() handles recovery.
    } else if (res.reason === "serverError") {
        const msg = res.data ?? (() => {
            const fallback = new RlwSubmitLevelClearResponse();
            fallback.setErrorCode(res.errorCode);
            return fallback;
        })();
        Notifications_Dispatcher.dispatch("MsgRlwSubmitLevelClearFailed", { msg : msg });
    } else {
        RogueLike_Mains_Provider.setIsAwaitingValidation(false);
        RogueLike_Mains_Provider.releaseValidationBlock();
    }
    return res;
}

export async function reqRlwConfirmLevelClear(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwConfirmLevelClear"]>> {
    const res = await Networks_Manager.request("MsgRlwConfirmLevelClear", () => {}, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwConfirmLevelClear(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwConfirmLevelClear", { msg : res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgRlwConfirmLevelClearFailed", { msg : res.data });
    }
    return res;
}

export async function reqRlwDiscardPendingLevelClear(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwDiscardPendingLevelClear"]>> {
    const res = await Networks_Manager.request("MsgRlwDiscardPendingLevelClear", () => {}, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwDiscardPendingLevelClear(res.data);
        Notifications_Dispatcher.dispatch("MsgRlwDiscardPendingLevelClear", { msg : res.data });
    }
    return res;
}

export async function reqRlwClaimTalentReward(talentId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwClaimTalentReward"]>> {
    const res = await Networks_Manager.request("MsgRlwClaimTalentReward", c => {
        c.setTalentId(talentId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwClaimTalentReward", { msg : res.data });
    }
    return res;
}

export async function reqRlwShopBuyTalent(slotIndex: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwShopBuyTalent"]>> {
    const res = await Networks_Manager.request("MsgRlwShopBuyTalent", c => {
        c.setSlotIndex(slotIndex);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyTalent", { msg : res.data });
    }
    return res;
}

export async function reqRlwShopBuyOwnedTalent(talentId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwShopBuyOwnedTalent"]>> {
    const res = await Networks_Manager.request("MsgRlwShopBuyOwnedTalent", c => {
        c.setTalentId(talentId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyOwnedTalent", { msg : res.data });
    }
    return res;
}

export async function reqRlwShopBuyUnitAltTalent(talentId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwShopBuyUnitAltTalent"]>> {
    const res = await Networks_Manager.request("MsgRlwShopBuyUnitAltTalent", c => {
        c.setTalentId(talentId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyUnitAltTalent", { msg : res.data });
    }
    return res;
}

export async function reqRlwShopSellTalent(talentId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwShopSellTalent"]>> {
    const res = await Networks_Manager.request("MsgRlwShopSellTalent", c => {
        c.setTalentId(talentId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopSellTalent", { msg : res.data });
    }
    return res;
}

export async function reqRlwShopReroll(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRlwShopReroll"]>> {
    const res = await Networks_Manager.request("MsgRlwShopReroll", () => {}, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(res.data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopReroll", { msg : res.data });
    }
    return res;
}

async function _onPushMsgRlwLevelClearValidated(data: Networks_Manager.ResponseMapping["MsgRlwLevelClearValidated"]): Promise<void> {
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwLevelClearValidatedFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwLevelClearValidated", { msg : data });
    }
}

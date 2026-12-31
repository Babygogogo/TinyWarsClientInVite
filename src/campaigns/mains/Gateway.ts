import {
    Campaigns_Mains_Provider,
    Campaigns_Wars_War,
    Helpers_Gzip,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_War,
    Users_Model,
} from "../../internal.ts";
import type { PlayerCoInfo } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignCreateWar/PlayerCoInfo.ts";
import { S as CampaignCreateWarResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignCreateWar/S.ts";
import type { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCampaignValidateWar,     callback : _onPushMsgCampaignValidateWar },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCampaignGetMapTimestamp, callback : _onPushMsgCampaignGetMapTimestamp },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCampaignGetScore,        callback : _onPushMsgCampaignGetScore },
    ]);
}

export async function reqCampaignCreateWar({ slotIndex, slotExtraData, campaignId, campaignMapId, playerCoInfoArray }: {
    slotIndex           : number;
    slotExtraData       : SpmWarSaveSlotExtraData;
    campaignId          : number;
    campaignMapId       : number;
    playerCoInfoArray   : PlayerCoInfo[];
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignCreateWar"]>> {
    const res = await Networks_Manager.request("MsgCampaignCreateWar", c => {
        c.setSlotIndex(slotIndex);
        c.setSlotExtraData(slotExtraData);
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
        c.setPlayerCoInfoArray(playerCoInfoArray);
    }, options);
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgCampaignCreateWar(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignCreateWar", { msg : res.data });
    } else {
        Notifications_Dispatcher.dispatch("MsgCampaignCreateWarFailed", { msg : res.data ?? new CampaignCreateWarResponse() });
    }
    return res;
}

export async function reqCampaignSaveWar(war: SinglePlayerWars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignSaveWar"]>> {
    const innerWar = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
    const res = await Networks_Manager.request("MsgCampaignSaveWar", c => {
        c.setSlotIndex(war.getSaveSlotIndex());
        c.setSlotExtraData(war.getSaveSlotExtraData());
        c.setCompressedWarData(Helpers_Gzip.compress((innerWar ?? war).serialize().encode()));
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgCampaignSaveWar(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignSaveWar", { msg : res.data });
    }
    return res;
}

export async function reqCampaignValidateWar(war: Campaigns_Wars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignValidateWar"]>> {
    const res = await Networks_Manager.request("MsgCampaignValidateWar", c => {
        c.setWarData(war.serializeForValidation());
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        _applyMsgCampaignValidateWar(res.data);
    }
    return res;
}
function _applyMsgCampaignValidateWar(data: Networks_Manager.ResponseMapping["MsgCampaignValidateWar"]): void {
    Users_Model.updateOnMsgCampaignValidateWar(data);
    Notifications_Dispatcher.dispatch("MsgCampaignValidateWar", { msg : data });
}
function _onPushMsgCampaignValidateWar(data: Networks_Manager.ResponseMapping["MsgCampaignValidateWar"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCampaignValidateWar(data);
    }
}

export async function reqCampaignGetCampaignInfoArray(campaignIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetCampaignInfoArray"]>> {
    return Networks_Manager.request("MsgCampaignGetCampaignInfoArray", c => {
        c.setCampaignIdArray([...campaignIdArray]);
    }, options);
}

export async function reqCampaignGetCampaignInfo(campaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetCampaignInfo"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetCampaignInfo", c => {
        c.setCampaignId(campaignId);
    }, options);
    if (res.ok) {
        Campaigns_Mains_Provider.updateOnMsgCampaignGetCampaignInfo(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetCampaignInfo", { msg : res.data });
    }
    return res;
}

export async function reqCampaignGetEnabledCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetEnabledCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetEnabledCampaignIdArray", () => {}, options);
    if (res.ok) {
        Campaigns_Mains_Provider.updateOnMsgCampaignGetEnabledCampaignIdArray(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetEnabledCampaignIdArray", { msg : res.data });
    }
    return res;
}

export async function reqCampaignGetMapRawData(campaignId: number, campaignMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetMapRawData"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetMapRawData", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCampaignGetMapRawData(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetMapRawData", { msg : res.data });
    }
    return res;
}

export async function reqCampaignGetMapRawDataArray(campaignId: number, campaignMapIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetMapRawDataArray"]>> {
    return Networks_Manager.request("MsgCampaignGetMapRawDataArray", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapIdArray([...campaignMapIdArray]);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
}

export async function reqCampaignGetMapTimestamp(campaignId: number, campaignMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetMapTimestamp"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetMapTimestamp", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
    }, options);
    if (res.ok) {
        await _applyMsgCampaignGetMapTimestamp(res.data);
    }
    return res;
}
async function _applyMsgCampaignGetMapTimestamp(data: Networks_Manager.ResponseMapping["MsgCampaignGetMapTimestamp"]): Promise<void> {
    await Campaigns_Mains_Provider.updateOnMsgCampaignGetMapTimestamp(data);
    Notifications_Dispatcher.dispatch("MsgCampaignGetMapTimestamp", { msg : data });
}
async function _onPushMsgCampaignGetMapTimestamp(data: Networks_Manager.ResponseMapping["MsgCampaignGetMapTimestamp"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgCampaignGetMapTimestamp(data);
    }
}

export async function reqCampaignGetAllMapTimestampArray(campaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetAllMapTimestampArray"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetAllMapTimestampArray", c => {
        c.setCampaignId(campaignId);
    }, options);
    if (res.ok) {
        const syncRes = await Campaigns_Mains_Provider.updateOnMsgCampaignGetAllMapTimestampArray(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgCampaignGetAllMapTimestampArray", { msg : res.data });
    }
    return res;
}

export async function reqCampaignGetCampaignLeaderboard(campaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetCampaignLeaderboard"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetCampaignLeaderboard", c => {
        c.setCampaignId(campaignId);
    }, options);
    if (res.ok) {
        Campaigns_Mains_Provider.updateOnMsgCampaignGetCampaignLeaderboard(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetCampaignLeaderboard", { msg : res.data });
    }
    return res;
}

export async function reqCampaignGetCampaignMapLeaderboard(campaignId: number, campaignMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCampaignGetCampaignMapLeaderboard"]>> {
    const res = await Networks_Manager.request("MsgCampaignGetCampaignMapLeaderboard", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
    }, options);
    if (res.ok) {
        Campaigns_Mains_Provider.updateOnMsgCampaignGetCampaignMapLeaderboard(res.data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetCampaignMapLeaderboard", { msg : res.data });
    }
    return res;
}

function _onPushMsgCampaignGetScore(data: Networks_Manager.ResponseMapping["MsgCampaignGetScore"]): void {
    if (!data.getErrorCode()) {
        Users_Model.updateOnMsgCampaignGetScore(data);
        Notifications_Dispatcher.dispatch("MsgCampaignGetScore", { msg : data });
    }
}

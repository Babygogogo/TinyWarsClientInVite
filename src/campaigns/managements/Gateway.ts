import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Campaigns_Managements_Provider,
    Campaigns_Mains_Provider,
} from "../../internal.ts";
import { MapExtraText, type MapExtraTextJson } from "../../proto/schema/CommonProto/Map/MapExtraText.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCmGetDesigningCampaignIdArray, callback : _onPushMsgCmGetDesigningCampaignIdArray },
    ]);
}

export async function reqCmCreateCampaign(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmCreateCampaign"]>> {
    const res = await Networks_Manager.request("MsgCmCreateCampaign", () => {}, options);
    if (res.ok) {
        await Campaigns_Managements_Provider.updateOnMsgCmCreateCampaign(res.data);
        Notifications_Dispatcher.dispatch("MsgCmCreateCampaign", { msg: res.data });
    }
    return res;
}

export async function reqCmCreateCampaignMap(campaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmCreateCampaignMap"]>> {
    const res = await Networks_Manager.request("MsgCmCreateCampaignMap", c => {
        c.setCampaignId(campaignId);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmCreateCampaignMap(res.data);
        Notifications_Dispatcher.dispatch("MsgCmCreateCampaignMap", { msg: res.data });
    }
    return res;
}

export async function reqCmGetAllCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmGetAllCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgCmGetAllCampaignIdArray", () => {}, options);
    if (res.ok) {
        Campaigns_Managements_Provider.updateOnMsgCmGetAllCampaignIdArray(res.data);
        Notifications_Dispatcher.dispatch("MsgCmGetAllCampaignIdArray", { msg: res.data });
    }
    return res;
}

export async function reqCmGetDesigningCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmGetDesigningCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgCmGetDesigningCampaignIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgCmGetDesigningCampaignIdArray(res.data);
    }
    return res;
}
function _applyMsgCmGetDesigningCampaignIdArray(data: Networks_Manager.ResponseMapping["MsgCmGetDesigningCampaignIdArray"]): void {
    Campaigns_Managements_Provider.updateOnMsgCmGetDesigningCampaignIdArray(data);
    Notifications_Dispatcher.dispatch("MsgCmGetDesigningCampaignIdArray", { msg: data });
}
function _onPushMsgCmGetDesigningCampaignIdArray(data: Networks_Manager.ResponseMapping["MsgCmGetDesigningCampaignIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCmGetDesigningCampaignIdArray(data);
    }
}

export async function reqCmSetCampaignDesc(campaignId: number, descArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignDesc"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignDesc", c => {
        c.setCampaignId(campaignId);
        c.setDescArray(descArray);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignDesc(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignDesc", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignName(campaignId: number, nameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignName"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignName", c => {
        c.setCampaignId(campaignId);
        c.setNameArray(nameArray);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignName(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignName", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignEnabled(campaignId: number, isEnabled: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignEnabled"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignEnabled", c => {
        c.setCampaignId(campaignId);
        c.setIsEnabled(isEnabled);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignEnabled(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignEnabled", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignMapEnabled(campaignId: number, campaignMapId: number, isEnabled: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignMapEnabled"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignMapEnabled", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
        c.setIsEnabled(isEnabled);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignMapEnabled(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignMapEnabled", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignMapRawData(mapRawData: MapRawData, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignMapRawData"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignMapRawData", c => {
        c.setMapRawData(mapRawData);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignMapRawData(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignMapRawData", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignMapExtraText(campaignId: number, campaignMapId: number, mapExtraText: MapExtraTextJson, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignMapExtraText"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignMapExtraText", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
        c.setMapExtraText(MapExtraText.fromJson(mapExtraText));
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignMapExtraText(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignMapExtraText", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignMapName(campaignId: number, campaignMapId: number, mapNameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignMapName"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignMapName", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
        c.setNameArray(mapNameArray);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignMapName(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignMapName", { msg: res.data });
    }
    return res;
}

export async function reqCmSetCampaignMapWarEventAction(campaignId: number, campaignMapId: number, action: WarEventAction, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetCampaignMapWarEventAction"]>> {
    const res = await Networks_Manager.request("MsgCmSetCampaignMapWarEventAction", c => {
        c.setCampaignId(campaignId);
        c.setCampaignMapId(campaignMapId);
        c.setWarEventAction(action);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetCampaignMapWarEventAction(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetCampaignMapWarEventAction", { msg: res.data });
    }
    return res;
}

export async function reqCmUpdateCampaignDesigners(campaignId: number, addUserIdArray: number[], deleteUserIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmUpdateCampaignDesigners"]>> {
    const res = await Networks_Manager.request("MsgCmUpdateCampaignDesigners", c => {
        c.setCampaignId(campaignId);
        c.setAddUserIdArray(addUserIdArray);
        c.setDeleteUserIdArray(deleteUserIdArray);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmUpdateCampaignDesigners(res.data);
        Notifications_Dispatcher.dispatch("MsgCmUpdateCampaignDesigners", { msg: res.data });
    }
    return res;
}

export async function reqCmSetExtraLink(campaignId: number, extraLink: string, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCmSetExtraLink"]>> {
    const res = await Networks_Manager.request("MsgCmSetExtraLink", c => {
        c.setCampaignId(campaignId);
        c.setExtraLink(extraLink);
    }, options);
    if (res.ok) {
        await Campaigns_Mains_Provider.updateOnMsgCmSetExtraLink(res.data);
        Notifications_Dispatcher.dispatch("MsgCmSetExtraLink", { msg: res.data });
    }
    return res;
}

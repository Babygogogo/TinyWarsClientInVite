import {
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Provider,
} from "../../internal.ts";
import { MapExtraText, type MapExtraTextJson } from "../../proto/schema/CommonProto/Map/MapExtraText.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { RlwCampaignCfg } from "../../proto/schema/CommonProto/RogueLike/RlwCampaignCfg.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmGetDesigningCampaignIdArray, callback : _onPushMsgRmGetDesigningCampaignIdArray },
    ]);
}

export async function reqRmCreateCampaign(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmCreateCampaign"]>> {
    const res = await Networks_Manager.request("MsgRmCreateCampaign", () => {}, options);
    if (res.ok) {
        RogueLike_Mains_Provider.updateOnMsgRmCreateCampaign(res.data);
        await RogueLike_Managements_Provider.updateOnMsgRmCreateCampaign(res.data);
        Notifications_Dispatcher.dispatch("MsgRmCreateCampaign", { msg : res.data });
    }
    return res;
}

export async function reqRmCreateLevel(rlwCampaignId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmCreateLevel"]>> {
    const res = await Networks_Manager.request("MsgRmCreateLevel", c => {
        c.setRlwCampaignId(rlwCampaignId);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmCreateLevel(res.data);
        Notifications_Dispatcher.dispatch("MsgRmCreateLevel", { msg : res.data });
    }
    return res;
}

export async function reqRmGetAllCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmGetAllCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgRmGetAllCampaignIdArray", () => {}, options);
    if (res.ok) {
        RogueLike_Managements_Provider.updateOnMsgRmGetAllCampaignIdArray(res.data);
        Notifications_Dispatcher.dispatch("MsgRmGetAllCampaignIdArray", { msg : res.data });
    }
    return res;
}

export async function reqRmGetDesigningCampaignIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmGetDesigningCampaignIdArray"]>> {
    const res = await Networks_Manager.request("MsgRmGetDesigningCampaignIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgRmGetDesigningCampaignIdArray(res.data);
    }
    return res;
}
function _applyMsgRmGetDesigningCampaignIdArray(data: Networks_Manager.ResponseMapping["MsgRmGetDesigningCampaignIdArray"]): void {
    RogueLike_Managements_Provider.updateOnMsgRmGetDesigningCampaignIdArray(data);
    Notifications_Dispatcher.dispatch("MsgRmGetDesigningCampaignIdArray", { msg : data });
}
function _onPushMsgRmGetDesigningCampaignIdArray(data: Networks_Manager.ResponseMapping["MsgRmGetDesigningCampaignIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgRmGetDesigningCampaignIdArray(data);
    }
}

export async function reqRmSetCampaignDesc(rlwCampaignId: number, descArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetCampaignDesc"]>> {
    const res = await Networks_Manager.request("MsgRmSetCampaignDesc", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setDescArray(descArray);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignDesc(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignDesc", { msg : res.data });
    }
    return res;
}

export async function reqRmSetCampaignName(rlwCampaignId: number, nameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetCampaignName"]>> {
    const res = await Networks_Manager.request("MsgRmSetCampaignName", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setNameArray(nameArray);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignName(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignName", { msg : res.data });
    }
    return res;
}

export async function reqRmSetCampaignEnabled(rlwCampaignId: number, isEnabled: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetCampaignEnabled"]>> {
    const res = await Networks_Manager.request("MsgRmSetCampaignEnabled", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setIsEnabled(isEnabled);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignEnabled(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignEnabled", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelEnabled(rlwCampaignId: number, levelId: number, isEnabled: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelEnabled"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelEnabled", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
        c.setIsEnabled(isEnabled);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelEnabled(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelEnabled", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelStageIndex(rlwCampaignId: number, levelId: number, stageIndex: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelStageIndex"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelStageIndex", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
        c.setStageIndex(stageIndex);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelStageIndex(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelStageIndex", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelMapRawData(mapRawData: MapRawData, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelMapRawData"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelMapRawData", c => {
        c.setMapRawData(mapRawData);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapRawData(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapRawData", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelMapExtraText(rlwCampaignId: number, levelId: number, mapExtraText: MapExtraTextJson, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelMapExtraText"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelMapExtraText", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
        c.setMapExtraText(MapExtraText.fromJson(mapExtraText));
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapExtraText(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapExtraText", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelMapName(rlwCampaignId: number, levelId: number, mapNameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelMapName"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelMapName", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
        c.setMapNameArray(mapNameArray);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapName(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapName", { msg : res.data });
    }
    return res;
}

export async function reqRmSetLevelMapWarEventAction(rlwCampaignId: number, levelId: number, action: WarEventAction, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetLevelMapWarEventAction"]>> {
    const res = await Networks_Manager.request("MsgRmSetLevelMapWarEventAction", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setLevelId(levelId);
        c.setAction(action);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapWarEventAction(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapWarEventAction", { msg : res.data });
    }
    return res;
}

export async function reqRmUpdateCampaignDesigners(rlwCampaignId: number, designerUserIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmUpdateCampaignDesigners"]>> {
    const res = await Networks_Manager.request("MsgRmUpdateCampaignDesigners", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setDesignerUserIdArray(designerUserIdArray);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmUpdateCampaignDesigners(res.data);
        Notifications_Dispatcher.dispatch("MsgRmUpdateCampaignDesigners", { msg : res.data });
    }
    return res;
}

export async function reqRmSetExtraLink(rlwCampaignId: number, extraLink: string, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetExtraLink"]>> {
    const res = await Networks_Manager.request("MsgRmSetExtraLink", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setExtraLink(extraLink);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetExtraLink(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetExtraLink", { msg : res.data });
    }
    return res;
}

export async function reqRmSetCampaignCfg(rlwCampaignId: number, rlwCampaignCfg: RlwCampaignCfg, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgRmSetCampaignCfg"]>> {
    const res = await Networks_Manager.request("MsgRmSetCampaignCfg", c => {
        c.setRlwCampaignId(rlwCampaignId);
        c.setRlwCampaignCfg(rlwCampaignCfg);
    }, options);
    if (res.ok) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignCfg(res.data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignCfg", { msg : res.data });
    }
    return res;
}

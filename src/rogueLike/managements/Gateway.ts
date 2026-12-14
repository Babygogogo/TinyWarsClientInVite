import {
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Provider,
    type Egret_Egret,
} from "../../internal.ts";
import type { MapExtraTextJson } from "../../proto/schema/CommonProto/Map/MapExtraText.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { RlwCampaignCfg } from "../../proto/schema/CommonProto/RogueLike/RlwCampaignCfg.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmCreateCampaign,             callback : _onMsgRmCreateCampaign },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmCreateLevel,                callback : _onMsgRmCreateLevel },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmGetAllCampaignIdArray,      callback : _onMsgRmGetAllCampaignIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmGetDesigningCampaignIdArray, callback : _onMsgRmGetDesigningCampaignIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetCampaignDesc,            callback : _onMsgRmSetCampaignDesc },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetCampaignName,            callback : _onMsgRmSetCampaignName },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetCampaignEnabled,         callback : _onMsgRmSetCampaignEnabled },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelEnabled,            callback : _onMsgRmSetLevelEnabled },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelStageIndex,         callback : _onMsgRmSetLevelStageIndex },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelMapRawData,         callback : _onMsgRmSetLevelMapRawData },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelMapExtraText,       callback : _onMsgRmSetLevelMapExtraText },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelMapName,            callback : _onMsgRmSetLevelMapName },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetLevelMapWarEventAction,  callback : _onMsgRmSetLevelMapWarEventAction },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmUpdateCampaignDesigners,    callback : _onMsgRmUpdateCampaignDesigners },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetCampaignCfg,             callback : _onMsgRmSetCampaignCfg },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRmSetExtraLink,               callback : _onMsgRmSetExtraLink },
    ]);
}

export function reqRmCreateCampaign(): void {
    Networks_Manager.send({
        MsgRmCreateCampaign : { c : {} },
    });
}
async function _onMsgRmCreateCampaign(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmCreateCampaign"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnMsgRmCreateCampaign(data);
        await RogueLike_Managements_Provider.updateOnMsgRmCreateCampaign(data);
        Notifications_Dispatcher.dispatch("MsgRmCreateCampaign", { msg : data });
    }
}

export function reqRmCreateLevel(rlwCampaignId: number): void {
    Networks_Manager.send({
        MsgRmCreateLevel : {
            c : {
                rlwCampaignId : rlwCampaignId,
            },
        },
    });
}
async function _onMsgRmCreateLevel(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmCreateLevel"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmCreateLevel(data);
        Notifications_Dispatcher.dispatch("MsgRmCreateLevel", { msg : data });
    }
}

export function reqRmGetAllCampaignIdArray(): void {
    Networks_Manager.send({
        MsgRmGetAllCampaignIdArray : { c : {} },
    });
}
function _onMsgRmGetAllCampaignIdArray(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmGetAllCampaignIdArray"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Managements_Provider.updateOnFailedMsgRmGetAllCampaignIdArray(data);
    } else {
        RogueLike_Managements_Provider.updateOnMsgRmGetAllCampaignIdArray(data);
        Notifications_Dispatcher.dispatch("MsgRmGetAllCampaignIdArray", { msg : data });
    }
}

export function reqRmGetDesigningCampaignIdArray(): void {
    Networks_Manager.send({
        MsgRmGetDesigningCampaignIdArray : { c : {} },
    });
}
function _onMsgRmGetDesigningCampaignIdArray(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmGetDesigningCampaignIdArray"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Managements_Provider.updateOnFailedMsgRmGetDesigningCampaignIdArray(data);
    } else {
        RogueLike_Managements_Provider.updateOnMsgRmGetDesigningCampaignIdArray(data);
        Notifications_Dispatcher.dispatch("MsgRmGetDesigningCampaignIdArray", { msg : data });
    }
}

export function reqRmSetCampaignDesc(rlwCampaignId: number, descArray: LanguageText[]): void {
    Networks_Manager.send({
        MsgRmSetCampaignDesc : {
            c : {
                rlwCampaignId : rlwCampaignId,
                descArray     : descArray.map(v => v.toJson()),
            },
        },
    });
}
async function _onMsgRmSetCampaignDesc(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetCampaignDesc"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignDesc(data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignDesc", { msg : data });
    }
}

export function reqRmSetCampaignName(rlwCampaignId: number, nameArray: LanguageText[]): void {
    Networks_Manager.send({
        MsgRmSetCampaignName : {
            c : {
                rlwCampaignId : rlwCampaignId,
                nameArray     : nameArray.map(v => v.toJson()),
            },
        },
    });
}
async function _onMsgRmSetCampaignName(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetCampaignName"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignName(data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignName", { msg : data });
    }
}

export function reqRmSetCampaignEnabled(rlwCampaignId: number, isEnabled: boolean): void {
    Networks_Manager.send({
        MsgRmSetCampaignEnabled : {
            c : {
                rlwCampaignId : rlwCampaignId,
                isEnabled     : isEnabled,
            },
        },
    });
}
async function _onMsgRmSetCampaignEnabled(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetCampaignEnabled"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignEnabled(data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignEnabled", { msg : data });
    }
}

export function reqRmSetLevelEnabled(rlwCampaignId: number, levelId: number, isEnabled: boolean): void {
    Networks_Manager.send({
        MsgRmSetLevelEnabled : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
                isEnabled     : isEnabled,
            },
        },
    });
}
async function _onMsgRmSetLevelEnabled(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelEnabled"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelEnabled(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelEnabled", { msg : data });
    }
}

export function reqRmSetLevelStageIndex(rlwCampaignId: number, levelId: number, stageIndex: number): void {
    Networks_Manager.send({
        MsgRmSetLevelStageIndex : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
                stageIndex    : stageIndex,
            },
        },
    });
}
async function _onMsgRmSetLevelStageIndex(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelStageIndex"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelStageIndex(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelStageIndex", { msg : data });
    }
}

export function reqRmSetLevelMapRawData(mapRawData: MapRawData): void {
    Networks_Manager.send({
        MsgRmSetLevelMapRawData : {
            c : {
                mapRawData : mapRawData.toJson(),
            },
        },
    });
}
async function _onMsgRmSetLevelMapRawData(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelMapRawData"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapRawData(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapRawData", { msg : data });
    }
}

export function reqRmSetLevelMapExtraText(rlwCampaignId: number, levelId: number, mapExtraText: MapExtraTextJson): void {
    Networks_Manager.send({
        MsgRmSetLevelMapExtraText : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
                mapExtraText  : mapExtraText,
            },
        },
    });
}
async function _onMsgRmSetLevelMapExtraText(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelMapExtraText"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapExtraText(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapExtraText", { msg : data });
    }
}

export function reqRmSetLevelMapName(rlwCampaignId: number, levelId: number, mapNameArray: LanguageText[]): void {
    Networks_Manager.send({
        MsgRmSetLevelMapName : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
                mapNameArray  : mapNameArray.map(v => v.toJson()),
            },
        },
    });
}
async function _onMsgRmSetLevelMapName(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelMapName"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapName(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapName", { msg : data });
    }
}

export function reqRmSetLevelMapWarEventAction(rlwCampaignId: number, levelId: number, action: WarEventAction): void {
    Networks_Manager.send({
        MsgRmSetLevelMapWarEventAction : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
                action        : action.toJson(),
            },
        },
    });
}
async function _onMsgRmSetLevelMapWarEventAction(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetLevelMapWarEventAction"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetLevelMapWarEventAction(data);
        Notifications_Dispatcher.dispatch("MsgRmSetLevelMapWarEventAction", { msg : data });
    }
}

export function reqRmUpdateCampaignDesigners(rlwCampaignId: number, designerUserIdArray: number[]): void {
    Networks_Manager.send({
        MsgRmUpdateCampaignDesigners : {
            c : {
                rlwCampaignId       : rlwCampaignId,
                designerUserIdArray : designerUserIdArray,
            },
        },
    });
}
async function _onMsgRmUpdateCampaignDesigners(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmUpdateCampaignDesigners"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmUpdateCampaignDesigners(data);
        Notifications_Dispatcher.dispatch("MsgRmUpdateCampaignDesigners", { msg : data });
    }
}

export function reqRmSetExtraLink(rlwCampaignId: number, extraLink: string): void {
    Networks_Manager.send({
        MsgRmSetExtraLink : {
            c : {
                rlwCampaignId : rlwCampaignId,
                extraLink     : extraLink,
            },
        },
    });
}
async function _onMsgRmSetExtraLink(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetExtraLink"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetExtraLink(data);
        Notifications_Dispatcher.dispatch("MsgRmSetExtraLink", { msg : data });
    }
}

export function reqRmSetCampaignCfg(rlwCampaignId: number, rlwCampaignCfg: RlwCampaignCfg): void {
    Networks_Manager.send({
        MsgRmSetCampaignCfg : {
            c : {
                rlwCampaignId  : rlwCampaignId,
                rlwCampaignCfg : rlwCampaignCfg.toJson(),
            },
        },
    });
}
async function _onMsgRmSetCampaignCfg(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRmSetCampaignCfg"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRmSetCampaignCfg(data);
        Notifications_Dispatcher.dispatch("MsgRmSetCampaignCfg", { msg : data });
    }
}

import {
    Networks_Manager,
    Notifications_Dispatcher,
    Helpers_Misc,
    Networks_MessageCodes,
    NormalMap_Model_NormalMapModel,
} from "../../internal.ts";
import type { MapSimpleDialogue } from "../../proto/schema/CommonProto/Map/MapSimpleDialogue.ts";
import type { MapTagSingleData } from "../../proto/schema/CommonProto/Map/MapTag/MapTagSingleData.ts";
import type { WarRuleDialogueInfo } from "../../proto/schema/CommonProto/NetMessage/MsgMmSubmitMapSimpleDialogue/WarRuleDialogueInfo.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";
import type { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import type { RuleAvailability } from "../../proto/schema/CommonProto/WarRule/RuleAvailability.ts";
import type { TemplateWarRule } from "../../proto/schema/CommonProto/WarRule/TemplateWarRule.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMapGetMapTag,                 callback : _onPushMsgMapGetMapTag },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgNormalMapGetBriefDataVersion, callback : _onPushMsgNormalMapGetBriefDataVersion },
    ], null);
}

export async function reqMapGetMapTag(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMapGetMapTag"]>> {
    const res = await Networks_Manager.request("MsgMapGetMapTag", () => {}, options);
    if (res.ok) {
        _applyMsgMapGetMapTag(res.data);
    }
    return res;
}
function _applyMsgMapGetMapTag(data: Networks_Manager.ResponseMapping["MsgMapGetMapTag"]): void {
    NormalMap_Model_NormalMapModel.setMapTag(Helpers_Misc.getExisted(data.getMapTag()));
    Notifications_Dispatcher.dispatch("MsgMapGetMapTag", { msg: data });
}
function _onPushMsgMapGetMapTag(data: Networks_Manager.ResponseMapping["MsgMapGetMapTag"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMapGetMapTag(data);
    }
}

export async function reqNormalMapGetAllEnabledBriefDataVersions(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgNormalMapGetAllEnabledBriefDataVersions"]>> {
    const res = await Networks_Manager.request("MsgNormalMapGetAllEnabledBriefDataVersions", () => {}, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        const syncRes = await NormalMap_Model_NormalMapModel.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgNormalMapGetAllEnabledBriefDataVersions", { msg: res.data });
    }
    return res;
}

export async function reqNormalMapGetBriefData(normalMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgNormalMapGetBriefData"]>> {
    const res = await Networks_Manager.request("MsgNormalMapGetBriefData", c => {
        c.setNormalMapId(normalMapId);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgNormalMapGetBriefData(res.data);
        Notifications_Dispatcher.dispatch("MsgNormalMapGetBriefData", { msg: res.data });
    }
    return res;
}

export async function reqNormalMapGetBriefDataArray(normalMapIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgNormalMapGetBriefDataArray"]>> {
    return Networks_Manager.request("MsgNormalMapGetBriefDataArray", c => {
        c.setNormalMapIdArray([...normalMapIdArray]);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
}

export async function reqNormalMapGetBriefDataVersion(normalMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgNormalMapGetBriefDataVersion"]>> {
    const res = await Networks_Manager.request("MsgNormalMapGetBriefDataVersion", c => {
        c.setNormalMapId(normalMapId);
    }, options);
    if (res.ok) {
        await _applyMsgNormalMapGetBriefDataVersion(res.data);
    }
    return res;
}
async function _applyMsgNormalMapGetBriefDataVersion(data: Networks_Manager.ResponseMapping["MsgNormalMapGetBriefDataVersion"]): Promise<void> {
    await NormalMap_Model_NormalMapModel.updateOnMsgNormalMapGetBriefDataVersion(data);
    Notifications_Dispatcher.dispatch("MsgNormalMapGetBriefDataVersion", { msg: data });
}
async function _onPushMsgNormalMapGetBriefDataVersion(data: Networks_Manager.ResponseMapping["MsgNormalMapGetBriefDataVersion"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgNormalMapGetBriefDataVersion(data);
    }
}

export async function reqGetMapRawData(normalMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMapGetRawData"]>> {
    const res = await Networks_Manager.request("MsgMapGetRawData", c => {
        c.setNormalMapId(normalMapId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMapGetRawData(res.data);
        Notifications_Dispatcher.dispatch("MsgMapGetRawData", { msg: res.data });
    }
    return res;
}

export async function reqMmAddIgnoredReviewingMap(designerUserId: number, slotIndex: number, dataTimestamp: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmAddIgnoredReviewingMap"]>> {
    const res = await Networks_Manager.request("MsgMmAddIgnoredReviewingMap", c => {
        c.setDesignerUserId(designerUserId);
        c.setSlotIndex(slotIndex);
        c.setDataTimestamp(dataTimestamp);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmAddIgnoredReviewingMap", { msg: res.data });
    }
    return res;
}

export async function reqMmSetWarRuleAvailability({ normalMapId, ruleId, availability }: {
    normalMapId     : number;
    ruleId          : number;
    availability    : RuleAvailability;
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetWarRuleAvailability"]>> {
    const res = await Networks_Manager.request("MsgMmSetWarRuleAvailability", c => {
        c.setNormalMapId(normalMapId);
        c.setRuleId(ruleId);
        c.setAvailability(availability);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmSetWarRuleAvailability(res.data);
        Notifications_Dispatcher.dispatch("MsgMmSetWarRuleAvailability", { msg: res.data });
    }
    return res;
}

export async function reqMmSetMapEnabled(normalMapId: number, isEnabled: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetMapEnabled"]>> {
    const res = await Networks_Manager.request("MsgMmSetMapEnabled", c => {
        c.setNormalMapId(normalMapId);
        c.setIsEnabled(isEnabled);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmSetMapEnabled", { msg: res.data });
    }
    return res;
}

export async function reqMmGetReviewingMaps(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmGetReviewingMaps"]>> {
    const res = await Networks_Manager.request("MsgMmGetReviewingMaps", () => {}, options);
    if (res.ok) {
        _applyMsgMmGetReviewingMaps(res.data);
    }
    return res;
}
function _applyMsgMmGetReviewingMaps(data: Networks_Manager.ResponseMapping["MsgMmGetReviewingMaps"]): void {
    NormalMap_Model_NormalMapModel.updateOnMsgMmGetReviewingMaps(data.getMaps());
    Notifications_Dispatcher.dispatch("MsgMmGetReviewingMaps", { msg: data });
}

export async function reqMmReviewMap({ designerUserId, slotIndex, modifiedTime, isAccept, reviewComment }: {
    designerUserId  : number;
    slotIndex       : number;
    modifiedTime    : number;
    isAccept        : boolean;
    reviewComment   : string | null;
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmReviewMap"]>> {
    const res = await Networks_Manager.request("MsgMmReviewMap", c => {
        c.setDesignerUserId(designerUserId);
        c.setSlotIndex(slotIndex);
        c.setModifiedTime(modifiedTime);
        c.setIsAccept(isAccept);
        c.setReviewComment(reviewComment);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmReviewMap", { msg: res.data });
    }
    return res;
}

export async function reqMmSetMapTagIdFlags(normalMapId: number, mapTagIdFlags: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetMapTagIdFlags"]>> {
    const res = await Networks_Manager.request("MsgMmSetMapTagIdFlags", c => {
        c.setNormalMapId(normalMapId);
        c.setMapTagIdFlags(mapTagIdFlags);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmSetMapTagIdFlags(res.data);
        Notifications_Dispatcher.dispatch("MsgMmSetMapTagIdFlags", { msg: res.data });
    }
    return res;
}

export async function reqMmSetMapName(normalMapId: number, mapNameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetMapName"]>> {
    const res = await Networks_Manager.request("MsgMmSetMapName", c => {
        c.setNormalMapId(normalMapId);
        c.setMapNameArray(mapNameArray);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmSetMapName(res.data);
        Notifications_Dispatcher.dispatch("MsgMmSetMapName", { msg: res.data });
    }
    return res;
}

export async function reqMmAddWarRule(normalMapId: number, templateWarRule: TemplateWarRule, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmAddWarRule"]>> {
    const res = await Networks_Manager.request("MsgMmAddWarRule", c => {
        c.setNormalMapId(normalMapId);
        c.setTemplateWarRule(templateWarRule);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmAddWarRule(res.data);
        Notifications_Dispatcher.dispatch("MsgMmAddWarRule", { msg: res.data });
    }
    return res;
}

export async function reqMmAddWarEvent(normalMapId: number, incrementalWarEventFullData: WarEventFullData, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmAddWarEvent"]>> {
    const res = await Networks_Manager.request("MsgMmAddWarEvent", c => {
        c.setNormalMapId(normalMapId);
        c.setIncrementalWarEventFullData(incrementalWarEventFullData);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmAddWarEvent", { msg: res.data });
    }
    return res;
}

export async function reqMmSubmitMapSimpleDialogue(
    normalMapId                 : number,
    mapSimpleDialogueArray      : MapSimpleDialogue[],
    warRuleDialogueInfoArray    : WarRuleDialogueInfo[],
    options?: Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSubmitMapSimpleDialogue"]>> {
    const res = await Networks_Manager.request("MsgMmSubmitMapSimpleDialogue", c => {
        c.setNormalMapId(normalMapId);
        c.setMapSimpleDialogueArray(mapSimpleDialogueArray);
        c.setWarRuleDialogueInfoArray(warRuleDialogueInfoArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmSubmitMapSimpleDialogue", { msg: res.data });
    }
    return res;
}

export async function reqMmDeleteRedundantWarEvent(normalMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmDeleteRedundantWarEvent"]>> {
    const res = await Networks_Manager.request("MsgMmDeleteRedundantWarEvent", c => {
        c.setNormalMapId(normalMapId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmDeleteRedundantWarEvent", { msg: res.data });
    }
    return res;
}

export async function reqMmDeleteWarRule(normalMapId: number, ruleId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmDeleteWarRule"]>> {
    const res = await Networks_Manager.request("MsgMmDeleteWarRule", c => {
        c.setNormalMapId(normalMapId);
        c.setRuleId(ruleId);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmDeleteWarRule(res.data);
        Notifications_Dispatcher.dispatch("MsgMmDeleteWarRule", { msg: res.data });
    }
    return res;
}

export async function reqMmSetWarRuleName(normalMapId: number, ruleId: number, ruleNameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetWarRuleName"]>> {
    const res = await Networks_Manager.request("MsgMmSetWarRuleName", c => {
        c.setNormalMapId(normalMapId);
        c.setRuleId(ruleId);
        c.setRuleNameArray(ruleNameArray);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmSetWarRuleName(res.data);
        Notifications_Dispatcher.dispatch("MsgMmSetWarRuleName", { msg: res.data });
    }
    return res;
}

export async function reqMmSetWarRuleFixedTileTheme(normalMapId: number, ruleId: number, tileTheme: number | null, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetWarRuleFixedTileTheme"]>> {
    const res = await Networks_Manager.request("MsgMmSetWarRuleFixedTileTheme", c => {
        c.setNormalMapId(normalMapId);
        c.setRuleId(ruleId);
        c.setTileTheme(tileTheme);
    }, options);
    if (res.ok) {
        await NormalMap_Model_NormalMapModel.updateOnMsgMmSetWarRuleFixedTileTheme(res.data);
        Notifications_Dispatcher.dispatch("MsgMmSetWarRuleFixedTileTheme", { msg: res.data });
    }
    return res;
}

export async function reqMmSetMapTagSingleData(data: MapTagSingleData, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMmSetMapTagSingleData"]>> {
    const res = await Networks_Manager.request("MsgMmSetMapTagSingleData", c => {
        c.setData(data);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMmSetMapTagSingleData", { msg: res.data });
    }
    return res;
}

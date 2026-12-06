import {
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    type Egret_Egret,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetEnabledCampaignIdArray, callback : _onMsgRlwGetEnabledCampaignIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetCampaignInfo,           callback : _onMsgRlwGetCampaignInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetAllMapTimestampArray,   callback : _onMsgRlwGetAllMapTimestampArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapTimestamp,           callback : _onMsgRlwGetMapTimestamp },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapRawDataArray,        callback : _onMsgRlwGetMapRawDataArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapRawData,             callback : _onMsgRlwGetMapRawData },
    ]);
}

export function reqRlwGetCampaignInfo(rlwCampaignId: number): void {
    Networks_Manager.send({
        MsgRlwGetCampaignInfo : {
            c : {
                rlwCampaignId : rlwCampaignId,
            },
        },
    });
}
function _onMsgRlwGetCampaignInfo(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetCampaignInfo"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetCampaignInfo(data);
    } else {
        RogueLike_Mains_Provider.updateOnMsgRlwGetCampaignInfo(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetCampaignInfo", { msg : data });
    }
}

export function reqRlwGetEnabledCampaignIdArray(): void {
    Networks_Manager.send({
        MsgRlwGetEnabledCampaignIdArray : { c : {} },
    });
}
function _onMsgRlwGetEnabledCampaignIdArray(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetEnabledCampaignIdArray"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetEnabledCampaignIdArray(data);
    } else {
        RogueLike_Mains_Provider.updateOnMsgRlwGetEnabledCampaignIdArray(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetEnabledCampaignIdArray", { msg : data });
    }
}

export function reqRlwGetMapRawData(rlwCampaignId: number, levelId: number): void {
    Networks_Manager.send({
        MsgRlwGetMapRawData : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
            },
        },
    });
}
async function _onMsgRlwGetMapRawData(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetMapRawData"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetMapRawData(data);
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetMapRawData(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetMapRawData", { msg : data });
    }
}

export function reqRlwGetMapRawDataArray(rlwCampaignId: number, levelIdArray: number[]): void {
    Networks_Manager.send({
        MsgRlwGetMapRawDataArray : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelIdArray  : levelIdArray,
            },
        },
    });
}
async function _onMsgRlwGetMapRawDataArray(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetMapRawDataArray"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetMapRawDataArray(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetMapRawDataArray", { msg : data });
    }
}

export function reqRlwGetMapTimestamp(rlwCampaignId: number, levelId: number): void {
    Networks_Manager.send({
        MsgRlwGetMapTimestamp : {
            c : {
                rlwCampaignId : rlwCampaignId,
                levelId       : levelId,
            },
        },
    });
}
async function _onMsgRlwGetMapTimestamp(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetMapTimestamp"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetMapTimestamp(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetMapTimestamp", { msg : data });
    }
}

export function reqRlwGetAllMapTimestampArray(rlwCampaignId: number): void {
    Networks_Manager.send({
        MsgRlwGetAllMapTimestampArray : {
            c : {
                rlwCampaignId : rlwCampaignId,
            },
        },
    });
}
async function _onMsgRlwGetAllMapTimestampArray(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetAllMapTimestampArray"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetAllMapTimestampArray(data);
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetAllMapTimestampArray(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetAllMapTimestampArray", { msg : data });
    }
}

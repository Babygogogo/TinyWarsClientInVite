import {
    Helpers_Gzip,
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    SinglePlayerWars_ProviderForDualWars,
    type Egret_Egret,
    type RogueLike_War,
    type SinglePlayerWars_War,
} from "../../internal.ts";
import type { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetEnabledCampaignIdArray, callback : _onMsgRlwGetEnabledCampaignIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetCampaignInfo,           callback : _onMsgRlwGetCampaignInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetAllMapTimestampArray,   callback : _onMsgRlwGetAllMapTimestampArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapTimestamp,           callback : _onMsgRlwGetMapTimestamp },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapRawDataArray,        callback : _onMsgRlwGetMapRawDataArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetMapRawData,             callback : _onMsgRlwGetMapRawData },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetLeaderboard,            callback : _onMsgRlwGetLeaderboard },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetUserSaveTimestamps,     callback : _onMsgRlwGetUserSaveTimestamps },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwGetUserSaveFullData,       callback : _onMsgRlwGetUserSaveFullData },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwStartRun,                  callback : _onMsgRlwStartRun },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwAbandonRun,                callback : _onMsgRlwAbandonRun },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwStartLevel,                callback : _onMsgRlwStartLevel },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwSaveWar,                   callback : _onMsgRlwSaveWar },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwSubmitLevelClear,          callback : _onMsgRlwSubmitLevelClear },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwConfirmLevelClear,         callback : _onMsgRlwConfirmLevelClear },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwDiscardPendingLevelClear,  callback : _onMsgRlwDiscardPendingLevelClear },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwClaimTalentReward,         callback : _onMsgRlwClaimTalentReward },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwShopBuyTalent,             callback : _onMsgRlwShopBuyTalent },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwShopBuyOwnedTalent,        callback : _onMsgRlwShopBuyOwnedTalent },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwShopBuyUnitAltTalent,      callback : _onMsgRlwShopBuyUnitAltTalent },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwShopSellTalent,            callback : _onMsgRlwShopSellTalent },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwShopReroll,                callback : _onMsgRlwShopReroll },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgRlwLevelClearValidated,       callback : _onMsgRlwLevelClearValidated },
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

export function reqRlwGetLeaderboard(rlwCampaignId: number): void {
    Networks_Manager.send({
        MsgRlwGetLeaderboard : {
            c : {
                rlwCampaignId : rlwCampaignId,
            },
        },
    });
}
function _onMsgRlwGetLeaderboard(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetLeaderboard"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetLeaderboard(data);
    } else {
        RogueLike_Mains_Provider.updateOnMsgRlwGetLeaderboard(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetLeaderboard", { msg : data });
    }
}

export function reqRlwGetUserSaveTimestamps(): void {
    Networks_Manager.send({
        MsgRlwGetUserSaveTimestamps : { c : {} },
    });
}
async function _onMsgRlwGetUserSaveTimestamps(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetUserSaveTimestamps"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetUserSaveTimestamps(data);
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetUserSaveTimestamps(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetUserSaveTimestamps", { msg : data });
    }
}

export function reqRlwGetUserSaveFullData(needWorldSave: boolean, needWarSave: boolean): void {
    Networks_Manager.send({
        MsgRlwGetUserSaveFullData : {
            c : {
                needWorldSave : needWorldSave,
                needWarSave   : needWarSave,
            },
        },
    });
}
async function _onMsgRlwGetUserSaveFullData(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwGetUserSaveFullData"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.updateOnFailedMsgRlwGetUserSaveFullData(data);
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwGetUserSaveFullData(data);
        Notifications_Dispatcher.dispatch("MsgRlwGetUserSaveFullData", { msg : data });
    }
}

export function reqRlwStartRun(rlwCampaignId: number, coId: number): void {
    Networks_Manager.send({
        MsgRlwStartRun : {
            c : {
                rlwCampaignId : rlwCampaignId,
                coId          : coId,
            },
        },
    });
}
async function _onMsgRlwStartRun(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwStartRun"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwStartRunFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwStartRun(data);
        Notifications_Dispatcher.dispatch("MsgRlwStartRun", { msg : data });
    }
}

export function reqRlwAbandonRun(): void {
    Networks_Manager.send({
        MsgRlwAbandonRun : { c : {} },
    });
}
async function _onMsgRlwAbandonRun(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwAbandonRun"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwAbandonRun(data);
        Notifications_Dispatcher.dispatch("MsgRlwAbandonRun", { msg : data });
    }
}

export function reqRlwStartLevel({ levelId, difficultyId, unitAndTileSkinIdArray, slotExtraData }: {
    levelId?               : number;
    difficultyId           : number;
    unitAndTileSkinIdArray : number[];
    slotExtraData?         : SpmWarSaveSlotExtraData;
}): void {
    Networks_Manager.send({
        MsgRlwStartLevel : {
            c : {
                levelId                : levelId,
                difficultyId           : difficultyId,
                unitAndTileSkinIdArray : unitAndTileSkinIdArray,
                slotExtraData          : slotExtraData?.toJson(),
            },
        },
    });
}
async function _onMsgRlwStartLevel(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwStartLevel"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwStartLevelFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwStartLevel(data);
        Notifications_Dispatcher.dispatch("MsgRlwStartLevel", { msg : data });
    }
}

export function reqRlwSaveWar(war: SinglePlayerWars_War.War, extraData: SpmWarSaveSlotExtraData): void {
    const innerWar          = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
    const compressedWarData = Helpers_Gzip.compress((innerWar ?? war).serialize().encode());
    RogueLike_Mains_Provider.setPendingSaveWarPayload(compressedWarData);
    Networks_Manager.send({
        MsgRlwSaveWar : {
            c : {
                compressedWarData : compressedWarData,
                extraData         : extraData.toJson(),
            },
        },
    });
}
async function _onMsgRlwSaveWar(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwSaveWar"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        RogueLike_Mains_Provider.clearPendingSaveWarPayload();
        Notifications_Dispatcher.dispatch("MsgRlwSaveWarFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwSaveWar(data);
        Notifications_Dispatcher.dispatch("MsgRlwSaveWar", { msg : data });
    }
}

export function reqRlwSubmitLevelClear(war: RogueLike_War.War): void {
    const innerWar = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war) as RogueLike_War.War | null;
    RogueLike_Mains_Provider.setIsAwaitingValidation(true);
    Networks_Manager.send({
        MsgRlwSubmitLevelClear : {
            c : {
                warData : (innerWar ?? war).serializeForValidation().toJson(),
            },
        },
    });
}
function _onMsgRlwSubmitLevelClear(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwSubmitLevelClear"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwSubmitLevelClearFailed", { msg : data });
    } else {
        Notifications_Dispatcher.dispatch("MsgRlwSubmitLevelClear", { msg : data });
    }
}

export function reqRlwConfirmLevelClear(): void {
    Networks_Manager.send({
        MsgRlwConfirmLevelClear : { c : {} },
    });
}
async function _onMsgRlwConfirmLevelClear(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwConfirmLevelClear"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwConfirmLevelClearFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwConfirmLevelClear(data);
        Notifications_Dispatcher.dispatch("MsgRlwConfirmLevelClear", { msg : data });
    }
}

export function reqRlwDiscardPendingLevelClear(): void {
    Networks_Manager.send({
        MsgRlwDiscardPendingLevelClear : { c : {} },
    });
}
async function _onMsgRlwDiscardPendingLevelClear(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwDiscardPendingLevelClear"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwDiscardPendingLevelClear(data);
        Notifications_Dispatcher.dispatch("MsgRlwDiscardPendingLevelClear", { msg : data });
    }
}

export function reqRlwClaimTalentReward(talentId: number): void {
    Networks_Manager.send({
        MsgRlwClaimTalentReward : {
            c : {
                talentId : talentId,
            },
        },
    });
}
async function _onMsgRlwClaimTalentReward(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwClaimTalentReward"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwClaimTalentReward", { msg : data });
    }
}

export function reqRlwShopBuyTalent(slotIndex: number): void {
    Networks_Manager.send({
        MsgRlwShopBuyTalent : {
            c : {
                slotIndex : slotIndex,
            },
        },
    });
}
async function _onMsgRlwShopBuyTalent(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwShopBuyTalent"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyTalent", { msg : data });
    }
}

export function reqRlwShopBuyOwnedTalent(talentId: number): void {
    Networks_Manager.send({
        MsgRlwShopBuyOwnedTalent : {
            c : {
                talentId : talentId,
            },
        },
    });
}
async function _onMsgRlwShopBuyOwnedTalent(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwShopBuyOwnedTalent"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyOwnedTalent", { msg : data });
    }
}

export function reqRlwShopBuyUnitAltTalent(talentId: number): void {
    Networks_Manager.send({
        MsgRlwShopBuyUnitAltTalent : {
            c : {
                talentId : talentId,
            },
        },
    });
}
async function _onMsgRlwShopBuyUnitAltTalent(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwShopBuyUnitAltTalent"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopBuyUnitAltTalent", { msg : data });
    }
}

export function reqRlwShopSellTalent(talentId: number): void {
    Networks_Manager.send({
        MsgRlwShopSellTalent : {
            c : {
                talentId : talentId,
            },
        },
    });
}
async function _onMsgRlwShopSellTalent(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwShopSellTalent"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopSellTalent", { msg : data });
    }
}

export function reqRlwShopReroll(): void {
    Networks_Manager.send({
        MsgRlwShopReroll : { c : {} },
    });
}
async function _onMsgRlwShopReroll(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwShopReroll"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwShopReroll", { msg : data });
    }
}

async function _onMsgRlwLevelClearValidated(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgRlwLevelClearValidated"]>): Promise<void> {
    const data = Helpers_Misc.getExisted(e.data);
    if (data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgRlwLevelClearValidatedFailed", { msg : data });
    } else {
        await RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(data.getWorldSave() ?? null);
        Notifications_Dispatcher.dispatch("MsgRlwLevelClearValidated", { msg : data });
    }
}

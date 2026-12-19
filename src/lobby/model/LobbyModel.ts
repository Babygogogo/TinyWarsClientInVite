import {
    AutoTourneys_Rooms_Provider,
    CoopCustomRoom_Model_CcrModel,
    Chat_Provider,
    Helpers_Misc,
    NormalMap_Model_NormalMapModel,
    MultiPlayerWar_Model_MpwModel,
    AutoTourneys_Mains_Provider,
    Mail_Model_MailModel,
    MultiCustomRoom_Model_McrModel,
    MultiFreeRoom_Model_MfrModel,
    MultiMatchRoom_Model_MmrModel,
    MultiRankRoom_Model_MrrModel,
    WatchWar_Model_WwModel,
} from "../../internal.ts";

export async function checkIsRedForStartButton(): Promise<boolean> {
    if (Chat_Provider.checkHasUnreadMessage()) {
        return true;
    }

    return Helpers_Misc.checkIsAnyPromiseTrue([
        checkIsRedForMultiPlayer(true),
        checkIsRedForGameSettings(),
    ]);
}

export async function checkIsRedForGameSettings(): Promise<boolean> {
    if (Mail_Model_MailModel.checkIsRed()) {
        return true;
    }

    return Helpers_Misc.checkIsAnyPromiseTrue([
        NormalMap_Model_NormalMapModel.checkIsRedForMapManagement(),
    ]);
}

export async function checkIsRedForMultiPlayer(includeRanked = false): Promise<boolean> {
    const promiseArray = [
        checkIsRedForMultiCustomMode(),
        checkIsRedForMultiFreeMode(),
        checkIsRedForMultiCoopMode(),
        checkIsRedForMultiMatchMode(),
        checkIsRedForAutoTourneyMode(),
    ];
    if (includeRanked) {
        promiseArray.push(checkIsRedForRankedMode());
    }
    return Helpers_Misc.checkIsAnyPromiseTrue(promiseArray);
}

export async function checkIsRedForRankedMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyMrwWars(),
        MultiRankRoom_Model_MrrModel.checkIsRed(),
    ]);
}

export async function checkIsRedForMultiCustomMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyMcwWars(),
        MultiCustomRoom_Model_McrModel.checkIsRed(),
        WatchWar_Model_WwModel.checkIsRed(),
    ]);
}

export async function checkIsRedForMultiFreeMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyMfwWars(),
        MultiFreeRoom_Model_MfrModel.checkIsRed(),
    ]);
}

export async function checkIsRedForMultiCoopMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyCcwWars(),
        CoopCustomRoom_Model_CcrModel.checkIsRed(),
    ]);
}

export async function checkIsRedForMultiMatchMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyMmwWars(),
        MultiMatchRoom_Model_MmrModel.checkIsRed(),
    ]);
}

export function checkIsRedForAutoTourneyMode(): Promise<boolean> {
    return Helpers_Misc.checkIsAnyPromiseTrue([
        MultiPlayerWar_Model_MpwModel.checkIsRedForMyAtwWars(),
        AutoTourneys_Rooms_Provider.checkIsRed(),
        AutoTourneys_Mains_Provider.checkIsRedForRegistration(),
    ]);
}

import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    LocalData_Storage,
    AutoTourneys_Constants,
    AutoTourneys_Mains_Gateway,
    Networks_Manager,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { FullBracketInfo } from "../../proto/schema/CommonProto/AutoTourney/FullBracketInfo.ts";
import type { FullMapInfo } from "../../proto/schema/CommonProto/AutoTourney/FullMapInfo.ts";
import type { SinglePhaseInfo } from "../../proto/schema/CommonProto/AutoTourney/SinglePhaseInfo.ts";
import type { TourneyInfo } from "../../proto/schema/CommonProto/AutoTourney/TourneyInfo.ts";
import type { S as AtGetGlobalSettingsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtGetGlobalSettings/S.ts";
import type { S as AtGetPhaseInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtGetPhaseInfo/S.ts";
import type { S as AtGetRegistrationInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtGetRegistrationInfo/S.ts";
import type { S as AtSetBootTimerResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtSetBootTimer/S.ts";
import type { S as AtSetNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtSetName/S.ts";

export type GlobalSettings = Readonly<{
    isEnabled           : boolean;
    interval            : number;
    lastCreateTimestamp : number;
}>;
export type PhaseInfo = Readonly<{
    infoArray : readonly SinglePhaseInfo[];
}>;
export type RegistrationInfo = Readonly<{
    tourneyId    : number;
    isRegistered : boolean;
    playersCount : number;
    endTimestamp : number;
}>;

const _globalSettingsController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, GlobalSettings>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, GlobalSettings>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetGlobalSettings(),
            msg => {
                const globalSettings = msg.getGlobalSettings();
                return {
                    isEnabled           : !!globalSettings?.getIsEnabled(),
                    interval            : globalSettings?.getInterval() ?? 0,
                    lastCreateTimestamp : msg.getLastCreateTimestamp() ?? 0,
                };
            },
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze({ ...data }),
});
const _phaseInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, PhaseInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, PhaseInfo>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetPhaseInfo(),
            msg => ({ infoArray : msg.getSinglePhaseInfoArray() }),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze({
        infoArray : Object.freeze([...data.infoArray]),
    }),
});
const _registrationInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, RegistrationInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, RegistrationInfo>({
        fetchData : async tourneyId => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetRegistrationInfo(tourneyId),
            msg => ({
                isRegistered : !!msg.getIsRegistered(),
                tourneyId    : msg.getTourneyId() ?? 0,
                playersCount : msg.getPlayersCount() ?? 0,
                endTimestamp : msg.getEndTimestamp() ?? 0,
            }),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze({ ...data }),
});
const _tourneyInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, TourneyInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, TourneyInfo>({
        fetchData : async tourneyId => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetTourneyInfo(tourneyId),
            msg => msg.getTourneyInfo() ?? null,
        ),
    }),
});
const _fullMapInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, FullMapInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, FullMapInfo>({
        fetchData : async tourneyId => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetFullMapInfo(tourneyId),
            msg => msg.getFullMapInfo() ?? null,
        ),
    }),
});
const _fullBracketInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, FullBracketInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, FullBracketInfo>({
        fetchData : async tourneyId => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetFullBracketInfo(tourneyId),
            msg => msg.getFullBracketInfo() ?? null,
        ),
    }),
});
const _userArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, readonly number[]>({
        fetchData : async tourneyId => Networks_Manager.mapRpcResult(
            await AutoTourneys_Mains_Gateway.reqAtGetUserArray(tourneyId),
            msg => msg.getUserIdArray(),
        ),
        dataExpireTime : 30,
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const GlobalSettingsResource: AuxiliaryTypes_ReadResource.ReadResource<null, GlobalSettings> = _globalSettingsController.resource;
export const PhaseInfoResource: AuxiliaryTypes_ReadResource.ReadResource<null, PhaseInfo> = _phaseInfoController.resource;
export const RegistrationInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, RegistrationInfo> = _registrationInfoController.resource;
export const TourneyInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, TourneyInfo> = _tourneyInfoController.resource;
export const FullMapInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, FullMapInfo> = _fullMapInfoController.resource;
export const FullBracketInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, FullBracketInfo> = _fullBracketInfoController.resource;
export const UserArrayResource: AuxiliaryTypes_ReadResource.ReadResource<number, readonly number[]> = _userArrayController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.GlobalSettingsResource",
    "public",
    _globalSettingsController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.PhaseInfoResource",
    "public",
    _phaseInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.RegistrationInfoResource",
    "user",
    _registrationInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.TourneyInfoResource",
    "public",
    _tourneyInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.FullMapInfoResource",
    "public",
    _fullMapInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.FullBracketInfoResource",
    "public",
    _fullBracketInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Mains_Provider.UserArrayResource",
    "public",
    _userArrayController,
    { reconnectPolicy : "invalidate" },
);

export function getGlobalSettings(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<GlobalSettings>> {
    return GlobalSettingsResource.load(null);
}

export function getAtPhaseInfo(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<PhaseInfo>> {
    return PhaseInfoResource.load(null);
}
export async function getSinglePhaseInfoArrayForPhase(phase: number): Promise<SinglePhaseInfo[]> {
    return (await getAtPhaseInfo())?.infoArray.filter(v => (v.getPhase()) === phase) ?? [];
}
export async function getAllTourneyIdArray(): Promise<number[]> {
    const phaseInfo = await getAtPhaseInfo();
    return phaseInfo?.infoArray.map(v => v.getTourneyId()) ?? [];
}
export async function getLastTourneyId(): Promise<number | null> {
    const tourneyIdArray = await getAllTourneyIdArray();
    return tourneyIdArray.length > 1
        ? Math.max(...tourneyIdArray)
        : (tourneyIdArray[0] ?? null);
}

export function getAtRegistrationInfo(tourneyId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<RegistrationInfo>> {
    return RegistrationInfoResource.load(tourneyId);
}

export function getAtTourneyInfo(tourneyId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<TourneyInfo>> {
    return TourneyInfoResource.load(tourneyId);
}
export function setAtTourneyInfo(tourneyId: number, info: TourneyInfo | null): void {
    _tourneyInfoController.setData(tourneyId, info);
}

export function getAtFullMapInfo(tourneyId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<FullMapInfo>> {
    return FullMapInfoResource.load(tourneyId);
}
export function setAtFullMapInfo(tourneyId: number, info: FullMapInfo | null): void {
    _fullMapInfoController.setData(tourneyId, info);
}

export function getAtFullBracketInfo(tourneyId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<FullBracketInfo>> {
    return FullBracketInfoResource.load(tourneyId);
}
export function setAtFullBracketInfo(tourneyId: number, info: FullBracketInfo | null): void {
    _fullBracketInfoController.setData(tourneyId, info);
}

export async function getAtUserArray(tourneyId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await UserArrayResource.load(tourneyId);
    return data == null ? null : [...data];
}
export function setAtUserArray(tourneyId: number, userIdArray: readonly number[] | null): void {
    _userArrayController.setData(tourneyId, userIdArray);
}

export function getIsNotifiedForRegistration(tourneyId: number): boolean {
    return LocalData_Storage.getIsAutoTourneyNotified(tourneyId);
}
export function setIsNotifiedForRegistration(tourneyId: number, isNotified: boolean): void {
    LocalData_Storage.setIsAutoTourneyNotified(tourneyId, isNotified);
}

export function updateOnMsgAtGetGlobalSettings(msg: AtGetGlobalSettingsResponse): void {
    const globalSettings = msg.getGlobalSettings();
    _globalSettingsController.setData(null, {
        isEnabled           : !!globalSettings?.getIsEnabled(),
        interval            : globalSettings?.getInterval() ?? 0,
        lastCreateTimestamp : msg.getLastCreateTimestamp() ?? 0,
    });
}
export async function updateOnMsgAtSetName(msg: AtSetNameResponse): Promise<void> {
    const tourneyId   = msg.getTourneyId() ?? 0;
    const tourneyInfo = await getAtTourneyInfo(tourneyId);
    if (tourneyInfo) {
        const nextTourneyInfo = tourneyInfo.clone();
        nextTourneyInfo.setNameArray(msg.getNameArray().map(v => v.clone()));
        setAtTourneyInfo(tourneyId, nextTourneyInfo);
    }
}
export async function updateOnMsgAtSetBootTimer(msg: AtSetBootTimerResponse): Promise<void> {
    const tourneyId   = msg.getTourneyId() ?? 0;
    const tourneyInfo = await getAtTourneyInfo(tourneyId);
    if (tourneyInfo) {
        const nextTourneyInfo = tourneyInfo.clone();
        nextTourneyInfo.setBootTimerParams(msg.getBootTimerParams().concat());
        setAtTourneyInfo(tourneyId, nextTourneyInfo);
    }
}
export function updateOnMsgAtGetPhaseInfo(msg: AtGetPhaseInfoResponse): void {
    _phaseInfoController.setData(null, {
        infoArray : msg.getSinglePhaseInfoArray(),
    });
}
export function updateOnMsgAtGetRegistrationInfo(msg: AtGetRegistrationInfoResponse): void {
    const tourneyId = msg.getTourneyId() ?? 0;
    _registrationInfoController.setData(tourneyId, {
        isRegistered : !!msg.getIsRegistered(),
        tourneyId    : tourneyId,
        playersCount : msg.getPlayersCount() ?? 0,
        endTimestamp : msg.getEndTimestamp() ?? 0,
    });
}

export function checkHasFog(tourneyId: number): boolean {
    return tourneyId % 2 == 1;
}

export function getTourneyInfoPhase(tourneyInfo: TourneyInfo): number {
    if (tourneyInfo.getEndTimestamp() != null) {
        return AutoTourneys_Constants.PhaseId.End;
    } else if (tourneyInfo.getBattleTimestamp() != null) {
        return AutoTourneys_Constants.PhaseId.Battle;
    } else if (tourneyInfo.getAdjustmentTimestamp() != null) {
        return AutoTourneys_Constants.PhaseId.Adjustment;
    } else {
        return AutoTourneys_Constants.PhaseId.Registration;
    }
}

export async function checkIsRedForRegistration(): Promise<boolean> {
    const tourneyIdArray = (await getAtPhaseInfo())?.infoArray.filter(v => v.getPhase() === AutoTourneys_Constants.PhaseId.Registration).map(v => v.getTourneyId()) ?? [];
    return tourneyIdArray.some(v => !getIsNotifiedForRegistration(v));
}

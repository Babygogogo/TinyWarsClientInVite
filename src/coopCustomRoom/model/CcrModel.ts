import {
    AppSessions_DomainReadModelRegistry,
    Wars_Constants,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Users_Utils,
    Cos_Constants,
    ForceSkins_Utils,
    Helpers_Misc,
    PlayerRules_Utils,
    GameConfigs_Provider,
    Helpers_Collection,
    WarRules_Utils_CommonData,
    NormalMap_Model_NormalMapModel,
    Users_Model,
    GameModes_Constants,
    Players_Constants,
    CoopCustomRoom_Model_CcrProxy,
    ForceSkins_Constants,
    Lobby_BadgeController,
    LocalData_Storage,
    Networks_Manager,
    BootTimers_Constants,
    UiBridges_AppUiBridge,
    type WarSettings_PageDataTypes,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_RoomFilter,
} from "../../internal.ts";
import type { CcrRoomPlayerInfo } from "../../proto/schema/CommonProto/CoopCustomRoom/CcrRoomPlayerInfo.ts";
import type { CcrRoomStaticInfo } from "../../proto/schema/CommonProto/CoopCustomRoom/CcrRoomStaticInfo.ts";
import type { C as CcrCreateRoomRequest } from "../../proto/schema/CommonProto/NetMessage/MsgCcrCreateRoom/C.ts";
import type { S as CcrGetRoomPlayerInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCcrGetRoomPlayerInfo/S.ts";
import type { S as CcrGetRoomStaticInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCcrGetRoomStaticInfo/S.ts";
import type { C as CcrJoinRoomRequest } from "../../proto/schema/CommonProto/NetMessage/MsgCcrJoinRoom/C.ts";

export type DataForCreateRoom   = CcrCreateRoomRequest;
export type DataForJoinRoom     = CcrJoinRoomRequest;

const _roomStaticInfoController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, CcrRoomStaticInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, CcrRoomStaticInfo>({
        maxBatchSize  : 64,
        batchWindowMs : 12,
        fetchBatch    : async (roomIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await CoopCustomRoom_Model_CcrProxy.reqCcrGetRoomStaticInfoArray(roomIdArray),
            data => {
                const map = new Map<number, CcrRoomStaticInfo>();
                for (const info of data.getInfoArray()) {
                    const roomId = info.getRoomId();
                    if (roomId != null) {
                        map.set(roomId, info);
                    }
                }
                return map;
            },
        ),
        onDataFetched : (roomId, data) => LocalData_Storage.StoreCcrRoomStaticInfo.setData(roomId, data),
    }),
    readLocal  : (roomId: number) => LocalData_Storage.StoreCcrRoomStaticInfo.getData(roomId),
    writeLocal : (roomId: number, data) => LocalData_Storage.StoreCcrRoomStaticInfo.setData(roomId, data),
});
const _roomPlayerInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, CcrRoomPlayerInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, CcrRoomPlayerInfo>({
        maxBatchSize : 64,
        fetchBatch   : async (roomIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await CoopCustomRoom_Model_CcrProxy.reqCcrGetRoomPlayerInfoArray(roomIdArray),
            data => {
                const map = new Map<number, CcrRoomPlayerInfo>();
                for (const info of data.getInfoArray()) {
                    const roomId = info.getRoomId();
                    if (roomId != null) {
                        map.set(roomId, info);
                    }
                }
                return map;
            },
        ),
    }),
});
const _joinableRoomIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await CoopCustomRoom_Model_CcrProxy.reqCcrGetJoinableRoomIdArray(),
            data => data.getRoomIdArray(),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _joinedRoomIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await CoopCustomRoom_Model_CcrProxy.reqCcrGetJoinedRoomIdArray(),
            data => data.getRoomIdArray(),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const RoomStaticInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, CcrRoomStaticInfo> = _roomStaticInfoController.resource;
export const RoomPlayerInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, CcrRoomPlayerInfo> = _roomPlayerInfoController.resource;
export const JoinableRoomIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _joinableRoomIdArrayController.resource;
export const JoinedRoomIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _joinedRoomIdArrayController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "CoopCustomRoom_Model_CcrModel.RoomStaticInfoResource",
    "public",
    _roomStaticInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "CoopCustomRoom_Model_CcrModel.RoomPlayerInfoResource",
    "public",
    _roomPlayerInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "CoopCustomRoom_Model_CcrModel.JoinableRoomIdArrayResource",
    "public",
    _joinableRoomIdArrayController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "CoopCustomRoom_Model_CcrModel.JoinedRoomIdArrayResource",
    "user",
    _joinedRoomIdArrayController,
    { reconnectPolicy : "invalidate" },
);

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for rooms.
////////////////////////////////////////////////////////////////////////////////////////////////////
export function getRoomStaticInfo(roomId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomStaticInfo>> {
    return RoomStaticInfoResource.load(roomId);
}
function setRoomStaticInfo(roomId: number, info: AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomStaticInfo>): Promise<void> {
    return Helpers_Misc.getExisted(_roomStaticInfoController.setDataAndPersist)(roomId, info);
}

export function getRoomPlayerInfo(roomId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomPlayerInfo>> {
    return RoomPlayerInfoResource.load(roomId);
}
function setRoomPlayerInfo(roomId: number, info: AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomPlayerInfo>): void {
    _roomPlayerInfoController.setData(roomId, info);
}

export async function getJoinableRoomIdArray(forceNew: boolean): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await JoinableRoomIdArrayResource.load(null, forceNew);
    return data == null ? null : [...data];
}
export function setJoinableRoomIdArray(roomIdArray: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>): void {
    _joinableRoomIdArrayController.setData(null, roomIdArray);
}

export async function getJoinedRoomIdArray(forceNew: boolean): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await JoinedRoomIdArrayResource.load(null, forceNew);
    return data == null ? null : [...data];
}
export function setJoinedRoomIdArray(roomIdArray: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>): void {
    _joinedRoomIdArrayController.setData(null, roomIdArray);
}

export async function getJoinableRoomIdSetWithFilter(filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_RoomFilter.RoomFilter>): Promise<Set<number>> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return new Set();
    }

    const unjoinedRoomIdArray = await getJoinableRoomIdArray(false);
    return ((filter == null) || (!unjoinedRoomIdArray?.length))
        ? new Set(unjoinedRoomIdArray)
        : getFilteredRoomIdSet(unjoinedRoomIdArray, filter);
}
export async function getJoinedRoomIdSetWithFilter(filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_RoomFilter.RoomFilter>): Promise<Set<number>> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return new Set();
    }

    const joinedRoomIdArray = await getJoinedRoomIdArray(false);
    return ((filter == null) || (!joinedRoomIdArray?.length))
        ? new Set(joinedRoomIdArray)
        : getFilteredRoomIdSet(joinedRoomIdArray, filter);
}
async function getFilteredRoomIdSet(roomIdArray: number[], filter: AuxiliaryTypes_RoomFilter.RoomFilter): Promise<Set<number>> {
    const [roomStaticInfoArray, roomPlayerInfoArray] = await Promise.all([
        await Promise.all(roomIdArray.map(v => getRoomStaticInfo(v))),
        await Promise.all(roomIdArray.map(v => getRoomPlayerInfo(v))),
    ]);
    const filteredRoomIdSet = new Set<number>();
    for (let i = 0; i < roomIdArray.length; ++i) {
        const roomId = roomIdArray[i];
        if (await checkIsMeetFilter({
            roomId         : roomId,
            roomStaticInfo : roomStaticInfoArray[i],
            roomPlayerInfo : roomPlayerInfoArray[i],
            filter         : filter,
        })) {
            filteredRoomIdSet.add(roomId);
        }
    }

    return filteredRoomIdSet;
}

export async function checkIsRed(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasCcrActionableRoom;
}
export async function checkIsRedForRoom(roomId: number): Promise<boolean> {
    const [roomStaticInfo, roomPlayerInfo] = await Promise.all([
        getRoomStaticInfo(roomId),
        getRoomPlayerInfo(roomId),
    ]);
    if ((roomStaticInfo) && (roomPlayerInfo)) {
        const selfUserId        = Users_Model.getSelfUserId();
        const playerDataList    = roomPlayerInfo.getPlayerDataList();
        const selfPlayerData    = playerDataList.find(v => v.getUserId() === selfUserId);
        if ((selfPlayerData) && (!selfPlayerData.getIsReady())) {
            return true;
        }

        const warRuleCommonData = Helpers_Misc.getExisted(roomStaticInfo.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData());
        if ((playerDataList.length === WarRules_Utils_CommonData.getPlayersCountUnneutral(warRuleCommonData))   &&
            (playerDataList.every(v => v.getIsReady()))                                                                             &&
            (selfPlayerData)                                                                                                        &&
            (roomPlayerInfo.getOwnerPlayerIndex() === selfPlayerData.getPlayerIndex())
        ) {
            return true;
        }
    }
    return false;
}
export async function checkCanStartGame(roomId: number): Promise<boolean> {
    const [roomStaticInfo, roomPlayerInfo] = await Promise.all([
        getRoomStaticInfo(roomId),
        getRoomPlayerInfo(roomId),
    ]);
    if ((roomStaticInfo == null) || (roomPlayerInfo == null)) {
        return false;
    }

    const selfUserId        = Users_Model.getSelfUserId();
    const playerDataList    = roomPlayerInfo.getPlayerDataList();
    const selfPlayerData    = playerDataList.find(v => v.getUserId() === selfUserId);
    const warRuleCommonData = Helpers_Misc.getExisted(roomStaticInfo.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData());
    return (selfPlayerData != null)
        && (selfPlayerData.getPlayerIndex() === roomPlayerInfo.getOwnerPlayerIndex())
        && (playerDataList.length == WarRules_Utils_CommonData.getPlayersCountUnneutral(warRuleCommonData))
        && (playerDataList.every(v => v.getIsReady()));
}

export function updateOnMsgCcrGetRoomStaticInfo(data: CcrGetRoomStaticInfoResponse): Promise<void> {
    return setRoomStaticInfo(data.getRoomId() ?? 0, data.getRoomStaticInfo() ?? null);
}

export function updateOnMsgCcrGetRoomPlayerInfo(data: CcrGetRoomPlayerInfoResponse): void {
    setRoomPlayerInfo(data.getRoomId() ?? 0, data.getRoomPlayerInfo() ?? null);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function createDataForCommonWarPlayerInfoPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<WarSettings_PageDataTypes.WarPlayerInfoPageData> {
    if (roomId == null) {
        return null;
    }

    const [roomStaticInfo, roomPlayerInfo] = await Promise.all([
        getRoomStaticInfo(roomId),
        getRoomPlayerInfo(roomId),
    ]);
    if ((roomStaticInfo == null) || (roomPlayerInfo == null)) {
        return null;
    }

    const settingsForCommon     = Helpers_Misc.getExisted(roomStaticInfo.getSettingsForCommon());
    const warRuleCommonData     = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule()?.getWarRuleCommonData());
    const playersCountUnneutral = WarRules_Utils_CommonData.getPlayersCountUnneutral(warRuleCommonData);
    const playerDataList        = roomPlayerInfo.getPlayerDataList();
    const playerInfoArray       : AuxiliaryTypes_AuxiliaryTypes.PlayerInfo[] = [];
    for (let playerIndex = Players_Constants.PlayerIndex.First; playerIndex <= playersCountUnneutral; ++playerIndex) {
        const playerData    = playerDataList.find(v => v.getPlayerIndex() === playerIndex);
        const userId        = playerData?.getUserId() ?? null;
        const isReady       = playerData?.getIsReady() ?? null;

        playerInfoArray.push({
            playerIndex       : playerIndex,
            teamIndex         : WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex).getTeamIndex(),
            isAi              : (userId == null) && (!!isReady),
            userId            : userId,
            coId              : playerData ? playerData.getCoId() : null,
            unitAndTileSkinId : playerData?.getUnitAndTileSkinId() ?? null,
            isReady           : isReady,
            isInTurn          : null,
            isDefeat          : null,
            restTimeToBoot    : null,
        });
    }

    const gcData = await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion()));
    return {
        gameConfig             : gcData,
        playersCountUnneutral  : playersCountUnneutral,
        roomOwnerPlayerIndex   : roomPlayerInfo.getOwnerPlayerIndex() ?? null,
        callbackOnExitRoom     : () => CoopCustomRoom_Model_CcrProxy.reqCcrExitRoom(roomId),
        callbackOnDeletePlayer : (playerIndex, forbidReentrance) => CoopCustomRoom_Model_CcrProxy.reqCcrDeletePlayer(roomId, playerIndex, forbidReentrance),
        callbackOnAddDummy     : (playerDataList.filter(v => (v.getUserId() == null) || (Users_Utils.checkIsDummy(v.getUserId()))).length >= playersCountUnneutral - 2)
            ? null
            : playerIndex => {
                const availableCoIdArray = [...PlayerRules_Utils.getFinalCcwHumanCoIdSet({
                    playerRule      : WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex),
                    gameConfig      : gcData,
                    hasFogByDefault : warRuleCommonData.getHasFogByDefault(),
                    includeRandom   : true,
                })];
                const usedSkinIdArray       = Helpers_Collection.getNonNullElements(playerInfoArray.map(v => v.unitAndTileSkinId));
                const availableSkinIdArray  = ForceSkins_Utils.getAllSkinIdArray(false).filter(v => !usedSkinIdArray.includes(v));

                UiBridges_AppUiBridge.chooseCoAndColor({
                    gcData               : gcData,
                    availableCoIdArray   : availableCoIdArray,
                    availableSkinIdArray : availableSkinIdArray,
                    currentCoId          : availableCoIdArray[0],
                    currentSkinId        : availableSkinIdArray[0],
                    callback             : (coId, skinId) => CoopCustomRoom_Model_CcrProxy.reqCcrAddDummy(roomId, playerIndex, coId, skinId),
                });
            },
        callbackOnChangeDummy : playerIndex => {
            const playerInfo        = playerInfoArray.find(v => v.playerIndex === playerIndex);
            const currentCoId       = playerInfo?.coId ?? Cos_Constants.CoId.Empty;
            const currentSkinId     = playerInfo?.unitAndTileSkinId ?? ForceSkins_Constants.SkinId.First;
            const usedSkinIdArray   = Helpers_Collection.getNonNullElements(playerInfoArray.filter(v => v.playerIndex !== playerIndex).map(v => v.unitAndTileSkinId));

            UiBridges_AppUiBridge.chooseCoAndColor({
                gcData             : gcData,
                availableCoIdArray : [...PlayerRules_Utils.getFinalCcwHumanCoIdSet({
                    playerRule      : WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex),
                    gameConfig      : gcData,
                    hasFogByDefault : warRuleCommonData.getHasFogByDefault(),
                    includeRandom   : true,
                })],
                availableSkinIdArray : ForceSkins_Utils.getAllSkinIdArray(false).filter(v => !usedSkinIdArray.includes(v)),
                currentCoId          : currentCoId,
                currentSkinId        : currentSkinId,
                callback             : (coId, skinId) => {
                    if ((coId !== currentCoId)  ||
                        (skinId !== currentSkinId)
                    ) {
                        CoopCustomRoom_Model_CcrProxy.reqCcrSetDummySettings(roomId, playerIndex, coId, skinId);
                    }
                },
            });
        },
        playerInfoArray : playerInfoArray,
        enterTurnTime   : null,
        isReplay        : false,
    };
}

export async function createDataForCommonWarBasicSettingsPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>, showPassword: boolean): Promise<WarSettings_PageDataTypes.WarBasicSettingsPageData> {
    if (roomId == null) {
        return null;
    }

    const roomInfo = await getRoomStaticInfo(roomId);
    if (roomInfo == null) {
        return { dataArrayForListSettings : [] };
    }

    const settingsForCommon = Helpers_Misc.getExisted(roomInfo.getSettingsForCommon());
    const instanceWarRule   = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule());
    const settingsForCcw    = Helpers_Misc.getExisted(roomInfo.getSettingsForCcw());
    const bootTimerParams   = settingsForCcw.getBootTimerParams();
    const normalMapId       = settingsForCcw.getNormalMapId();
    const gameConfig        = (await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())));
    const warEventFullData  = (await NormalMap_Model_NormalMapModel.getRawData(normalMapId))?.getWarEventFullData() ?? null;
    const warPassword       = settingsForCcw.getWarPassword();
    const timerType         = bootTimerParams[0] as BootTimers_Constants.TimerTypeId;
    const openData          : WarSettings_PageDataTypes.WarBasicSettingsPageData = {
        dataArrayForListSettings : [
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.NormalMapId,
                currentValue     : normalMapId,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarName,
                currentValue     : settingsForCcw.getWarName() ?? null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarPassword,
                currentValue     : warPassword == null ? null : (showPassword ? warPassword : `****`),
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarComment,
                currentValue     : settingsForCcw.getWarComment() ?? null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarRuleTitle,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.HasFog,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.Weather,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TileTheme,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarEvent,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TurnsAndWarOperationsLimit,
                currentValue     : `${settingsForCommon.getTurnsLimit()}, ${settingsForCommon.getWarOperationsLimit()}`,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TimerType,
                currentValue     : timerType,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
        ],
    };
    if (timerType === BootTimers_Constants.TimerTypeId.Regular) {
        openData.dataArrayForListSettings.push({
            settingsType     : Wars_Constants.BasicSettingsTypeId.TimerRegularParam,
            currentValue     : bootTimerParams[1],
            instanceWarRule  : instanceWarRule,
            gameConfig       : gameConfig,
            warEventFullData : warEventFullData,
            callbackOnModify : null,
        });
    } else if (timerType === BootTimers_Constants.TimerTypeId.Incremental) {
        openData.dataArrayForListSettings.push(
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TimerIncrementalParams,
                currentValue     : `${bootTimerParams[1]}, ${bootTimerParams[2]}, ${bootTimerParams[3] ?? 0}`,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
        );
    } else {
        throw Helpers_Misc.newError(`CcrModel.createDataForCommonWarBasicSettingsPage() invalid timerType.`);
    }

    return openData;
}

export async function createDataForCommonWarAdvancedSettingsPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<WarSettings_PageDataTypes.WarAdvancedSettingsPageData> {
    if (roomId == null) {
        return null;
    }

    const roomInfo = await getRoomStaticInfo(roomId);
    if (roomInfo == null) {
        return null;
    }

    const settingsForCommon = Helpers_Misc.getExisted(roomInfo.getSettingsForCommon());
    const instanceWarRule   = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule());
    return {
        canModify       : false,
        gcData          : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())),
        instanceWarRule : instanceWarRule,
        gameModeId      : GameModes_Constants.ModeId.Coop,
    };
}

async function checkIsMeetFilter({ roomId, roomPlayerInfo, roomStaticInfo, filter }: {
    roomId          : number;
    roomPlayerInfo  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomPlayerInfo>;
    roomStaticInfo  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<CcrRoomStaticInfo>;
    filter          : AuxiliaryTypes_RoomFilter.RoomFilter | null;
}): Promise<boolean> {
    if (roomPlayerInfo == null) {
        return false;
    }

    if (filter == null) {
        return true;
    }

    {
        const filterRoomId = filter.roomId;
        if ((filterRoomId != null) && (roomId !== filterRoomId)) {
            return false;
        }
    }

    const instanceWarRule = roomStaticInfo?.getSettingsForCommon()?.getInstanceWarRule();
    {
        const filterHasFog = filter.hasFog;
        if ((filterHasFog != null) && ((!!instanceWarRule?.getWarRuleCommonData()?.getHasFogByDefault()) !== filterHasFog)) {
            return false;
        }
    }

    const playerDataList = roomPlayerInfo.getPlayerDataList();
    {
        const filterUserIdInRoom = filter.userIdInRoom;
        if ((filterUserIdInRoom != null) && (!playerDataList.some(v => v.getUserId() === filterUserIdInRoom))) {
            return false;
        }
    }

    {
        const filterUserIdNotInRoom = filter.userIdNotInRoom;
        if ((filterUserIdNotInRoom != null) && (playerDataList.some(v => v.getUserId() === filterUserIdNotInRoom))) {
            return false;
        }
    }

    {
        const filterCoCategoryId = filter.coCategoryId;
        if (filterCoCategoryId != null) {
            const configVersion = roomStaticInfo?.getSettingsForCommon()?.getConfigVersion();
            if (configVersion == null) {
                return false;
            }

            const gameConfig = await GameConfigs_Provider.getGameConfig(configVersion);
            if (gameConfig == null) {
                return false;
            }

            if (!playerDataList.some(v => gameConfig.getCoBasicCfg(v.getCoId())?.getCoCategoryId() === filterCoCategoryId)) {
                return false;
            }
        }
    }

    {
        const filterMapName = filter.mapName?.trim();
        if (filterMapName) {
            const normalMapId = roomStaticInfo ? (roomStaticInfo.getSettingsForCcw()?.getNormalMapId() ?? 0) : null;
            if (normalMapId == null) {
                return false;
            }

            const mapRawData    = await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
            const lowerCaseName = filterMapName.toLocaleLowerCase();
            if (!(mapRawData?.getMapNameArray() ?? []).some(v => {
                const name = v.getText();
                return (!!name) && (name.toLocaleLowerCase().includes(lowerCaseName));
            })) {
                return false;
            }
        }
    }

    return true;
}

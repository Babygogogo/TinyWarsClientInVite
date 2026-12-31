import {
    AppSessions_DomainReadModelRegistry,
    type Notifications_Mapping,
    Notifications_Dispatcher,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ChunkSync,
    AuxiliaryTypes_ReadResource,
    WarRules_Utils_Instance,
    Helpers_Gzip,
    FogMaps_Constants,
    Campaigns_Mains_Provider,
    Helpers_Misc,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Users_Model,
    Turns_Constants,
    Players_Constants,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_Constants,
    UiBridges_AppUiBridge,
    LocalData_Storage,
    Logger,
    Networks_Manager,
    Lang_Constants, Lang_TextType,
    SingleRankedWars_Constants,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { S as CampaignCreateWarResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignCreateWar/S.ts";
import type { S as CampaignSaveWarResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignSaveWar/S.ts";
import type { S as SpmCreateScwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmCreateScw/S.ts";
import type { S as SpmCreateSfwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmCreateSfw/S.ts";
import type { S as SpmCreateSrwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmCreateSrw/S.ts";
import type { S as SpmGetAllWarSaveSlotTimestampsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetAllWarSaveSlotTimestamps/S.ts";
import type { S as SpmGetRankListResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetRankList/S.ts";
import type { SpmRankInfoForRule } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetRankList/SpmRankInfoForRule.ts";
import type { S as SpmGetReplayDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetReplayData/S.ts";
import type { S as SpmGetWarSaveSlotFullDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetWarSaveSlotFullData/S.ts";
import type { S as SpmGetWarSaveSlotFullDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmGetWarSaveSlotFullDataArray/S.ts";
import type { S as SpmSaveScwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmSaveScw/S.ts";
import type { S as SpmSaveSfwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmSaveSfw/S.ts";
import type { S as SpmSaveSrwResponse } from "../../proto/schema/CommonProto/NetMessage/MsgSpmSaveSrw/S.ts";
import { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { SpmWarSaveSlotFullData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotFullData.ts";
import { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

// 多人模式战局当前数据（需要把后端warID改为数据库自增，下同）
// 多人模式半路回放

export const SLOT_SYNC_BATCH_SIZE = 4;

const _slotSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({
    batchSize : SLOT_SYNC_BATCH_SIZE,
});

export const SlotSyncProgressStore: AuxiliaryTypes_ChunkSync.ReadOnlyChunkSyncProgressStore = _slotSyncRunner.progressStore;

function _decodeSlotFullDataSafely(d: SpmWarSaveSlotFullData): AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData | null {
    const slotIndex = d.getSlotIndex() ?? 0;
    try {
        return {
            slotIndex : slotIndex,
            warData   : SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(d.getCompressedWarData()))),
            extraData : SpmWarSaveSlotExtraData.decode(Helpers_Misc.getExisted(d.getEncodedExtraData())),
        };
    } catch (error) {
        Logger.warn(`SpmModel failed to decode save slot ${slotIndex}.`, error);
        return null;
    }
}

const _allSlotTimestampsController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, ReadonlyMap<number, number>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, ReadonlyMap<number, number>>({
        fetchData : async () => {
            const selfUserId = Users_Model.getSelfUserId();
            if (selfUserId == null) {
                return { ok : false, reason : "disconnected" };
            }
            const res = await SinglePlayerMode_Model_SpmProxy.reqSpmGetAllWarSaveSlotTimestamps();
            if (Users_Model.getSelfUserId() !== selfUserId) {
                return { ok : false, reason : "disconnected" };
            }
            return Networks_Manager.mapRpcResult(res, data => {
                const dict = new Map<number, number>();
                for (const info of data.getInfoArray()) {
                    dict.set(info.getSlotIndex() ?? 0, info.getTimestamp() ?? 0);
                }
                return dict;
            });
        },
    }),
    normalizeData : data => data == null ? null : new Map(data),
});
const _slotFullDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData>({
        maxBatchSize  : SLOT_SYNC_BATCH_SIZE,
        batchWindowMs : 12,
        fetchBatch    : async (slotIndexArray: readonly number[]) => {
            const selfUserId = Users_Model.getSelfUserId();
            if (selfUserId == null) {
                return { ok : false, reason : "disconnected" };
            }
            const res = await SinglePlayerMode_Model_SpmProxy.reqSpmGetWarSaveSlotFullDataArray(slotIndexArray);
            if (!res.ok) {
                return Networks_Manager.mapRpcResult(res, () => new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData>());
            }
            if (Users_Model.getSelfUserId() !== selfUserId) {
                return { ok : false, reason : "disconnected" };
            }
            const map = new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData>();
            for (const d of res.data.getSlotDataArray()) {
                const decoded = _decodeSlotFullDataSafely(d);
                if (decoded != null) {
                    map.set(decoded.slotIndex, decoded);
                }
            }
            return { ok : true, data : map };
        },
        onDataFetched : (slotIndex, data) => {
            const userId = Users_Model.getSelfUserId();
            if (userId == null) {
                return undefined;
            }
            if (data == null) {
                clearSpwBoardViewTransformId(slotIndex);
            }
            return LocalData_Storage.StoreSpmWarSaveSlotFullData.setData(userId, slotIndex, data ?? null);
        },
    }),
    getVersion   : async (slotIndex: number) => (await AllSlotTimestampsResource.load(null))?.get(slotIndex) ?? null,
    isLocalFresh : (localData, timestamp) => (localData.extraData.getTimestamp() ?? 0) === timestamp,
    readLocal    : (slotIndex: number) => {
        const userId = Users_Model.getSelfUserId();
        return userId == null ? Promise.resolve(null) : LocalData_Storage.StoreSpmWarSaveSlotFullData.getData(userId, slotIndex);
    },
    writeLocal : async (slotIndex: number, data) => {
        const userId = Users_Model.getSelfUserId();
        if (userId != null) {
            await LocalData_Storage.StoreSpmWarSaveSlotFullData.setData(userId, slotIndex, data);
        }
    },
    hydrateStaleLocal : false,
});

export const AllSlotTimestampsResource: AuxiliaryTypes_ReadResource.ReadResource<null, ReadonlyMap<number, number>> = _allSlotTimestampsController.resource;
export const WarSaveSlotFullDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData> = _slotFullDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "SinglePlayerMode_Model_SpmModel.AllSlotTimestampsResource",
    "user",
    {
        resource     : _allSlotTimestampsController.resource,
        abortPending : () => {
            _slotSyncRunner.abort();
            _allSlotTimestampsController.abortPending();
        },
        clearMemory : () => {
            _slotSyncRunner.reset();
            _allSlotTimestampsController.clearMemory();
        },
    },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "SinglePlayerMode_Model_SpmModel.WarSaveSlotFullDataResource",
    "user",
    _slotFullDataController,
);

export function init(): void {
    Notifications_Dispatcher.addEventListeners([
        { type : "MsgSpmValidateSrw",   callback : _onNotifyMsgSpmValidateSrw },
    ], null);
}

function _onNotifyMsgSpmValidateSrw(payload: Notifications_Mapping.Mapping["MsgSpmValidateSrw"]): void {
    const data      = payload.msg;
    const status    = data.getStatus();
    if (status === SingleRankedWars_Constants.ValidateStatusId.ConfigVersionNotLatest) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0278));
    } else if (status === SingleRankedWars_Constants.ValidateStatusId.ScoreNotHighest) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0279));
    } else if (status === SingleRankedWars_Constants.ValidateStatusId.ScoreTooLow) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0281));
    } else {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0280));
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for save slots.
////////////////////////////////////////////////////////////////////////////////////////////////////
export async function getAllSlotTimestamps(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<Map<number, number>>> {
    const data = await AllSlotTimestampsResource.load(null);
    return data == null ? null : new Map(data);
}
function setAllSlotTimestamps(dict: Map<number, number>): void {
    _allSlotTimestampsController.setData(null, dict);
}

export function getSlotFullData(slotIndex: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData>> {
    return WarSaveSlotFullDataResource.load(slotIndex);
}
function setSlotFullData(slotIndex: number, fullData: AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData | null): Promise<void> {
    return Helpers_Misc.getExisted(_slotFullDataController.setDataAndPersist)(slotIndex, fullData);
}

export async function updateOnMsgSpmGetAllWarSaveSlotTimestamps(data: SpmGetAllWarSaveSlotTimestampsResponse): Promise<Networks_Manager.RpcResult<ReadonlyMap<number, number>>> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return { ok : false, reason : "disconnected" };
    }

    const token   = _slotSyncRunner.beginGeneration();
    const isValid = (): boolean => token.isCurrent() && (Users_Model.getSelfUserId() === selfUserId);

    const existingDataDict = await LocalData_Storage.StoreSpmWarSaveSlotFullData.getAllDataDictForKey1(selfUserId);
    if (!isValid()) {
        return { ok : false, reason : "disconnected" };
    }

    const infoArray          = data.getInfoArray();
    const neededSlotIndexSet = new Set<number>();
    const resultDict         = new Map<number, number>();
    for (const info of infoArray) {
        const slotIndex = info.getSlotIndex() ?? 0;
        const timestamp = info.getTimestamp() ?? 0;
        resultDict.set(slotIndex, timestamp);

        const existingData = existingDataDict?.get(slotIndex);
        if ((existingData == null) ||
            ((existingData.extraData.getTimestamp() ?? 0) !== timestamp)
        ) {
            neededSlotIndexSet.add(slotIndex);
        } else {
            const snap = WarSaveSlotFullDataResource.getSnapshot(slotIndex);
            if ((!_slotFullDataController.hasKey(slotIndex)) || snap.isStale || snap.isFetching || ((snap.data?.extraData.getTimestamp() ?? 0) !== timestamp)) {
                _slotFullDataController.setData(slotIndex, existingData, { persist : false });
            }
        }
    }

    const orphanBatchEntries: Array<readonly [number, number, null]> = [];
    if (existingDataDict != null) {
        for (const existingSlotIndex of existingDataDict.keys()) {
            if (!resultDict.has(existingSlotIndex)) {
                _slotFullDataController.setData(existingSlotIndex, null, { persist : false });
                clearSpwBoardViewTransformId(existingSlotIndex);
                orphanBatchEntries.push([selfUserId, existingSlotIndex, null]);
            }
        }
    }
    if (orphanBatchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreSpmWarSaveSlotFullData.setDataBatch(orphanBatchEntries);
        } catch (error) {
            Logger.warn("SpmModel.updateOnMsgSpmGetAllWarSaveSlotTimestamps() failed to delete orphan slots.", error);
        }
        if (!isValid()) {
            return { ok : false, reason : "disconnected" };
        }
    }

    const syncRes = await _slotSyncRunner.run(
        {
            ids          : [...neededSlotIndexSet],
            isOuterValid : () => Users_Model.getSelfUserId() === selfUserId,
            fetchChunk   : chunk => SinglePlayerMode_Model_SpmProxy.reqSpmGetWarSaveSlotFullDataArray(chunk),
            applyChunk   : (resData, isCurrent) => _applySpmSlotFullDataArrayBatch(resData, selfUserId, isCurrent),
            onComplete   : () => {
                setAllSlotTimestamps(resultDict);
            },
        },
        token,
    );
    if (!syncRes.ok) {
        return AuxiliaryTypes_ChunkSync.toFailureRpcResult(syncRes);
    }

    return { ok : true, data : resultDict };
}

async function _applySpmSlotFullDataArrayBatch(
    data           : SpmGetWarSaveSlotFullDataArrayResponse,
    expectedUserId : number,
    isCurrent      : () => boolean,
): Promise<void> {
    if ((!isCurrent()) || (Users_Model.getSelfUserId() !== expectedUserId)) {
        return;
    }

    const batchEntries: Array<readonly [number, number, AuxiliaryTypes_AuxiliaryTypes.DecodedSpmWarSaveSlotData]> = [];
    for (const d of data.getSlotDataArray()) {
        const decoded = _decodeSlotFullDataSafely(d);
        if (decoded != null) {
            _slotFullDataController.setData(decoded.slotIndex, decoded, { persist : false });
            batchEntries.push([expectedUserId, decoded.slotIndex, decoded]);
        }
    }
    if (batchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreSpmWarSaveSlotFullData.setDataBatch(batchEntries);
        } catch (error) {
            Logger.warn("SpmModel.updateOnMsgSpmGetWarSaveSlotFullDataArray() failed to persist batch.", error);
        }
    }
}

export async function updateOnMsgSpmGetWarSaveSlotFullDataArray(data: SpmGetWarSaveSlotFullDataArrayResponse): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }
    await _applySpmSlotFullDataArrayBatch(data, selfUserId, () => true);
}

export function updateOnMsgSpmGetWarSaveSlotFullData(data: SpmGetWarSaveSlotFullDataResponse): Promise<void> {
    if (Users_Model.getSelfUserId() == null) {
        return Promise.resolve();
    }

    const slotIndex = data.getSlotIndex() ?? 0;
    const slotData  = data.getSlotData();
    if (slotData == null) {
        clearSpwBoardViewTransformId(slotIndex);
        return setSlotFullData(slotIndex, null);
    } else {
        return setSlotFullData(slotIndex, {
            slotIndex : slotIndex,
            warData   : SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(slotData.getCompressedWarData()))),
            extraData : SpmWarSaveSlotExtraData.decode(Helpers_Misc.getExisted(slotData.getEncodedExtraData())),
        });
    }
}

export function updateOnMsgSpmCreateScw(data: SpmCreateScwResponse): Promise<void> {
    const slotIndex = data.getSlotIndex() ?? 0;
    clearSpwBoardViewTransformId(slotIndex);
    return updateTimestampAndSlotFullData(slotIndex, Helpers_Misc.getExisted(data.getExtraData()), Helpers_Misc.getExisted(data.getWarData()));
}
export async function updateOnMsgSpmCreateSfw(data: SpmCreateSfwResponse): Promise<void> {
    const slotIndex = data.getSlotIndex() ?? 0;
    clearSpwBoardViewTransformId(slotIndex);
    await updateTimestampAndSlotFullData(slotIndex, Helpers_Misc.getExisted(data.getExtraData()), Helpers_Misc.getExisted(data.getWarData()));

    // PanelHelpers.open(PanelHelpers.PanelDict.CommonConfirmPanel, {
    //     content : Lang.getText(LangTextType.A0107),
    //     callback: () => {
    //         FlowManager.gotoSinglePlayerWar({
    //             slotIndex       : Helpers.getExisted(data.slotIndex),
    //             slotExtraData   : Helpers.getExisted(data.extraData),
    //             warData         : Helpers.getExisted(data.warData),
    //         });
    //     },
    // });
}
export function updateOnMsgSpmCreateSrw(data: SpmCreateSrwResponse): Promise<void> {
    const slotIndex = data.getSlotIndex() ?? 0;
    clearSpwBoardViewTransformId(slotIndex);
    return updateTimestampAndSlotFullData(slotIndex, Helpers_Misc.getExisted(data.getExtraData()), Helpers_Misc.getExisted(data.getWarData()));
}
export function updateOnMsgCampaignCreateWar(data: CampaignCreateWarResponse): Promise<void> {
    const slotIndex = data.getSlotIndex() ?? 0;
    clearSpwBoardViewTransformId(slotIndex);
    return updateTimestampAndSlotFullData(slotIndex, Helpers_Misc.getExisted(data.getSlotExtraData()), Helpers_Misc.getExisted(data.getWarData()));
}
export function updateOnMsgSpmSaveScw(data: SpmSaveScwResponse): Promise<void> {
    return updateTimestampAndSlotFullData(
        data.getSlotIndex() ?? 0,
        Helpers_Misc.getExisted(data.getSlotExtraData()),
        SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(data.getCompressedWarData()))),
    );
}
export function updateOnMsgSpmSaveSfw(data: SpmSaveSfwResponse): Promise<void> {
    return updateTimestampAndSlotFullData(
        data.getSlotIndex() ?? 0,
        Helpers_Misc.getExisted(data.getSlotExtraData()),
        SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(data.getCompressedWarData()))),
    );
}
export function updateOnMsgSpmSaveSrw(data: SpmSaveSrwResponse): Promise<void> {
    return updateTimestampAndSlotFullData(
        data.getSlotIndex() ?? 0,
        Helpers_Misc.getExisted(data.getSlotExtraData()),
        SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(data.getCompressedWarData()))),
    );
}
export function updateOnMsgCampaignSaveWar(data: CampaignSaveWarResponse): Promise<void> {
    return updateTimestampAndSlotFullData(
        data.getSlotIndex() ?? 0,
        Helpers_Misc.getExisted(data.getSlotExtraData()),
        SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(data.getCompressedWarData()))),
    );
}
export async function updateOnMsgSpmDeleteWarSaveSlot(slotIndex: number): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }

    const prevDict = await AllSlotTimestampsResource.load(null);
    if (Users_Model.getSelfUserId() !== selfUserId) {
        return;
    }
    if ((prevDict != null) && (prevDict.has(slotIndex))) {
        const nextDict = new Map(prevDict);
        nextDict.delete(slotIndex);
        setAllSlotTimestamps(nextDict);
    }
    await setSlotFullData(slotIndex, null);
    clearSpwBoardViewTransformId(slotIndex);
}

function clearSpwBoardViewTransformId(slotIndex: number): void {
    const userId = Users_Model.getSelfUserId();
    if (userId != null) {
        LocalData_Storage.setSpwBoardViewTransformId(userId, slotIndex, null);
    }
}

async function updateTimestampAndSlotFullData(slotIndex: number, slotExtraData: SpmWarSaveSlotExtraData, warData: SerialWar): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }

    const prevDict = await AllSlotTimestampsResource.load(null);
    if (Users_Model.getSelfUserId() !== selfUserId) {
        return;
    }
    if (prevDict != null) {
        const nextDict = new Map(prevDict);
        nextDict.set(slotIndex, slotExtraData.getTimestamp() ?? 0);
        setAllSlotTimestamps(nextDict);
    }
    await setSlotFullData(slotIndex, {
        slotIndex : slotIndex,
        extraData : slotExtraData,
        warData   : warData,
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function checkIsEmpty(slotIndex: number): Promise<boolean> {
    return await getSlotFullData(slotIndex) == null;
}
export async function getEmptySlotIndexArray(): Promise<number[]> {
    const promiseArray: Promise<boolean>[] = [];
    for (let slotIndex = 0; slotIndex < SinglePlayerWars_Constants.Common.MaxSaveSlotCount; ++slotIndex) {
        promiseArray.push(checkIsEmpty(slotIndex));
    }

    const emptyResultArray      = await Promise.all(promiseArray);
    const emptySlotIndexArray   : number[] = [];
    for (let slotIndex = 0; slotIndex < SinglePlayerWars_Constants.Common.MaxSaveSlotCount; ++slotIndex) {
        if (emptyResultArray[slotIndex]) {
            emptySlotIndexArray.push(slotIndex);
        }
    }

    return emptySlotIndexArray;
}
export async function getAvailableSlotIndex(): Promise<number> {
    return (await getEmptySlotIndexArray())[0] ?? 0;
}

export async function getSlotName(slotIndex: number): Promise<string> {
    const slotData = await getSlotFullData(slotIndex);
    if (slotData == null) {
        return `----`;
    }

    const slotExtraData = slotData.extraData;
    const slotComment   = slotExtraData.getSlotComment();
    if (slotComment) {
        return slotComment;
    }

    const mpwWarId = slotExtraData.getMpwWarId();
    if (mpwWarId != null) {
        return `${Lang_Utils.getText(Lang_TextType.TextType.B0226)}: ${mpwWarId}`;
    }

    const warData       = slotData.warData;
    const normalMapId   = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
    if (normalMapId != null) {
        return (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId)) || Lang_Constants.UndefinedError;
    }

    const settingsForCaw = warData.getSettingsForCaw();
    if (settingsForCaw != null) {
        const mapRawData = await Campaigns_Mains_Provider.getCampaignMapRawData(settingsForCaw.getCampaignId(), settingsForCaw.getCampaignMapId());
        return Lang_Utils.getLanguageText({ textArray : mapRawData?.getMapNameArray() }) ?? Lang_Constants.UndefinedError;
    }

    return `(${Lang_Utils.getText(Lang_TextType.TextType.B0321)})`;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for rank list.
////////////////////////////////////////////////////////////////////////////////////////////////////
const _rankDataController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, readonly SpmRankInfoForRule[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, readonly SpmRankInfoForRule[]>({
        fetchData : async (normalMapId: number) => Networks_Manager.mapRpcResult(
            await SinglePlayerMode_Model_SpmProxy.reqSpmGetRankList(normalMapId),
            data => data.getInfoArray(),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const RankDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, readonly SpmRankInfoForRule[]> = _rankDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "SinglePlayerMode_Model_SpmModel.RankDataResource",
    "public",
    _rankDataController,
);

export async function getRankData(normalMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<SpmRankInfoForRule[]>> {
    const data = await RankDataResource.load(normalMapId);
    return data == null ? null : [...data];
}

export function updateOnMsgSpmGetRankList(data: SpmGetRankListResponse): void {
    _rankDataController.setData(Helpers_Misc.getExisted(data.getNormalMapId()), data.getInfoArray());
}

export async function getRankIndex(normalMapId: number, ruleId: number, score: number): Promise<number | null> {
    const rankDataArray = (await getRankData(normalMapId))?.find(v => v.getRuleId() === ruleId)?.getInfoArray().concat().sort((v1, v2) => Helpers_Misc.getExisted(v2.getScore()) - Helpers_Misc.getExisted(v1.getScore()));
    if (rankDataArray == null) {
        return null;
    }

    const index = rankDataArray.findIndex(v => v.getScore() === score);
    return index < 0 ? null : index + 1;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for replay data.
////////////////////////////////////////////////////////////////////////////////////////////////////
const _replayDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, SerialWar>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, SerialWar>({
        fetchData : async (rankId: number) => Networks_Manager.mapRpcResult(
            await SinglePlayerMode_Model_SpmProxy.reqSpmGetReplayData(rankId),
            () => null,
        ),
    }),
    readLocal  : (rankId: number) => LocalData_Storage.StoreSpmReplayData.getData(rankId),
    writeLocal : (rankId: number, data) => LocalData_Storage.StoreSpmReplayData.setData(rankId, data),
});

export const ReplayDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, SerialWar> = _replayDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "SinglePlayerMode_Model_SpmModel.ReplayDataResource",
    "public",
    _replayDataController,
);

export function getReplayData(rankId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialWar>> {
    return ReplayDataResource.load(rankId);
}
function setReplayData(rankId: number, data: SerialWar | null): Promise<void> {
    return Helpers_Misc.getExisted(_replayDataController.setDataAndPersist)(rankId, data);
}
async function decodeAndReviseReplayData(encodedWar: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Uint8Array>): Promise<SerialWar | null> {
    if (encodedWar == null) {
        return null;
    }

    const warData               = SerialWar.decode(encodedWar);
    const settingsForCommon     = Helpers_Misc.getExisted(warData.getSettingsForCommon());
    const srcInstanceWarRule    = settingsForCommon.getInstanceWarRule();
    if (srcInstanceWarRule == null) {
        return null;
    }

    const mapRawData = await NormalMap_Model_NormalMapModel.getRawData(Helpers_Misc.getExisted(warData.getSettingsForSrw()?.getNormalMapId()));
    if (mapRawData == null) {
        return null;
    }

    const templateWarRuleId = srcInstanceWarRule.getTemplateWarRuleId();
    if (templateWarRuleId == null) {
        return null;
    }

    const templateWarRule = mapRawData.getTemplateWarRuleArray().find(v => v.getRuleId() === templateWarRuleId);
    if (templateWarRule == null) {
        return null;
    }

    settingsForCommon.setInstanceWarRule(WarRules_Utils_Instance.create({
        templateWarRule           : templateWarRule,
        warEventFullData          : mapRawData.getWarEventFullData(),
        allMapSimpleDialogueArray : mapRawData.getMapSimpleDialogueArray(),
        taskObjectiveFullData     : mapRawData.getTaskObjectiveFullData(),
    }));

    if (!warData.checkHasField()) {
        warData.createIfNotExistsField().loadJson({
            fogMap : {
                forceFogCode : FogMaps_Constants.ForcedFogCode.None,
                mapsFromPath : [],
            },
        });
    }

    if (!warData.checkHasTurnManager()) {
        warData.createIfNotExistsTurnManager().loadJson({
            turnIndex     : Turns_Constants.TurnIndex.FirstIndex,
            turnPhaseCode : Turns_Constants.PhaseCode.WaitBeginTurn,
            playerIndex   : Players_Constants.PlayerIndex.Neutral,
            enterTurnTime : 0,
        });
    }

    warData.createIfNotExistsWarEventManager();

    // for (const playerData of warData.playerManager?.players ?? []) {
    //     playerData.fund                 ??= 0;
    //     playerData.hasVotedForDraw      ??= false;
    //     playerData.aliveState           ??= Types.PlayerAliveState.Alive;
    //     playerData.restTimeToBoot       ??= 0;
    //     playerData.coIsDestroyedInTurn  ??= false;
    //     playerData.coUsingSkillType     ??= Types.CoSkillType.Passive;
    // }

    return warData;
}

export async function updateOnMsgSpmGetReplayData(data: SpmGetReplayDataResponse): Promise<void> {
    await setReplayData(data.getRankId() ?? 0, await decodeAndReviseReplayData(data.getEncodedWar()));
}

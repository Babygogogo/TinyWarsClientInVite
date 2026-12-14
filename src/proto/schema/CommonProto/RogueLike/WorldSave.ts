import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { ClearedLevelRecord as $Message$CommonProto$RogueLike$ClearedLevelRecord, type ClearedLevelRecordJson as $Json$CommonProto$RogueLike$ClearedLevelRecord } from "./ClearedLevelRecord.js";
import { OwnedTalentData as $Message$CommonProto$RogueLike$OwnedTalentData, type OwnedTalentDataJson as $Json$CommonProto$RogueLike$OwnedTalentData } from "./OwnedTalentData.js";
import { PendingLevelClear as $Message$CommonProto$RogueLike$PendingLevelClear, type PendingLevelClearJson as $Json$CommonProto$RogueLike$PendingLevelClear } from "./PendingLevelClear.js";
import { ShopTalentItem as $Message$CommonProto$RogueLike$ShopTalentItem, type ShopTalentItemJson as $Json$CommonProto$RogueLike$ShopTalentItem } from "./ShopTalentItem.js";
import { SeedRandomState as $Message$CommonProto$Structure$SeedRandomState, type SeedRandomStateJson as $Json$CommonProto$Structure$SeedRandomState } from "../Structure/SeedRandomState.js";

export interface WorldSaveJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    configVersion?: string | null | undefined;
    phase?: number | null | undefined;
    timestamp?: number | null | undefined;
    coId?: number | null | undefined;
    lockedCoEnergyTypeId?: number | null | undefined;
    gold?: number | null | undefined;
    totalScore?: number | null | undefined;
    ownedTalentArray: $Json$CommonProto$RogueLike$OwnedTalentData[];
    currentLevelId?: number | null | undefined;
    currentLevelRevision?: number | null | undefined;
    currentDifficultyId?: number | null | undefined;
    currentAttemptIndex?: number | null | undefined;
    activeWarSignature?: string | null | undefined;
    currentLevelSeedRandomState?: $Json$CommonProto$Structure$SeedRandomState | null | undefined;
    activeUnitAndTileSkinIdArray: number[];
    currentLevelInitialGold?: number | null | undefined;
    currentStageIndex?: number | null | undefined;
    pendingLevelClear?: $Json$CommonProto$RogueLike$PendingLevelClear | null | undefined;
    clearedLevelRecordArray: $Json$CommonProto$RogueLike$ClearedLevelRecord[];
    postBattleTalentOfferArray: number[];
    shopTalentItemArray: $Json$CommonProto$RogueLike$ShopTalentItem[];
    shopRerollCount?: number | null | undefined;
    lastClearedDifficultyId?: number | null | undefined;
    lastClearedLevelId?: number | null | undefined;
    lastClearedLevelRevision?: number | null | undefined;
    postBattleRemainingDrawCount?: number | null | undefined;
    postBattleSkipRewardGold?: number | null | undefined;
}

export class WorldSave extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _configVersion?: string | null | undefined;
    private _phase?: number | null | undefined;
    private _timestamp?: number | null | undefined;
    private _coId?: number | null | undefined;
    private _lockedCoEnergyTypeId?: number | null | undefined;
    private _gold?: number | null | undefined;
    private _totalScore?: number | null | undefined;
    private _ownedTalentArray: $Message$CommonProto$RogueLike$OwnedTalentData[] = [];
    private _currentLevelId?: number | null | undefined;
    private _currentLevelRevision?: number | null | undefined;
    private _currentDifficultyId?: number | null | undefined;
    private _currentAttemptIndex?: number | null | undefined;
    private _activeWarSignature?: string | null | undefined;
    private _currentLevelSeedRandomState?: $Message$CommonProto$Structure$SeedRandomState | null | undefined;
    private _activeUnitAndTileSkinIdArray: number[] = [];
    private _currentLevelInitialGold?: number | null | undefined;
    private _currentStageIndex?: number | null | undefined;
    private _pendingLevelClear?: $Message$CommonProto$RogueLike$PendingLevelClear | null | undefined;
    private _clearedLevelRecordArray: $Message$CommonProto$RogueLike$ClearedLevelRecord[] = [];
    private _postBattleTalentOfferArray: number[] = [];
    private _shopTalentItemArray: $Message$CommonProto$RogueLike$ShopTalentItem[] = [];
    private _shopRerollCount?: number | null | undefined;
    private _lastClearedDifficultyId?: number | null | undefined;
    private _lastClearedLevelId?: number | null | undefined;
    private _lastClearedLevelRevision?: number | null | undefined;
    private _postBattleRemainingDrawCount?: number | null | undefined;
    private _postBattleSkipRewardGold?: number | null | undefined;

    public static fromJson(obj: WorldSaveJson): WorldSave {
        return new WorldSave().loadJson(obj);
    }
    public override loadJson(obj: WorldSaveJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setConfigVersion(obj.configVersion);
        this.setPhase(obj.phase);
        this.setTimestamp(obj.timestamp);
        this.setCoId(obj.coId);
        this.setLockedCoEnergyTypeId(obj.lockedCoEnergyTypeId);
        this.setGold(obj.gold);
        this.setTotalScore(obj.totalScore);
        this.setOwnedTalentArray(obj.ownedTalentArray?.map(v => $Message$CommonProto$RogueLike$OwnedTalentData.fromJson(v)) ?? []);
        this.setCurrentLevelId(obj.currentLevelId);
        this.setCurrentLevelRevision(obj.currentLevelRevision);
        this.setCurrentDifficultyId(obj.currentDifficultyId);
        this.setCurrentAttemptIndex(obj.currentAttemptIndex);
        this.setActiveWarSignature(obj.activeWarSignature);
        this.setCurrentLevelSeedRandomState(obj.currentLevelSeedRandomState != null ? $Message$CommonProto$Structure$SeedRandomState.fromJson(obj.currentLevelSeedRandomState) : null);
        this.setActiveUnitAndTileSkinIdArray(obj.activeUnitAndTileSkinIdArray?.concat() ?? []);
        this.setCurrentLevelInitialGold(obj.currentLevelInitialGold);
        this.setCurrentStageIndex(obj.currentStageIndex);
        this.setPendingLevelClear(obj.pendingLevelClear != null ? $Message$CommonProto$RogueLike$PendingLevelClear.fromJson(obj.pendingLevelClear) : null);
        this.setClearedLevelRecordArray(obj.clearedLevelRecordArray?.map(v => $Message$CommonProto$RogueLike$ClearedLevelRecord.fromJson(v)) ?? []);
        this.setPostBattleTalentOfferArray(obj.postBattleTalentOfferArray?.concat() ?? []);
        this.setShopTalentItemArray(obj.shopTalentItemArray?.map(v => $Message$CommonProto$RogueLike$ShopTalentItem.fromJson(v)) ?? []);
        this.setShopRerollCount(obj.shopRerollCount);
        this.setLastClearedDifficultyId(obj.lastClearedDifficultyId);
        this.setLastClearedLevelId(obj.lastClearedLevelId);
        this.setLastClearedLevelRevision(obj.lastClearedLevelRevision);
        this.setPostBattleRemainingDrawCount(obj.postBattleRemainingDrawCount);
        this.setPostBattleSkipRewardGold(obj.postBattleSkipRewardGold);
        return this;
    }
    public override toJson(obj?: WorldSaveJson): WorldSaveJson {
        obj ??= ({} as WorldSaveJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getConfigVersion();
            (value != null) && (obj.configVersion = value);
        }

        {
            const value = this.getPhase();
            (value != null) && (obj.phase = value);
        }

        {
            const value = this.getTimestamp();
            (value != null) && (obj.timestamp = value);
        }

        {
            const value = this.getCoId();
            (value != null) && (obj.coId = value);
        }

        {
            const value = this.getLockedCoEnergyTypeId();
            (value != null) && (obj.lockedCoEnergyTypeId = value);
        }

        {
            const value = this.getGold();
            (value != null) && (obj.gold = value);
        }

        {
            const value = this.getTotalScore();
            (value != null) && (obj.totalScore = value);
        }

        {
            obj.ownedTalentArray = this.getOwnedTalentArray().map(v => v.toJson());
        }

        {
            const value = this.getCurrentLevelId();
            (value != null) && (obj.currentLevelId = value);
        }

        {
            const value = this.getCurrentLevelRevision();
            (value != null) && (obj.currentLevelRevision = value);
        }

        {
            const value = this.getCurrentDifficultyId();
            (value != null) && (obj.currentDifficultyId = value);
        }

        {
            const value = this.getCurrentAttemptIndex();
            (value != null) && (obj.currentAttemptIndex = value);
        }

        {
            const value = this.getActiveWarSignature();
            (value != null) && (obj.activeWarSignature = value);
        }

        {
            const value = this.getCurrentLevelSeedRandomState();
            (value != null) && (obj.currentLevelSeedRandomState = value.toJson());
        }

        {
            obj.activeUnitAndTileSkinIdArray = this.getActiveUnitAndTileSkinIdArray().concat();
        }

        {
            const value = this.getCurrentLevelInitialGold();
            (value != null) && (obj.currentLevelInitialGold = value);
        }

        {
            const value = this.getCurrentStageIndex();
            (value != null) && (obj.currentStageIndex = value);
        }

        {
            const value = this.getPendingLevelClear();
            (value != null) && (obj.pendingLevelClear = value.toJson());
        }

        {
            obj.clearedLevelRecordArray = this.getClearedLevelRecordArray().map(v => v.toJson());
        }

        {
            obj.postBattleTalentOfferArray = this.getPostBattleTalentOfferArray().concat();
        }

        {
            obj.shopTalentItemArray = this.getShopTalentItemArray().map(v => v.toJson());
        }

        {
            const value = this.getShopRerollCount();
            (value != null) && (obj.shopRerollCount = value);
        }

        {
            const value = this.getLastClearedDifficultyId();
            (value != null) && (obj.lastClearedDifficultyId = value);
        }

        {
            const value = this.getLastClearedLevelId();
            (value != null) && (obj.lastClearedLevelId = value);
        }

        {
            const value = this.getLastClearedLevelRevision();
            (value != null) && (obj.lastClearedLevelRevision = value);
        }

        {
            const value = this.getPostBattleRemainingDrawCount();
            (value != null) && (obj.postBattleRemainingDrawCount = value);
        }

        {
            const value = this.getPostBattleSkipRewardGold();
            (value != null) && (obj.postBattleSkipRewardGold = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRlwCampaignId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getConfigVersion();
            if (value != null) {
                writer.uint32(18).string(value);
            }
        }

        {
            const value = this.getPhase();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getTimestamp();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).uint32(value);
            }
        }

        {
            const value = this.getCoId();
            if ((value != null) && (value != 0)) {
                writer.uint32(80).int32(value);
            }
        }

        {
            const value = this.getLockedCoEnergyTypeId();
            if ((value != null) && (value != 0)) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getGold();
            if ((value != null) && (value != 0)) {
                writer.uint32(96).int32(value);
            }
        }

        {
            const value = this.getTotalScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(104).int32(value);
            }
        }

        {
            const value = this.getOwnedTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(122).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getCurrentLevelId();
            if ((value != null) && (value != 0)) {
                writer.uint32(160).int32(value);
            }
        }

        {
            const value = this.getCurrentLevelRevision();
            if ((value != null) && (value != 0)) {
                writer.uint32(168).int32(value);
            }
        }

        {
            const value = this.getCurrentDifficultyId();
            if ((value != null) && (value != 0)) {
                writer.uint32(176).int32(value);
            }
        }

        {
            const value = this.getCurrentAttemptIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(184).int32(value);
            }
        }

        {
            const value = this.getActiveWarSignature();
            if (value != null) {
                writer.uint32(194).string(value);
            }
        }

        {
            const value = this.getCurrentLevelSeedRandomState();
            if (value != null) {
                value.toWriter(writer.uint32(202).fork()).ldelim();
            }
        }

        {
            const value = this.getActiveUnitAndTileSkinIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(210).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getCurrentLevelInitialGold();
            if (value != null) {
                writer.uint32(216).int32(value);
            }
        }

        {
            const value = this.getCurrentStageIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(224).int32(value);
            }
        }

        {
            const value = this.getPendingLevelClear();
            if (value != null) {
                value.toWriter(writer.uint32(242).fork()).ldelim();
            }
        }

        {
            const value = this.getClearedLevelRecordArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(250).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getPostBattleTalentOfferArray();
            const length = value.length;
            if (length) {
                writer.uint32(322).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getShopTalentItemArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(330).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getShopRerollCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(336).int32(value);
            }
        }

        {
            const value = this.getLastClearedDifficultyId();
            if ((value != null) && (value != 0)) {
                writer.uint32(344).int32(value);
            }
        }

        {
            const value = this.getLastClearedLevelId();
            if ((value != null) && (value != 0)) {
                writer.uint32(352).int32(value);
            }
        }

        {
            const value = this.getLastClearedLevelRevision();
            if ((value != null) && (value != 0)) {
                writer.uint32(360).int32(value);
            }
        }

        {
            const value = this.getPostBattleRemainingDrawCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(368).int32(value);
            }
        }

        {
            const value = this.getPostBattleSkipRewardGold();
            if ((value != null) && (value != 0)) {
                writer.uint32(376).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WorldSave {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WorldSave();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 2:
                    msg.setConfigVersion(reader.string());
                    break;

                case 3:
                    msg.setPhase(reader.int32());
                    break;

                case 4:
                    msg.setTimestamp(reader.uint32());
                    break;

                case 10:
                    msg.setCoId(reader.int32());
                    break;

                case 11:
                    msg.setLockedCoEnergyTypeId(reader.int32());
                    break;

                case 12:
                    msg.setGold(reader.int32());
                    break;

                case 13:
                    msg.setTotalScore(reader.int32());
                    break;

                case 15:
                    {
                        const arr = msg._ownedTalentArray;
                        arr.push($Message$CommonProto$RogueLike$OwnedTalentData.decode(reader, reader.uint32()));
                    }
                    break;

                case 20:
                    msg.setCurrentLevelId(reader.int32());
                    break;

                case 21:
                    msg.setCurrentLevelRevision(reader.int32());
                    break;

                case 22:
                    msg.setCurrentDifficultyId(reader.int32());
                    break;

                case 23:
                    msg.setCurrentAttemptIndex(reader.int32());
                    break;

                case 24:
                    msg.setActiveWarSignature(reader.string());
                    break;

                case 25:
                    msg.setCurrentLevelSeedRandomState($Message$CommonProto$Structure$SeedRandomState.decode(reader, reader.uint32()));
                    break;

                case 26:
                    {
                        const arr = msg._activeUnitAndTileSkinIdArray;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                case 27:
                    msg.setCurrentLevelInitialGold(reader.int32());
                    break;

                case 28:
                    msg.setCurrentStageIndex(reader.int32());
                    break;

                case 30:
                    msg.setPendingLevelClear($Message$CommonProto$RogueLike$PendingLevelClear.decode(reader, reader.uint32()));
                    break;

                case 31:
                    {
                        const arr = msg._clearedLevelRecordArray;
                        arr.push($Message$CommonProto$RogueLike$ClearedLevelRecord.decode(reader, reader.uint32()));
                    }
                    break;

                case 40:
                    {
                        const arr = msg._postBattleTalentOfferArray;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                case 41:
                    {
                        const arr = msg._shopTalentItemArray;
                        arr.push($Message$CommonProto$RogueLike$ShopTalentItem.decode(reader, reader.uint32()));
                    }
                    break;

                case 42:
                    msg.setShopRerollCount(reader.int32());
                    break;

                case 43:
                    msg.setLastClearedDifficultyId(reader.int32());
                    break;

                case 44:
                    msg.setLastClearedLevelId(reader.int32());
                    break;

                case 45:
                    msg.setLastClearedLevelRevision(reader.int32());
                    break;

                case 46:
                    msg.setPostBattleRemainingDrawCount(reader.int32());
                    break;

                case 47:
                    msg.setPostBattleSkipRewardGold(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WorldSave {
        return WorldSave.decode(this.encode());
    }

    public override getSchemaName(): "WorldSave" {
        return "WorldSave";
    }

    public checkHasRlwCampaignId(): boolean {
        return this._rlwCampaignId != null;
    }
    public getRlwCampaignId(): number {
        return this._rlwCampaignId ?? 0;
    }
    public setRlwCampaignId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rlwCampaignId = null;
        } else {
            this._rlwCampaignId = value;
        }
    }

    public checkHasConfigVersion(): boolean {
        return this._configVersion != null;
    }
    public getConfigVersion(): string | null | undefined {
        return this._configVersion;
    }
    public setConfigVersion(value: string | null | undefined): void {
        this._configVersion = value;
    }

    public checkHasPhase(): boolean {
        return this._phase != null;
    }
    public getPhase(): number {
        return this._phase ?? 0;
    }
    public setPhase(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._phase = null;
        } else {
            this._phase = value;
        }
    }

    public checkHasTimestamp(): boolean {
        return this._timestamp != null;
    }
    public getTimestamp(): number {
        return this._timestamp ?? 0;
    }
    public setTimestamp(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._timestamp = null;
        } else {
            this._timestamp = value;
        }
    }

    public checkHasCoId(): boolean {
        return this._coId != null;
    }
    public getCoId(): number {
        return this._coId ?? 0;
    }
    public setCoId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coId = null;
        } else {
            this._coId = value;
        }
    }

    public checkHasLockedCoEnergyTypeId(): boolean {
        return this._lockedCoEnergyTypeId != null;
    }
    public getLockedCoEnergyTypeId(): number {
        return this._lockedCoEnergyTypeId ?? 0;
    }
    public setLockedCoEnergyTypeId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._lockedCoEnergyTypeId = null;
        } else {
            this._lockedCoEnergyTypeId = value;
        }
    }

    public checkHasGold(): boolean {
        return this._gold != null;
    }
    public getGold(): number {
        return this._gold ?? 0;
    }
    public setGold(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._gold = null;
        } else {
            this._gold = value;
        }
    }

    public checkHasTotalScore(): boolean {
        return this._totalScore != null;
    }
    public getTotalScore(): number {
        return this._totalScore ?? 0;
    }
    public setTotalScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._totalScore = null;
        } else {
            this._totalScore = value;
        }
    }

    public getOwnedTalentArray(): $Message$CommonProto$RogueLike$OwnedTalentData[] {
        return this._ownedTalentArray;
    }
    public setOwnedTalentArray(value: $Message$CommonProto$RogueLike$OwnedTalentData[]): void {
        this._ownedTalentArray = value;
    }

    public checkHasCurrentLevelId(): boolean {
        return this._currentLevelId != null;
    }
    public getCurrentLevelId(): number {
        return this._currentLevelId ?? 0;
    }
    public setCurrentLevelId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._currentLevelId = null;
        } else {
            this._currentLevelId = value;
        }
    }

    public checkHasCurrentLevelRevision(): boolean {
        return this._currentLevelRevision != null;
    }
    public getCurrentLevelRevision(): number {
        return this._currentLevelRevision ?? 0;
    }
    public setCurrentLevelRevision(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._currentLevelRevision = null;
        } else {
            this._currentLevelRevision = value;
        }
    }

    public checkHasCurrentDifficultyId(): boolean {
        return this._currentDifficultyId != null;
    }
    public getCurrentDifficultyId(): number {
        return this._currentDifficultyId ?? 0;
    }
    public setCurrentDifficultyId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._currentDifficultyId = null;
        } else {
            this._currentDifficultyId = value;
        }
    }

    public checkHasCurrentAttemptIndex(): boolean {
        return this._currentAttemptIndex != null;
    }
    public getCurrentAttemptIndex(): number {
        return this._currentAttemptIndex ?? 0;
    }
    public setCurrentAttemptIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._currentAttemptIndex = null;
        } else {
            this._currentAttemptIndex = value;
        }
    }

    public checkHasActiveWarSignature(): boolean {
        return this._activeWarSignature != null;
    }
    public getActiveWarSignature(): string | null | undefined {
        return this._activeWarSignature;
    }
    public setActiveWarSignature(value: string | null | undefined): void {
        this._activeWarSignature = value;
    }

    public checkHasCurrentLevelSeedRandomState(): boolean {
        return this._currentLevelSeedRandomState != null;
    }
    public getCurrentLevelSeedRandomState(): $Message$CommonProto$Structure$SeedRandomState | null | undefined {
        return this._currentLevelSeedRandomState;
    }
    public setCurrentLevelSeedRandomState(value: $Message$CommonProto$Structure$SeedRandomState | null | undefined): void {
        this._currentLevelSeedRandomState = value;
    }
    public createIfNotExistsCurrentLevelSeedRandomState(): $Message$CommonProto$Structure$SeedRandomState {
        return this._currentLevelSeedRandomState ??= new $Message$CommonProto$Structure$SeedRandomState();
    }

    public getActiveUnitAndTileSkinIdArray(): number[] {
        return this._activeUnitAndTileSkinIdArray;
    }
    public setActiveUnitAndTileSkinIdArray(value: number[]): void {
        this._activeUnitAndTileSkinIdArray = value;
    }

    public checkHasCurrentLevelInitialGold(): boolean {
        return this._currentLevelInitialGold != null;
    }
    public getCurrentLevelInitialGold(): number | null | undefined {
        return this._currentLevelInitialGold;
    }
    public setCurrentLevelInitialGold(value: number | null | undefined): void {
        this._currentLevelInitialGold = value;
    }

    public checkHasCurrentStageIndex(): boolean {
        return this._currentStageIndex != null;
    }
    public getCurrentStageIndex(): number {
        return this._currentStageIndex ?? 0;
    }
    public setCurrentStageIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._currentStageIndex = null;
        } else {
            this._currentStageIndex = value;
        }
    }

    public checkHasPendingLevelClear(): boolean {
        return this._pendingLevelClear != null;
    }
    public getPendingLevelClear(): $Message$CommonProto$RogueLike$PendingLevelClear | null | undefined {
        return this._pendingLevelClear;
    }
    public setPendingLevelClear(value: $Message$CommonProto$RogueLike$PendingLevelClear | null | undefined): void {
        this._pendingLevelClear = value;
    }
    public createIfNotExistsPendingLevelClear(): $Message$CommonProto$RogueLike$PendingLevelClear {
        return this._pendingLevelClear ??= new $Message$CommonProto$RogueLike$PendingLevelClear();
    }

    public getClearedLevelRecordArray(): $Message$CommonProto$RogueLike$ClearedLevelRecord[] {
        return this._clearedLevelRecordArray;
    }
    public setClearedLevelRecordArray(value: $Message$CommonProto$RogueLike$ClearedLevelRecord[]): void {
        this._clearedLevelRecordArray = value;
    }

    public getPostBattleTalentOfferArray(): number[] {
        return this._postBattleTalentOfferArray;
    }
    public setPostBattleTalentOfferArray(value: number[]): void {
        this._postBattleTalentOfferArray = value;
    }

    public getShopTalentItemArray(): $Message$CommonProto$RogueLike$ShopTalentItem[] {
        return this._shopTalentItemArray;
    }
    public setShopTalentItemArray(value: $Message$CommonProto$RogueLike$ShopTalentItem[]): void {
        this._shopTalentItemArray = value;
    }

    public checkHasShopRerollCount(): boolean {
        return this._shopRerollCount != null;
    }
    public getShopRerollCount(): number {
        return this._shopRerollCount ?? 0;
    }
    public setShopRerollCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._shopRerollCount = null;
        } else {
            this._shopRerollCount = value;
        }
    }

    public checkHasLastClearedDifficultyId(): boolean {
        return this._lastClearedDifficultyId != null;
    }
    public getLastClearedDifficultyId(): number {
        return this._lastClearedDifficultyId ?? 0;
    }
    public setLastClearedDifficultyId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._lastClearedDifficultyId = null;
        } else {
            this._lastClearedDifficultyId = value;
        }
    }

    public checkHasLastClearedLevelId(): boolean {
        return this._lastClearedLevelId != null;
    }
    public getLastClearedLevelId(): number {
        return this._lastClearedLevelId ?? 0;
    }
    public setLastClearedLevelId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._lastClearedLevelId = null;
        } else {
            this._lastClearedLevelId = value;
        }
    }

    public checkHasLastClearedLevelRevision(): boolean {
        return this._lastClearedLevelRevision != null;
    }
    public getLastClearedLevelRevision(): number {
        return this._lastClearedLevelRevision ?? 0;
    }
    public setLastClearedLevelRevision(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._lastClearedLevelRevision = null;
        } else {
            this._lastClearedLevelRevision = value;
        }
    }

    public checkHasPostBattleRemainingDrawCount(): boolean {
        return this._postBattleRemainingDrawCount != null;
    }
    public getPostBattleRemainingDrawCount(): number {
        return this._postBattleRemainingDrawCount ?? 0;
    }
    public setPostBattleRemainingDrawCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._postBattleRemainingDrawCount = null;
        } else {
            this._postBattleRemainingDrawCount = value;
        }
    }

    public checkHasPostBattleSkipRewardGold(): boolean {
        return this._postBattleSkipRewardGold != null;
    }
    public getPostBattleSkipRewardGold(): number {
        return this._postBattleSkipRewardGold ?? 0;
    }
    public setPostBattleSkipRewardGold(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._postBattleSkipRewardGold = null;
        } else {
            this._postBattleSkipRewardGold = value;
        }
    }
}

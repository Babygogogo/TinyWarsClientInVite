import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { ClearedLevelRecord as $Message$CommonProto$RogueLike$ClearedLevelRecord, type ClearedLevelRecordJson as $Json$CommonProto$RogueLike$ClearedLevelRecord } from "../../RogueLike/ClearedLevelRecord.js";
import { OwnedTalentData as $Message$CommonProto$RogueLike$OwnedTalentData, type OwnedTalentDataJson as $Json$CommonProto$RogueLike$OwnedTalentData } from "../../RogueLike/OwnedTalentData.js";

export interface UserRlwStatisticsJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    configVersion?: string | null | undefined;
    highScore?: number | null | undefined;
    coId?: number | null | undefined;
    clearedLevelRecordArray: $Json$CommonProto$RogueLike$ClearedLevelRecord[];
    completedTimestamp?: number | null | undefined;
    ownedTalentArray: $Json$CommonProto$RogueLike$OwnedTalentData[];
}

export class UserRlwStatistics extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _configVersion?: string | null | undefined;
    private _highScore?: number | null | undefined;
    private _coId?: number | null | undefined;
    private _clearedLevelRecordArray: $Message$CommonProto$RogueLike$ClearedLevelRecord[] = [];
    private _completedTimestamp?: number | null | undefined;
    private _ownedTalentArray: $Message$CommonProto$RogueLike$OwnedTalentData[] = [];

    public static fromJson(obj: UserRlwStatisticsJson): UserRlwStatistics {
        return new UserRlwStatistics().loadJson(obj);
    }
    public override loadJson(obj: UserRlwStatisticsJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setConfigVersion(obj.configVersion);
        this.setHighScore(obj.highScore);
        this.setCoId(obj.coId);
        this.setClearedLevelRecordArray(obj.clearedLevelRecordArray?.map(v => $Message$CommonProto$RogueLike$ClearedLevelRecord.fromJson(v)) ?? []);
        this.setCompletedTimestamp(obj.completedTimestamp);
        this.setOwnedTalentArray(obj.ownedTalentArray?.map(v => $Message$CommonProto$RogueLike$OwnedTalentData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: UserRlwStatisticsJson): UserRlwStatisticsJson {
        obj ??= ({} as UserRlwStatisticsJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getConfigVersion();
            (value != null) && (obj.configVersion = value);
        }

        {
            const value = this.getHighScore();
            (value != null) && (obj.highScore = value);
        }

        {
            const value = this.getCoId();
            (value != null) && (obj.coId = value);
        }

        {
            obj.clearedLevelRecordArray = this.getClearedLevelRecordArray().map(v => v.toJson());
        }

        {
            const value = this.getCompletedTimestamp();
            (value != null) && (obj.completedTimestamp = value);
        }

        {
            obj.ownedTalentArray = this.getOwnedTalentArray().map(v => v.toJson());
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
            const value = this.getHighScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getCoId();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getClearedLevelRecordArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(50).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getCompletedTimestamp();
            if ((value != null) && (value != 0)) {
                writer.uint32(56).uint32(value);
            }
        }

        {
            const value = this.getOwnedTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(66).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): UserRlwStatistics {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new UserRlwStatistics();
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
                    msg.setHighScore(reader.int32());
                    break;

                case 4:
                    msg.setCoId(reader.int32());
                    break;

                case 6:
                    {
                        const arr = msg._clearedLevelRecordArray;
                        arr.push($Message$CommonProto$RogueLike$ClearedLevelRecord.decode(reader, reader.uint32()));
                    }
                    break;

                case 7:
                    msg.setCompletedTimestamp(reader.uint32());
                    break;

                case 8:
                    {
                        const arr = msg._ownedTalentArray;
                        arr.push($Message$CommonProto$RogueLike$OwnedTalentData.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): UserRlwStatistics {
        return UserRlwStatistics.decode(this.encode());
    }

    public override getSchemaName(): "UserRlwStatistics" {
        return "UserRlwStatistics";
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

    public checkHasHighScore(): boolean {
        return this._highScore != null;
    }
    public getHighScore(): number {
        return this._highScore ?? 0;
    }
    public setHighScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._highScore = null;
        } else {
            this._highScore = value;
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

    public getClearedLevelRecordArray(): $Message$CommonProto$RogueLike$ClearedLevelRecord[] {
        return this._clearedLevelRecordArray;
    }
    public setClearedLevelRecordArray(value: $Message$CommonProto$RogueLike$ClearedLevelRecord[]): void {
        this._clearedLevelRecordArray = value;
    }

    public checkHasCompletedTimestamp(): boolean {
        return this._completedTimestamp != null;
    }
    public getCompletedTimestamp(): number {
        return this._completedTimestamp ?? 0;
    }
    public setCompletedTimestamp(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._completedTimestamp = null;
        } else {
            this._completedTimestamp = value;
        }
    }

    public getOwnedTalentArray(): $Message$CommonProto$RogueLike$OwnedTalentData[] {
        return this._ownedTalentArray;
    }
    public setOwnedTalentArray(value: $Message$CommonProto$RogueLike$OwnedTalentData[]): void {
        this._ownedTalentArray = value;
    }
}

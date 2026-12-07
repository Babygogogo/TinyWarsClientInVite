import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { ClearedLevelRecord as $Message$CommonProto$RogueLike$ClearedLevelRecord, type ClearedLevelRecordJson as $Json$CommonProto$RogueLike$ClearedLevelRecord } from "../../RogueLike/ClearedLevelRecord.js";
import { OwnedTalentData as $Message$CommonProto$RogueLike$OwnedTalentData, type OwnedTalentDataJson as $Json$CommonProto$RogueLike$OwnedTalentData } from "../../RogueLike/OwnedTalentData.js";

export interface SingleDataJson extends $ProtoSchemaJsonBase {
    score?: number | null | undefined;
    userId?: number | null | undefined;
    coId?: number | null | undefined;
    clearedLevelRecordArray: $Json$CommonProto$RogueLike$ClearedLevelRecord[];
    completedTimestamp?: number | null | undefined;
    ownedTalentArray: $Json$CommonProto$RogueLike$OwnedTalentData[];
}

export class SingleData extends $ProtoSchemaBase {
    private _score?: number | null | undefined;
    private _userId?: number | null | undefined;
    private _coId?: number | null | undefined;
    private _clearedLevelRecordArray: $Message$CommonProto$RogueLike$ClearedLevelRecord[] = [];
    private _completedTimestamp?: number | null | undefined;
    private _ownedTalentArray: $Message$CommonProto$RogueLike$OwnedTalentData[] = [];

    public static fromJson(obj: SingleDataJson): SingleData {
        return new SingleData().loadJson(obj);
    }
    public override loadJson(obj: SingleDataJson): this {
        this.setScore(obj.score);
        this.setUserId(obj.userId);
        this.setCoId(obj.coId);
        this.setClearedLevelRecordArray(obj.clearedLevelRecordArray?.map(v => $Message$CommonProto$RogueLike$ClearedLevelRecord.fromJson(v)) ?? []);
        this.setCompletedTimestamp(obj.completedTimestamp);
        this.setOwnedTalentArray(obj.ownedTalentArray?.map(v => $Message$CommonProto$RogueLike$OwnedTalentData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: SingleDataJson): SingleDataJson {
        obj ??= ({} as SingleDataJson);

        {
            const value = this.getScore();
            (value != null) && (obj.score = value);
        }

        {
            const value = this.getUserId();
            (value != null) && (obj.userId = value);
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
            const value = this.getScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getUserId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getCoId();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getClearedLevelRecordArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(42).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getCompletedTimestamp();
            if ((value != null) && (value != 0)) {
                writer.uint32(48).uint32(value);
            }
        }

        {
            const value = this.getOwnedTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(58).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SingleData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SingleData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setScore(reader.int32());
                    break;

                case 2:
                    msg.setUserId(reader.int32());
                    break;

                case 3:
                    msg.setCoId(reader.int32());
                    break;

                case 5:
                    {
                        const arr = msg._clearedLevelRecordArray;
                        arr.push($Message$CommonProto$RogueLike$ClearedLevelRecord.decode(reader, reader.uint32()));
                    }
                    break;

                case 6:
                    msg.setCompletedTimestamp(reader.uint32());
                    break;

                case 7:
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

    public override clone(): SingleData {
        return SingleData.decode(this.encode());
    }

    public override getSchemaName(): "SingleData" {
        return "SingleData";
    }

    public checkHasScore(): boolean {
        return this._score != null;
    }
    public getScore(): number {
        return this._score ?? 0;
    }
    public setScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._score = null;
        } else {
            this._score = value;
        }
    }

    public checkHasUserId(): boolean {
        return this._userId != null;
    }
    public getUserId(): number {
        return this._userId ?? 0;
    }
    public setUserId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._userId = null;
        } else {
            this._userId = value;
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

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { OwnedTalentData as $Message$CommonProto$RogueLike$OwnedTalentData, type OwnedTalentDataJson as $Json$CommonProto$RogueLike$OwnedTalentData } from "../RogueLike/OwnedTalentData.js";

export interface RlwDifficultyPlayerTalentDataJson extends $ProtoSchemaJsonBase {
    playerIndex?: number | null | undefined;
    ownedTalentArray: $Json$CommonProto$RogueLike$OwnedTalentData[];
}

export class RlwDifficultyPlayerTalentData extends $ProtoSchemaBase {
    private _playerIndex?: number | null | undefined;
    private _ownedTalentArray: $Message$CommonProto$RogueLike$OwnedTalentData[] = [];

    public static fromJson(obj: RlwDifficultyPlayerTalentDataJson): RlwDifficultyPlayerTalentData {
        return new RlwDifficultyPlayerTalentData().loadJson(obj);
    }
    public override loadJson(obj: RlwDifficultyPlayerTalentDataJson): this {
        this.setPlayerIndex(obj.playerIndex);
        this.setOwnedTalentArray(obj.ownedTalentArray?.map(v => $Message$CommonProto$RogueLike$OwnedTalentData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: RlwDifficultyPlayerTalentDataJson): RlwDifficultyPlayerTalentDataJson {
        obj ??= ({} as RlwDifficultyPlayerTalentDataJson);

        {
            const value = this.getPlayerIndex();
            (value != null) && (obj.playerIndex = value);
        }

        {
            obj.ownedTalentArray = this.getOwnedTalentArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getPlayerIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getOwnedTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(18).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RlwDifficultyPlayerTalentData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RlwDifficultyPlayerTalentData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setPlayerIndex(reader.int32());
                    break;

                case 2:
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

    public override clone(): RlwDifficultyPlayerTalentData {
        return RlwDifficultyPlayerTalentData.decode(this.encode());
    }

    public override getSchemaName(): "RlwDifficultyPlayerTalentData" {
        return "RlwDifficultyPlayerTalentData";
    }

    public checkHasPlayerIndex(): boolean {
        return this._playerIndex != null;
    }
    public getPlayerIndex(): number {
        return this._playerIndex ?? 0;
    }
    public setPlayerIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._playerIndex = null;
        } else {
            this._playerIndex = value;
        }
    }

    public getOwnedTalentArray(): $Message$CommonProto$RogueLike$OwnedTalentData[] {
        return this._ownedTalentArray;
    }
    public setOwnedTalentArray(value: $Message$CommonProto$RogueLike$OwnedTalentData[]): void {
        this._ownedTalentArray = value;
    }
}

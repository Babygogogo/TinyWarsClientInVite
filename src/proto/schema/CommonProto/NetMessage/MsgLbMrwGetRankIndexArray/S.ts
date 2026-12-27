import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { Item as $Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item, type ItemJson as $Json$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item } from "./Item.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    warType?: number | null | undefined;
    playersCountUnneutral?: number | null | undefined;
    infoArray: $Json$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item[];
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _warType?: number | null | undefined;
    private _playersCountUnneutral?: number | null | undefined;
    private _infoArray: $Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item[] = [];

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setWarType(obj.warType);
        this.setPlayersCountUnneutral(obj.playersCountUnneutral);
        this.setInfoArray(obj.infoArray?.map(v => $Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            const value = this.getWarType();
            (value != null) && (obj.warType = value);
        }

        {
            const value = this.getPlayersCountUnneutral();
            (value != null) && (obj.playersCountUnneutral = value);
        }

        {
            obj.infoArray = this.getInfoArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getErrorCode();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getWarType();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getPlayersCountUnneutral();
            if (value != null) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getInfoArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(34).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): S {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new S();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setErrorCode(reader.int32());
                    break;

                case 2:
                    msg.setWarType(reader.int32());
                    break;

                case 3:
                    msg.setPlayersCountUnneutral(reader.int32());
                    break;

                case 4:
                    {
                        const arr = msg._infoArray;
                        arr.push($Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): S {
        return S.decode(this.encode());
    }

    public override getSchemaName(): "S" {
        return "S";
    }

    public checkHasErrorCode(): boolean {
        return this._errorCode != null;
    }
    public getErrorCode(): number | null | undefined {
        return this._errorCode;
    }
    public setErrorCode(value: number | null | undefined): void {
        this._errorCode = value;
    }

    public checkHasWarType(): boolean {
        return this._warType != null;
    }
    public getWarType(): number | null | undefined {
        return this._warType;
    }
    public setWarType(value: number | null | undefined): void {
        this._warType = value;
    }

    public checkHasPlayersCountUnneutral(): boolean {
        return this._playersCountUnneutral != null;
    }
    public getPlayersCountUnneutral(): number | null | undefined {
        return this._playersCountUnneutral;
    }
    public setPlayersCountUnneutral(value: number | null | undefined): void {
        this._playersCountUnneutral = value;
    }

    public getInfoArray(): $Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item[] {
        return this._infoArray;
    }
    public setInfoArray(value: $Message$CommonProto$NetMessage$MsgLbMrwGetRankIndexArray$Item[]): void {
        this._infoArray = value;
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { ExtraDataForPlayerOpenTalentDraw as $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw, type ExtraDataForPlayerOpenTalentDrawJson as $Json$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw } from "./WoPlayerOpenTalentDraw/ExtraDataForPlayerOpenTalentDraw.js";

export interface WoPlayerOpenTalentDrawJson extends $ProtoSchemaJsonBase {
    extraData?: $Json$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw | null | undefined;
    recordedOfferedTalentIdArray: number[];
}

export class WoPlayerOpenTalentDraw extends $ProtoSchemaBase {
    private _extraData?: $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw | null | undefined;
    private _recordedOfferedTalentIdArray: number[] = [];

    public static fromJson(obj: WoPlayerOpenTalentDrawJson): WoPlayerOpenTalentDraw {
        return new WoPlayerOpenTalentDraw().loadJson(obj);
    }
    public override loadJson(obj: WoPlayerOpenTalentDrawJson): this {
        this.setExtraData(obj.extraData != null ? $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw.fromJson(obj.extraData) : null);
        this.setRecordedOfferedTalentIdArray(obj.recordedOfferedTalentIdArray?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: WoPlayerOpenTalentDrawJson): WoPlayerOpenTalentDrawJson {
        obj ??= ({} as WoPlayerOpenTalentDrawJson);

        {
            const value = this.getExtraData();
            (value != null) && (obj.extraData = value.toJson());
        }

        {
            obj.recordedOfferedTalentIdArray = this.getRecordedOfferedTalentIdArray().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getExtraData();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getRecordedOfferedTalentIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(18).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WoPlayerOpenTalentDraw {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WoPlayerOpenTalentDraw();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setExtraData($Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw.decode(reader, reader.uint32()));
                    break;

                case 2:
                    {
                        const arr = msg._recordedOfferedTalentIdArray;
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

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WoPlayerOpenTalentDraw {
        return WoPlayerOpenTalentDraw.decode(this.encode());
    }

    public override getSchemaName(): "WoPlayerOpenTalentDraw" {
        return "WoPlayerOpenTalentDraw";
    }

    public checkHasExtraData(): boolean {
        return this._extraData != null;
    }
    public getExtraData(): $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw | null | undefined {
        return this._extraData;
    }
    public setExtraData(value: $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw | null | undefined): void {
        this._extraData = value;
    }
    public createIfNotExistsExtraData(): $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw {
        return this._extraData ??= new $Message$CommonProto$WarOperation$WoPlayerOpenTalentDraw$ExtraDataForPlayerOpenTalentDraw();
    }

    public getRecordedOfferedTalentIdArray(): number[] {
        return this._recordedOfferedTalentIdArray;
    }
    public setRecordedOfferedTalentIdArray(value: number[]): void {
        this._recordedOfferedTalentIdArray = value;
    }
}

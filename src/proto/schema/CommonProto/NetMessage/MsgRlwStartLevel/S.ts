import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { WarSave as $Message$CommonProto$RogueLike$WarSave, type WarSaveJson as $Json$CommonProto$RogueLike$WarSave } from "../../RogueLike/WarSave.js";
import { WorldSave as $Message$CommonProto$RogueLike$WorldSave, type WorldSaveJson as $Json$CommonProto$RogueLike$WorldSave } from "../../RogueLike/WorldSave.js";
import { SerialWar as $Message$CommonProto$WarSerialization$SerialWar, type SerialWarJson as $Json$CommonProto$WarSerialization$SerialWar } from "../../WarSerialization/SerialWar.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    worldSave?: $Json$CommonProto$RogueLike$WorldSave | null | undefined;
    warData?: $Json$CommonProto$WarSerialization$SerialWar | null | undefined;
    warSave?: $Json$CommonProto$RogueLike$WarSave | null | undefined;
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _worldSave?: $Message$CommonProto$RogueLike$WorldSave | null | undefined;
    private _warData?: $Message$CommonProto$WarSerialization$SerialWar | null | undefined;
    private _warSave?: $Message$CommonProto$RogueLike$WarSave | null | undefined;

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setWorldSave(obj.worldSave != null ? $Message$CommonProto$RogueLike$WorldSave.fromJson(obj.worldSave) : null);
        this.setWarData(obj.warData != null ? $Message$CommonProto$WarSerialization$SerialWar.fromJson(obj.warData) : null);
        this.setWarSave(obj.warSave != null ? $Message$CommonProto$RogueLike$WarSave.fromJson(obj.warSave) : null);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            const value = this.getWorldSave();
            (value != null) && (obj.worldSave = value.toJson());
        }

        {
            const value = this.getWarData();
            (value != null) && (obj.warData = value.toJson());
        }

        {
            const value = this.getWarSave();
            (value != null) && (obj.warSave = value.toJson());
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
            const value = this.getWorldSave();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getWarData();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        {
            const value = this.getWarSave();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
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
                    msg.setWorldSave($Message$CommonProto$RogueLike$WorldSave.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setWarData($Message$CommonProto$WarSerialization$SerialWar.decode(reader, reader.uint32()));
                    break;

                case 4:
                    msg.setWarSave($Message$CommonProto$RogueLike$WarSave.decode(reader, reader.uint32()));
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

    public checkHasWorldSave(): boolean {
        return this._worldSave != null;
    }
    public getWorldSave(): $Message$CommonProto$RogueLike$WorldSave | null | undefined {
        return this._worldSave;
    }
    public setWorldSave(value: $Message$CommonProto$RogueLike$WorldSave | null | undefined): void {
        this._worldSave = value;
    }
    public createIfNotExistsWorldSave(): $Message$CommonProto$RogueLike$WorldSave {
        return this._worldSave ??= new $Message$CommonProto$RogueLike$WorldSave();
    }

    public checkHasWarData(): boolean {
        return this._warData != null;
    }
    public getWarData(): $Message$CommonProto$WarSerialization$SerialWar | null | undefined {
        return this._warData;
    }
    public setWarData(value: $Message$CommonProto$WarSerialization$SerialWar | null | undefined): void {
        this._warData = value;
    }
    public createIfNotExistsWarData(): $Message$CommonProto$WarSerialization$SerialWar {
        return this._warData ??= new $Message$CommonProto$WarSerialization$SerialWar();
    }

    public checkHasWarSave(): boolean {
        return this._warSave != null;
    }
    public getWarSave(): $Message$CommonProto$RogueLike$WarSave | null | undefined {
        return this._warSave;
    }
    public setWarSave(value: $Message$CommonProto$RogueLike$WarSave | null | undefined): void {
        this._warSave = value;
    }
    public createIfNotExistsWarSave(): $Message$CommonProto$RogueLike$WarSave {
        return this._warSave ??= new $Message$CommonProto$RogueLike$WarSave();
    }
}

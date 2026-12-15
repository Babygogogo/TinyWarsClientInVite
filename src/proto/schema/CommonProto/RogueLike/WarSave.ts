import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { SpmWarSaveSlotExtraData as $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData, type SpmWarSaveSlotExtraDataJson as $Json$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData } from "../SinglePlayerMode/SpmWarSaveSlotExtraData.js";

export interface WarSaveJson extends $ProtoSchemaJsonBase {
    timestamp?: number | null | undefined;
    warSignature?: string | null | undefined;
    compressedWarData?: Uint8Array | null | undefined;
    extraData?: $Json$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData | null | undefined;
}

export class WarSave extends $ProtoSchemaBase {
    private _timestamp?: number | null | undefined;
    private _warSignature?: string | null | undefined;
    private _compressedWarData?: Uint8Array | null | undefined;
    private _extraData?: $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData | null | undefined;

    public static fromJson(obj: WarSaveJson): WarSave {
        return new WarSave().loadJson(obj);
    }
    public override loadJson(obj: WarSaveJson): this {
        this.setTimestamp(obj.timestamp);
        this.setWarSignature(obj.warSignature);
        this.setCompressedWarData(obj.compressedWarData);
        this.setExtraData(obj.extraData != null ? $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData.fromJson(obj.extraData) : null);
        return this;
    }
    public override toJson(obj?: WarSaveJson): WarSaveJson {
        obj ??= ({} as WarSaveJson);

        {
            const value = this.getTimestamp();
            (value != null) && (obj.timestamp = value);
        }

        {
            const value = this.getWarSignature();
            (value != null) && (obj.warSignature = value);
        }

        {
            const value = this.getCompressedWarData();
            (value != null) && (obj.compressedWarData = value);
        }

        {
            const value = this.getExtraData();
            (value != null) && (obj.extraData = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getTimestamp();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).uint32(value);
            }
        }

        {
            const value = this.getWarSignature();
            if (value != null) {
                writer.uint32(18).string(value);
            }
        }

        {
            const value = this.getCompressedWarData();
            if (value != null) {
                writer.uint32(26).bytes(value);
            }
        }

        {
            const value = this.getExtraData();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WarSave {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WarSave();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setTimestamp(reader.uint32());
                    break;

                case 2:
                    msg.setWarSignature(reader.string());
                    break;

                case 3:
                    msg.setCompressedWarData(reader.bytes());
                    break;

                case 4:
                    msg.setExtraData($Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WarSave {
        return WarSave.decode(this.encode());
    }

    public override getSchemaName(): "WarSave" {
        return "WarSave";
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

    public checkHasWarSignature(): boolean {
        return this._warSignature != null;
    }
    public getWarSignature(): string | null | undefined {
        return this._warSignature;
    }
    public setWarSignature(value: string | null | undefined): void {
        this._warSignature = value;
    }

    public checkHasCompressedWarData(): boolean {
        return this._compressedWarData != null;
    }
    public getCompressedWarData(): Uint8Array | null | undefined {
        return this._compressedWarData;
    }
    public setCompressedWarData(value: Uint8Array | null | undefined): void {
        this._compressedWarData = value;
    }

    public checkHasExtraData(): boolean {
        return this._extraData != null;
    }
    public getExtraData(): $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData | null | undefined {
        return this._extraData;
    }
    public setExtraData(value: $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData | null | undefined): void {
        this._extraData = value;
    }
    public createIfNotExistsExtraData(): $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData {
        return this._extraData ??= new $Message$CommonProto$SinglePlayerMode$SpmWarSaveSlotExtraData();
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    worldSaveTimestamp?: number | null | undefined;
    warSaveTimestamp?: number | null | undefined;
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _worldSaveTimestamp?: number | null | undefined;
    private _warSaveTimestamp?: number | null | undefined;

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setWorldSaveTimestamp(obj.worldSaveTimestamp);
        this.setWarSaveTimestamp(obj.warSaveTimestamp);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            const value = this.getWorldSaveTimestamp();
            (value != null) && (obj.worldSaveTimestamp = value);
        }

        {
            const value = this.getWarSaveTimestamp();
            (value != null) && (obj.warSaveTimestamp = value);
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
            const value = this.getWorldSaveTimestamp();
            if (value != null) {
                writer.uint32(16).uint32(value);
            }
        }

        {
            const value = this.getWarSaveTimestamp();
            if (value != null) {
                writer.uint32(24).uint32(value);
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
                    msg.setWorldSaveTimestamp(reader.uint32());
                    break;

                case 3:
                    msg.setWarSaveTimestamp(reader.uint32());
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

    public checkHasWorldSaveTimestamp(): boolean {
        return this._worldSaveTimestamp != null;
    }
    public getWorldSaveTimestamp(): number | null | undefined {
        return this._worldSaveTimestamp;
    }
    public setWorldSaveTimestamp(value: number | null | undefined): void {
        this._worldSaveTimestamp = value;
    }

    public checkHasWarSaveTimestamp(): boolean {
        return this._warSaveTimestamp != null;
    }
    public getWarSaveTimestamp(): number | null | undefined {
        return this._warSaveTimestamp;
    }
    public setWarSaveTimestamp(value: number | null | undefined): void {
        this._warSaveTimestamp = value;
    }
}

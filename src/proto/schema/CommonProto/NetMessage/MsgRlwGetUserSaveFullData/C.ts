import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface CJson extends $ProtoSchemaJsonBase {
    needWorldSave?: boolean | null | undefined;
    needWarSave?: boolean | null | undefined;
}

export class C extends $ProtoSchemaBase {
    private _needWorldSave?: boolean | null | undefined;
    private _needWarSave?: boolean | null | undefined;

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setNeedWorldSave(obj.needWorldSave);
        this.setNeedWarSave(obj.needWarSave);
        return this;
    }
    public override toJson(obj?: CJson): CJson {
        obj ??= ({} as CJson);

        {
            const value = this.getNeedWorldSave();
            (value != null) && (obj.needWorldSave = value);
        }

        {
            const value = this.getNeedWarSave();
            (value != null) && (obj.needWarSave = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getNeedWorldSave();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        {
            const value = this.getNeedWarSave();
            if (value != null) {
                writer.uint32(16).bool(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): C {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new C();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setNeedWorldSave(reader.bool());
                    break;

                case 2:
                    msg.setNeedWarSave(reader.bool());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): C {
        return C.decode(this.encode());
    }

    public override getSchemaName(): "C" {
        return "C";
    }

    public checkHasNeedWorldSave(): boolean {
        return this._needWorldSave != null;
    }
    public getNeedWorldSave(): boolean | null | undefined {
        return this._needWorldSave;
    }
    public setNeedWorldSave(value: boolean | null | undefined): void {
        this._needWorldSave = value;
    }

    public checkHasNeedWarSave(): boolean {
        return this._needWarSave != null;
    }
    public getNeedWarSave(): boolean | null | undefined {
        return this._needWarSave;
    }
    public setNeedWarSave(value: boolean | null | undefined): void {
        this._needWarSave = value;
    }
}

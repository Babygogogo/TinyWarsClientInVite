import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface ConditionsJson extends $ProtoSchemaJsonBase {
    unitCategoryId?: number | null | undefined;
}

export class Conditions extends $ProtoSchemaBase {
    private _unitCategoryId?: number | null | undefined;

    public static fromJson(obj: ConditionsJson): Conditions {
        return new Conditions().loadJson(obj);
    }
    public override loadJson(obj: ConditionsJson): this {
        this.setUnitCategoryId(obj.unitCategoryId);
        return this;
    }
    public override toJson(obj?: ConditionsJson): ConditionsJson {
        obj ??= ({} as ConditionsJson);

        {
            const value = this.getUnitCategoryId();
            (value != null) && (obj.unitCategoryId = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getUnitCategoryId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): Conditions {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new Conditions();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setUnitCategoryId(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): Conditions {
        return Conditions.decode(this.encode());
    }

    public override getSchemaName(): "Conditions" {
        return "Conditions";
    }

    public checkHasUnitCategoryId(): boolean {
        return this._unitCategoryId != null;
    }
    public getUnitCategoryId(): number {
        return this._unitCategoryId ?? 0;
    }
    public setUnitCategoryId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._unitCategoryId = null;
        } else {
            this._unitCategoryId = value;
        }
    }
}

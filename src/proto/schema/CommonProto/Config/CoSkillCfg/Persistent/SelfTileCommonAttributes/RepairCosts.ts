import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface RepairCostsJson extends $ProtoSchemaJsonBase {
    percentageOffset?: number | null | undefined;
}

export class RepairCosts extends $ProtoSchemaBase {
    private _percentageOffset?: number | null | undefined;

    public static fromJson(obj: RepairCostsJson): RepairCosts {
        return new RepairCosts().loadJson(obj);
    }
    public override loadJson(obj: RepairCostsJson): this {
        this.setPercentageOffset(obj.percentageOffset);
        return this;
    }
    public override toJson(obj?: RepairCostsJson): RepairCostsJson {
        obj ??= ({} as RepairCostsJson);

        {
            const value = this.getPercentageOffset();
            (value != null) && (obj.percentageOffset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RepairCosts {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RepairCosts();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setPercentageOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RepairCosts {
        return RepairCosts.decode(this.encode());
    }

    public override getSchemaName(): "RepairCosts" {
        return "RepairCosts";
    }

    public checkHasPercentageOffset(): boolean {
        return this._percentageOffset != null;
    }
    public getPercentageOffset(): number {
        return this._percentageOffset ?? 0;
    }
    public setPercentageOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._percentageOffset = null;
        } else {
            this._percentageOffset = value;
        }
    }
}

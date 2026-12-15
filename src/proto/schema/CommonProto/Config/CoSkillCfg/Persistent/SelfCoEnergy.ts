import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";

export interface SelfCoEnergyJson extends $ProtoSchemaJsonBase {
    growthPercentageOffset?: number | null | undefined;
}

export class SelfCoEnergy extends $ProtoSchemaBase {
    private _growthPercentageOffset?: number | null | undefined;

    public static fromJson(obj: SelfCoEnergyJson): SelfCoEnergy {
        return new SelfCoEnergy().loadJson(obj);
    }
    public override loadJson(obj: SelfCoEnergyJson): this {
        this.setGrowthPercentageOffset(obj.growthPercentageOffset);
        return this;
    }
    public override toJson(obj?: SelfCoEnergyJson): SelfCoEnergyJson {
        obj ??= ({} as SelfCoEnergyJson);

        {
            const value = this.getGrowthPercentageOffset();
            (value != null) && (obj.growthPercentageOffset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getGrowthPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfCoEnergy {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfCoEnergy();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setGrowthPercentageOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfCoEnergy {
        return SelfCoEnergy.decode(this.encode());
    }

    public override getSchemaName(): "SelfCoEnergy" {
        return "SelfCoEnergy";
    }

    public checkHasGrowthPercentageOffset(): boolean {
        return this._growthPercentageOffset != null;
    }
    public getGrowthPercentageOffset(): number {
        return this._growthPercentageOffset ?? 0;
    }
    public setGrowthPercentageOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._growthPercentageOffset = null;
        } else {
            this._growthPercentageOffset = value;
        }
    }
}

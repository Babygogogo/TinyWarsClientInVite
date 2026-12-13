import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";

export interface SelfUnitCostJson extends $ProtoSchemaJsonBase {
    unitCategoryId?: number | null | undefined;
    multiplierPct?: number | null | undefined;
    offset?: number | null | undefined;
}

export class SelfUnitCost extends $ProtoSchemaBase {
    private _unitCategoryId?: number | null | undefined;
    private _multiplierPct?: number | null | undefined;
    private _offset?: number | null | undefined;

    public static fromJson(obj: SelfUnitCostJson): SelfUnitCost {
        return new SelfUnitCost().loadJson(obj);
    }
    public override loadJson(obj: SelfUnitCostJson): this {
        this.setUnitCategoryId(obj.unitCategoryId);
        this.setMultiplierPct(obj.multiplierPct);
        this.setOffset(obj.offset);
        return this;
    }
    public override toJson(obj?: SelfUnitCostJson): SelfUnitCostJson {
        obj ??= ({} as SelfUnitCostJson);

        {
            const value = this.getUnitCategoryId();
            (value != null) && (obj.unitCategoryId = value);
        }

        {
            const value = this.getMultiplierPct();
            (value != null) && (obj.multiplierPct = value);
        }

        {
            const value = this.getOffset();
            (value != null) && (obj.offset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getUnitCategoryId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getMultiplierPct();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfUnitCost {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfUnitCost();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 2:
                    msg.setUnitCategoryId(reader.int32());
                    break;

                case 3:
                    msg.setMultiplierPct(reader.int32());
                    break;

                case 4:
                    msg.setOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfUnitCost {
        return SelfUnitCost.decode(this.encode());
    }

    public override getSchemaName(): "SelfUnitCost" {
        return "SelfUnitCost";
    }

    public checkHasUnitCategoryId(): boolean {
        return this._unitCategoryId != null;
    }
    public getUnitCategoryId(): number | null | undefined {
        return this._unitCategoryId;
    }
    public setUnitCategoryId(value: number | null | undefined): void {
        this._unitCategoryId = value;
    }

    public checkHasMultiplierPct(): boolean {
        return this._multiplierPct != null;
    }
    public getMultiplierPct(): number {
        return this._multiplierPct ?? 0;
    }
    public setMultiplierPct(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._multiplierPct = null;
        } else {
            this._multiplierPct = value;
        }
    }

    public checkHasOffset(): boolean {
        return this._offset != null;
    }
    public getOffset(): number {
        return this._offset ?? 0;
    }
    public setOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._offset = null;
        } else {
            this._offset = value;
        }
    }
}

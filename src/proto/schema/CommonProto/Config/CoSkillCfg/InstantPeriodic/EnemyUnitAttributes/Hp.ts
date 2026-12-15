import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface HpJson extends $ProtoSchemaJsonBase {
    actOffset?: number | null | undefined;
    actCostMultiplierPct?: number | null | undefined;
}

export class Hp extends $ProtoSchemaBase {
    private _actOffset?: number | null | undefined;
    private _actCostMultiplierPct?: number | null | undefined;

    public static fromJson(obj: HpJson): Hp {
        return new Hp().loadJson(obj);
    }
    public override loadJson(obj: HpJson): this {
        this.setActOffset(obj.actOffset);
        this.setActCostMultiplierPct(obj.actCostMultiplierPct);
        return this;
    }
    public override toJson(obj?: HpJson): HpJson {
        obj ??= ({} as HpJson);

        {
            const value = this.getActOffset();
            (value != null) && (obj.actOffset = value);
        }

        {
            const value = this.getActCostMultiplierPct();
            (value != null) && (obj.actCostMultiplierPct = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getActOffset();
            if (value != null) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getActCostMultiplierPct();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): Hp {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new Hp();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 3:
                    msg.setActOffset(reader.int32());
                    break;

                case 4:
                    msg.setActCostMultiplierPct(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): Hp {
        return Hp.decode(this.encode());
    }

    public override getSchemaName(): "Hp" {
        return "Hp";
    }

    public checkHasActOffset(): boolean {
        return this._actOffset != null;
    }
    public getActOffset(): number | null | undefined {
        return this._actOffset;
    }
    public setActOffset(value: number | null | undefined): void {
        this._actOffset = value;
    }

    public checkHasActCostMultiplierPct(): boolean {
        return this._actCostMultiplierPct != null;
    }
    public getActCostMultiplierPct(): number {
        return this._actCostMultiplierPct ?? 0;
    }
    public setActCostMultiplierPct(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._actCostMultiplierPct = null;
        } else {
            this._actCostMultiplierPct = value;
        }
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface UnitCoOnboardJson extends $ProtoSchemaJsonBase {
    conMinPromotionOnKill?: number | null | undefined;
}

export class UnitCoOnboard extends $ProtoSchemaBase {
    private _conMinPromotionOnKill?: number | null | undefined;

    public static fromJson(obj: UnitCoOnboardJson): UnitCoOnboard {
        return new UnitCoOnboard().loadJson(obj);
    }
    public override loadJson(obj: UnitCoOnboardJson): this {
        this.setConMinPromotionOnKill(obj.conMinPromotionOnKill);
        return this;
    }
    public override toJson(obj?: UnitCoOnboardJson): UnitCoOnboardJson {
        obj ??= ({} as UnitCoOnboardJson);

        {
            const value = this.getConMinPromotionOnKill();
            (value != null) && (obj.conMinPromotionOnKill = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConMinPromotionOnKill();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): UnitCoOnboard {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new UnitCoOnboard();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConMinPromotionOnKill(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): UnitCoOnboard {
        return UnitCoOnboard.decode(this.encode());
    }

    public override getSchemaName(): "UnitCoOnboard" {
        return "UnitCoOnboard";
    }

    public checkHasConMinPromotionOnKill(): boolean {
        return this._conMinPromotionOnKill != null;
    }
    public getConMinPromotionOnKill(): number | null | undefined {
        return this._conMinPromotionOnKill;
    }
    public setConMinPromotionOnKill(value: number | null | undefined): void {
        this._conMinPromotionOnKill = value;
    }
}

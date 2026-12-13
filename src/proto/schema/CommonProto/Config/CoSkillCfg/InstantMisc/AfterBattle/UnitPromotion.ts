import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface UnitPromotionJson extends $ProtoSchemaJsonBase {
    offsetFromDamageDealt: number[];
    offsetFromKill?: number | null | undefined;
}

export class UnitPromotion extends $ProtoSchemaBase {
    private _offsetFromDamageDealt: number[] = [];
    private _offsetFromKill?: number | null | undefined;

    public static fromJson(obj: UnitPromotionJson): UnitPromotion {
        return new UnitPromotion().loadJson(obj);
    }
    public override loadJson(obj: UnitPromotionJson): this {
        this.setOffsetFromDamageDealt(obj.offsetFromDamageDealt?.concat() ?? []);
        this.setOffsetFromKill(obj.offsetFromKill);
        return this;
    }
    public override toJson(obj?: UnitPromotionJson): UnitPromotionJson {
        obj ??= ({} as UnitPromotionJson);

        {
            obj.offsetFromDamageDealt = this.getOffsetFromDamageDealt().concat();
        }

        {
            const value = this.getOffsetFromKill();
            (value != null) && (obj.offsetFromKill = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getOffsetFromDamageDealt();
            const length = value.length;
            if (length) {
                writer.uint32(10).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getOffsetFromKill();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): UnitPromotion {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new UnitPromotion();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    {
                        const arr = msg._offsetFromDamageDealt;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                case 2:
                    msg.setOffsetFromKill(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): UnitPromotion {
        return UnitPromotion.decode(this.encode());
    }

    public override getSchemaName(): "UnitPromotion" {
        return "UnitPromotion";
    }

    public getOffsetFromDamageDealt(): number[] {
        return this._offsetFromDamageDealt;
    }
    public setOffsetFromDamageDealt(value: number[]): void {
        this._offsetFromDamageDealt = value;
    }

    public checkHasOffsetFromKill(): boolean {
        return this._offsetFromKill != null;
    }
    public getOffsetFromKill(): number {
        return this._offsetFromKill ?? 0;
    }
    public setOffsetFromKill(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._offsetFromKill = null;
        } else {
            this._offsetFromKill = value;
        }
    }
}

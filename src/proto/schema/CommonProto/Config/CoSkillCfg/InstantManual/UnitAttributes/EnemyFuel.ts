import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface EnemyFuelJson extends $ProtoSchemaJsonBase {
    offsetPct?: number | null | undefined;
}

export class EnemyFuel extends $ProtoSchemaBase {
    private _offsetPct?: number | null | undefined;

    public static fromJson(obj: EnemyFuelJson): EnemyFuel {
        return new EnemyFuel().loadJson(obj);
    }
    public override loadJson(obj: EnemyFuelJson): this {
        this.setOffsetPct(obj.offsetPct);
        return this;
    }
    public override toJson(obj?: EnemyFuelJson): EnemyFuelJson {
        obj ??= ({} as EnemyFuelJson);

        {
            const value = this.getOffsetPct();
            (value != null) && (obj.offsetPct = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getOffsetPct();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): EnemyFuel {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new EnemyFuel();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setOffsetPct(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): EnemyFuel {
        return EnemyFuel.decode(this.encode());
    }

    public override getSchemaName(): "EnemyFuel" {
        return "EnemyFuel";
    }

    public checkHasOffsetPct(): boolean {
        return this._offsetPct != null;
    }
    public getOffsetPct(): number | null | undefined {
        return this._offsetPct;
    }
    public setOffsetPct(value: number | null | undefined): void {
        this._offsetPct = value;
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfFundJson extends $ProtoSchemaJsonBase {
    conversionPctFromDamageDealt?: number | null | undefined;
}

export class SelfFund extends $ProtoSchemaBase {
    private _conversionPctFromDamageDealt?: number | null | undefined;

    public static fromJson(obj: SelfFundJson): SelfFund {
        return new SelfFund().loadJson(obj);
    }
    public override loadJson(obj: SelfFundJson): this {
        this.setConversionPctFromDamageDealt(obj.conversionPctFromDamageDealt);
        return this;
    }
    public override toJson(obj?: SelfFundJson): SelfFundJson {
        obj ??= ({} as SelfFundJson);

        {
            const value = this.getConversionPctFromDamageDealt();
            (value != null) && (obj.conversionPctFromDamageDealt = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConversionPctFromDamageDealt();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfFund {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfFund();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConversionPctFromDamageDealt(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfFund {
        return SelfFund.decode(this.encode());
    }

    public override getSchemaName(): "SelfFund" {
        return "SelfFund";
    }

    public checkHasConversionPctFromDamageDealt(): boolean {
        return this._conversionPctFromDamageDealt != null;
    }
    public getConversionPctFromDamageDealt(): number {
        return this._conversionPctFromDamageDealt ?? 0;
    }
    public setConversionPctFromDamageDealt(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._conversionPctFromDamageDealt = null;
        } else {
            this._conversionPctFromDamageDealt = value;
        }
    }
}

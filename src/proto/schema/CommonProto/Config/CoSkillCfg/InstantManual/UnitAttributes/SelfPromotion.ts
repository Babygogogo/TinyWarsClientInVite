import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfPromotionJson extends $ProtoSchemaJsonBase {
    conIsCoOnboard?: boolean | null | undefined;
    actOffset?: number | null | undefined;
}

export class SelfPromotion extends $ProtoSchemaBase {
    private _conIsCoOnboard?: boolean | null | undefined;
    private _actOffset?: number | null | undefined;

    public static fromJson(obj: SelfPromotionJson): SelfPromotion {
        return new SelfPromotion().loadJson(obj);
    }
    public override loadJson(obj: SelfPromotionJson): this {
        this.setConIsCoOnboard(obj.conIsCoOnboard);
        this.setActOffset(obj.actOffset);
        return this;
    }
    public override toJson(obj?: SelfPromotionJson): SelfPromotionJson {
        obj ??= ({} as SelfPromotionJson);

        {
            const value = this.getConIsCoOnboard();
            (value != null) && (obj.conIsCoOnboard = value);
        }

        {
            const value = this.getActOffset();
            (value != null) && (obj.actOffset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConIsCoOnboard();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        {
            const value = this.getActOffset();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfPromotion {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfPromotion();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConIsCoOnboard(reader.bool());
                    break;

                case 2:
                    msg.setActOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfPromotion {
        return SelfPromotion.decode(this.encode());
    }

    public override getSchemaName(): "SelfPromotion" {
        return "SelfPromotion";
    }

    public checkHasConIsCoOnboard(): boolean {
        return this._conIsCoOnboard != null;
    }
    public getConIsCoOnboard(): boolean | null | undefined {
        return this._conIsCoOnboard;
    }
    public setConIsCoOnboard(value: boolean | null | undefined): void {
        this._conIsCoOnboard = value;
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
}

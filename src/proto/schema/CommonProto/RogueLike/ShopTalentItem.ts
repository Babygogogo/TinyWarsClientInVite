import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface ShopTalentItemJson extends $ProtoSchemaJsonBase {
    talentId?: number | null | undefined;
    isSold?: boolean | null | undefined;
}

export class ShopTalentItem extends $ProtoSchemaBase {
    private _talentId?: number | null | undefined;
    private _isSold?: boolean | null | undefined;

    public static fromJson(obj: ShopTalentItemJson): ShopTalentItem {
        return new ShopTalentItem().loadJson(obj);
    }
    public override loadJson(obj: ShopTalentItemJson): this {
        this.setTalentId(obj.talentId);
        this.setIsSold(obj.isSold);
        return this;
    }
    public override toJson(obj?: ShopTalentItemJson): ShopTalentItemJson {
        obj ??= ({} as ShopTalentItemJson);

        {
            const value = this.getTalentId();
            (value != null) && (obj.talentId = value);
        }

        {
            const value = this.getIsSold();
            (value != null) && (obj.isSold = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getTalentId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getIsSold();
            if ((value != null) && (value != false)) {
                writer.uint32(16).bool(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): ShopTalentItem {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new ShopTalentItem();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setTalentId(reader.int32());
                    break;

                case 2:
                    msg.setIsSold(reader.bool());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): ShopTalentItem {
        return ShopTalentItem.decode(this.encode());
    }

    public override getSchemaName(): "ShopTalentItem" {
        return "ShopTalentItem";
    }

    public checkHasTalentId(): boolean {
        return this._talentId != null;
    }
    public getTalentId(): number {
        return this._talentId ?? 0;
    }
    public setTalentId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._talentId = null;
        } else {
            this._talentId = value;
        }
    }

    public checkHasIsSold(): boolean {
        return this._isSold != null;
    }
    public getIsSold(): boolean {
        return this._isSold ?? false;
    }
    public setIsSold(value: boolean | null | undefined): void {
        if ((value == null) || (value == false)) {
            this._isSold = null;
        } else {
            this._isSold = value;
        }
    }
}

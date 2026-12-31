import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface ItemJson extends $ProtoSchemaJsonBase {
    warId?: number | null | undefined;
    timestamp?: number | null | undefined;
}

export class Item extends $ProtoSchemaBase {
    private _warId?: number | null | undefined;
    private _timestamp?: number | null | undefined;

    public static fromJson(obj: ItemJson): Item {
        return new Item().loadJson(obj);
    }
    public override loadJson(obj: ItemJson): this {
        this.setWarId(obj.warId);
        this.setTimestamp(obj.timestamp);
        return this;
    }
    public override toJson(obj?: ItemJson): ItemJson {
        obj ??= ({} as ItemJson);

        {
            const value = this.getWarId();
            (value != null) && (obj.warId = value);
        }

        {
            const value = this.getTimestamp();
            (value != null) && (obj.timestamp = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getWarId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getTimestamp();
            if (value != null) {
                writer.uint32(16).uint32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): Item {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new Item();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setWarId(reader.int32());
                    break;

                case 2:
                    msg.setTimestamp(reader.uint32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): Item {
        return Item.decode(this.encode());
    }

    public override getSchemaName(): "Item" {
        return "Item";
    }

    public checkHasWarId(): boolean {
        return this._warId != null;
    }
    public getWarId(): number | null | undefined {
        return this._warId;
    }
    public setWarId(value: number | null | undefined): void {
        this._warId = value;
    }

    public checkHasTimestamp(): boolean {
        return this._timestamp != null;
    }
    public getTimestamp(): number | null | undefined {
        return this._timestamp;
    }
    public setTimestamp(value: number | null | undefined): void {
        this._timestamp = value;
    }
}

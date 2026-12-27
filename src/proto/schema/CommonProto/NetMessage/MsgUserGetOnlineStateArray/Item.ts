import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface ItemJson extends $ProtoSchemaJsonBase {
    userId?: number | null | undefined;
    isOnline?: boolean | null | undefined;
    lastActivityTime?: number | null | undefined;
}

export class Item extends $ProtoSchemaBase {
    private _userId?: number | null | undefined;
    private _isOnline?: boolean | null | undefined;
    private _lastActivityTime?: number | null | undefined;

    public static fromJson(obj: ItemJson): Item {
        return new Item().loadJson(obj);
    }
    public override loadJson(obj: ItemJson): this {
        this.setUserId(obj.userId);
        this.setIsOnline(obj.isOnline);
        this.setLastActivityTime(obj.lastActivityTime);
        return this;
    }
    public override toJson(obj?: ItemJson): ItemJson {
        obj ??= ({} as ItemJson);

        {
            const value = this.getUserId();
            (value != null) && (obj.userId = value);
        }

        {
            const value = this.getIsOnline();
            (value != null) && (obj.isOnline = value);
        }

        {
            const value = this.getLastActivityTime();
            (value != null) && (obj.lastActivityTime = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getUserId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getIsOnline();
            if (value != null) {
                writer.uint32(16).bool(value);
            }
        }

        {
            const value = this.getLastActivityTime();
            if (value != null) {
                writer.uint32(24).uint32(value);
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
                    msg.setUserId(reader.int32());
                    break;

                case 2:
                    msg.setIsOnline(reader.bool());
                    break;

                case 3:
                    msg.setLastActivityTime(reader.uint32());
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

    public checkHasUserId(): boolean {
        return this._userId != null;
    }
    public getUserId(): number | null | undefined {
        return this._userId;
    }
    public setUserId(value: number | null | undefined): void {
        this._userId = value;
    }

    public checkHasIsOnline(): boolean {
        return this._isOnline != null;
    }
    public getIsOnline(): boolean | null | undefined {
        return this._isOnline;
    }
    public setIsOnline(value: boolean | null | undefined): void {
        this._isOnline = value;
    }

    public checkHasLastActivityTime(): boolean {
        return this._lastActivityTime != null;
    }
    public getLastActivityTime(): number | null | undefined {
        return this._lastActivityTime;
    }
    public setLastActivityTime(value: number | null | undefined): void {
        this._lastActivityTime = value;
    }
}

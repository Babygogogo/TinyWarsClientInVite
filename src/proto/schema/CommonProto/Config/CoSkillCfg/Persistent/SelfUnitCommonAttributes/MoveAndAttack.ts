import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface MoveAndAttackJson extends $ProtoSchemaJsonBase {
    isAble?: boolean | null | undefined;
}

export class MoveAndAttack extends $ProtoSchemaBase {
    private _isAble?: boolean | null | undefined;

    public static fromJson(obj: MoveAndAttackJson): MoveAndAttack {
        return new MoveAndAttack().loadJson(obj);
    }
    public override loadJson(obj: MoveAndAttackJson): this {
        this.setIsAble(obj.isAble);
        return this;
    }
    public override toJson(obj?: MoveAndAttackJson): MoveAndAttackJson {
        obj ??= ({} as MoveAndAttackJson);

        {
            const value = this.getIsAble();
            (value != null) && (obj.isAble = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getIsAble();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MoveAndAttack {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MoveAndAttack();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setIsAble(reader.bool());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MoveAndAttack {
        return MoveAndAttack.decode(this.encode());
    }

    public override getSchemaName(): "MoveAndAttack" {
        return "MoveAndAttack";
    }

    public checkHasIsAble(): boolean {
        return this._isAble != null;
    }
    public getIsAble(): boolean | null | undefined {
        return this._isAble;
    }
    public setIsAble(value: boolean | null | undefined): void {
        this._isAble = value;
    }
}

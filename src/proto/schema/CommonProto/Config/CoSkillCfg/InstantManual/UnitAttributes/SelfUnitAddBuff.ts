import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfUnitAddBuffJson extends $ProtoSchemaJsonBase {
    unitBuffTypeId?: number | null | undefined;
    turns?: number | null | undefined;
}

export class SelfUnitAddBuff extends $ProtoSchemaBase {
    private _unitBuffTypeId?: number | null | undefined;
    private _turns?: number | null | undefined;

    public static fromJson(obj: SelfUnitAddBuffJson): SelfUnitAddBuff {
        return new SelfUnitAddBuff().loadJson(obj);
    }
    public override loadJson(obj: SelfUnitAddBuffJson): this {
        this.setUnitBuffTypeId(obj.unitBuffTypeId);
        this.setTurns(obj.turns);
        return this;
    }
    public override toJson(obj?: SelfUnitAddBuffJson): SelfUnitAddBuffJson {
        obj ??= ({} as SelfUnitAddBuffJson);

        {
            const value = this.getUnitBuffTypeId();
            (value != null) && (obj.unitBuffTypeId = value);
        }

        {
            const value = this.getTurns();
            (value != null) && (obj.turns = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getUnitBuffTypeId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getTurns();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfUnitAddBuff {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfUnitAddBuff();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setUnitBuffTypeId(reader.int32());
                    break;

                case 2:
                    msg.setTurns(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfUnitAddBuff {
        return SelfUnitAddBuff.decode(this.encode());
    }

    public override getSchemaName(): "SelfUnitAddBuff" {
        return "SelfUnitAddBuff";
    }

    public checkHasUnitBuffTypeId(): boolean {
        return this._unitBuffTypeId != null;
    }
    public getUnitBuffTypeId(): number | null | undefined {
        return this._unitBuffTypeId;
    }
    public setUnitBuffTypeId(value: number | null | undefined): void {
        this._unitBuffTypeId = value;
    }

    public checkHasTurns(): boolean {
        return this._turns != null;
    }
    public getTurns(): number {
        return this._turns ?? 0;
    }
    public setTurns(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._turns = null;
        } else {
            this._turns = value;
        }
    }
}

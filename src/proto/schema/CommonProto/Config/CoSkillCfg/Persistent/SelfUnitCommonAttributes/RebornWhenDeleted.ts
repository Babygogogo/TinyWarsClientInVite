import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface RebornWhenDeletedJson extends $ProtoSchemaJsonBase {
    newUnitTypeId?: number | null | undefined;
}

export class RebornWhenDeleted extends $ProtoSchemaBase {
    private _newUnitTypeId?: number | null | undefined;

    public static fromJson(obj: RebornWhenDeletedJson): RebornWhenDeleted {
        return new RebornWhenDeleted().loadJson(obj);
    }
    public override loadJson(obj: RebornWhenDeletedJson): this {
        this.setNewUnitTypeId(obj.newUnitTypeId);
        return this;
    }
    public override toJson(obj?: RebornWhenDeletedJson): RebornWhenDeletedJson {
        obj ??= ({} as RebornWhenDeletedJson);

        {
            const value = this.getNewUnitTypeId();
            (value != null) && (obj.newUnitTypeId = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getNewUnitTypeId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RebornWhenDeleted {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RebornWhenDeleted();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setNewUnitTypeId(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RebornWhenDeleted {
        return RebornWhenDeleted.decode(this.encode());
    }

    public override getSchemaName(): "RebornWhenDeleted" {
        return "RebornWhenDeleted";
    }

    public checkHasNewUnitTypeId(): boolean {
        return this._newUnitTypeId != null;
    }
    public getNewUnitTypeId(): number | null | undefined {
        return this._newUnitTypeId;
    }
    public setNewUnitTypeId(value: number | null | undefined): void {
        this._newUnitTypeId = value;
    }
}

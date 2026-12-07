import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface OwnedTalentDataJson extends $ProtoSchemaJsonBase {
    talentId?: number | null | undefined;
    count?: number | null | undefined;
}

export class OwnedTalentData extends $ProtoSchemaBase {
    private _talentId?: number | null | undefined;
    private _count?: number | null | undefined;

    public static fromJson(obj: OwnedTalentDataJson): OwnedTalentData {
        return new OwnedTalentData().loadJson(obj);
    }
    public override loadJson(obj: OwnedTalentDataJson): this {
        this.setTalentId(obj.talentId);
        this.setCount(obj.count);
        return this;
    }
    public override toJson(obj?: OwnedTalentDataJson): OwnedTalentDataJson {
        obj ??= ({} as OwnedTalentDataJson);

        {
            const value = this.getTalentId();
            (value != null) && (obj.talentId = value);
        }

        {
            const value = this.getCount();
            (value != null) && (obj.count = value);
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
            const value = this.getCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): OwnedTalentData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new OwnedTalentData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setTalentId(reader.int32());
                    break;

                case 2:
                    msg.setCount(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): OwnedTalentData {
        return OwnedTalentData.decode(this.encode());
    }

    public override getSchemaName(): "OwnedTalentData" {
        return "OwnedTalentData";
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

    public checkHasCount(): boolean {
        return this._count != null;
    }
    public getCount(): number {
        return this._count ?? 0;
    }
    public setCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._count = null;
        } else {
            this._count = value;
        }
    }
}

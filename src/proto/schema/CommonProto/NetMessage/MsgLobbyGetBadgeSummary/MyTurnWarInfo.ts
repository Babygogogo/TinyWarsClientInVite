import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface MyTurnWarInfoJson extends $ProtoSchemaJsonBase {
    warId?: number | null | undefined;
    warType?: number | null | undefined;
}

export class MyTurnWarInfo extends $ProtoSchemaBase {
    private _warId?: number | null | undefined;
    private _warType?: number | null | undefined;

    public static fromJson(obj: MyTurnWarInfoJson): MyTurnWarInfo {
        return new MyTurnWarInfo().loadJson(obj);
    }
    public override loadJson(obj: MyTurnWarInfoJson): this {
        this.setWarId(obj.warId);
        this.setWarType(obj.warType);
        return this;
    }
    public override toJson(obj?: MyTurnWarInfoJson): MyTurnWarInfoJson {
        obj ??= ({} as MyTurnWarInfoJson);

        {
            const value = this.getWarId();
            (value != null) && (obj.warId = value);
        }

        {
            const value = this.getWarType();
            (value != null) && (obj.warType = value);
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
            const value = this.getWarType();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MyTurnWarInfo {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MyTurnWarInfo();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setWarId(reader.int32());
                    break;

                case 2:
                    msg.setWarType(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MyTurnWarInfo {
        return MyTurnWarInfo.decode(this.encode());
    }

    public override getSchemaName(): "MyTurnWarInfo" {
        return "MyTurnWarInfo";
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

    public checkHasWarType(): boolean {
        return this._warType != null;
    }
    public getWarType(): number | null | undefined {
        return this._warType;
    }
    public setWarType(value: number | null | undefined): void {
        this._warType = value;
    }
}

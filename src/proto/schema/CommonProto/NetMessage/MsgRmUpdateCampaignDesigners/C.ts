import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface CJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    designerUserIdArray: number[];
}

export class C extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _designerUserIdArray: number[] = [];

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setDesignerUserIdArray(obj.designerUserIdArray?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: CJson): CJson {
        obj ??= ({} as CJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            obj.designerUserIdArray = this.getDesignerUserIdArray().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRlwCampaignId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getDesignerUserIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(18).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): C {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new C();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._designerUserIdArray;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): C {
        return C.decode(this.encode());
    }

    public override getSchemaName(): "C" {
        return "C";
    }

    public checkHasRlwCampaignId(): boolean {
        return this._rlwCampaignId != null;
    }
    public getRlwCampaignId(): number | null | undefined {
        return this._rlwCampaignId;
    }
    public setRlwCampaignId(value: number | null | undefined): void {
        this._rlwCampaignId = value;
    }

    public getDesignerUserIdArray(): number[] {
        return this._designerUserIdArray;
    }
    public setDesignerUserIdArray(value: number[]): void {
        this._designerUserIdArray = value;
    }
}

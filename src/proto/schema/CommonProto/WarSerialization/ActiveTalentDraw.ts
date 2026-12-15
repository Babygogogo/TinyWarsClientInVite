import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface ActiveTalentDrawJson extends $ProtoSchemaJsonBase {
    offerArray: number[];
    unusedScore?: number | null | undefined;
}

export class ActiveTalentDraw extends $ProtoSchemaBase {
    private _offerArray: number[] = [];
    private _unusedScore?: number | null | undefined;

    public static fromJson(obj: ActiveTalentDrawJson): ActiveTalentDraw {
        return new ActiveTalentDraw().loadJson(obj);
    }
    public override loadJson(obj: ActiveTalentDrawJson): this {
        this.setOfferArray(obj.offerArray?.concat() ?? []);
        this.setUnusedScore(obj.unusedScore);
        return this;
    }
    public override toJson(obj?: ActiveTalentDrawJson): ActiveTalentDrawJson {
        obj ??= ({} as ActiveTalentDrawJson);

        {
            obj.offerArray = this.getOfferArray().concat();
        }

        {
            const value = this.getUnusedScore();
            (value != null) && (obj.unusedScore = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getOfferArray();
            const length = value.length;
            if (length) {
                writer.uint32(10).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getUnusedScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): ActiveTalentDraw {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new ActiveTalentDraw();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    {
                        const arr = msg._offerArray;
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

                case 2:
                    msg.setUnusedScore(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): ActiveTalentDraw {
        return ActiveTalentDraw.decode(this.encode());
    }

    public override getSchemaName(): "ActiveTalentDraw" {
        return "ActiveTalentDraw";
    }

    public getOfferArray(): number[] {
        return this._offerArray;
    }
    public setOfferArray(value: number[]): void {
        this._offerArray = value;
    }

    public checkHasUnusedScore(): boolean {
        return this._unusedScore != null;
    }
    public getUnusedScore(): number {
        return this._unusedScore ?? 0;
    }
    public setUnusedScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._unusedScore = null;
        } else {
            this._unusedScore = value;
        }
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface TalentDrawTicketJson extends $ProtoSchemaJsonBase {
    choiceCount?: number | null | undefined;
    rarityWeightMultipliers: number[];
    unusedScore?: number | null | undefined;
}

export class TalentDrawTicket extends $ProtoSchemaBase {
    private _choiceCount?: number | null | undefined;
    private _rarityWeightMultipliers: number[] = [];
    private _unusedScore?: number | null | undefined;

    public static fromJson(obj: TalentDrawTicketJson): TalentDrawTicket {
        return new TalentDrawTicket().loadJson(obj);
    }
    public override loadJson(obj: TalentDrawTicketJson): this {
        this.setChoiceCount(obj.choiceCount);
        this.setRarityWeightMultipliers(obj.rarityWeightMultipliers?.concat() ?? []);
        this.setUnusedScore(obj.unusedScore);
        return this;
    }
    public override toJson(obj?: TalentDrawTicketJson): TalentDrawTicketJson {
        obj ??= ({} as TalentDrawTicketJson);

        {
            const value = this.getChoiceCount();
            (value != null) && (obj.choiceCount = value);
        }

        {
            obj.rarityWeightMultipliers = this.getRarityWeightMultipliers().concat();
        }

        {
            const value = this.getUnusedScore();
            (value != null) && (obj.unusedScore = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getChoiceCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(18).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getUnusedScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): TalentDrawTicket {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new TalentDrawTicket();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setChoiceCount(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._rarityWeightMultipliers;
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

                case 3:
                    msg.setUnusedScore(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): TalentDrawTicket {
        return TalentDrawTicket.decode(this.encode());
    }

    public override getSchemaName(): "TalentDrawTicket" {
        return "TalentDrawTicket";
    }

    public checkHasChoiceCount(): boolean {
        return this._choiceCount != null;
    }
    public getChoiceCount(): number {
        return this._choiceCount ?? 0;
    }
    public setChoiceCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._choiceCount = null;
        } else {
            this._choiceCount = value;
        }
    }

    public getRarityWeightMultipliers(): number[] {
        return this._rarityWeightMultipliers;
    }
    public setRarityWeightMultipliers(value: number[]): void {
        this._rarityWeightMultipliers = value;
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

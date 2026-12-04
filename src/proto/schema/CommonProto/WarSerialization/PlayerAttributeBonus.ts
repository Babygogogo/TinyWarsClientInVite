import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface PlayerAttributeBonusJson extends $ProtoSchemaJsonBase {
    coMaxBoardCountOffset?: number | null | undefined;
    coBoardCostPercentageOffset?: number | null | undefined;
}

export class PlayerAttributeBonus extends $ProtoSchemaBase {
    private _coMaxBoardCountOffset?: number | null | undefined;
    private _coBoardCostPercentageOffset?: number | null | undefined;

    public static fromJson(obj: PlayerAttributeBonusJson): PlayerAttributeBonus {
        return new PlayerAttributeBonus().loadJson(obj);
    }
    public override loadJson(obj: PlayerAttributeBonusJson): this {
        this.setCoMaxBoardCountOffset(obj.coMaxBoardCountOffset);
        this.setCoBoardCostPercentageOffset(obj.coBoardCostPercentageOffset);
        return this;
    }
    public override toJson(obj?: PlayerAttributeBonusJson): PlayerAttributeBonusJson {
        obj ??= ({} as PlayerAttributeBonusJson);

        {
            const value = this.getCoMaxBoardCountOffset();
            (value != null) && (obj.coMaxBoardCountOffset = value);
        }

        {
            const value = this.getCoBoardCostPercentageOffset();
            (value != null) && (obj.coBoardCostPercentageOffset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getCoMaxBoardCountOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getCoBoardCostPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): PlayerAttributeBonus {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new PlayerAttributeBonus();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setCoMaxBoardCountOffset(reader.int32());
                    break;

                case 2:
                    msg.setCoBoardCostPercentageOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): PlayerAttributeBonus {
        return PlayerAttributeBonus.decode(this.encode());
    }

    public override getSchemaName(): "PlayerAttributeBonus" {
        return "PlayerAttributeBonus";
    }

    public checkHasCoMaxBoardCountOffset(): boolean {
        return this._coMaxBoardCountOffset != null;
    }
    public getCoMaxBoardCountOffset(): number {
        return this._coMaxBoardCountOffset ?? 0;
    }
    public setCoMaxBoardCountOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coMaxBoardCountOffset = null;
        } else {
            this._coMaxBoardCountOffset = value;
        }
    }

    public checkHasCoBoardCostPercentageOffset(): boolean {
        return this._coBoardCostPercentageOffset != null;
    }
    public getCoBoardCostPercentageOffset(): number {
        return this._coBoardCostPercentageOffset ?? 0;
    }
    public setCoBoardCostPercentageOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coBoardCostPercentageOffset = null;
        } else {
            this._coBoardCostPercentageOffset = value;
        }
    }
}

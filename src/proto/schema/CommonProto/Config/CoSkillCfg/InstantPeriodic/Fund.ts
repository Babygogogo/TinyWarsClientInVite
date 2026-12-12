import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";

export interface FundJson extends $ProtoSchemaJsonBase {
    conTurnIndex?: number | null | undefined;
    offset?: number | null | undefined;
    percentageOffset?: number | null | undefined;
}

export class Fund extends $ProtoSchemaBase {
    private _conTurnIndex?: number | null | undefined;
    private _offset?: number | null | undefined;
    private _percentageOffset?: number | null | undefined;

    public static fromJson(obj: FundJson): Fund {
        return new Fund().loadJson(obj);
    }
    public override loadJson(obj: FundJson): this {
        this.setConTurnIndex(obj.conTurnIndex);
        this.setOffset(obj.offset);
        this.setPercentageOffset(obj.percentageOffset);
        return this;
    }
    public override toJson(obj?: FundJson): FundJson {
        obj ??= ({} as FundJson);

        {
            const value = this.getConTurnIndex();
            (value != null) && (obj.conTurnIndex = value);
        }

        {
            const value = this.getOffset();
            (value != null) && (obj.offset = value);
        }

        {
            const value = this.getPercentageOffset();
            (value != null) && (obj.percentageOffset = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConTurnIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): Fund {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new Fund();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConTurnIndex(reader.int32());
                    break;

                case 2:
                    msg.setOffset(reader.int32());
                    break;

                case 3:
                    msg.setPercentageOffset(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): Fund {
        return Fund.decode(this.encode());
    }

    public override getSchemaName(): "Fund" {
        return "Fund";
    }

    public checkHasConTurnIndex(): boolean {
        return this._conTurnIndex != null;
    }
    public getConTurnIndex(): number {
        return this._conTurnIndex ?? 0;
    }
    public setConTurnIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._conTurnIndex = null;
        } else {
            this._conTurnIndex = value;
        }
    }

    public checkHasOffset(): boolean {
        return this._offset != null;
    }
    public getOffset(): number {
        return this._offset ?? 0;
    }
    public setOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._offset = null;
        } else {
            this._offset = value;
        }
    }

    public checkHasPercentageOffset(): boolean {
        return this._percentageOffset != null;
    }
    public getPercentageOffset(): number {
        return this._percentageOffset ?? 0;
    }
    public setPercentageOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._percentageOffset = null;
        } else {
            this._percentageOffset = value;
        }
    }
}

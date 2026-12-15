import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfHpJson extends $ProtoSchemaJsonBase {
    conNeedOwnTile?: boolean | null | undefined;
    conUnitActionStateId?: number | null | undefined;
    actOffset?: number | null | undefined;
    actCostMultiplierPct?: number | null | undefined;
}

export class SelfHp extends $ProtoSchemaBase {
    private _conNeedOwnTile?: boolean | null | undefined;
    private _conUnitActionStateId?: number | null | undefined;
    private _actOffset?: number | null | undefined;
    private _actCostMultiplierPct?: number | null | undefined;

    public static fromJson(obj: SelfHpJson): SelfHp {
        return new SelfHp().loadJson(obj);
    }
    public override loadJson(obj: SelfHpJson): this {
        this.setConNeedOwnTile(obj.conNeedOwnTile);
        this.setConUnitActionStateId(obj.conUnitActionStateId);
        this.setActOffset(obj.actOffset);
        this.setActCostMultiplierPct(obj.actCostMultiplierPct);
        return this;
    }
    public override toJson(obj?: SelfHpJson): SelfHpJson {
        obj ??= ({} as SelfHpJson);

        {
            const value = this.getConNeedOwnTile();
            (value != null) && (obj.conNeedOwnTile = value);
        }

        {
            const value = this.getConUnitActionStateId();
            (value != null) && (obj.conUnitActionStateId = value);
        }

        {
            const value = this.getActOffset();
            (value != null) && (obj.actOffset = value);
        }

        {
            const value = this.getActCostMultiplierPct();
            (value != null) && (obj.actCostMultiplierPct = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConNeedOwnTile();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        {
            const value = this.getConUnitActionStateId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getActOffset();
            if (value != null) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getActCostMultiplierPct();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfHp {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfHp();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConNeedOwnTile(reader.bool());
                    break;

                case 2:
                    msg.setConUnitActionStateId(reader.int32());
                    break;

                case 3:
                    msg.setActOffset(reader.int32());
                    break;

                case 4:
                    msg.setActCostMultiplierPct(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfHp {
        return SelfHp.decode(this.encode());
    }

    public override getSchemaName(): "SelfHp" {
        return "SelfHp";
    }

    public checkHasConNeedOwnTile(): boolean {
        return this._conNeedOwnTile != null;
    }
    public getConNeedOwnTile(): boolean | null | undefined {
        return this._conNeedOwnTile;
    }
    public setConNeedOwnTile(value: boolean | null | undefined): void {
        this._conNeedOwnTile = value;
    }

    public checkHasConUnitActionStateId(): boolean {
        return this._conUnitActionStateId != null;
    }
    public getConUnitActionStateId(): number | null | undefined {
        return this._conUnitActionStateId;
    }
    public setConUnitActionStateId(value: number | null | undefined): void {
        this._conUnitActionStateId = value;
    }

    public checkHasActOffset(): boolean {
        return this._actOffset != null;
    }
    public getActOffset(): number | null | undefined {
        return this._actOffset;
    }
    public setActOffset(value: number | null | undefined): void {
        this._actOffset = value;
    }

    public checkHasActCostMultiplierPct(): boolean {
        return this._actCostMultiplierPct != null;
    }
    public getActCostMultiplierPct(): number {
        return this._actCostMultiplierPct ?? 0;
    }
    public setActCostMultiplierPct(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._actCostMultiplierPct = null;
        } else {
            this._actCostMultiplierPct = value;
        }
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfActionStateJson extends $ProtoSchemaJsonBase {
    conIsCoOnboard?: boolean | null | undefined;
    actUnitActionStateId?: number | null | undefined;
}

export class SelfActionState extends $ProtoSchemaBase {
    private _conIsCoOnboard?: boolean | null | undefined;
    private _actUnitActionStateId?: number | null | undefined;

    public static fromJson(obj: SelfActionStateJson): SelfActionState {
        return new SelfActionState().loadJson(obj);
    }
    public override loadJson(obj: SelfActionStateJson): this {
        this.setConIsCoOnboard(obj.conIsCoOnboard);
        this.setActUnitActionStateId(obj.actUnitActionStateId);
        return this;
    }
    public override toJson(obj?: SelfActionStateJson): SelfActionStateJson {
        obj ??= ({} as SelfActionStateJson);

        {
            const value = this.getConIsCoOnboard();
            (value != null) && (obj.conIsCoOnboard = value);
        }

        {
            const value = this.getActUnitActionStateId();
            (value != null) && (obj.actUnitActionStateId = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConIsCoOnboard();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        {
            const value = this.getActUnitActionStateId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfActionState {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfActionState();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConIsCoOnboard(reader.bool());
                    break;

                case 2:
                    msg.setActUnitActionStateId(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfActionState {
        return SelfActionState.decode(this.encode());
    }

    public override getSchemaName(): "SelfActionState" {
        return "SelfActionState";
    }

    public checkHasConIsCoOnboard(): boolean {
        return this._conIsCoOnboard != null;
    }
    public getConIsCoOnboard(): boolean | null | undefined {
        return this._conIsCoOnboard;
    }
    public setConIsCoOnboard(value: boolean | null | undefined): void {
        this._conIsCoOnboard = value;
    }

    public checkHasActUnitActionStateId(): boolean {
        return this._actUnitActionStateId != null;
    }
    public getActUnitActionStateId(): number | null | undefined {
        return this._actUnitActionStateId;
    }
    public setActUnitActionStateId(value: number | null | undefined): void {
        this._actUnitActionStateId = value;
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../../$runtime.js";

export interface SelfCoOnboardJson extends $ProtoSchemaJsonBase {
    actIsCoOnboard?: boolean | null | undefined;
}

export class SelfCoOnboard extends $ProtoSchemaBase {
    private _actIsCoOnboard?: boolean | null | undefined;

    public static fromJson(obj: SelfCoOnboardJson): SelfCoOnboard {
        return new SelfCoOnboard().loadJson(obj);
    }
    public override loadJson(obj: SelfCoOnboardJson): this {
        this.setActIsCoOnboard(obj.actIsCoOnboard);
        return this;
    }
    public override toJson(obj?: SelfCoOnboardJson): SelfCoOnboardJson {
        obj ??= ({} as SelfCoOnboardJson);

        {
            const value = this.getActIsCoOnboard();
            (value != null) && (obj.actIsCoOnboard = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getActIsCoOnboard();
            if (value != null) {
                writer.uint32(8).bool(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfCoOnboard {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfCoOnboard();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setActIsCoOnboard(reader.bool());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfCoOnboard {
        return SelfCoOnboard.decode(this.encode());
    }

    public override getSchemaName(): "SelfCoOnboard" {
        return "SelfCoOnboard";
    }

    public checkHasActIsCoOnboard(): boolean {
        return this._actIsCoOnboard != null;
    }
    public getActIsCoOnboard(): boolean | null | undefined {
        return this._actIsCoOnboard;
    }
    public setActIsCoOnboard(value: boolean | null | undefined): void {
        this._actIsCoOnboard = value;
    }
}

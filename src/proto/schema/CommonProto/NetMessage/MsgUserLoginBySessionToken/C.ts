import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface CJson extends $ProtoSchemaJsonBase {
    sessionToken?: string | null | undefined;
    isAutoRelogin?: boolean | null | undefined;
}

export class C extends $ProtoSchemaBase {
    private _sessionToken?: string | null | undefined;
    private _isAutoRelogin?: boolean | null | undefined;

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setSessionToken(obj.sessionToken);
        this.setIsAutoRelogin(obj.isAutoRelogin);
        return this;
    }
    public override toJson(obj?: CJson): CJson {
        obj ??= ({} as CJson);

        {
            const value = this.getSessionToken();
            (value != null) && (obj.sessionToken = value);
        }

        {
            const value = this.getIsAutoRelogin();
            (value != null) && (obj.isAutoRelogin = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getSessionToken();
            if (value != null) {
                writer.uint32(10).string(value);
            }
        }

        {
            const value = this.getIsAutoRelogin();
            if (value != null) {
                writer.uint32(16).bool(value);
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
                    msg.setSessionToken(reader.string());
                    break;

                case 2:
                    msg.setIsAutoRelogin(reader.bool());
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

    public checkHasSessionToken(): boolean {
        return this._sessionToken != null;
    }
    public getSessionToken(): string | null | undefined {
        return this._sessionToken;
    }
    public setSessionToken(value: string | null | undefined): void {
        this._sessionToken = value;
    }

    public checkHasIsAutoRelogin(): boolean {
        return this._isAutoRelogin != null;
    }
    public getIsAutoRelogin(): boolean | null | undefined {
        return this._isAutoRelogin;
    }
    public setIsAutoRelogin(value: boolean | null | undefined): void {
        this._isAutoRelogin = value;
    }
}

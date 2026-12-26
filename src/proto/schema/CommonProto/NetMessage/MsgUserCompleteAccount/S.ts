import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    account?: string | null | undefined;
    nickname?: string | null | undefined;
    sessionToken?: string | null | undefined;
    sessionExpireTime?: number | null | undefined;
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _account?: string | null | undefined;
    private _nickname?: string | null | undefined;
    private _sessionToken?: string | null | undefined;
    private _sessionExpireTime?: number | null | undefined;

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setAccount(obj.account);
        this.setNickname(obj.nickname);
        this.setSessionToken(obj.sessionToken);
        this.setSessionExpireTime(obj.sessionExpireTime);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            const value = this.getAccount();
            (value != null) && (obj.account = value);
        }

        {
            const value = this.getNickname();
            (value != null) && (obj.nickname = value);
        }

        {
            const value = this.getSessionToken();
            (value != null) && (obj.sessionToken = value);
        }

        {
            const value = this.getSessionExpireTime();
            (value != null) && (obj.sessionExpireTime = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getErrorCode();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getAccount();
            if (value != null) {
                writer.uint32(18).string(value);
            }
        }

        {
            const value = this.getNickname();
            if (value != null) {
                writer.uint32(26).string(value);
            }
        }

        {
            const value = this.getSessionToken();
            if (value != null) {
                writer.uint32(34).string(value);
            }
        }

        {
            const value = this.getSessionExpireTime();
            if (value != null) {
                writer.uint32(40).uint32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): S {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new S();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setErrorCode(reader.int32());
                    break;

                case 2:
                    msg.setAccount(reader.string());
                    break;

                case 3:
                    msg.setNickname(reader.string());
                    break;

                case 4:
                    msg.setSessionToken(reader.string());
                    break;

                case 5:
                    msg.setSessionExpireTime(reader.uint32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): S {
        return S.decode(this.encode());
    }

    public override getSchemaName(): "S" {
        return "S";
    }

    public checkHasErrorCode(): boolean {
        return this._errorCode != null;
    }
    public getErrorCode(): number | null | undefined {
        return this._errorCode;
    }
    public setErrorCode(value: number | null | undefined): void {
        this._errorCode = value;
    }

    public checkHasAccount(): boolean {
        return this._account != null;
    }
    public getAccount(): string | null | undefined {
        return this._account;
    }
    public setAccount(value: string | null | undefined): void {
        this._account = value;
    }

    public checkHasNickname(): boolean {
        return this._nickname != null;
    }
    public getNickname(): string | null | undefined {
        return this._nickname;
    }
    public setNickname(value: string | null | undefined): void {
        this._nickname = value;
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

    public checkHasSessionExpireTime(): boolean {
        return this._sessionExpireTime != null;
    }
    public getSessionExpireTime(): number | null | undefined {
        return this._sessionExpireTime;
    }
    public setSessionExpireTime(value: number | null | undefined): void {
        this._sessionExpireTime = value;
    }
}

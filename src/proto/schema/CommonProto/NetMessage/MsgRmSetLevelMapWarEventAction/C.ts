import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { WarEventAction as $Message$CommonProto$WarEvent$WarEventAction, type WarEventActionJson as $Json$CommonProto$WarEvent$WarEventAction } from "../../WarEvent/WarEventAction.js";

export interface CJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    levelId?: number | null | undefined;
    action?: $Json$CommonProto$WarEvent$WarEventAction | null | undefined;
}

export class C extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _levelId?: number | null | undefined;
    private _action?: $Message$CommonProto$WarEvent$WarEventAction | null | undefined;

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setLevelId(obj.levelId);
        this.setAction(obj.action != null ? $Message$CommonProto$WarEvent$WarEventAction.fromJson(obj.action) : null);
        return this;
    }
    public override toJson(obj?: CJson): CJson {
        obj ??= ({} as CJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getAction();
            (value != null) && (obj.action = value.toJson());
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
            const value = this.getLevelId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getAction();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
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
                    msg.setLevelId(reader.int32());
                    break;

                case 3:
                    msg.setAction($Message$CommonProto$WarEvent$WarEventAction.decode(reader, reader.uint32()));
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

    public checkHasLevelId(): boolean {
        return this._levelId != null;
    }
    public getLevelId(): number | null | undefined {
        return this._levelId;
    }
    public setLevelId(value: number | null | undefined): void {
        this._levelId = value;
    }

    public checkHasAction(): boolean {
        return this._action != null;
    }
    public getAction(): $Message$CommonProto$WarEvent$WarEventAction | null | undefined {
        return this._action;
    }
    public setAction(value: $Message$CommonProto$WarEvent$WarEventAction | null | undefined): void {
        this._action = value;
    }
    public createIfNotExistsAction(): $Message$CommonProto$WarEvent$WarEventAction {
        return this._action ??= new $Message$CommonProto$WarEvent$WarEventAction();
    }
}

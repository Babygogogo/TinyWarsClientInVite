import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { SingleData as $Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData, type SingleDataJson as $Json$CommonProto$Leaderboard$LbRlwCampaign$SingleData } from "./LbRlwCampaign/SingleData.js";

export interface LbRlwCampaignJson extends $ProtoSchemaJsonBase {
    configVersion?: string | null | undefined;
    rlwCampaignId?: number | null | undefined;
    dataArray: $Json$CommonProto$Leaderboard$LbRlwCampaign$SingleData[];
}

export class LbRlwCampaign extends $ProtoSchemaBase {
    private _configVersion?: string | null | undefined;
    private _rlwCampaignId?: number | null | undefined;
    private _dataArray: $Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData[] = [];

    public static fromJson(obj: LbRlwCampaignJson): LbRlwCampaign {
        return new LbRlwCampaign().loadJson(obj);
    }
    public override loadJson(obj: LbRlwCampaignJson): this {
        this.setConfigVersion(obj.configVersion);
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setDataArray(obj.dataArray?.map(v => $Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: LbRlwCampaignJson): LbRlwCampaignJson {
        obj ??= ({} as LbRlwCampaignJson);

        {
            const value = this.getConfigVersion();
            (value != null) && (obj.configVersion = value);
        }

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            obj.dataArray = this.getDataArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConfigVersion();
            if (value != null) {
                writer.uint32(10).string(value);
            }
        }

        {
            const value = this.getRlwCampaignId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getDataArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(26).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): LbRlwCampaign {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new LbRlwCampaign();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConfigVersion(reader.string());
                    break;

                case 2:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 3:
                    {
                        const arr = msg._dataArray;
                        arr.push($Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): LbRlwCampaign {
        return LbRlwCampaign.decode(this.encode());
    }

    public override getSchemaName(): "LbRlwCampaign" {
        return "LbRlwCampaign";
    }

    public checkHasConfigVersion(): boolean {
        return this._configVersion != null;
    }
    public getConfigVersion(): string | null | undefined {
        return this._configVersion;
    }
    public setConfigVersion(value: string | null | undefined): void {
        this._configVersion = value;
    }

    public checkHasRlwCampaignId(): boolean {
        return this._rlwCampaignId != null;
    }
    public getRlwCampaignId(): number {
        return this._rlwCampaignId ?? 0;
    }
    public setRlwCampaignId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rlwCampaignId = null;
        } else {
            this._rlwCampaignId = value;
        }
    }

    public getDataArray(): $Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData[] {
        return this._dataArray;
    }
    public setDataArray(value: $Message$CommonProto$Leaderboard$LbRlwCampaign$SingleData[]): void {
        this._dataArray = value;
    }
}

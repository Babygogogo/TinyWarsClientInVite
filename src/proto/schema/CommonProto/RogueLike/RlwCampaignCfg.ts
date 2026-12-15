import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RlwCampaignCfgJson extends $ProtoSchemaJsonBase {
    initialGold?: number | null | undefined;
    initialShopRarityWeightMultipliers: number[];
}

export class RlwCampaignCfg extends $ProtoSchemaBase {
    private _initialGold?: number | null | undefined;
    private _initialShopRarityWeightMultipliers: number[] = [];

    public static fromJson(obj: RlwCampaignCfgJson): RlwCampaignCfg {
        return new RlwCampaignCfg().loadJson(obj);
    }
    public override loadJson(obj: RlwCampaignCfgJson): this {
        this.setInitialGold(obj.initialGold);
        this.setInitialShopRarityWeightMultipliers(obj.initialShopRarityWeightMultipliers?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: RlwCampaignCfgJson): RlwCampaignCfgJson {
        obj ??= ({} as RlwCampaignCfgJson);

        {
            const value = this.getInitialGold();
            (value != null) && (obj.initialGold = value);
        }

        {
            obj.initialShopRarityWeightMultipliers = this.getInitialShopRarityWeightMultipliers().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getInitialGold();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getInitialShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(18).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RlwCampaignCfg {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RlwCampaignCfg();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setInitialGold(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._initialShopRarityWeightMultipliers;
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

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RlwCampaignCfg {
        return RlwCampaignCfg.decode(this.encode());
    }

    public override getSchemaName(): "RlwCampaignCfg" {
        return "RlwCampaignCfg";
    }

    public checkHasInitialGold(): boolean {
        return this._initialGold != null;
    }
    public getInitialGold(): number {
        return this._initialGold ?? 0;
    }
    public setInitialGold(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._initialGold = null;
        } else {
            this._initialGold = value;
        }
    }

    public getInitialShopRarityWeightMultipliers(): number[] {
        return this._initialShopRarityWeightMultipliers;
    }
    public setInitialShopRarityWeightMultipliers(value: number[]): void {
        this._initialShopRarityWeightMultipliers = value;
    }
}

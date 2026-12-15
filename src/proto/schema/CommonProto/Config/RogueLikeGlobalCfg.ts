import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RogueLikeGlobalCfgJson extends $ProtoSchemaJsonBase {
    postBattleTalentChoiceCount?: number | null | undefined;
    shopTalentSlotCount?: number | null | undefined;
    rerollBasePrice?: number | null | undefined;
    rerollPriceIncrement?: number | null | undefined;
}

export class RogueLikeGlobalCfg extends $ProtoSchemaBase {
    private _postBattleTalentChoiceCount?: number | null | undefined;
    private _shopTalentSlotCount?: number | null | undefined;
    private _rerollBasePrice?: number | null | undefined;
    private _rerollPriceIncrement?: number | null | undefined;

    public static fromJson(obj: RogueLikeGlobalCfgJson): RogueLikeGlobalCfg {
        return new RogueLikeGlobalCfg().loadJson(obj);
    }
    public override loadJson(obj: RogueLikeGlobalCfgJson): this {
        this.setPostBattleTalentChoiceCount(obj.postBattleTalentChoiceCount);
        this.setShopTalentSlotCount(obj.shopTalentSlotCount);
        this.setRerollBasePrice(obj.rerollBasePrice);
        this.setRerollPriceIncrement(obj.rerollPriceIncrement);
        return this;
    }
    public override toJson(obj?: RogueLikeGlobalCfgJson): RogueLikeGlobalCfgJson {
        obj ??= ({} as RogueLikeGlobalCfgJson);

        {
            const value = this.getPostBattleTalentChoiceCount();
            (value != null) && (obj.postBattleTalentChoiceCount = value);
        }

        {
            const value = this.getShopTalentSlotCount();
            (value != null) && (obj.shopTalentSlotCount = value);
        }

        {
            const value = this.getRerollBasePrice();
            (value != null) && (obj.rerollBasePrice = value);
        }

        {
            const value = this.getRerollPriceIncrement();
            (value != null) && (obj.rerollPriceIncrement = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getPostBattleTalentChoiceCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getShopTalentSlotCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getRerollBasePrice();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getRerollPriceIncrement();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RogueLikeGlobalCfg {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RogueLikeGlobalCfg();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setPostBattleTalentChoiceCount(reader.int32());
                    break;

                case 2:
                    msg.setShopTalentSlotCount(reader.int32());
                    break;

                case 3:
                    msg.setRerollBasePrice(reader.int32());
                    break;

                case 4:
                    msg.setRerollPriceIncrement(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RogueLikeGlobalCfg {
        return RogueLikeGlobalCfg.decode(this.encode());
    }

    public override getSchemaName(): "RogueLikeGlobalCfg" {
        return "RogueLikeGlobalCfg";
    }

    public checkHasPostBattleTalentChoiceCount(): boolean {
        return this._postBattleTalentChoiceCount != null;
    }
    public getPostBattleTalentChoiceCount(): number {
        return this._postBattleTalentChoiceCount ?? 0;
    }
    public setPostBattleTalentChoiceCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._postBattleTalentChoiceCount = null;
        } else {
            this._postBattleTalentChoiceCount = value;
        }
    }

    public checkHasShopTalentSlotCount(): boolean {
        return this._shopTalentSlotCount != null;
    }
    public getShopTalentSlotCount(): number {
        return this._shopTalentSlotCount ?? 0;
    }
    public setShopTalentSlotCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._shopTalentSlotCount = null;
        } else {
            this._shopTalentSlotCount = value;
        }
    }

    public checkHasRerollBasePrice(): boolean {
        return this._rerollBasePrice != null;
    }
    public getRerollBasePrice(): number {
        return this._rerollBasePrice ?? 0;
    }
    public setRerollBasePrice(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rerollBasePrice = null;
        } else {
            this._rerollBasePrice = value;
        }
    }

    public checkHasRerollPriceIncrement(): boolean {
        return this._rerollPriceIncrement != null;
    }
    public getRerollPriceIncrement(): number {
        return this._rerollPriceIncrement ?? 0;
    }
    public setRerollPriceIncrement(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rerollPriceIncrement = null;
        } else {
            this._rerollPriceIncrement = value;
        }
    }
}

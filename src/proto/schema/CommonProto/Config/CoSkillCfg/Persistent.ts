import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { SelfCoEnergy as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy, type SelfCoEnergyJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy } from "./Persistent/SelfCoEnergy.js";
import { SelfTileCommonAttributes as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes, type SelfTileCommonAttributesJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes } from "./Persistent/SelfTileCommonAttributes.js";
import { SelfUnitCommonAttributes as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes, type SelfUnitCommonAttributesJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes } from "./Persistent/SelfUnitCommonAttributes.js";
import { SelfUnitPermanentAttributes as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes, type SelfUnitPermanentAttributesJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes } from "./Persistent/SelfUnitPermanentAttributes.js";

export interface PersistentJson extends $ProtoSchemaJsonBase {
    selfUnitCommonAttributes?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes | null | undefined;
    selfTileCommonAttributes?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes | null | undefined;
    selfCoEnergy?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy | null | undefined;
    selfUnitPermanentAttributes?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes | null | undefined;
}

export class Persistent extends $ProtoSchemaBase {
    private _selfUnitCommonAttributes?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes | null | undefined;
    private _selfTileCommonAttributes?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes | null | undefined;
    private _selfCoEnergy?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy | null | undefined;
    private _selfUnitPermanentAttributes?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes | null | undefined;

    public static fromJson(obj: PersistentJson): Persistent {
        return new Persistent().loadJson(obj);
    }
    public override loadJson(obj: PersistentJson): this {
        this.setSelfUnitCommonAttributes(obj.selfUnitCommonAttributes != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes.fromJson(obj.selfUnitCommonAttributes) : null);
        this.setSelfTileCommonAttributes(obj.selfTileCommonAttributes != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes.fromJson(obj.selfTileCommonAttributes) : null);
        this.setSelfCoEnergy(obj.selfCoEnergy != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy.fromJson(obj.selfCoEnergy) : null);
        this.setSelfUnitPermanentAttributes(obj.selfUnitPermanentAttributes != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes.fromJson(obj.selfUnitPermanentAttributes) : null);
        return this;
    }
    public override toJson(obj?: PersistentJson): PersistentJson {
        obj ??= ({} as PersistentJson);

        {
            const value = this.getSelfUnitCommonAttributes();
            (value != null) && (obj.selfUnitCommonAttributes = value.toJson());
        }

        {
            const value = this.getSelfTileCommonAttributes();
            (value != null) && (obj.selfTileCommonAttributes = value.toJson());
        }

        {
            const value = this.getSelfCoEnergy();
            (value != null) && (obj.selfCoEnergy = value.toJson());
        }

        {
            const value = this.getSelfUnitPermanentAttributes();
            (value != null) && (obj.selfUnitPermanentAttributes = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getSelfUnitCommonAttributes();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfTileCommonAttributes();
            if (value != null) {
                value.toWriter(writer.uint32(122).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfCoEnergy();
            if (value != null) {
                value.toWriter(writer.uint32(130).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfUnitPermanentAttributes();
            if (value != null) {
                value.toWriter(writer.uint32(138).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): Persistent {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new Persistent();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setSelfUnitCommonAttributes($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes.decode(reader, reader.uint32()));
                    break;

                case 15:
                    msg.setSelfTileCommonAttributes($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes.decode(reader, reader.uint32()));
                    break;

                case 16:
                    msg.setSelfCoEnergy($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy.decode(reader, reader.uint32()));
                    break;

                case 17:
                    msg.setSelfUnitPermanentAttributes($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): Persistent {
        return Persistent.decode(this.encode());
    }

    public override getSchemaName(): "Persistent" {
        return "Persistent";
    }

    public checkHasSelfUnitCommonAttributes(): boolean {
        return this._selfUnitCommonAttributes != null;
    }
    public getSelfUnitCommonAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes | null | undefined {
        return this._selfUnitCommonAttributes;
    }
    public setSelfUnitCommonAttributes(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes | null | undefined): void {
        this._selfUnitCommonAttributes = value;
    }
    public createIfNotExistsSelfUnitCommonAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes {
        return this._selfUnitCommonAttributes ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes();
    }

    public checkHasSelfTileCommonAttributes(): boolean {
        return this._selfTileCommonAttributes != null;
    }
    public getSelfTileCommonAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes | null | undefined {
        return this._selfTileCommonAttributes;
    }
    public setSelfTileCommonAttributes(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes | null | undefined): void {
        this._selfTileCommonAttributes = value;
    }
    public createIfNotExistsSelfTileCommonAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes {
        return this._selfTileCommonAttributes ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfTileCommonAttributes();
    }

    public checkHasSelfCoEnergy(): boolean {
        return this._selfCoEnergy != null;
    }
    public getSelfCoEnergy(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy | null | undefined {
        return this._selfCoEnergy;
    }
    public setSelfCoEnergy(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy | null | undefined): void {
        this._selfCoEnergy = value;
    }
    public createIfNotExistsSelfCoEnergy(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy {
        return this._selfCoEnergy ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfCoEnergy();
    }

    public checkHasSelfUnitPermanentAttributes(): boolean {
        return this._selfUnitPermanentAttributes != null;
    }
    public getSelfUnitPermanentAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes | null | undefined {
        return this._selfUnitPermanentAttributes;
    }
    public setSelfUnitPermanentAttributes(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes | null | undefined): void {
        this._selfUnitPermanentAttributes = value;
    }
    public createIfNotExistsSelfUnitPermanentAttributes(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes {
        return this._selfUnitPermanentAttributes ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes();
    }
}

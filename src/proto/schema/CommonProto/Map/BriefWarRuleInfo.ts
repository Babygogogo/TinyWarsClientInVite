import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { LanguageText as $Message$CommonProto$Structure$LanguageText, type LanguageTextJson as $Json$CommonProto$Structure$LanguageText } from "../Structure/LanguageText.js";
import { RuleAvailability as $Message$CommonProto$WarRule$RuleAvailability, type RuleAvailabilityJson as $Json$CommonProto$WarRule$RuleAvailability } from "../WarRule/RuleAvailability.js";

export interface BriefWarRuleInfoJson extends $ProtoSchemaJsonBase {
    ruleId?: number | null | undefined;
    ruleNameArray: $Json$CommonProto$Structure$LanguageText[];
    hasFogByDefault?: boolean | null | undefined;
    ruleAvailability?: $Json$CommonProto$WarRule$RuleAvailability | null | undefined;
}

export class BriefWarRuleInfo extends $ProtoSchemaBase {
    private _ruleId?: number | null | undefined;
    private _ruleNameArray: $Message$CommonProto$Structure$LanguageText[] = [];
    private _hasFogByDefault?: boolean | null | undefined;
    private _ruleAvailability?: $Message$CommonProto$WarRule$RuleAvailability | null | undefined;

    public static fromJson(obj: BriefWarRuleInfoJson): BriefWarRuleInfo {
        return new BriefWarRuleInfo().loadJson(obj);
    }
    public override loadJson(obj: BriefWarRuleInfoJson): this {
        this.setRuleId(obj.ruleId);
        this.setRuleNameArray(obj.ruleNameArray?.map(v => $Message$CommonProto$Structure$LanguageText.fromJson(v)) ?? []);
        this.setHasFogByDefault(obj.hasFogByDefault);
        this.setRuleAvailability(obj.ruleAvailability != null ? $Message$CommonProto$WarRule$RuleAvailability.fromJson(obj.ruleAvailability) : null);
        return this;
    }
    public override toJson(obj?: BriefWarRuleInfoJson): BriefWarRuleInfoJson {
        obj ??= ({} as BriefWarRuleInfoJson);

        {
            const value = this.getRuleId();
            (value != null) && (obj.ruleId = value);
        }

        {
            obj.ruleNameArray = this.getRuleNameArray().map(v => v.toJson());
        }

        {
            const value = this.getHasFogByDefault();
            (value != null) && (obj.hasFogByDefault = value);
        }

        {
            const value = this.getRuleAvailability();
            (value != null) && (obj.ruleAvailability = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRuleId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getRuleNameArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(18).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getHasFogByDefault();
            if ((value != null) && (value != false)) {
                writer.uint32(24).bool(value);
            }
        }

        {
            const value = this.getRuleAvailability();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): BriefWarRuleInfo {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new BriefWarRuleInfo();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setRuleId(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._ruleNameArray;
                        arr.push($Message$CommonProto$Structure$LanguageText.decode(reader, reader.uint32()));
                    }
                    break;

                case 3:
                    msg.setHasFogByDefault(reader.bool());
                    break;

                case 4:
                    msg.setRuleAvailability($Message$CommonProto$WarRule$RuleAvailability.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): BriefWarRuleInfo {
        return BriefWarRuleInfo.decode(this.encode());
    }

    public override getSchemaName(): "BriefWarRuleInfo" {
        return "BriefWarRuleInfo";
    }

    public checkHasRuleId(): boolean {
        return this._ruleId != null;
    }
    public getRuleId(): number {
        return this._ruleId ?? 0;
    }
    public setRuleId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._ruleId = null;
        } else {
            this._ruleId = value;
        }
    }

    public getRuleNameArray(): $Message$CommonProto$Structure$LanguageText[] {
        return this._ruleNameArray;
    }
    public setRuleNameArray(value: $Message$CommonProto$Structure$LanguageText[]): void {
        this._ruleNameArray = value;
    }

    public checkHasHasFogByDefault(): boolean {
        return this._hasFogByDefault != null;
    }
    public getHasFogByDefault(): boolean {
        return this._hasFogByDefault ?? false;
    }
    public setHasFogByDefault(value: boolean | null | undefined): void {
        if ((value == null) || (value == false)) {
            this._hasFogByDefault = null;
        } else {
            this._hasFogByDefault = value;
        }
    }

    public checkHasRuleAvailability(): boolean {
        return this._ruleAvailability != null;
    }
    public getRuleAvailability(): $Message$CommonProto$WarRule$RuleAvailability | null | undefined {
        return this._ruleAvailability;
    }
    public setRuleAvailability(value: $Message$CommonProto$WarRule$RuleAvailability | null | undefined): void {
        this._ruleAvailability = value;
    }
    public createIfNotExistsRuleAvailability(): $Message$CommonProto$WarRule$RuleAvailability {
        return this._ruleAvailability ??= new $Message$CommonProto$WarRule$RuleAvailability();
    }
}

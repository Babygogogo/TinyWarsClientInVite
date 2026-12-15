import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { RlwCampaignCfg as $Message$CommonProto$RogueLike$RlwCampaignCfg, type RlwCampaignCfgJson as $Json$CommonProto$RogueLike$RlwCampaignCfg } from "./RlwCampaignCfg.js";
import { RlwLevelStageData as $Message$CommonProto$RogueLike$RlwLevelStageData, type RlwLevelStageDataJson as $Json$CommonProto$RogueLike$RlwLevelStageData } from "./RlwLevelStageData.js";
import { LanguageText as $Message$CommonProto$Structure$LanguageText, type LanguageTextJson as $Json$CommonProto$Structure$LanguageText } from "../Structure/LanguageText.js";

export interface RlwCampaignInfoJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    isEnabled?: boolean | null | undefined;
    designerUserIdArray: number[];
    nextLevelId?: number | null | undefined;
    allLevelIdArray: number[];
    enabledLevelIdArray: number[];
    nameArray: $Json$CommonProto$Structure$LanguageText[];
    descArray: $Json$CommonProto$Structure$LanguageText[];
    extraLink?: string | null | undefined;
    rlwCampaignCfg?: $Json$CommonProto$RogueLike$RlwCampaignCfg | null | undefined;
    levelStageArray: $Json$CommonProto$RogueLike$RlwLevelStageData[];
}

export class RlwCampaignInfo extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _isEnabled?: boolean | null | undefined;
    private _designerUserIdArray: number[] = [];
    private _nextLevelId?: number | null | undefined;
    private _allLevelIdArray: number[] = [];
    private _enabledLevelIdArray: number[] = [];
    private _nameArray: $Message$CommonProto$Structure$LanguageText[] = [];
    private _descArray: $Message$CommonProto$Structure$LanguageText[] = [];
    private _extraLink?: string | null | undefined;
    private _rlwCampaignCfg?: $Message$CommonProto$RogueLike$RlwCampaignCfg | null | undefined;
    private _levelStageArray: $Message$CommonProto$RogueLike$RlwLevelStageData[] = [];

    public static fromJson(obj: RlwCampaignInfoJson): RlwCampaignInfo {
        return new RlwCampaignInfo().loadJson(obj);
    }
    public override loadJson(obj: RlwCampaignInfoJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setIsEnabled(obj.isEnabled);
        this.setDesignerUserIdArray(obj.designerUserIdArray?.concat() ?? []);
        this.setNextLevelId(obj.nextLevelId);
        this.setAllLevelIdArray(obj.allLevelIdArray?.concat() ?? []);
        this.setEnabledLevelIdArray(obj.enabledLevelIdArray?.concat() ?? []);
        this.setNameArray(obj.nameArray?.map(v => $Message$CommonProto$Structure$LanguageText.fromJson(v)) ?? []);
        this.setDescArray(obj.descArray?.map(v => $Message$CommonProto$Structure$LanguageText.fromJson(v)) ?? []);
        this.setExtraLink(obj.extraLink);
        this.setRlwCampaignCfg(obj.rlwCampaignCfg != null ? $Message$CommonProto$RogueLike$RlwCampaignCfg.fromJson(obj.rlwCampaignCfg) : null);
        this.setLevelStageArray(obj.levelStageArray?.map(v => $Message$CommonProto$RogueLike$RlwLevelStageData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: RlwCampaignInfoJson): RlwCampaignInfoJson {
        obj ??= ({} as RlwCampaignInfoJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getIsEnabled();
            (value != null) && (obj.isEnabled = value);
        }

        {
            obj.designerUserIdArray = this.getDesignerUserIdArray().concat();
        }

        {
            const value = this.getNextLevelId();
            (value != null) && (obj.nextLevelId = value);
        }

        {
            obj.allLevelIdArray = this.getAllLevelIdArray().concat();
        }

        {
            obj.enabledLevelIdArray = this.getEnabledLevelIdArray().concat();
        }

        {
            obj.nameArray = this.getNameArray().map(v => v.toJson());
        }

        {
            obj.descArray = this.getDescArray().map(v => v.toJson());
        }

        {
            const value = this.getExtraLink();
            (value != null) && (obj.extraLink = value);
        }

        {
            const value = this.getRlwCampaignCfg();
            (value != null) && (obj.rlwCampaignCfg = value.toJson());
        }

        {
            obj.levelStageArray = this.getLevelStageArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRlwCampaignId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getIsEnabled();
            if ((value != null) && (value != false)) {
                writer.uint32(16).bool(value);
            }
        }

        {
            const value = this.getDesignerUserIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(26).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNextLevelId();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getAllLevelIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(42).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getEnabledLevelIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(50).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNameArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(58).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getDescArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(66).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getExtraLink();
            if (value != null) {
                writer.uint32(74).string(value);
            }
        }

        {
            const value = this.getRlwCampaignCfg();
            if (value != null) {
                value.toWriter(writer.uint32(82).fork()).ldelim();
            }
        }

        {
            const value = this.getLevelStageArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(90).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RlwCampaignInfo {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RlwCampaignInfo();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 2:
                    msg.setIsEnabled(reader.bool());
                    break;

                case 3:
                    {
                        const arr = msg._designerUserIdArray;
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

                case 4:
                    msg.setNextLevelId(reader.int32());
                    break;

                case 5:
                    {
                        const arr = msg._allLevelIdArray;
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

                case 6:
                    {
                        const arr = msg._enabledLevelIdArray;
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

                case 7:
                    {
                        const arr = msg._nameArray;
                        arr.push($Message$CommonProto$Structure$LanguageText.decode(reader, reader.uint32()));
                    }
                    break;

                case 8:
                    {
                        const arr = msg._descArray;
                        arr.push($Message$CommonProto$Structure$LanguageText.decode(reader, reader.uint32()));
                    }
                    break;

                case 9:
                    msg.setExtraLink(reader.string());
                    break;

                case 10:
                    msg.setRlwCampaignCfg($Message$CommonProto$RogueLike$RlwCampaignCfg.decode(reader, reader.uint32()));
                    break;

                case 11:
                    {
                        const arr = msg._levelStageArray;
                        arr.push($Message$CommonProto$RogueLike$RlwLevelStageData.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RlwCampaignInfo {
        return RlwCampaignInfo.decode(this.encode());
    }

    public override getSchemaName(): "RlwCampaignInfo" {
        return "RlwCampaignInfo";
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

    public checkHasIsEnabled(): boolean {
        return this._isEnabled != null;
    }
    public getIsEnabled(): boolean {
        return this._isEnabled ?? false;
    }
    public setIsEnabled(value: boolean | null | undefined): void {
        if ((value == null) || (value == false)) {
            this._isEnabled = null;
        } else {
            this._isEnabled = value;
        }
    }

    public getDesignerUserIdArray(): number[] {
        return this._designerUserIdArray;
    }
    public setDesignerUserIdArray(value: number[]): void {
        this._designerUserIdArray = value;
    }

    public checkHasNextLevelId(): boolean {
        return this._nextLevelId != null;
    }
    public getNextLevelId(): number {
        return this._nextLevelId ?? 0;
    }
    public setNextLevelId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._nextLevelId = null;
        } else {
            this._nextLevelId = value;
        }
    }

    public getAllLevelIdArray(): number[] {
        return this._allLevelIdArray;
    }
    public setAllLevelIdArray(value: number[]): void {
        this._allLevelIdArray = value;
    }

    public getEnabledLevelIdArray(): number[] {
        return this._enabledLevelIdArray;
    }
    public setEnabledLevelIdArray(value: number[]): void {
        this._enabledLevelIdArray = value;
    }

    public getNameArray(): $Message$CommonProto$Structure$LanguageText[] {
        return this._nameArray;
    }
    public setNameArray(value: $Message$CommonProto$Structure$LanguageText[]): void {
        this._nameArray = value;
    }

    public getDescArray(): $Message$CommonProto$Structure$LanguageText[] {
        return this._descArray;
    }
    public setDescArray(value: $Message$CommonProto$Structure$LanguageText[]): void {
        this._descArray = value;
    }

    public checkHasExtraLink(): boolean {
        return this._extraLink != null;
    }
    public getExtraLink(): string | null | undefined {
        return this._extraLink;
    }
    public setExtraLink(value: string | null | undefined): void {
        this._extraLink = value;
    }

    public checkHasRlwCampaignCfg(): boolean {
        return this._rlwCampaignCfg != null;
    }
    public getRlwCampaignCfg(): $Message$CommonProto$RogueLike$RlwCampaignCfg | null | undefined {
        return this._rlwCampaignCfg;
    }
    public setRlwCampaignCfg(value: $Message$CommonProto$RogueLike$RlwCampaignCfg | null | undefined): void {
        this._rlwCampaignCfg = value;
    }
    public createIfNotExistsRlwCampaignCfg(): $Message$CommonProto$RogueLike$RlwCampaignCfg {
        return this._rlwCampaignCfg ??= new $Message$CommonProto$RogueLike$RlwCampaignCfg();
    }

    public getLevelStageArray(): $Message$CommonProto$RogueLike$RlwLevelStageData[] {
        return this._levelStageArray;
    }
    public setLevelStageArray(value: $Message$CommonProto$RogueLike$RlwLevelStageData[]): void {
        this._levelStageArray = value;
    }
}

import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { PlayerFilter as $Message$CommonProto$Structure$PlayerFilter, type PlayerFilterJson as $Json$CommonProto$Structure$PlayerFilter } from "../Structure/PlayerFilter.js";

export interface WeaAddPlayerTalentDrawSimpleJson extends $ProtoSchemaJsonBase {
    conPlayerFilter?: $Json$CommonProto$Structure$PlayerFilter | null | undefined;
    actChoiceCount?: number | null | undefined;
    actDrawCount?: number | null | undefined;
    actRarityWeightMultipliers: number[];
    actUnusedDrawScore?: number | null | undefined;
}

export class WeaAddPlayerTalentDrawSimple extends $ProtoSchemaBase {
    private _conPlayerFilter?: $Message$CommonProto$Structure$PlayerFilter | null | undefined;
    private _actChoiceCount?: number | null | undefined;
    private _actDrawCount?: number | null | undefined;
    private _actRarityWeightMultipliers: number[] = [];
    private _actUnusedDrawScore?: number | null | undefined;

    public static fromJson(obj: WeaAddPlayerTalentDrawSimpleJson): WeaAddPlayerTalentDrawSimple {
        return new WeaAddPlayerTalentDrawSimple().loadJson(obj);
    }
    public override loadJson(obj: WeaAddPlayerTalentDrawSimpleJson): this {
        this.setConPlayerFilter(obj.conPlayerFilter != null ? $Message$CommonProto$Structure$PlayerFilter.fromJson(obj.conPlayerFilter) : null);
        this.setActChoiceCount(obj.actChoiceCount);
        this.setActDrawCount(obj.actDrawCount);
        this.setActRarityWeightMultipliers(obj.actRarityWeightMultipliers?.concat() ?? []);
        this.setActUnusedDrawScore(obj.actUnusedDrawScore);
        return this;
    }
    public override toJson(obj?: WeaAddPlayerTalentDrawSimpleJson): WeaAddPlayerTalentDrawSimpleJson {
        obj ??= ({} as WeaAddPlayerTalentDrawSimpleJson);

        {
            const value = this.getConPlayerFilter();
            (value != null) && (obj.conPlayerFilter = value.toJson());
        }

        {
            const value = this.getActChoiceCount();
            (value != null) && (obj.actChoiceCount = value);
        }

        {
            const value = this.getActDrawCount();
            (value != null) && (obj.actDrawCount = value);
        }

        {
            obj.actRarityWeightMultipliers = this.getActRarityWeightMultipliers().concat();
        }

        {
            const value = this.getActUnusedDrawScore();
            (value != null) && (obj.actUnusedDrawScore = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConPlayerFilter();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getActChoiceCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(80).int32(value);
            }
        }

        {
            const value = this.getActDrawCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getActRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(98).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getActUnusedDrawScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(104).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WeaAddPlayerTalentDrawSimple {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WeaAddPlayerTalentDrawSimple();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConPlayerFilter($Message$CommonProto$Structure$PlayerFilter.decode(reader, reader.uint32()));
                    break;

                case 10:
                    msg.setActChoiceCount(reader.int32());
                    break;

                case 11:
                    msg.setActDrawCount(reader.int32());
                    break;

                case 12:
                    {
                        const arr = msg._actRarityWeightMultipliers;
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

                case 13:
                    msg.setActUnusedDrawScore(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WeaAddPlayerTalentDrawSimple {
        return WeaAddPlayerTalentDrawSimple.decode(this.encode());
    }

    public override getSchemaName(): "WeaAddPlayerTalentDrawSimple" {
        return "WeaAddPlayerTalentDrawSimple";
    }

    public checkHasConPlayerFilter(): boolean {
        return this._conPlayerFilter != null;
    }
    public getConPlayerFilter(): $Message$CommonProto$Structure$PlayerFilter | null | undefined {
        return this._conPlayerFilter;
    }
    public setConPlayerFilter(value: $Message$CommonProto$Structure$PlayerFilter | null | undefined): void {
        this._conPlayerFilter = value;
    }
    public createIfNotExistsConPlayerFilter(): $Message$CommonProto$Structure$PlayerFilter {
        return this._conPlayerFilter ??= new $Message$CommonProto$Structure$PlayerFilter();
    }

    public checkHasActChoiceCount(): boolean {
        return this._actChoiceCount != null;
    }
    public getActChoiceCount(): number {
        return this._actChoiceCount ?? 0;
    }
    public setActChoiceCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._actChoiceCount = null;
        } else {
            this._actChoiceCount = value;
        }
    }

    public checkHasActDrawCount(): boolean {
        return this._actDrawCount != null;
    }
    public getActDrawCount(): number {
        return this._actDrawCount ?? 0;
    }
    public setActDrawCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._actDrawCount = null;
        } else {
            this._actDrawCount = value;
        }
    }

    public getActRarityWeightMultipliers(): number[] {
        return this._actRarityWeightMultipliers;
    }
    public setActRarityWeightMultipliers(value: number[]): void {
        this._actRarityWeightMultipliers = value;
    }

    public checkHasActUnusedDrawScore(): boolean {
        return this._actUnusedDrawScore != null;
    }
    public getActUnusedDrawScore(): number {
        return this._actUnusedDrawScore ?? 0;
    }
    public setActUnusedDrawScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._actUnusedDrawScore = null;
        } else {
            this._actUnusedDrawScore = value;
        }
    }
}

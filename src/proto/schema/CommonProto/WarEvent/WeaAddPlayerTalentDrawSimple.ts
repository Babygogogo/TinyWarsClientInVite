import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { PlayerFilter as $Message$CommonProto$Structure$PlayerFilter, type PlayerFilterJson as $Json$CommonProto$Structure$PlayerFilter } from "../Structure/PlayerFilter.js";
import { TileFilter as $Message$CommonProto$Structure$TileFilter, type TileFilterJson as $Json$CommonProto$Structure$TileFilter } from "../Structure/TileFilter.js";
import { UnitFilter as $Message$CommonProto$Structure$UnitFilter, type UnitFilterJson as $Json$CommonProto$Structure$UnitFilter } from "../Structure/UnitFilter.js";
import { ValueAndComparator as $Message$CommonProto$Structure$ValueAndComparator, type ValueAndComparatorJson as $Json$CommonProto$Structure$ValueAndComparator } from "../Structure/ValueAndComparator.js";

export interface WeaAddPlayerTalentDrawSimpleJson extends $ProtoSchemaJsonBase {
    conPlayerFilter?: $Json$CommonProto$Structure$PlayerFilter | null | undefined;
    conUnitFilter?: $Json$CommonProto$Structure$UnitFilter | null | undefined;
    conUnitComparator?: $Json$CommonProto$Structure$ValueAndComparator | null | undefined;
    conTileFilter?: $Json$CommonProto$Structure$TileFilter | null | undefined;
    conTileComparator?: $Json$CommonProto$Structure$ValueAndComparator | null | undefined;
    actChoiceCount?: number | null | undefined;
    actDrawCount?: number | null | undefined;
    actRarityWeightMultipliers: number[];
    actUnusedDrawScore?: number | null | undefined;
}

export class WeaAddPlayerTalentDrawSimple extends $ProtoSchemaBase {
    private _conPlayerFilter?: $Message$CommonProto$Structure$PlayerFilter | null | undefined;
    private _conUnitFilter?: $Message$CommonProto$Structure$UnitFilter | null | undefined;
    private _conUnitComparator?: $Message$CommonProto$Structure$ValueAndComparator | null | undefined;
    private _conTileFilter?: $Message$CommonProto$Structure$TileFilter | null | undefined;
    private _conTileComparator?: $Message$CommonProto$Structure$ValueAndComparator | null | undefined;
    private _actChoiceCount?: number | null | undefined;
    private _actDrawCount?: number | null | undefined;
    private _actRarityWeightMultipliers: number[] = [];
    private _actUnusedDrawScore?: number | null | undefined;

    public static fromJson(obj: WeaAddPlayerTalentDrawSimpleJson): WeaAddPlayerTalentDrawSimple {
        return new WeaAddPlayerTalentDrawSimple().loadJson(obj);
    }
    public override loadJson(obj: WeaAddPlayerTalentDrawSimpleJson): this {
        this.setConPlayerFilter(obj.conPlayerFilter != null ? $Message$CommonProto$Structure$PlayerFilter.fromJson(obj.conPlayerFilter) : null);
        this.setConUnitFilter(obj.conUnitFilter != null ? $Message$CommonProto$Structure$UnitFilter.fromJson(obj.conUnitFilter) : null);
        this.setConUnitComparator(obj.conUnitComparator != null ? $Message$CommonProto$Structure$ValueAndComparator.fromJson(obj.conUnitComparator) : null);
        this.setConTileFilter(obj.conTileFilter != null ? $Message$CommonProto$Structure$TileFilter.fromJson(obj.conTileFilter) : null);
        this.setConTileComparator(obj.conTileComparator != null ? $Message$CommonProto$Structure$ValueAndComparator.fromJson(obj.conTileComparator) : null);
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
            const value = this.getConUnitFilter();
            (value != null) && (obj.conUnitFilter = value.toJson());
        }

        {
            const value = this.getConUnitComparator();
            (value != null) && (obj.conUnitComparator = value.toJson());
        }

        {
            const value = this.getConTileFilter();
            (value != null) && (obj.conTileFilter = value.toJson());
        }

        {
            const value = this.getConTileComparator();
            (value != null) && (obj.conTileComparator = value.toJson());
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
            const value = this.getConUnitFilter();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getConUnitComparator();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        {
            const value = this.getConTileFilter();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        {
            const value = this.getConTileComparator();
            if (value != null) {
                value.toWriter(writer.uint32(42).fork()).ldelim();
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

                case 2:
                    msg.setConUnitFilter($Message$CommonProto$Structure$UnitFilter.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setConUnitComparator($Message$CommonProto$Structure$ValueAndComparator.decode(reader, reader.uint32()));
                    break;

                case 4:
                    msg.setConTileFilter($Message$CommonProto$Structure$TileFilter.decode(reader, reader.uint32()));
                    break;

                case 5:
                    msg.setConTileComparator($Message$CommonProto$Structure$ValueAndComparator.decode(reader, reader.uint32()));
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

    public checkHasConUnitFilter(): boolean {
        return this._conUnitFilter != null;
    }
    public getConUnitFilter(): $Message$CommonProto$Structure$UnitFilter | null | undefined {
        return this._conUnitFilter;
    }
    public setConUnitFilter(value: $Message$CommonProto$Structure$UnitFilter | null | undefined): void {
        this._conUnitFilter = value;
    }
    public createIfNotExistsConUnitFilter(): $Message$CommonProto$Structure$UnitFilter {
        return this._conUnitFilter ??= new $Message$CommonProto$Structure$UnitFilter();
    }

    public checkHasConUnitComparator(): boolean {
        return this._conUnitComparator != null;
    }
    public getConUnitComparator(): $Message$CommonProto$Structure$ValueAndComparator | null | undefined {
        return this._conUnitComparator;
    }
    public setConUnitComparator(value: $Message$CommonProto$Structure$ValueAndComparator | null | undefined): void {
        this._conUnitComparator = value;
    }
    public createIfNotExistsConUnitComparator(): $Message$CommonProto$Structure$ValueAndComparator {
        return this._conUnitComparator ??= new $Message$CommonProto$Structure$ValueAndComparator();
    }

    public checkHasConTileFilter(): boolean {
        return this._conTileFilter != null;
    }
    public getConTileFilter(): $Message$CommonProto$Structure$TileFilter | null | undefined {
        return this._conTileFilter;
    }
    public setConTileFilter(value: $Message$CommonProto$Structure$TileFilter | null | undefined): void {
        this._conTileFilter = value;
    }
    public createIfNotExistsConTileFilter(): $Message$CommonProto$Structure$TileFilter {
        return this._conTileFilter ??= new $Message$CommonProto$Structure$TileFilter();
    }

    public checkHasConTileComparator(): boolean {
        return this._conTileComparator != null;
    }
    public getConTileComparator(): $Message$CommonProto$Structure$ValueAndComparator | null | undefined {
        return this._conTileComparator;
    }
    public setConTileComparator(value: $Message$CommonProto$Structure$ValueAndComparator | null | undefined): void {
        this._conTileComparator = value;
    }
    public createIfNotExistsConTileComparator(): $Message$CommonProto$Structure$ValueAndComparator {
        return this._conTileComparator ??= new $Message$CommonProto$Structure$ValueAndComparator();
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

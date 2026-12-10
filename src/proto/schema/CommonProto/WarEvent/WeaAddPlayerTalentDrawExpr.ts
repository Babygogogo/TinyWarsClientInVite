import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface WeaAddPlayerTalentDrawExprJson extends $ProtoSchemaJsonBase {
    conPlayerFilter?: string | null | undefined;
    actChoiceCount?: string | null | undefined;
    actDrawCount?: string | null | undefined;
    actRarityWeightMultipliers?: string | null | undefined;
    actUnusedDrawScore?: string | null | undefined;
}

export class WeaAddPlayerTalentDrawExpr extends $ProtoSchemaBase {
    private _conPlayerFilter?: string | null | undefined;
    private _actChoiceCount?: string | null | undefined;
    private _actDrawCount?: string | null | undefined;
    private _actRarityWeightMultipliers?: string | null | undefined;
    private _actUnusedDrawScore?: string | null | undefined;

    public static fromJson(obj: WeaAddPlayerTalentDrawExprJson): WeaAddPlayerTalentDrawExpr {
        return new WeaAddPlayerTalentDrawExpr().loadJson(obj);
    }
    public override loadJson(obj: WeaAddPlayerTalentDrawExprJson): this {
        this.setConPlayerFilter(obj.conPlayerFilter);
        this.setActChoiceCount(obj.actChoiceCount);
        this.setActDrawCount(obj.actDrawCount);
        this.setActRarityWeightMultipliers(obj.actRarityWeightMultipliers);
        this.setActUnusedDrawScore(obj.actUnusedDrawScore);
        return this;
    }
    public override toJson(obj?: WeaAddPlayerTalentDrawExprJson): WeaAddPlayerTalentDrawExprJson {
        obj ??= ({} as WeaAddPlayerTalentDrawExprJson);

        {
            const value = this.getConPlayerFilter();
            (value != null) && (obj.conPlayerFilter = value);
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
            const value = this.getActRarityWeightMultipliers();
            (value != null) && (obj.actRarityWeightMultipliers = value);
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
                writer.uint32(10).string(value);
            }
        }

        {
            const value = this.getActChoiceCount();
            if (value != null) {
                writer.uint32(82).string(value);
            }
        }

        {
            const value = this.getActDrawCount();
            if (value != null) {
                writer.uint32(90).string(value);
            }
        }

        {
            const value = this.getActRarityWeightMultipliers();
            if (value != null) {
                writer.uint32(98).string(value);
            }
        }

        {
            const value = this.getActUnusedDrawScore();
            if (value != null) {
                writer.uint32(106).string(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WeaAddPlayerTalentDrawExpr {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WeaAddPlayerTalentDrawExpr();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConPlayerFilter(reader.string());
                    break;

                case 10:
                    msg.setActChoiceCount(reader.string());
                    break;

                case 11:
                    msg.setActDrawCount(reader.string());
                    break;

                case 12:
                    msg.setActRarityWeightMultipliers(reader.string());
                    break;

                case 13:
                    msg.setActUnusedDrawScore(reader.string());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WeaAddPlayerTalentDrawExpr {
        return WeaAddPlayerTalentDrawExpr.decode(this.encode());
    }

    public override getSchemaName(): "WeaAddPlayerTalentDrawExpr" {
        return "WeaAddPlayerTalentDrawExpr";
    }

    public checkHasConPlayerFilter(): boolean {
        return this._conPlayerFilter != null;
    }
    public getConPlayerFilter(): string | null | undefined {
        return this._conPlayerFilter;
    }
    public setConPlayerFilter(value: string | null | undefined): void {
        this._conPlayerFilter = value;
    }

    public checkHasActChoiceCount(): boolean {
        return this._actChoiceCount != null;
    }
    public getActChoiceCount(): string | null | undefined {
        return this._actChoiceCount;
    }
    public setActChoiceCount(value: string | null | undefined): void {
        this._actChoiceCount = value;
    }

    public checkHasActDrawCount(): boolean {
        return this._actDrawCount != null;
    }
    public getActDrawCount(): string | null | undefined {
        return this._actDrawCount;
    }
    public setActDrawCount(value: string | null | undefined): void {
        this._actDrawCount = value;
    }

    public checkHasActRarityWeightMultipliers(): boolean {
        return this._actRarityWeightMultipliers != null;
    }
    public getActRarityWeightMultipliers(): string | null | undefined {
        return this._actRarityWeightMultipliers;
    }
    public setActRarityWeightMultipliers(value: string | null | undefined): void {
        this._actRarityWeightMultipliers = value;
    }

    public checkHasActUnusedDrawScore(): boolean {
        return this._actUnusedDrawScore != null;
    }
    public getActUnusedDrawScore(): string | null | undefined {
        return this._actUnusedDrawScore;
    }
    public setActUnusedDrawScore(value: string | null | undefined): void {
        this._actUnusedDrawScore = value;
    }
}

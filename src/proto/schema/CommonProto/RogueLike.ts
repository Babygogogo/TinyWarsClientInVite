import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../$runtime.js";

// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface RogueLikeJson extends $ProtoSchemaJsonBase {
}

export class RogueLike extends $ProtoSchemaBase {
    // No member data.

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public static fromJson(obj: RogueLikeJson): RogueLike {
        return new RogueLike().loadJson(obj);
    }
    public override loadJson(_obj: RogueLikeJson): this {
        return this;
    }
    public override toJson(obj?: RogueLikeJson): RogueLikeJson {
        obj ??= ({} as RogueLikeJson);
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RogueLike {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RogueLike();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RogueLike {
        return RogueLike.decode(this.encode());
    }

    public override getSchemaName(): "RogueLike" {
        return "RogueLike";
    }

    // No member data accessors.
}

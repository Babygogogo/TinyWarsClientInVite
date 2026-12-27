import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { MyTurnWarInfo as $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo, type MyTurnWarInfoJson as $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo } from "./MyTurnWarInfo.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    myTurnWarArray: $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo[];
    mcrActionableRoomIdArray: number[];
    ccrActionableRoomIdArray: number[];
    mfrActionableRoomIdArray: number[];
    mrrActionableRoomIdArray: number[];
    mmrActionableRoomIdArray: number[];
    atrActionableRoomIdArray: number[];
    watchRequestedWarIdArray: number[];
    registrationTourneyIdArray: number[];
    reviewingMapCount?: number | null | undefined;
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _myTurnWarArray: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo[] = [];
    private _mcrActionableRoomIdArray: number[] = [];
    private _ccrActionableRoomIdArray: number[] = [];
    private _mfrActionableRoomIdArray: number[] = [];
    private _mrrActionableRoomIdArray: number[] = [];
    private _mmrActionableRoomIdArray: number[] = [];
    private _atrActionableRoomIdArray: number[] = [];
    private _watchRequestedWarIdArray: number[] = [];
    private _registrationTourneyIdArray: number[] = [];
    private _reviewingMapCount?: number | null | undefined;

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setMyTurnWarArray(obj.myTurnWarArray?.map(v => $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo.fromJson(v)) ?? []);
        this.setMcrActionableRoomIdArray(obj.mcrActionableRoomIdArray?.concat() ?? []);
        this.setCcrActionableRoomIdArray(obj.ccrActionableRoomIdArray?.concat() ?? []);
        this.setMfrActionableRoomIdArray(obj.mfrActionableRoomIdArray?.concat() ?? []);
        this.setMrrActionableRoomIdArray(obj.mrrActionableRoomIdArray?.concat() ?? []);
        this.setMmrActionableRoomIdArray(obj.mmrActionableRoomIdArray?.concat() ?? []);
        this.setAtrActionableRoomIdArray(obj.atrActionableRoomIdArray?.concat() ?? []);
        this.setWatchRequestedWarIdArray(obj.watchRequestedWarIdArray?.concat() ?? []);
        this.setRegistrationTourneyIdArray(obj.registrationTourneyIdArray?.concat() ?? []);
        this.setReviewingMapCount(obj.reviewingMapCount);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            obj.myTurnWarArray = this.getMyTurnWarArray().map(v => v.toJson());
        }

        {
            obj.mcrActionableRoomIdArray = this.getMcrActionableRoomIdArray().concat();
        }

        {
            obj.ccrActionableRoomIdArray = this.getCcrActionableRoomIdArray().concat();
        }

        {
            obj.mfrActionableRoomIdArray = this.getMfrActionableRoomIdArray().concat();
        }

        {
            obj.mrrActionableRoomIdArray = this.getMrrActionableRoomIdArray().concat();
        }

        {
            obj.mmrActionableRoomIdArray = this.getMmrActionableRoomIdArray().concat();
        }

        {
            obj.atrActionableRoomIdArray = this.getAtrActionableRoomIdArray().concat();
        }

        {
            obj.watchRequestedWarIdArray = this.getWatchRequestedWarIdArray().concat();
        }

        {
            obj.registrationTourneyIdArray = this.getRegistrationTourneyIdArray().concat();
        }

        {
            const value = this.getReviewingMapCount();
            (value != null) && (obj.reviewingMapCount = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getErrorCode();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getMyTurnWarArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(18).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getMcrActionableRoomIdArray();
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
            const value = this.getCcrActionableRoomIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(34).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getMfrActionableRoomIdArray();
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
            const value = this.getMrrActionableRoomIdArray();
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
            const value = this.getMmrActionableRoomIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(58).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getAtrActionableRoomIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(66).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getWatchRequestedWarIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(74).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getRegistrationTourneyIdArray();
            const length = value.length;
            if (length) {
                writer.uint32(82).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getReviewingMapCount();
            if (value != null) {
                writer.uint32(88).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): S {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new S();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setErrorCode(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._myTurnWarArray;
                        arr.push($Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo.decode(reader, reader.uint32()));
                    }
                    break;

                case 3:
                    {
                        const arr = msg._mcrActionableRoomIdArray;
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
                    {
                        const arr = msg._ccrActionableRoomIdArray;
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

                case 5:
                    {
                        const arr = msg._mfrActionableRoomIdArray;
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
                        const arr = msg._mrrActionableRoomIdArray;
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
                        const arr = msg._mmrActionableRoomIdArray;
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

                case 8:
                    {
                        const arr = msg._atrActionableRoomIdArray;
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

                case 9:
                    {
                        const arr = msg._watchRequestedWarIdArray;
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

                case 10:
                    {
                        const arr = msg._registrationTourneyIdArray;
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

                case 11:
                    msg.setReviewingMapCount(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): S {
        return S.decode(this.encode());
    }

    public override getSchemaName(): "S" {
        return "S";
    }

    public checkHasErrorCode(): boolean {
        return this._errorCode != null;
    }
    public getErrorCode(): number | null | undefined {
        return this._errorCode;
    }
    public setErrorCode(value: number | null | undefined): void {
        this._errorCode = value;
    }

    public getMyTurnWarArray(): $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo[] {
        return this._myTurnWarArray;
    }
    public setMyTurnWarArray(value: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$MyTurnWarInfo[]): void {
        this._myTurnWarArray = value;
    }

    public getMcrActionableRoomIdArray(): number[] {
        return this._mcrActionableRoomIdArray;
    }
    public setMcrActionableRoomIdArray(value: number[]): void {
        this._mcrActionableRoomIdArray = value;
    }

    public getCcrActionableRoomIdArray(): number[] {
        return this._ccrActionableRoomIdArray;
    }
    public setCcrActionableRoomIdArray(value: number[]): void {
        this._ccrActionableRoomIdArray = value;
    }

    public getMfrActionableRoomIdArray(): number[] {
        return this._mfrActionableRoomIdArray;
    }
    public setMfrActionableRoomIdArray(value: number[]): void {
        this._mfrActionableRoomIdArray = value;
    }

    public getMrrActionableRoomIdArray(): number[] {
        return this._mrrActionableRoomIdArray;
    }
    public setMrrActionableRoomIdArray(value: number[]): void {
        this._mrrActionableRoomIdArray = value;
    }

    public getMmrActionableRoomIdArray(): number[] {
        return this._mmrActionableRoomIdArray;
    }
    public setMmrActionableRoomIdArray(value: number[]): void {
        this._mmrActionableRoomIdArray = value;
    }

    public getAtrActionableRoomIdArray(): number[] {
        return this._atrActionableRoomIdArray;
    }
    public setAtrActionableRoomIdArray(value: number[]): void {
        this._atrActionableRoomIdArray = value;
    }

    public getWatchRequestedWarIdArray(): number[] {
        return this._watchRequestedWarIdArray;
    }
    public setWatchRequestedWarIdArray(value: number[]): void {
        this._watchRequestedWarIdArray = value;
    }

    public getRegistrationTourneyIdArray(): number[] {
        return this._registrationTourneyIdArray;
    }
    public setRegistrationTourneyIdArray(value: number[]): void {
        this._registrationTourneyIdArray = value;
    }

    public checkHasReviewingMapCount(): boolean {
        return this._reviewingMapCount != null;
    }
    public getReviewingMapCount(): number | null | undefined {
        return this._reviewingMapCount;
    }
    public setReviewingMapCount(value: number | null | undefined): void {
        this._reviewingMapCount = value;
    }
}

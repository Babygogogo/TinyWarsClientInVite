import {
    Helpers_Gzip,
    Helpers_Misc,
    Networks_Manager,
    Notifications_Dispatcher,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_War,
    SingleRankedWars_War,
} from "../../internal.ts";
import type { C as SpmCreateScwRequest } from "../../proto/schema/CommonProto/NetMessage/MsgSpmCreateScw/C.ts";
import type { C as SpmCreateSrwRequest } from "../../proto/schema/CommonProto/NetMessage/MsgSpmCreateSrw/C.ts";
import type { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export function init(): void {
    // Pure RPC; no push listeners required.
}

export async function reqSpmGetAllWarSaveSlotTimestamps(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmGetAllWarSaveSlotTimestamps"]>> {
    const res = await Networks_Manager.request("MsgSpmGetAllWarSaveSlotTimestamps", () => {}, options);
    if (res.ok) {
        const syncRes = await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetAllWarSaveSlotTimestamps(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgSpmGetAllWarSaveSlotTimestamps", { msg : res.data });
    }
    return res;
}

export async function reqSpmGetWarSaveSlotFullDataArray(slotIndexArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmGetWarSaveSlotFullDataArray"]>> {
    return Networks_Manager.request("MsgSpmGetWarSaveSlotFullDataArray", c => {
        c.setSlotIndexArray([...slotIndexArray]);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
}

export async function reqSpmGetWarSaveSlotFullData(slotIndex: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmGetWarSaveSlotFullData"]>> {
    const res = await Networks_Manager.request("MsgSpmGetWarSaveSlotFullData", c => {
        c.setSlotIndex(slotIndex);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetWarSaveSlotFullData(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmGetWarSaveFullData", { msg : res.data });
    }
    return res;
}

export async function reqSpmCreateScw(param: SpmCreateScwRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmCreateScw"]>> {
    const res = await Networks_Manager.request("MsgSpmCreateScw", param, options);
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmCreateScw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmCreateScw", { msg : res.data });
    }
    return res;
}

export async function reqSpmCreateSfw({ slotIndex, slotExtraData, warData }: {
    slotIndex       : number;
    slotExtraData   : SpmWarSaveSlotExtraData;
    warData         : SerialWar;
}, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmCreateSfw"]>> {
    const res = await Networks_Manager.request("MsgSpmCreateSfw", c => {
        c.setSlotIndex(slotIndex);
        c.setSlotExtraData(slotExtraData);
        c.setWarData(warData);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmCreateSfw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmCreateSfw", { msg : res.data });
    }
    return res;
}

export async function reqSpmCreateSrw(data: SpmCreateSrwRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmCreateSrw"]>> {
    const res = await Networks_Manager.request("MsgSpmCreateSrw", data, options);
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmCreateSrw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmCreateSrw", { msg : res.data });
    }
    return res;
}

export async function reqSpmSaveScw(war: SinglePlayerWars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmSaveScw"]>> {
    const res = await Networks_Manager.request("MsgSpmSaveScw", c => {
        c.setSlotIndex(war.getSaveSlotIndex());
        c.setSlotExtraData(war.getSaveSlotExtraData());
        c.setCompressedWarData(Helpers_Gzip.compress(war.serialize().encode()));
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmSaveScw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmSaveScw", { msg : res.data });
    }
    return res;
}

export async function reqSpmSaveSfw(war: SinglePlayerWars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmSaveSfw"]>> {
    const res = await Networks_Manager.request("MsgSpmSaveSfw", c => {
        c.setSlotIndex(war.getSaveSlotIndex());
        c.setSlotExtraData(war.getSaveSlotExtraData());
        c.setCompressedWarData(Helpers_Gzip.compress(war.serialize().encode()));
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmSaveSfw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmSaveSfw", { msg : res.data });
    }
    return res;
}

export async function reqSpmSaveSrw(war: SinglePlayerWars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmSaveSrw"]>> {
    const innerWar = SinglePlayerWars_ProviderForDualWars.getInnerWarForOuterWar(war);
    const res = await Networks_Manager.request("MsgSpmSaveSrw", c => {
        c.setSlotIndex(war.getSaveSlotIndex());
        c.setSlotExtraData(war.getSaveSlotExtraData());
        c.setCompressedWarData(Helpers_Gzip.compress((innerWar ?? war).serialize().encode()));
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmSaveSrw(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmSaveSrw", { msg : res.data });
    }
    return res;
}

export async function reqSpmDeleteWarSaveSlot(slotIndex: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmDeleteWarSaveSlot"]>> {
    const res = await Networks_Manager.request("MsgSpmDeleteWarSaveSlot", c => {
        c.setSlotIndex(slotIndex);
    }, options);
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmDeleteWarSaveSlot(Helpers_Misc.getExisted(res.data.getSlotIndex()));
        Notifications_Dispatcher.dispatch("MsgSpmDeleteWarSaveSlot", { msg : res.data });
    }
    return res;
}

export async function reqSpmGetRankList(normalMapId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmGetRankList"]>> {
    const res = await Networks_Manager.request("MsgSpmGetRankList", c => {
        c.setNormalMapId(normalMapId);
    }, options);
    if (res.ok) {
        SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetRankList(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmGetRankList", { msg : res.data });
    }
    return res;
}

export async function reqSpmValidateSrw(war: SingleRankedWars_War.War, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmValidateSrw"]>> {
    const res = await Networks_Manager.request("MsgSpmValidateSrw", c => {
        c.setWarData(war.serializeForValidation());
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgSpmValidateSrw", { msg : res.data });
    }
    return res;
}

export async function reqSpmGetReplayData(rankId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgSpmGetReplayData"]>> {
    const res = await Networks_Manager.request("MsgSpmGetReplayData", c => {
        c.setRankId(rankId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetReplayData(res.data);
        Notifications_Dispatcher.dispatch("MsgSpmGetReplayData", { msg : res.data });
    }
    return res;
}

import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    MapEditor_Models_MeModel,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { GridMarkData } from "../../proto/schema/CommonProto/Structure/GridMarkData.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMeGetMapDataTimestamp, callback : _onPushMsgMeGetMapDataTimestamp },
    ], null);
}

export async function reqMeGetAllMapDataTimestamps(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeGetAllMapDataTimestamps"]>> {
    const res = await Networks_Manager.request("MsgMeGetAllMapDataTimestamps", () => {});
    if (res.ok) {
        const syncRes = await MapEditor_Models_MeModel.updateOnMsgMeGetAllMapDataTimestamps(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgMeGetAllMapDataTimestamps", { msg: res.data });
    }
    return res;
}

export async function reqMeGetMapDataArray(slotIndexArray: number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeGetMapDataArray"]>> {
    const res = await Networks_Manager.request("MsgMeGetMapDataArray", c => {
        c.setSlotIndexArray(slotIndexArray);
    }, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        await MapEditor_Models_MeModel.updateOnMsgMeGetMapDataArray(res.data);
        Notifications_Dispatcher.dispatch("MsgMeGetMapDataArray", { msg: res.data });
    }
    return res;
}

export async function reqMeGetMapDataTimestamp(slotIndex: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeGetMapDataTimestamp"]>> {
    const res = await Networks_Manager.request("MsgMeGetMapDataTimestamp", c => {
        c.setSlotIndex(slotIndex);
    });
    if (res.ok) {
        await _applyMsgMeGetMapDataTimestamp(res.data);
    }
    return res;
}
async function _applyMsgMeGetMapDataTimestamp(data: Networks_Manager.ResponseMapping["MsgMeGetMapDataTimestamp"]): Promise<void> {
    await MapEditor_Models_MeModel.updateOnMsgMeGetMapDataTimestamp(data);
    Notifications_Dispatcher.dispatch("MsgMeGetMapDataTimestamp", { msg: data });
}
async function _onPushMsgMeGetMapDataTimestamp(data: Networks_Manager.ResponseMapping["MsgMeGetMapDataTimestamp"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMeGetMapDataTimestamp(data);
    }
}

export async function reqMeGetMapData(slotIndex: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeGetMapData"]>> {
    const res = await Networks_Manager.request("MsgMeGetMapData", c => {
        c.setSlotIndex(slotIndex);
    }, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        await MapEditor_Models_MeModel.updateOnMsgMeGetMapData(res.data);
        Notifications_Dispatcher.dispatch("MsgMeGetMapData", { msg: res.data });
    }
    return res;
}

export async function reqMeSubmitNormalMap({ slotIndex, mapRawData, needReview, srcNormalMapIdForAddEvent, gridMarkData }: {
    slotIndex                   : number;
    mapRawData                  : MapRawData;
    needReview                  : boolean;
    srcNormalMapIdForAddEvent   : number | null;
    gridMarkData                : AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>;
}): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeSubmitNormalMap"]>> {
    const res = await Networks_Manager.request("MsgMeSubmitNormalMap", c => {
        c.setSlotIndex(slotIndex);
        c.setNeedReview(needReview);
        c.setMapRawData(mapRawData);
        c.setSrcNormalMapIdForAddEvent(srcNormalMapIdForAddEvent);
        c.setGridMarkData(gridMarkData);
    }, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMeSubmitNormalMap", { msg: res.data });
    }
    return res;
}

export async function reqMeDeleteSlot(slotIndex: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMeDeleteSlot"]>> {
    const res = await Networks_Manager.request("MsgMeDeleteSlot", c => {
        c.setSlotIndex(slotIndex);
    });
    if (res.ok) {
        await MapEditor_Models_MeModel.updateOnMsgMeDeleteSlot(res.data);
        Notifications_Dispatcher.dispatch("MsgMeDeleteSlot", { msg: res.data });
    }
    return res;
}

import {
    AuxiliaryTypes_CachedDataAccessor,
    RogueLike_Managements_Gateway,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { S as RmCreateCampaignResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateCampaign/S.ts";
import type { S as RmGetAllCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmGetAllCampaignIdArray/S.ts";
import type { S as RmGetDesigningCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmGetDesigningCampaignIdArray/S.ts";

const _allCampaignIdArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, number[]>({
    reqData : () => RogueLike_Managements_Gateway.reqRmGetAllCampaignIdArray(),
});
const _designingCampaignIdArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, number[]>({
    reqData : () => RogueLike_Managements_Gateway.reqRmGetDesigningCampaignIdArray(),
});

export function getAllCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    return _allCampaignIdArrayAccessor.getData(null);
}
function setAllCampaignIdArray(rlwCampaignIdArray: number[]): void {
    _allCampaignIdArrayAccessor.setData(null, rlwCampaignIdArray.concat());
}

export function getDesigningCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    return _designingCampaignIdArrayAccessor.getData(null);
}
function setDesigningCampaignIdArray(rlwCampaignIdArray: number[]): void {
    _designingCampaignIdArrayAccessor.setData(null, rlwCampaignIdArray.concat());
}

export async function updateOnMsgRmCreateCampaign(data: RmCreateCampaignResponse): Promise<void> {
    const rlwCampaignId      = data.getRlwCampaignId() ?? 0;
    const rlwCampaignIdArray = await getAllCampaignIdArray();
    if ((rlwCampaignIdArray) && (rlwCampaignIdArray.indexOf(rlwCampaignId) < 0)) {
        rlwCampaignIdArray.push(rlwCampaignId);
    }
}

export function updateOnMsgRmGetAllCampaignIdArray(data: RmGetAllCampaignIdArrayResponse): void {
    setAllCampaignIdArray(data.getRlwCampaignIdArray());
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function updateOnFailedMsgRmGetAllCampaignIdArray(data: RmGetAllCampaignIdArrayResponse): void {
    _allCampaignIdArrayAccessor.updateOnRequestFailed(null);
}

export function updateOnMsgRmGetDesigningCampaignIdArray(data: RmGetDesigningCampaignIdArrayResponse): void {
    setDesigningCampaignIdArray(data.getRlwCampaignIdArray());
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function updateOnFailedMsgRmGetDesigningCampaignIdArray(data: RmGetDesigningCampaignIdArrayResponse): void {
    _designingCampaignIdArrayAccessor.updateOnRequestFailed(null);
}

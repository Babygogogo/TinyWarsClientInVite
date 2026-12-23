import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    RogueLike_Managements_Gateway,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { S as RmCreateCampaignResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateCampaign/S.ts";
import type { S as RmGetAllCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmGetAllCampaignIdArray/S.ts";
import type { S as RmGetDesigningCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmGetDesigningCampaignIdArray/S.ts";

const _allCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        reqData : () => RogueLike_Managements_Gateway.reqRmGetAllCampaignIdArray(),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _designingCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        reqData : () => RogueLike_Managements_Gateway.reqRmGetDesigningCampaignIdArray(),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const AllCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _allCampaignIdArrayController.resource;
export const DesigningCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _designingCampaignIdArrayController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Managements_Provider.AllCampaignIdArrayResource",
    "public",
    _allCampaignIdArrayController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Managements_Provider.DesigningCampaignIdArrayResource",
    "user",
    _designingCampaignIdArrayController,
);

export async function getAllCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await AllCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}
function setAllCampaignIdArray(rlwCampaignIdArray: readonly number[]): void {
    _allCampaignIdArrayController.setData(null, rlwCampaignIdArray);
}

export async function getDesigningCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await DesigningCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}
function setDesigningCampaignIdArray(rlwCampaignIdArray: readonly number[]): void {
    _designingCampaignIdArrayController.setData(null, rlwCampaignIdArray);
}

export async function updateOnMsgRmCreateCampaign(data: RmCreateCampaignResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const prevArray     = await AllCampaignIdArrayResource.load(null);
    if ((prevArray != null) && (!prevArray.includes(rlwCampaignId))) {
        setAllCampaignIdArray([...prevArray, rlwCampaignId]);
    }
}

export function updateOnMsgRmGetAllCampaignIdArray(data: RmGetAllCampaignIdArrayResponse): void {
    setAllCampaignIdArray(data.getRlwCampaignIdArray());
}
export function updateOnFailedMsgRmGetAllCampaignIdArray(data: RmGetAllCampaignIdArrayResponse): void {
    _allCampaignIdArrayController.updateOnRequestFailed(null, data.getErrorCode() ?? undefined);
}

export function updateOnMsgRmGetDesigningCampaignIdArray(data: RmGetDesigningCampaignIdArrayResponse): void {
    setDesigningCampaignIdArray(data.getRlwCampaignIdArray());
}
export function updateOnFailedMsgRmGetDesigningCampaignIdArray(data: RmGetDesigningCampaignIdArrayResponse): void {
    _designingCampaignIdArrayController.updateOnRequestFailed(null, data.getErrorCode() ?? undefined);
}

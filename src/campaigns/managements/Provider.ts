import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Campaigns_Managements_Gateway,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { S as CmCreateCampaignResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmCreateCampaign/S.ts";
import type { S as CmGetAllCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmGetAllCampaignIdArray/S.ts";
import type { S as CmGetDesigningCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmGetDesigningCampaignIdArray/S.ts";

const _allCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        reqData : () => Campaigns_Managements_Gateway.reqCmGetAllCampaignIdArray(),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _designingCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        reqData : () => Campaigns_Managements_Gateway.reqCmGetDesigningCampaignIdArray(),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const AllCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _allCampaignIdArrayController.resource;
export const DesigningCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _designingCampaignIdArrayController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Managements_Provider.AllCampaignIdArrayResource",
    "public",
    _allCampaignIdArrayController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Managements_Provider.DesigningCampaignIdArrayResource",
    "user",
    _designingCampaignIdArrayController,
);

export async function getAllCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await AllCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}
function setAllCampaignIdArray(campaignIdArray: readonly number[]): void {
    _allCampaignIdArrayController.setData(null, campaignIdArray);
}

export async function getDesigningCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await DesigningCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}
function setDesigningCampaignIdArray(campaignIdArray: readonly number[]): void {
    _designingCampaignIdArrayController.setData(null, campaignIdArray);
}

export async function updateOnMsgCmCreateCampaign(data: CmCreateCampaignResponse): Promise<void> {
    const campaignId = data.getCampaignId() ?? 0;
    const prevArray  = await AllCampaignIdArrayResource.load(null);
    if ((prevArray != null) && (!prevArray.includes(campaignId))) {
        setAllCampaignIdArray([...prevArray, campaignId]);
    }
}

export function updateOnMsgCmGetAllCampaignIdArray(data: CmGetAllCampaignIdArrayResponse): void {
    setAllCampaignIdArray(data.getCampaignIdArray());
}
export function updateOnFailedMsgCmGetAllCampaignIdArray(data: CmGetAllCampaignIdArrayResponse): void {
    _allCampaignIdArrayController.updateOnRequestFailed(null, data.getErrorCode() ?? undefined);
}

export function updateOnMsgCmGetDesigningCampaignIdArray(data: CmGetDesigningCampaignIdArrayResponse): void {
    setDesigningCampaignIdArray(data.getCampaignIdArray());
}
export function updateOnFailedMsgCmGetDesigningCampaignIdArray(data: CmGetDesigningCampaignIdArrayResponse): void {
    _designingCampaignIdArrayController.updateOnRequestFailed(null, data.getErrorCode() ?? undefined);
}

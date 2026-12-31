import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Broadcasts_Gateway,
    Broadcasts_Store,
    Helpers_Collection,
    Networks_Manager,
    Timer_TimerModel,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";
import type { BroadcastMessage } from "../proto/schema/CommonProto/Broadcast/BroadcastMessage.ts";
import type { S as BroadcastGetMessageDataResponse } from "../proto/schema/CommonProto/NetMessage/MsgBroadcastGetMessageData/S.ts";

const _messageDataController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, BroadcastMessage>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, BroadcastMessage>({
        maxBatchSize : 64,
        fetchBatch   : async (messageIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Broadcasts_Gateway.reqBroadcastGetMessageDataArray(messageIdArray),
            data => {
                const map = new Map<number, BroadcastMessage>();
                for (const info of data.getInfoArray()) {
                    const messageId = info.getMessageId();
                    if (messageId != null) {
                        map.set(messageId, info);
                    }
                }
                return map;
            },
        ),
    }),
});

export const MessageDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, BroadcastMessage> = _messageDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Broadcasts_Provider.MessageDataResource",
    "public",
    _messageDataController,
);

export function setAllMessageIdArray(messageIdArray: number[]): void {
    Broadcasts_Store.setAllMessageIdArray(messageIdArray ?? []);
}
export function getAllMessageIdArray(): number[] {
    return [...Broadcasts_Store.getSnapshot().allMessageIdArray];
}

export function getMessageData(messageId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<BroadcastMessage>> {
    return MessageDataResource.load(messageId);
}
function setMessageData(messageId: number, messageData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<BroadcastMessage>): void {
    _messageDataController.setData(messageId, messageData);
}

export async function getOngoingMessageIdArray(): Promise<number[]> {
    const currTime      = Timer_TimerModel.getServerTimestamp();
    const promiseArray  : Promise<number | null>[] = [];
    for (const messageId of Broadcasts_Store.getSnapshot().allMessageIdArray) {
        promiseArray.push((async () => {
            const messageData = await getMessageData(messageId);
            if ((messageData)                                                           &&
                (messageData.getStartTime() <= currTime)   &&
                (messageData.getEndTime() >= currTime)
            ) {
                return messageId;
            } else {
                return null;
            }
        })());
    }
    return Helpers_Collection.getNonNullElements(await Promise.all(promiseArray));
}

export function updateOnMsgBroadcastGetMessageData(data: BroadcastGetMessageDataResponse): void {
    setMessageData(data.getMessageId() ?? 0, data.getMessageData() ?? null);
}

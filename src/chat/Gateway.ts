import {
    Chat_Provider,
    Chat_Store,
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    Timer_TimerModel,
    Users_Model,
    type Chat_Constants,
} from "../internal.ts";

type GetAllMessagesRpcResult = Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatGetAllMessages"]>;
type InFlightSyncEntry = {
    promise                : Promise<GetAllMessagesRpcResult>;
    isFull                 : boolean;
    readonly requestUserId : number | null;
};

export interface ReqGetAllMessagesOptions {
    readonly forceFull? : boolean;
}

let _syncGeneration = 0;
let _inFlightSync: InFlightSyncEntry | null = null;
let _pendingForceFull = false;
let _pendingForceFullPromise: Promise<GetAllMessagesRpcResult> | null = null;
let _removePushListeners: (() => void) | null = null;
let _removeNotifyListeners: (() => void) | null = null;

function _onSessionInterrupted(): void {
    ++_syncGeneration;
    _inFlightSync = null;
    _pendingForceFull = false;
    _pendingForceFullPromise = null;
}

export function init(): void {
    _removePushListeners?.();
    _removePushListeners = Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatAddMessage,         callback : _onPushMsgChatAddMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatDeleteMessage,      callback : _onPushMsgChatDeleteMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatUpdateReadProgress, callback : _onPushMsgChatUpdateReadProgress },
    ], null);

    _removeNotifyListeners?.();
    _removeNotifyListeners = Notifications_Dispatcher.addEventListeners([
        { type : "NetworkDisconnected", callback : _onSessionInterrupted },
        { type : "MsgUserLogout",       callback : _onSessionInterrupted },
    ], null);
}

export function resetForTest(): void {
    _onSessionInterrupted();
    _removePushListeners?.();
    _removePushListeners = null;
    _removeNotifyListeners?.();
    _removeNotifyListeners = null;
}

export async function reqChatAddMessage(
    content     : string,
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatAddMessage"]>> {
    const res = await Networks_Manager.request("MsgChatAddMessage", c => {
        c.setToCategory(toCategory);
        c.setToTarget(toTarget);
        c.setContent(content);
    }, options);
    if (res.ok) {
        _applyMsgChatAddMessage(res.data);
    }
    return res;
}
function _applyMsgChatAddMessage(data: Networks_Manager.ResponseMapping["MsgChatAddMessage"]): void {
    Chat_Provider.updateOnAddMessage(Helpers_Misc.getExisted(data.getMessage()), true);
    Notifications_Dispatcher.dispatch("MsgChatAddMessage", { msg : data });
}
function _onPushMsgChatAddMessage(data: Networks_Manager.ResponseMapping["MsgChatAddMessage"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatAddMessage(data);
    }
}

function _stripAbortSignal(
    rpcOptions?: Networks_Manager.RpcRequestOptions,
): Networks_Manager.RpcRequestOptions | undefined {
    if (rpcOptions == null) {
        return undefined;
    }
    if ((rpcOptions.timeoutMs === undefined) && (rpcOptions.silentErrorToast === undefined)) {
        return undefined;
    }
    return {
        timeoutMs        : rpcOptions.timeoutMs,
        silentErrorToast : rpcOptions.silentErrorToast,
    };
}

function _raceWithAbortSignal(
    promise : Promise<GetAllMessagesRpcResult>,
    signal? : AbortSignal,
): Promise<GetAllMessagesRpcResult> {
    if (signal == null) {
        return promise;
    }
    if (signal.aborted) {
        return Promise.resolve({
            ok     : false,
            reason : "aborted",
        });
    }
    return new Promise<GetAllMessagesRpcResult>((resolve, reject) => {
        let settled = false;
        const onAbort = (): void => {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            resolve({
                ok     : false,
                reason : "aborted",
            });
        };
        const cleanup = (): void => {
            if (typeof signal.removeEventListener === "function") {
                signal.removeEventListener("abort", onAbort);
            }
        };
        if (typeof signal.addEventListener === "function") {
            signal.addEventListener("abort", onAbort, { once : true });
        }
        promise.then(
            result => {
                if (settled) {
                    return;
                }
                settled = true;
                cleanup();
                resolve(result);
            },
            error => {
                if (settled) {
                    return;
                }
                settled = true;
                cleanup();
                reject(error);
            },
        );
    });
}

export async function reqGetAllMessages(
    options?    : ReqGetAllMessagesOptions,
    rpcOptions? : Networks_Manager.RpcRequestOptions,
): Promise<GetAllMessagesRpcResult> {
    if (rpcOptions?.signal?.aborted) {
        return {
            ok     : false,
            reason : "aborted",
        };
    }

    const forceFull = options?.forceFull === true;
    const selfUserId = Users_Model.getSelfUserId() ?? null;

    if (_inFlightSync != null) {
        if (_inFlightSync.requestUserId !== selfUserId) {
            _onSessionInterrupted();
        } else if (forceFull && (!_inFlightSync.isFull)) {
            _pendingForceFull = true;
            if (_pendingForceFullPromise == null) {
                const queuedGeneration = _syncGeneration;
                const queuedRpcOptions = _stripAbortSignal(rpcOptions);
                const basePromise = _inFlightSync.promise;
                _pendingForceFullPromise = basePromise.then(async (baseRes) => {
                    if ((queuedGeneration !== _syncGeneration) || (!_pendingForceFull)) {
                        return baseRes;
                    }
                    _pendingForceFull = false;
                    _pendingForceFullPromise = null;
                    return await reqGetAllMessages({ forceFull : true }, queuedRpcOptions);
                });
            }
            return _raceWithAbortSignal(_pendingForceFullPromise, rpcOptions?.signal);
        } else {
            return _raceWithAbortSignal(_inFlightSync.promise, rpcOptions?.signal);
        }
    }

    const snap = Chat_Store.getSnapshot();
    const canUseIncremental = (!forceFull) && snap.hasSyncedMessages && (snap.syncedUserId === selfUserId);
    if ((!canUseIncremental) && (snap.syncedUserId != null) && (snap.syncedUserId !== selfUserId)) {
        Chat_Store.clear();
    }

    const sinceMessageId = canUseIncremental ? snap.lastSyncedMessageId : 0;
    const isFull = forceFull || (sinceMessageId <= 0);
    const generation = _syncGeneration;
    const sharedRpcOptions = _stripAbortSignal(rpcOptions);

    const inFlightEntry: InFlightSyncEntry = {
        promise       : null as unknown as Promise<GetAllMessagesRpcResult>,
        isFull        : isFull,
        requestUserId : selfUserId,
    };
    const promise = _executeGetAllMessagesSync({
        sinceMessageId   : sinceMessageId,
        requestUserId    : selfUserId,
        generation       : generation,
        allowGapFallback : true,
        inFlightEntry    : inFlightEntry,
        rpcOptions       : sharedRpcOptions,
    }).finally(() => {
        if ((generation === _syncGeneration) && (_inFlightSync === inFlightEntry)) {
            _inFlightSync = null;
        }
    });
    inFlightEntry.promise = promise;
    _inFlightSync = inFlightEntry;
    return _raceWithAbortSignal(promise, rpcOptions?.signal);
}
async function _executeGetAllMessagesSync(params: {
    readonly sinceMessageId   : number;
    readonly requestUserId    : number | null;
    readonly generation       : number;
    readonly allowGapFallback : boolean;
    readonly inFlightEntry    : InFlightSyncEntry;
    readonly rpcOptions       : Networks_Manager.RpcRequestOptions | undefined;
}): Promise<GetAllMessagesRpcResult> {
    const { sinceMessageId, requestUserId, generation, allowGapFallback, inFlightEntry, rpcOptions } = params;
    const res = await Networks_Manager.request("MsgChatGetAllMessages", c => {
        c.setSinceMessageId(sinceMessageId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, rpcOptions));
    if ((generation !== _syncGeneration) || ((Users_Model.getSelfUserId() ?? null) !== requestUserId)) {
        return res;
    }
    if (!res.ok) {
        return res;
    }

    const msgList = res.data.getMessageList();
    const activeIds = res.data.getActiveMessageIdList?.() ?? [];
    const isIncremental = (res.data.getIsIncremental?.() === true) && (sinceMessageId > 0);

    if (!isIncremental) {
        let watermark = 0;
        for (let i = 0; i < activeIds.length; ++i) {
            if (activeIds[i] > watermark) {
                watermark = activeIds[i];
            }
        }
        for (let i = 0; i < msgList.length; ++i) {
            const messageId = msgList[i].getMessageId();
            if (messageId > watermark) {
                watermark = messageId;
            }
        }
        Chat_Provider.setAllMessages(msgList, { watermarkMessageId : watermark });
        Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : res.data });
        return res;
    }

    const missingIds = Chat_Provider.applyIncrementalMessages(msgList, activeIds, sinceMessageId);
    if ((missingIds.length > 0) && allowGapFallback) {
        inFlightEntry.isFull = true;
        _pendingForceFull = false;
        _pendingForceFullPromise = null;
        return await _executeGetAllMessagesSync({
            sinceMessageId   : 0,
            requestUserId    : requestUserId,
            generation       : generation,
            allowGapFallback : false,
            inFlightEntry    : inFlightEntry,
            rpcOptions       : rpcOptions,
        });
    }

    Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : res.data });
    return res;
}

export async function reqUpdateReadProgress(
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
    timestamp   = Timer_TimerModel.getServerTimestamp(),
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]>> {
    const res = await Networks_Manager.request("MsgChatUpdateReadProgress", c => {
        const progress = c.createIfNotExistsProgress();
        progress.setToCategory(toCategory);
        progress.setToTarget(toTarget);
        progress.setTimestamp(timestamp);
    }, options);
    if (res.ok) {
        _applyMsgChatUpdateReadProgress(res.data);
    }
    return res;
}
function _applyMsgChatUpdateReadProgress(data: Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]): void {
    Chat_Provider.setReadProgress(Helpers_Misc.getExisted(data.getProgress()));
    Notifications_Dispatcher.dispatch("MsgChatUpdateReadProgress", { msg : data });
}
function _onPushMsgChatUpdateReadProgress(data: Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatUpdateReadProgress(data);
    }
}

export async function reqGetAllReadProgressList(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatGetAllReadProgressList"]>> {
    const res = await Networks_Manager.request("MsgChatGetAllReadProgressList", () => {}, options);
    if (res.ok) {
        Chat_Provider.resetAllReadProgress(res.data.getList());
        Notifications_Dispatcher.dispatch("MsgChatGetAllReadProgressList", { msg : res.data });
    }
    return res;
}

export async function reqChatDeleteMessage(messageId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]>> {
    const res = await Networks_Manager.request("MsgChatDeleteMessage", c => {
        c.setMessageId(messageId);
    }, options);
    if (res.ok) {
        _applyMsgChatDeleteMessage(res.data);
    }
    return res;
}
function _applyMsgChatDeleteMessage(data: Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]): void {
    Chat_Provider.updateOnDeleteMessage(Helpers_Misc.getExisted(data.getMessageId()));
    Notifications_Dispatcher.dispatch("MsgChatDeleteMessage", { msg : data });
}
function _onPushMsgChatDeleteMessage(data: Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatDeleteMessage(data);
    }
}

import {
    type Notifications_Mapping,
    type Notifications_Types,
} from "../internal.ts";

type InternalCallback = (data: unknown, control: Notifications_Types.DispatchControl) => void;

type ListenerEntry = {
    callback   : InternalCallback;
    thisObject : unknown;
    priority   : number;
};

const _listenersMap = new Map<keyof Notifications_Mapping.Mapping, ListenerEntry[]>();

function _addListenerEntry(
    type: keyof Notifications_Mapping.Mapping,
    callback: InternalCallback,
    thisObject?: unknown,
    priority?: number,
): void {
    const resolvedPriority = +(priority ?? 0) | 0;
    const normalizedThis   = thisObject ?? undefined;
    let list               = _listenersMap.get(type);
    if (list == null) {
        list = [];
        _listenersMap.set(type, list);
    }

    let insertIndex = -1;
    for (let i = 0; i < list.length; ++i) {
        const entry = list[i];
        if ((entry.callback === callback) && ((entry.thisObject ?? undefined) === normalizedThis)) {
            return;
        }
        if ((insertIndex === -1) && (entry.priority < resolvedPriority)) {
            insertIndex = i;
        }
    }

    const newEntry: ListenerEntry = {
        callback   : callback,
        thisObject : thisObject,
        priority   : resolvedPriority,
    };
    if (insertIndex === -1) {
        list.push(newEntry);
    } else {
        list.splice(insertIndex, 0, newEntry);
    }
}

function _removeListenerEntry(
    type: keyof Notifications_Mapping.Mapping,
    callback: InternalCallback,
    thisObject?: unknown,
): void {
    const list = _listenersMap.get(type);
    if (list == null) {
        return;
    }

    const normalizedThis = thisObject ?? undefined;
    for (let i = 0; i < list.length; ++i) {
        const entry = list[i];
        if ((entry.callback === callback) && ((entry.thisObject ?? undefined) === normalizedThis)) {
            list.splice(i, 1);
            break;
        }
    }

    if (list.length === 0) {
        _listenersMap.delete(type);
    }
}

export function dispatch<T extends keyof Notifications_Mapping.Mapping>(
    t: T,
    ...[data]: undefined extends Notifications_Mapping.Mapping[T]
        ? [data?: Notifications_Mapping.Mapping[T]]
        : [data: Notifications_Mapping.Mapping[T]]
): void {
    const list = _listenersMap.get(t);
    if ((list == null) || (list.length === 0)) {
        return;
    }

    let isStopped = false;
    const control: Notifications_Types.DispatchControl = {
        stopImmediatePropagation : () => {
            isStopped = true;
        },
    };

    for (const entry of list.slice()) {
        entry.callback.call(entry.thisObject, data, control);
        if (isStopped) {
            break;
        }
    }
}

export function addEventListener<T extends keyof Notifications_Mapping.Mapping>(
    type: T,
    callback: Notifications_Types.ListenerCallback<NoInfer<T>>,
    thisObject?: unknown,
    priority?: number,
): () => void {
    const internalCallback = callback as InternalCallback;
    _addListenerEntry(type, internalCallback, thisObject, priority);
    return () => {
        _removeListenerEntry(type, internalCallback, thisObject);
    };
}

export function addEventListeners(
    listeners: Notifications_Types.Listener[],
    thisObject?: unknown,
    priority?: number,
): () => void {
    const entries: Array<{
        type       : keyof Notifications_Mapping.Mapping;
        callback   : InternalCallback;
        thisObject : unknown;
    }> = [];
    for (const l of listeners) {
        const internalCallback   = l.callback as InternalCallback;
        const resolvedThisObject = l.thisObject != null ? l.thisObject : thisObject;
        const resolvedPriority   = l.priority != null ? l.priority : priority;
        _addListenerEntry(l.type, internalCallback, resolvedThisObject, resolvedPriority);
        entries.push({
            type       : l.type,
            callback   : internalCallback,
            thisObject : resolvedThisObject,
        });
    }
    return () => {
        for (const entry of entries) {
            _removeListenerEntry(entry.type, entry.callback, entry.thisObject);
        }
    };
}

export function removeEventListener<T extends keyof Notifications_Mapping.Mapping>(
    type: T,
    callback: Notifications_Types.ListenerCallback<NoInfer<T>>,
    thisObject?: unknown,
): void {
    _removeListenerEntry(type, callback as InternalCallback, thisObject);
}

export function removeEventListeners(listeners: Notifications_Types.Listener[], thisObject?: unknown): void {
    for (const l of listeners) {
        _removeListenerEntry(
            l.type,
            l.callback as InternalCallback,
            l.thisObject != null ? l.thisObject : thisObject,
        );
    }
}

import {
    AuxiliaryTypes_ExternalStore,
    Graphics_Constants,
    Helpers_Compatibility,
    Helpers_FrameScheduler,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    Networks_Manager,
    Notifications_Dispatcher,
    Timer_TimerModel,
    Timer_TimerProxy,
    UiBridges_AppUiBridge,
} from "../internal.ts";
import type { S as CommonHeartbeatResponse } from "../proto/schema/CommonProto/NetMessage/MsgCommonHeartbeat/S.ts";

export type TimerSnapshot = Readonly<{
    serverTimestamp : number;
    isSynced        : boolean;
    revision        : number;
}>;

export type TimerListener = AuxiliaryTypes_ExternalStore.StoreListener<TimerSnapshot>;

const HEARTBEAT_INTERVAL_MS = 10 * 1000;
const _INITIAL_TIMER_SNAPSHOT: TimerSnapshot = Object.freeze({
    serverTimestamp : 0,
    isSynced        : false,
    revision        : 0,
});
const _timerStore = AuxiliaryTypes_ExternalStore.createExternalStore<TimerSnapshot>(_INITIAL_TIMER_SNAPSHOT);

let _isInitialized          = false;
let _isConnected            = false;
let _isGameHidden           = false;
let _isHeartbeatAnswered    = false;
let _heartbeatCounter       = 0;
let _heartbeatGeneration    = 0;
let _heartbeatIntervalId    : ReturnType<typeof setInterval> | null = null;
let _serverTimeIntervalId   : ReturnType<typeof setInterval> | null = null;
let _removeNotifyListeners  : (() => void) | null = null;
let _serverTimestamp        = 0;

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;
    _isGameHidden  = Helpers_Compatibility.getIsGameHidden();
    _isConnected   = Networks_Manager.isConnected();

    _removeNotifyListeners = Notifications_Dispatcher.addEventListeners([
        { type : "NetworkConnected",       callback : _onNotifyNetworkConnected },
        { type : "NetworkDisconnected",    callback : _onNotifyNetworkDisconnected },
        { type : "GameHidden",             callback : _onNotifyGameHidden },
        { type : "GameShown",              callback : _onNotifyGameShown },
    ], Timer_TimerModel);

    _serverTimeIntervalId = globalThis.setInterval(() => {
        if (_serverTimestamp) {
            (++_serverTimestamp);
            _syncTimerSnapshot();
            Notifications_Dispatcher.dispatch("TimeTick");
        }
    }, 1000);
}

export function resetForTest(): void {
    _clearHeartbeatInterval();
    if (_serverTimeIntervalId != null) {
        globalThis.clearInterval(_serverTimeIntervalId);
        _serverTimeIntervalId = null;
    }
    _removeNotifyListeners?.();
    _removeNotifyListeners = null;

    if (_mainTickHandle != null) {
        _mainTickHandle.cancel();
        _mainTickHandle = null;
    }
    _tickCallbackArray.length = 0;

    _isInitialized       = false;
    _isConnected         = false;
    _isGameHidden        = false;
    _isHeartbeatAnswered = false;
    _heartbeatCounter    = 0;
    _heartbeatGeneration = 0;
    _serverTimestamp     = 0;
    _frameBeginTime      = 0;
    _timerStore.reset(true);
}

export function getSnapshot(): TimerSnapshot {
    return _timerStore.getSnapshot();
}

export function subscribe(listener: TimerListener): () => void {
    return _timerStore.subscribe(listener);
}

function _syncTimerSnapshot(): void {
    const serverTimestamp = _serverTimestamp;
    const isSynced        = serverTimestamp > 0;
    _timerStore.update(prev => {
        if ((prev.serverTimestamp === serverTimestamp) && (prev.isSynced === isSynced)) {
            return prev;
        }
        return Object.freeze({
            serverTimestamp : serverTimestamp,
            isSynced        : isSynced,
            revision        : prev.revision + 1,
        });
    });
}

export function getServerTimestamp(): number {
    return _serverTimestamp;
}
export function checkAndUpdateServerTimestamp(timestamp: number): void {
    if ((!Number.isFinite(timestamp)) || (timestamp <= 0)) {
        return;
    }
    if ((!_serverTimestamp) || (Math.abs(timestamp - _serverTimestamp) > 3)) {
        _serverTimestamp = timestamp;
        _syncTimerSnapshot();
    }
}

let _frameBeginTime = 0;
export async function checkAndCallLater(maxDuration = 13): Promise<void> {  // DONE
    if (Date.now() - _frameBeginTime > maxDuration) {
        await new Promise<void>((resolve) => {
            Helpers_FrameScheduler.scheduleNextFrame(() => {
                _frameBeginTime = Date.now();
                resolve();
            }, 0);
        });
    }
}
export function wait(timeMs: number = Graphics_Constants.Tween.DefaultDuration): Promise<void> {
    return new Promise<void>(resolve => {
        globalThis.setTimeout(resolve, timeMs);
    });
}

type TickCallbackEntry = {
    callback  : (timestamp: number) => void;
    priority  : number;
    isRemoved : boolean;
};

const _tickCallbackArray    : TickCallbackEntry[] = [];
let _mainTickHandle         : Helpers_FrameScheduler.FrameLoopHandle | null = null;
export function addTickCallback(callback: (timestamp: number) => void, priority = 0): void {
    {
        const index = _tickCallbackArray.findIndex(v => v.callback === callback);
        if (index >= 0) {
            _tickCallbackArray[index].isRemoved = true;
            _tickCallbackArray.splice(index, 1);
        }
    }

    _tickCallbackArray.push({
        callback  : callback,
        priority  : priority,
        isRemoved : false,
    });
    _tickCallbackArray.sort((v1, v2) => v2.priority - v1.priority);

    if (_mainTickHandle == null) {
        _mainTickHandle = Helpers_FrameScheduler.startFrameLoop(mainTick, { phase : "preRender" });
    }
}
export function removeTickCallback(callback: (timestamp: number) => void): void {
    const index = _tickCallbackArray.findIndex(v => v.callback === callback);
    if (index >= 0) {
        _tickCallbackArray[index].isRemoved = true;
        _tickCallbackArray.splice(index, 1);
    }
    if ((_tickCallbackArray.length === 0) && (_mainTickHandle != null)) {
        _mainTickHandle.cancel();
        _mainTickHandle = null;
    }
}
function mainTick(timestamp: number): void {
    const snapshot = _tickCallbackArray.slice();
    for (const data of snapshot) {
        if (data.isRemoved) {
            continue;
        }
        try {
            data.callback(timestamp);
        } catch (error) {
            console.error("[TimerModel] Error in tick callback:", error);
        }
    }
}

function _clearHeartbeatInterval(): void {
    if (_heartbeatIntervalId != null) {
        globalThis.clearInterval(_heartbeatIntervalId);
        _heartbeatIntervalId = null;
    }
}

function _onNotifyNetworkConnected(): void {
    _isConnected = true;
    _clearHeartbeatInterval();
    ++_heartbeatGeneration;
    _isHeartbeatAnswered = true;
    _heartbeatCounter    = 0;

    if (!_isGameHidden) {
        _heartbeatIntervalId = globalThis.setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);
        heartbeat();
    }
}

function _onNotifyNetworkDisconnected(): void {
    _isConnected = false;
    ++_heartbeatGeneration;
    _clearHeartbeatInterval();
}

function _onNotifyGameHidden(): void {
    if (_isGameHidden) {
        return;
    }
    _isGameHidden = true;
    ++_heartbeatGeneration;
    _isHeartbeatAnswered = true;
    _clearHeartbeatInterval();
}

function _onNotifyGameShown(): void {
    if (!_isGameHidden) {
        return;
    }
    _isGameHidden = false;
    if (_isConnected && Networks_Manager.isConnected()) {
        _clearHeartbeatInterval();
        ++_heartbeatGeneration;
        _isHeartbeatAnswered = true;
        _heartbeatIntervalId = globalThis.setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);
        heartbeat();
    }
}

export function updateOnMsgCommonHeartbeat(data: CommonHeartbeatResponse, generation?: number): void {
    if ((generation != null) && (generation !== _heartbeatGeneration)) {
        return;
    }

    if (data.getCounter() === _heartbeatCounter) {
        _isHeartbeatAnswered = true;
        ++_heartbeatCounter;

        checkAndUpdateServerTimestamp(Helpers_Misc.getExisted(data.getTimestamp()));
    }
}

function heartbeat(): void {
    if (!_isHeartbeatAnswered) {
        _clearHeartbeatInterval();
        if (!Networks_Manager.checkCanAutoReconnect()) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0013));
        } else {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0008));
            Networks_Manager.init();
        }
        return;
    }

    _isHeartbeatAnswered = false;
    const generation = _heartbeatGeneration;
    const counter    = _heartbeatCounter;
    void Timer_TimerProxy.reqCommonHeartbeat(counter).then(res => {
        if ((!res.ok) || (generation !== _heartbeatGeneration)) {
            return;
        }
        updateOnMsgCommonHeartbeat(res.data, generation);
        Notifications_Dispatcher.dispatch("MsgCommonHeartbeat", { msg : res.data });
    });
}

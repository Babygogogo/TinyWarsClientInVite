export type FramePhase = "update" | "preRender" | "render";

export interface FrameLoopOptions {
    phase?    : FramePhase;
    priority? : number;
}

export interface FrameLoopHandle {
    cancel : () => void;
}

export interface FrameSchedulerClockAdapter {
    now           : () => number;
    scheduleFrame : (callback: (timestamp: number) => void, fallbackDelayMs: number) => () => void;
}

type LoopEntry = {
    id          : number;
    callback    : (timestamp: number) => void;
    phase       : FramePhase;
    priority    : number;
    isCancelled : boolean;
};

const PHASE_ORDER: readonly FramePhase[] = ["update", "preRender", "render"];

const _defaultClockAdapter: FrameSchedulerClockAdapter = {
    now : () => {
        return (typeof globalThis.performance !== "undefined") && (typeof globalThis.performance.now === "function")
            ? globalThis.performance.now()
            : Date.now();
    },
    scheduleFrame : (callback: (timestamp: number) => void, fallbackDelayMs: number): () => void => {
        if (typeof globalThis.requestAnimationFrame === "function") {
            const id = globalThis.requestAnimationFrame(timestamp => callback(timestamp));
            return () => {
                globalThis.cancelAnimationFrame?.(id);
            };
        }

        const id = globalThis.setTimeout(() => callback(0), fallbackDelayMs);
        return () => {
            globalThis.clearTimeout(id);
        };
    },
};

const _phaseEntries: Record<FramePhase, LoopEntry[]> = {
    update    : [],
    preRender : [],
    render    : [],
};

let _clockAdapter       : FrameSchedulerClockAdapter = _defaultClockAdapter;
let _hasLastTimestamp   = false;
let _lastTimestamp      = 0;
let _totalEntryCount    = 0;
let _nextEntryId        = 0;
let _activePumpTeardown : (() => void) | null = null;
let _pumpGeneration     = 0;

function _sampleMonotonicNow(): number {
    const rawNow = _clockAdapter.now();
    if (!Number.isFinite(rawNow)) {
        return _hasLastTimestamp ? _lastTimestamp : 0;
    }
    if (!_hasLastTimestamp) {
        _hasLastTimestamp = true;
        _lastTimestamp    = rawNow;
    } else if (rawNow > _lastTimestamp) {
        _lastTimestamp = rawNow;
    }
    return _lastTimestamp;
}

export function getNow(): number {
    return _sampleMonotonicNow();
}

export function scheduleNextFrame(callback: (timestamp: number) => void, fallbackDelayMs = 16): () => void {
    let isCancelled = false;
    const cancel = _clockAdapter.scheduleFrame(() => {
        if (isCancelled) {
            return;
        }
        isCancelled = true;
        callback(_sampleMonotonicNow());
    }, fallbackDelayMs);

    return () => {
        if (isCancelled) {
            return;
        }
        isCancelled = true;
        cancel();
    };
}

export function startFrameLoop(callback: (timestamp: number) => void, options?: FrameLoopOptions): FrameLoopHandle {
    const phase    = options?.phase ?? "update";
    const priority = (options?.priority != null) && Number.isFinite(options.priority) ? options.priority : 0;
    const entry: LoopEntry = {
        id          : ++_nextEntryId,
        callback    : callback,
        phase       : phase,
        priority    : priority,
        isCancelled : false,
    };

    const entries = _phaseEntries[phase];
    entries.push(entry);
    entries.sort((a, b) => (b.priority - a.priority) || (a.id - b.id));
    ++_totalEntryCount;

    const cancel = (): void => {
        if (entry.isCancelled) {
            return;
        }
        entry.isCancelled = true;
        const phaseList = _phaseEntries[entry.phase];
        const index = phaseList.indexOf(entry);
        if (index >= 0) {
            phaseList.splice(index, 1);
        }
        --_totalEntryCount;
        if (_totalEntryCount === 0) {
            _stopPump();
        }
    };

    if (_activePumpTeardown == null) {
        try {
            _startPump();
        } catch (error) {
            cancel();
            throw error;
        }
    }

    return {
        cancel : cancel,
    };
}

export function setClockAdapterForTest(adapter: FrameSchedulerClockAdapter | null): void {
    _stopPump();
    _clockAdapter     = adapter ?? _defaultClockAdapter;
    _hasLastTimestamp = false;
    _lastTimestamp    = 0;
    if (_totalEntryCount > 0) {
        _startPump();
    }
}

export function resetForTest(): void {
    for (const phase of PHASE_ORDER) {
        const entries = _phaseEntries[phase];
        for (const entry of entries) {
            entry.isCancelled = true;
        }
        entries.length = 0;
    }
    _totalEntryCount  = 0;
    _stopPump();
    _clockAdapter     = _defaultClockAdapter;
    _hasLastTimestamp = false;
    _lastTimestamp    = 0;
    _nextEntryId      = 0;
}

function _startPump(): void {
    if ((_activePumpTeardown != null) || (_totalEntryCount === 0)) {
        return;
    }

    const generation = ++_pumpGeneration;
    let cancelNext: (() => void) | null = null;

    _activePumpTeardown = () => {
        cancelNext?.();
        cancelNext = null;
    };

    const scheduleNext = (): void => {
        let didInvoke = false;
        const onFrame = (): void => {
            if (generation !== _pumpGeneration) {
                return;
            }
            didInvoke  = true;
            cancelNext = null;
            _runFrame();
            if ((generation === _pumpGeneration) && (_totalEntryCount > 0)) {
                scheduleNext();
            }
        };

        let cancelHandle: () => void;
        try {
            cancelHandle = _clockAdapter.scheduleFrame(onFrame, 16);
        } catch (error) {
            if (generation === _pumpGeneration) {
                _activePumpTeardown = null;
                ++_pumpGeneration;
            }
            throw error;
        }

        if ((generation !== _pumpGeneration) || (_totalEntryCount === 0)) {
            cancelHandle();
            if (generation === _pumpGeneration) {
                _activePumpTeardown = null;
                ++_pumpGeneration;
                cancelNext = null;
            }
            return;
        }
        if (!didInvoke) {
            cancelNext = cancelHandle;
        }
    };

    scheduleNext();
}

function _stopPump(): void {
    ++_pumpGeneration;
    const teardown = _activePumpTeardown;
    _activePumpTeardown = null;
    teardown?.();
}

function _runFrame(): void {
    const snapshot: LoopEntry[] = [
        ..._phaseEntries.update,
        ..._phaseEntries.preRender,
        ..._phaseEntries.render,
    ];
    const timestamp = _sampleMonotonicNow();
    for (const entry of snapshot) {
        if (entry.isCancelled) {
            continue;
        }
        try {
            entry.callback(timestamp);
        } catch (error) {
            console.error(`[FrameScheduler] Error in "${entry.phase}" frame callback:`, error);
        }
    }
}

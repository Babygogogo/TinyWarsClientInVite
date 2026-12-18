export type FrameLoopHandle = {
    cancel: () => void;
};

export type ExternalFrameDriver = (onFrame: (timestamp: number) => void) => () => void;

type LoopEntry = {
    callback    : (timestamp: number) => void;
    isCancelled : boolean;
};

const _loopEntries              = new Set<LoopEntry>();
let _externalFrameDriver        : ExternalFrameDriver | null = null;
let _activePumpTeardown         : (() => void) | null = null;
let _pumpGeneration             = 0;

function getNow(): number {
    return (typeof globalThis.performance !== "undefined") && (typeof globalThis.performance.now === "function")
        ? globalThis.performance.now()
        : Date.now();
}

export function scheduleNextFrame(callback: (timestamp: number) => void, fallbackDelayMs = 16): () => void {
    if (typeof globalThis.requestAnimationFrame === "function") {
        const id = globalThis.requestAnimationFrame(timestamp => callback(timestamp));
        return () => {
            globalThis.cancelAnimationFrame?.(id);
        };
    }

    const id = globalThis.setTimeout(() => callback(getNow()), fallbackDelayMs);
    return () => {
        globalThis.clearTimeout(id);
    };
}

export function setExternalFrameDriver(driver: ExternalFrameDriver | null): void {
    if (_externalFrameDriver === driver) {
        return;
    }

    _stopPump();
    _externalFrameDriver = driver;
    if (_loopEntries.size > 0) {
        _startPump();
    }
}

export function startFrameLoop(callback: (timestamp: number) => void): FrameLoopHandle {
    const entry: LoopEntry = {
        callback    : callback,
        isCancelled : false,
    };
    _loopEntries.add(entry);
    if (_activePumpTeardown == null) {
        _startPump();
    }

    return {
        cancel : () => {
            if (entry.isCancelled) {
                return;
            }
            entry.isCancelled = true;
            _loopEntries.delete(entry);
            if (_loopEntries.size === 0) {
                _stopPump();
            }
        },
    };
}

function _startPump(): void {
    if ((_activePumpTeardown != null) || (_loopEntries.size === 0)) {
        return;
    }

    const generation = ++_pumpGeneration;
    if (_externalFrameDriver != null) {
        const teardown = _externalFrameDriver(timestamp => {
            if (generation !== _pumpGeneration) {
                return;
            }
            _runFrame(timestamp);
        });
        if ((generation !== _pumpGeneration) || (_loopEntries.size === 0)) {
            teardown();
        } else {
            _activePumpTeardown = teardown;
        }
        return;
    }

    let cancelNext: (() => void) | null = null;
    const onNativeFrame = (timestamp: number): void => {
        if (generation !== _pumpGeneration) {
            return;
        }
        cancelNext = null;
        _runFrame(timestamp);
        if ((generation === _pumpGeneration) && (_loopEntries.size > 0) && (_externalFrameDriver == null)) {
            cancelNext = scheduleNextFrame(onNativeFrame, 16);
        }
    };
    cancelNext = scheduleNextFrame(onNativeFrame, 16);
    _activePumpTeardown = () => {
        cancelNext?.();
        cancelNext = null;
    };
}

function _stopPump(): void {
    ++_pumpGeneration;
    const teardown = _activePumpTeardown;
    _activePumpTeardown = null;
    teardown?.();
}

function _runFrame(timestamp: number): void {
    for (const entry of [..._loopEntries]) {
        if (!entry.isCancelled) {
            entry.callback(timestamp);
        }
    }
}

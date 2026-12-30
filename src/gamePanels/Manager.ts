import {
    type AppSessions_NavigationTypes,
    Utils_ClientErrorCode,
    Helpers_Misc,
    Stages_StageManager,
    ResManager,
    Ui_Utils_UiSkinHelpers,
    UiBridges_PanelOverrideRegistry,
    Logger,
    Graphics_Constants,
    UiBridges_CanvasSurfaceBridge,
    type Ui_Interfaces_IUiPanel,
    type GamePanels_Types,
} from "../internalLegacy.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- PanelConfig<T> is invariant in OpenData; heterogeneous registries store mixed panel configs.
type AnyPanelConfig = GamePanels_Types.PanelConfig<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- IUiPanel<T> is invariant in OpenData; heterogeneous registries store mixed legacy panels.
type AnyUiPanel = Ui_Interfaces_IUiPanel.IUiPanel<any>;

type RunningPanelEntry =
    | {
        readonly kind     : "legacy";
        readonly panel    : AnyUiPanel;
        readonly openSeq  : number;
        readonly orderSeq : number;
    }
    | {
        readonly kind    : "override";
        readonly panelId : string;
        readonly handler : UiBridges_PanelOverrideRegistry.PanelOverrideHandler<unknown>;
        readonly token   : number;
    };

type ActiveLegacyPanelCountListener = (count: number) => void;

const _COMMON_BLOCK_PANEL_ID = "CommonBlockPanel";
const _IS_CACHE_ENABLED = true;
const _runningEntryDict = new Map<AnyPanelConfig, RunningPanelEntry>();
const _configByPanelId  = new Map<string, AnyPanelConfig>();
const _cachedPanelDict  = new Map<AnyPanelConfig, AnyUiPanel>();
const _queueDict        = new Map<AnyPanelConfig, (() => Promise<void>)[]>();
const _yieldExemptPanelIdSet = new Set<string>();
const _modalExemptPanelIdSet = new Set<string>();
const _activeLegacyPanelCountListeners = new Set<ActiveLegacyPanelCountListener>();
let _nextOverrideToken  = 0;
let _nextLegacyOpenSeq  = 0;
let _pendingLegacyOpenCount = 0;
let _pendingLegacyElevationCount = 0;
let _lastNotifiedActiveLegacyPanelCount = 0;

function _shouldElevateForPendingPanel(config: AnyPanelConfig): boolean {
    if (config.layer === Graphics_Constants.DisplayLayerId.Bottom) {
        return false;
    }
    const panelId = config.panelId;
    if ((panelId != null) && (panelId.length > 0) && _yieldExemptPanelIdSet.has(panelId)) {
        return false;
    }
    return true;
}

function _syncPendingLegacyOverlay(): void {
    UiBridges_CanvasSurfaceBridge.setPendingLegacyOverlay?.(_pendingLegacyElevationCount > 0);
}

export function getActiveLegacyPanelCount(): number {
    let runningLegacyCount = 0;
    for (const entry of _runningEntryDict.values()) {
        if (entry.kind === "legacy") {
            ++runningLegacyCount;
        }
    }
    return runningLegacyCount + _pendingLegacyOpenCount;
}

export function subscribeActiveLegacyPanelCount(
    listener: ActiveLegacyPanelCountListener,
): () => void {
    _activeLegacyPanelCountListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _activeLegacyPanelCountListeners.delete(listener);
    };
}

function _notifyActiveLegacyPanelCountIfChanged(): void {
    const nextCount = getActiveLegacyPanelCount();
    if (nextCount === _lastNotifiedActiveLegacyPanelCount) {
        return;
    }

    _lastNotifiedActiveLegacyPanelCount = nextCount;
    for (const listener of Array.from(_activeLegacyPanelCountListeners)) {
        if (_activeLegacyPanelCountListeners.has(listener)) {
            listener(nextCount);
        }
    }
}

export function setYieldExemptPanelIds(panelIds: readonly string[]): void {
    _yieldExemptPanelIdSet.clear();
    for (const panelId of panelIds) {
        if (panelId) {
            _yieldExemptPanelIdSet.add(panelId);
        }
    }
    _syncLegacyPanelReport();
}

export function setModalExemptPanelIds(panelIds: readonly string[]): void {
    _modalExemptPanelIdSet.clear();
    for (const panelId of panelIds) {
        if (panelId) {
            _modalExemptPanelIdSet.add(panelId);
        }
    }
    _syncLegacyPanelReport();
}

export function clearLegacyForegroundPanelReport(): void {
    UiBridges_CanvasSurfaceBridge.setActiveLegacyPanelState({
        foregroundPanelIds      : [],
        modalPanelIds           : [],
        topErrorOrderSeq        : 0,
        blockOrderSeq           : 0,
        modalMaxOrderSeq        : 0,
        hasPendingLegacyOverlay : _pendingLegacyElevationCount > 0,
    });
}
export const clearLegacyPanelReports = clearLegacyForegroundPanelReport;

function _syncLegacyPanelReport(): void {
    const foregroundPanelIds: string[] = [];
    const modalPanelIds: string[] = [];
    let topErrorOrderSeq = 0;
    let blockOrderSeq = 0;
    let modalMaxOrderSeq = 0;
    for (const [config, entry] of _runningEntryDict) {
        if (entry.kind !== "legacy") {
            continue;
        }
        if (config.layer === Graphics_Constants.DisplayLayerId.Bottom) {
            continue;
        }
        const panelId = config.panelId;
        if ((!panelId) || (_yieldExemptPanelIdSet.has(panelId))) {
            continue;
        }
        foregroundPanelIds.push(panelId);
        if ((config.layer === Graphics_Constants.DisplayLayerId.Scene) || (_modalExemptPanelIdSet.has(panelId))) {
            continue;
        }
        if (config.layer === Graphics_Constants.DisplayLayerId.Top) {
            topErrorOrderSeq = Math.max(topErrorOrderSeq, entry.orderSeq);
            modalPanelIds.push(panelId);
        } else if (panelId === _COMMON_BLOCK_PANEL_ID) {
            blockOrderSeq = Math.max(blockOrderSeq, entry.orderSeq);
        } else {
            modalMaxOrderSeq = Math.max(modalMaxOrderSeq, entry.orderSeq);
            modalPanelIds.push(panelId);
        }
    }
    UiBridges_CanvasSurfaceBridge.setActiveLegacyPanelState({
        foregroundPanelIds      : foregroundPanelIds,
        modalPanelIds           : modalPanelIds,
        topErrorOrderSeq        : topErrorOrderSeq,
        blockOrderSeq           : blockOrderSeq,
        modalMaxOrderSeq        : modalMaxOrderSeq,
        hasPendingLegacyOverlay : _pendingLegacyElevationCount > 0,
    });
}

/**
 * 打开面板不是瞬时的，因为可能需要加载远程资源。
 *
 * 同一个面板所有open与close会依照调用时间顺序被插入到同一个队列中，并依序执行。每个面板都有专属的唯一队列。
 *
 * 轮到此次open时，执行逻辑如下：
 *
 * 如果指定面板正处于打开状态（无论打开动画是否播放完毕），那么会使用该面板实例直接显示新数据。
 *
 * 如果指定面板已被创建并缓存过，则会使用该缓存实例来显示（会重新进行必要的事件注册、显示打开动画）。
 *
 * 如果不是以上情况，则会从头创建面板。
 */
export async function openPanel<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T> | null> {
    return addToQueue(config, () => doOpen(config, openData));
}
async function doOpen<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T> | null> {
    const panelId       = config.panelId;
    let overrideHandler = panelId ? UiBridges_PanelOverrideRegistry.getOverride(panelId) : null;
    const running       = _runningEntryDict.get(config);

    if (running != null) {
        if ((running.kind === "legacy") && (overrideHandler == null)) {
            return openViaRunningPanel(config, openData);
        }
        if ((running.kind === "override") && (overrideHandler === running.handler)) {
            const token = running.token;
            await overrideHandler.open(openData, {
                panelId      : running.panelId,
                layer        : config.layer,
                notifyClosed : () => _onOverrideSelfClosed(config, token),
            });
            return null;
        }

        await doClose(config);
        overrideHandler = panelId ? UiBridges_PanelOverrideRegistry.getOverride(panelId) : null;
    }

    if ((overrideHandler != null) && (panelId != null)) {
        if ((!_runningEntryDict.has(config)) && (config.isExclusive)) {
            closeAllPanelsInLayerExcept(config.layer, [config]).catch(err => {
                Logger.error(`GamePanels_Manager failed to close exclusive panels in layer ${config.layer}:`, err);
            });
        }

        const token = ++_nextOverrideToken;
        _runningEntryDict.set(config, {
            kind    : "override",
            panelId : panelId,
            handler : overrideHandler,
            token   : token,
        });
        _syncLegacyPanelReport();

        try {
            await overrideHandler.open(openData, {
                panelId      : panelId,
                layer        : config.layer,
                notifyClosed : () => _onOverrideSelfClosed(config, token),
            });
        } catch (err) {
            const current = _runningEntryDict.get(config);
            if ((current?.kind === "override") && (current.token === token)) {
                _runningEntryDict.delete(config);
                _syncLegacyPanelReport();
            }
            throw err;
        }

        Logger.warn(`Panel opened via override: ${panelId}`);
        return null;
    }

    return getCachedPanel(config)
        ? openViaCachedPanel(config, openData)
        : openViaCreatePanel(config, openData);
}
async function openViaRunningPanel<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T>> {
    const panel = Helpers_Misc.getExisted(getRunningPanel(config), Utils_ClientErrorCode.ClientErrorCode.PanelManager_OpenViaRunningPanel_00);
    panel.setOpenData(openData);
    await panel.applyOpenData();

    const running = _runningEntryDict.get(config);
    if ((running != null) && (running.kind === "legacy") && (running.panel === panel)) {
        _runningEntryDict.set(config, {
            kind     : "legacy",
            panel    : running.panel,
            openSeq  : running.openSeq,
            orderSeq : UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq(),
        });
        _syncLegacyPanelReport();
    }

    Logger.warn(`Panel opened via running: ${config.skinName}`);
    return panel;
}
async function openViaCachedPanel<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T>> {
    const panel     = Helpers_Misc.getExisted(getCachedPanel(config), Utils_ClientErrorCode.ClientErrorCode.PanelManager_OpenViaCachedPanel_00);
    const layerType = config.layer;
    if (config.isExclusive) {
        closeAllPanelsInLayerExcept(layerType, [config]).catch(err => {
            Logger.error(`GamePanels_Manager failed to close exclusive panels in layer ${layerType}:`, err);
        });
    }

    ++_pendingLegacyOpenCount;
    const didCountElevation = _shouldElevateForPendingPanel(config);
    if (didCountElevation) {
        ++_pendingLegacyElevationCount;
        _syncPendingLegacyOverlay();
    }
    _notifyActiveLegacyPanelCountIfChanged();
    let hasReleasedPending = false;
    const releasePending = (): void => {
        if (!hasReleasedPending) {
            hasReleasedPending = true;
            --_pendingLegacyOpenCount;
            if (didCountElevation) {
                --_pendingLegacyElevationCount;
            }
        }
    };

    try {
        Stages_StageManager.getLayer(layerType).addUiChild(panel);

        panel.setOpenData(openData);
        await Promise.all([
            panel.open(),
            panel.applyOpenData(),
        ]);

        addRunningPanel(config, panel, releasePending);
    } finally {
        if (!hasReleasedPending) {
            releasePending();
            _notifyActiveLegacyPanelCountIfChanged();
            if (didCountElevation) {
                _syncPendingLegacyOverlay();
            }
        }
    }

    Logger.warn(`Panel opened via cache: ${config.skinName}`);
    return panel;
}
async function openViaCreatePanel<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T>> {
    const panel     = await createPanel(config);
    const layerType = config.layer;
    if (config.isExclusive) {
        closeAllPanelsInLayerExcept(layerType, [config]).catch(err => {
            Logger.error(`GamePanels_Manager failed to close exclusive panels in layer ${layerType}:`, err);
        });
    }

    ++_pendingLegacyOpenCount;
    const didCountElevation = _shouldElevateForPendingPanel(config);
    if (didCountElevation) {
        ++_pendingLegacyElevationCount;
        _syncPendingLegacyOverlay();
    }
    _notifyActiveLegacyPanelCountIfChanged();
    let hasReleasedPending = false;
    const releasePending = (): void => {
        if (!hasReleasedPending) {
            hasReleasedPending = true;
            --_pendingLegacyOpenCount;
            if (didCountElevation) {
                --_pendingLegacyElevationCount;
            }
        }
    };

    try {
        Stages_StageManager.getLayer(layerType).addUiChild(panel);

        // if (!panel.getIsChildrenCreated()) {
        //     await new Promise<void>(resolve => panel.once(TwnsUiPanel.EVENT_PANEL_CHILDREN_CREATED, resolve, null));
        // }

        panel.setOpenData(openData);
        await Promise.all([
            panel.open(),
            panel.applyOpenData(),
        ]);

        addRunningPanel(config, panel, releasePending);
        if ((_IS_CACHE_ENABLED) && (config.needCache)) {
            addCachedPanel(config, panel);
        }
    } finally {
        if (!hasReleasedPending) {
            releasePending();
            _notifyActiveLegacyPanelCountIfChanged();
            if (didCountElevation) {
                _syncPendingLegacyOverlay();
            }
        }
    }

    Logger.warn(`Panel opened via creating: ${config.skinName}`);
    return panel;
}

/**
 * 关闭面板不是瞬时的，因为可能存在关闭动画。
 *
 * 同一个面板所有open与close会依照调用时间顺序被插入到同一个队列中，并依序执行。每个面板都有专属的唯一队列。
 *
 * 轮到此次close时，如果指定面板未被打开，那么此次关闭将直接被忽略，否则就正常进行关闭。
 */
export async function closePanel<T>(config: GamePanels_Types.PanelConfig<T>): Promise<void> {
    return addToQueue(config, () => doClose(config));
}
async function doClose<T>(config: GamePanels_Types.PanelConfig<T>): Promise<void> {
    const entry = _runningEntryDict.get(config);
    if (entry == null) {
        // Logger.warn(`Panel close ignored because it's not opened: ${config.skinName}`);
        return;
    }

    if (entry.kind === "legacy") {
        await entry.panel.close();
        Stages_StageManager.getLayer(config.layer).removeUiChild(entry.panel);
        if (_runningEntryDict.get(config) === entry) {
            _runningEntryDict.delete(config);
            _syncLegacyPanelReport();
            _notifyActiveLegacyPanelCountIfChanged();
        }
        Logger.warn(`Panel closed: ${config.skinName}`);
    } else {
        _runningEntryDict.delete(config);
        _syncLegacyPanelReport();
        await entry.handler.close();
        Logger.warn(`Panel closed via override: ${entry.panelId}`);
    }
}
function closePanelIfChannelMismatched<T>(config: GamePanels_Types.PanelConfig<T>): Promise<void> {
    return addToQueue(config, () => doCloseIfChannelMismatched(config));
}
async function doCloseIfChannelMismatched<T>(config: GamePanels_Types.PanelConfig<T>): Promise<void> {
    const entry = _runningEntryDict.get(config);
    if (entry == null) {
        return;
    }

    const currentOverride = config.panelId ? UiBridges_PanelOverrideRegistry.getOverride(config.panelId) : null;
    if ((entry.kind === "legacy") && (currentOverride == null)) {
        return;
    }
    if ((entry.kind === "override") && (entry.handler === currentOverride)) {
        return;
    }

    await doClose(config);
}
function _onOverrideSelfClosed<T>(config: GamePanels_Types.PanelConfig<T>, token: number): void {
    const entry = _runningEntryDict.get(config);
    if ((entry?.kind === "override") && (entry.token === token)) {
        _runningEntryDict.delete(config);
        _syncLegacyPanelReport();
    }
}
export async function closeAllPanelsExcept(exceptions: AnyPanelConfig[] = []): Promise<void> {
    const candidates = new Set<AnyPanelConfig>();
    for (const [config, queue] of _queueDict) {
        if ((queue.length) || (checkIsPanelOpen(config))) {
            candidates.add(config);
        }
    }
    for (const config of _runningEntryDict.keys()) {
        candidates.add(config);
    }

    const promiseArray: Promise<void>[] = [];
    for (const config of candidates) {
        if (exceptions.indexOf(config) < 0) {
            promiseArray.push(closePanel(config));
        }
    }

    await Promise.all(promiseArray);
}
async function closeAllPanelsInLayerExcept(layer: Graphics_Constants.DisplayLayerId, exceptions: AnyPanelConfig[] = []): Promise<void> {
    const candidates = new Set<AnyPanelConfig>();
    for (const [config, queue] of _queueDict) {
        if (((queue.length) || (checkIsPanelOpen(config))) && (config.layer === layer)) {
            candidates.add(config);
        }
    }
    for (const config of _runningEntryDict.keys()) {
        if (config.layer === layer) {
            candidates.add(config);
        }
    }

    const promiseArray: Promise<void>[] = [];
    for (const config of candidates) {
        if (exceptions.indexOf(config) < 0) {
            promiseArray.push(closePanel(config));
        }
    }

    await Promise.all(promiseArray);
}

async function createPanel<T>(config: GamePanels_Types.PanelConfig<T>): Promise<Ui_Interfaces_IUiPanel.IUiPanel<T>> {
    const panel = new config.cls();
    Ui_Utils_UiSkinHelpers.loadSkin(panel, Helpers_Misc.getExisted(ResManager.getSkin(config.skinName)));
    panel.setPanelConfig(config);

    // if (!panel.getSkinInfo()?.getIsLoaded()) {
    //     await new Promise<void>(resolve => panel.once(UiTypes.RawEventName.SkinLoaded, resolve, null));
    // }

    return panel;
}

export function checkIsPanelOpen<T>(config: GamePanels_Types.PanelConfig<T>): boolean {
    return _runningEntryDict.has(config);
}
/** @deprecated Use `checkIsPanelOpen` instead. Returns null for overridden panels. */
export function getRunningPanel<T>(config: GamePanels_Types.PanelConfig<T>): Ui_Interfaces_IUiPanel.IUiPanel<T> | null {
    const entry = _runningEntryDict.get(config);
    return entry?.kind === "legacy" ? entry.panel : null;
}
export function triggerTopLegacyModalBack(): AppSessions_NavigationTypes.LegacyModalBackResult {
    let topLayer = Number.POSITIVE_INFINITY;
    let topOpenSeq = -1;
    let topPanel: Ui_Interfaces_IUiPanel.IUiPanel<unknown> | null = null;

    // DisplayLayerId values are numerically inverted (Top=0 .. Scene=8 .. Bottom=9),
    // so a smaller layer number means visually higher / on top.
    for (const [config, entry] of _runningEntryDict) {
        if (entry.kind !== "legacy") {
            continue;
        }
        if ((config.layer === Graphics_Constants.DisplayLayerId.Bottom) || (config.layer === Graphics_Constants.DisplayLayerId.Scene)) {
            continue;
        }
        const panelId = config.panelId;
        if ((!panelId) || (panelId === _COMMON_BLOCK_PANEL_ID) || (_yieldExemptPanelIdSet.has(panelId)) || (_modalExemptPanelIdSet.has(panelId))) {
            continue;
        }
        if ((config.layer < topLayer) || ((config.layer === topLayer) && (entry.openSeq > topOpenSeq))) {
            topLayer = config.layer;
            topOpenSeq = entry.openSeq;
            topPanel = entry.panel;
        }
    }

    if (topPanel == null) {
        return "none";
    }
    return topPanel.triggerBackAsEscape();
}

function addRunningPanel<T>(
    config: GamePanels_Types.PanelConfig<T>,
    panel: Ui_Interfaces_IUiPanel.IUiPanel<T>,
    onTransferred?: () => void,
): void {
    const orderSeq = UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq();
    _runningEntryDict.set(config, {
        kind     : "legacy",
        panel    : panel,
        openSeq  : ++_nextLegacyOpenSeq,
        orderSeq : orderSeq,
    });
    onTransferred?.();
    _syncLegacyPanelReport();
    _notifyActiveLegacyPanelCountIfChanged();
}

function getCachedPanel<T>(config: GamePanels_Types.PanelConfig<T>): Ui_Interfaces_IUiPanel.IUiPanel<T> | null {
    return _cachedPanelDict.get(config) ?? null;
}
function addCachedPanel<T>(config: GamePanels_Types.PanelConfig<T>, panel: Ui_Interfaces_IUiPanel.IUiPanel<T>): void {
    _cachedPanelDict.set(config, panel);
}

function addToQueue<T>(config: AnyPanelConfig, rawFunc: () => Promise<T>): Promise<T> {
    if (config.panelId) {
        _configByPanelId.set(config.panelId, config);
    }

    return new Promise<T>((resolve, reject) => {
        const func = async (): Promise<void> => {
            const funcList = _queueDict.get(config);
            if (!funcList) {
                reject(Helpers_Misc.newError(`PanelManager.addToQueue() exception queueing 1!!`, Utils_ClientErrorCode.ClientErrorCode.PanelManager_AddToQueue_00));
                return;
            }
            if (funcList[0] !== func) {
                reject(Helpers_Misc.newError(`PanelManager.addToQueue() exception queueing 2!!`, Utils_ClientErrorCode.ClientErrorCode.PanelManager_AddToQueue_01));
                return;
            }

            let hasError = false;
            let caughtError: unknown;
            let result!: T;
            try {
                result = await rawFunc();
            } catch (err) {
                hasError    = true;
                caughtError = err;
            }

            if (funcList.shift() !== func) {
                reject(Helpers_Misc.newError(`PanelManager.addToQueue() exception queueing 3!!`, Utils_ClientErrorCode.ClientErrorCode.PanelManager_AddToQueue_02));
                return;
            }

            if (hasError) {
                reject(caughtError);
            } else {
                resolve(result);
            }

            if (funcList.length) {
                void funcList[0]();
            }
        };

        const currQueue = _queueDict.get(config);
        if (currQueue) {
            currQueue.push(func);
            if (currQueue.length === 1) {
                void func();
            }
        } else {
            _queueDict.set(config, [func]);
            void func();
        }
    });
}

UiBridges_PanelOverrideRegistry.subscribeChange(event => {
    if (event.type === "reset") {
        for (const [config, entry] of Array.from(_runningEntryDict.entries())) {
            if (entry.kind === "override") {
                closePanelIfChannelMismatched(config).catch(err => {
                    Logger.error(`GamePanels_Manager failed to close overridden panel on reset (${entry.panelId}):`, err);
                });
            }
        }
        return;
    }

    const config = _configByPanelId.get(event.panelId);
    if (config == null) {
        return;
    }

    const queue = _queueDict.get(config);
    if ((checkIsPanelOpen(config)) || ((queue != null) && (queue.length > 0))) {
        closePanelIfChannelMismatched(config).catch(err => {
            Logger.error(`GamePanels_Manager failed to close panel on override change (${event.panelId}):`, err);
        });
    }
});

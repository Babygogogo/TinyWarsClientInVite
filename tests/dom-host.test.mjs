import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const internalPath = new URL("../src/internal.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function createNoDisplayContainer() {
    const rawStyle = {
        visibility    : "",
        pointerEvents : "",
    };
    const style = new Proxy(rawStyle, {
        set(target, prop, value) {
            if (prop === "display") {
                throw new Error(`DomHost must never mutate style.display (attempted: ${String(value)})`);
            }
            target[prop] = value;
            return true;
        },
        get(target, prop) {
            if (prop === "display") {
                return undefined;
            }
            return target[prop];
        },
    });
    return { style, rawStyle };
}

function createFakeStore(initialSnapshot) {
    let snapshot = initialSnapshot;
    const listeners = new Set();
    return {
        getSnapshot : () => snapshot,
        subscribe(listener) {
            listeners.add(listener);
            let unsubscribed = false;
            return () => {
                if (unsubscribed) {
                    return;
                }
                unsubscribed = true;
                listeners.delete(listener);
            };
        },
        emit(nextSnapshot) {
            snapshot = nextSnapshot;
            for (const listener of Array.from(listeners)) {
                if (listeners.has(listener)) {
                    listener(nextSnapshot);
                }
            }
        },
        getListenerCount : () => listeners.size,
    };
}

function createFakePanelManagerHarness() {
    const layers = new Map();
    function getLayer(layerId) {
        if (!layers.has(layerId)) {
            const children = new Set();
            layers.set(layerId, {
                children,
                addUiChild(child) {
                    children.add(child);
                },
                removeUiChild(child) {
                    children.delete(child);
                },
            });
        }
        return layers.get(layerId);
    }

    function createPanelClass() {
        return class FakePanel {
            setPanelConfig(config) { this.panelConfig = config; }
            setOpenData(data) { this.openData = data; }
            async open() {}
            async applyOpenData() {}
            async close() {}
        };
    }

    const DisplayLayerId = {
        Top       : 0,
        FloatText : 1,
        Notify1   : 2,
        Notify0   : 3,
        Hud3      : 4,
        Hud2      : 5,
        Hud1      : 6,
        Hud0      : 7,
        Scene     : 8,
        Bottom    : 9,
    };

    const internal = {
        Utils_ClientErrorCode : {
            ClientErrorCode : {
                PanelManager_OpenViaRunningPanel_00 : 1,
                PanelManager_OpenViaCachedPanel_00  : 2,
                PanelManager_AddToQueue_00          : 3,
                PanelManager_AddToQueue_01          : 4,
                PanelManager_AddToQueue_02          : 5,
            },
        },
        Helpers_Misc : {
            getExisted(value, code) {
                if (value == null) {
                    throw new Error(`Expected value (code ${code})`);
                }
                return value;
            },
            newError(message, code) {
                const err = new Error(message);
                err.code = code;
                return err;
            },
        },
        Stages_StageManager : { getLayer },
        ResManager          : { getSkin : skinName => ({ skinName }) },
        Ui_Utils_UiSkinHelpers : { loadSkin() {} },
        Logger              : { warn() {}, error() {} },
        Graphics_Constants  : { DisplayLayerId },
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts"],
        ["GamePanels_Manager", "gamePanels/Manager.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(new URL(`../src/${filename}`, import.meta.url), "utf8"),
            { compilerOptions : { target : ts.ScriptTarget.ES2023, module : ts.ModuleKind.CommonJS } },
        ).outputText;
        const ctx = {
            exports : {},
            console,
            Error,
            Map,
            Set,
            Array,
            Object,
            Boolean,
            Promise,
            require(specifier) {
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
    }

    return {
        DisplayLayerId,
        manager       : internal.GamePanels_Manager,
        registry      : internal.UiBridges_PanelOverrideRegistry,
        surfaceBridge : internal.UiBridges_CanvasSurfaceBridge,
        createPanelClass,
    };
}

async function flushAsync() {
    await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
}

async function loadCoreModules() {
    const load = await loadInternalModules();
    const internal = await load(internalPath);
    internal.Stages_DomHost.resetForTest();
    internal.Stages_EgretHost.resetForTest();
    internal.UiBridges_MapPreviewBridge.resetForTest();
    internal.UiBridges_CanvasSurfaceBridge.resetForTest();
    return internal;
}

test("Stages_DomHost exports frozen DOM_IDS/DOM_Z_INDEX matching index.html and delegates container getters", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    assert.ok(domHost, "Expected Stages_DomHost export on src/internal.ts");

    assert.equal(Object.isFrozen(domHost.DOM_IDS), true);
    assert.equal(Object.isFrozen(domHost.DOM_Z_INDEX), true);
    assert.equal(domHost.DOM_IDS.egretPlayerClass, "egret-player");
    assert.equal(domHost.DOM_IDS.textInputContainer, "TextInputContainer");
    assert.equal(domHost.DOM_IDS.transparentTouchLayer, "TransparentTouchLayer");
    assert.equal(domHost.DOM_IDS.uiRoot, "tw-ui-root");
    assert.equal(domHost.DOM_IDS.modalRoot, "tw-modal-root");
    assert.equal(domHost.DOM_IDS.loadingLayer, "outLoadingLayer");
    assert.equal(domHost.DOM_IDS.loadingText, "loadingTxt");

    const z = domHost.DOM_Z_INDEX;
    assert.deepEqual({ ...z }, {
        canvas      : 0,
        legacyInput : 10,
        legacyTouch : 15,
        uiRoot      : 20,
        modalRoot   : 30,
        loading     : 10000,
    });
    assert.ok(z.canvas < z.legacyInput && z.legacyInput < z.legacyTouch && z.legacyTouch < z.uiRoot && z.uiRoot < z.modalRoot && z.modalRoot < z.loading);

    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, new RegExp(`--tw-z-canvas\\s*:\\s*${z.canvas}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-input\\s*:\\s*${z.legacyInput}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-touch\\s*:\\s*${z.legacyTouch}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-ui-root\\s*:\\s*${z.uiRoot}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-modal-root\\s*:\\s*${z.modalRoot}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-loading\\s*:\\s*${z.loading}\\s*;`));

    const fakeEgret = createNoDisplayContainer();
    const fakeUiRoot = { id : "tw-ui-root" };
    const fakeModalRoot = { id : "tw-modal-root" };
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => fakeEgret,
        getUiRoot         : () => fakeUiRoot,
        getModalRoot      : () => fakeModalRoot,
    });
    assert.equal(domHost.getEgretContainer(), fakeEgret);
    assert.equal(domHost.getUiRoot(), fakeUiRoot);
    assert.equal(domHost.getModalRoot(), fakeModalRoot);

    domHost.resetForTest();
});

test("DomHost drives visibility/pointer-events from EgretHost render leases without touching display, and handles null container safely", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    const egretHost = internal.Stages_EgretHost;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;

    const container = createNoDisplayContainer();
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => container,
    });

    try {
        const uninstall1 = domHost.install();
        const uninstall2 = domHost.install();
        assert.equal(uninstall1, uninstall2);

        // Initial 0 lease -> hidden & pointer-events: none, display untouched.
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");

        // Acquiring first lease activates canvas.
        const releaseA = egretHost.acquireRenderLease("lease-a");
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true);
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

        // Second lease keeps canvas active; releasing first keeps it active.
        const releaseB = egretHost.acquireRenderLease("lease-b");
        releaseA();
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true);
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

        // Releasing final lease puts canvas back to hidden hibernation.
        releaseB();
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");

        // Null container is a safe no-op.
        domHost.setRuntimeAdapterForTest({ getEgretContainer : () => null });
        assert.doesNotThrow(() => domHost.applyCanvasVisibility(true));
        assert.doesNotThrow(() => domHost.applyCanvasVisibility(false));

        // Re-attach container; uninstall stops reacting without clearing other hosts' flags.
        domHost.setRuntimeAdapterForTest({ getEgretContainer : () => container });
        surfaceBridge.setBoardActive(true);
        surfaceBridge.setActiveLegacyForegroundPanelIds(["PanelX"]);
        uninstall1();
        uninstall1();
        const releaseC = egretHost.acquireRenderLease("lease-c");
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(surfaceBridge.getSnapshot().isBoardActive, true);
        assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["PanelX"]);
        assert.equal(container.rawStyle.visibility, "hidden");
        releaseC();
    } finally {
        domHost.resetForTest();
        egretHost.resetForTest();
        surfaceBridge.resetForTest();
    }
});

test("DomHost syncs MapPreviewBridge open/close state on install and live transitions", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;

    const egretStore = createFakeStore({
        isBooted               : true,
        isConfigLoaded         : true,
        isLegacySkinsLoaded    : false,
        isLegacyMainLoaded     : false,
        activeRenderLeaseCount : 1,
        isRenderLoopAttached   : true,
        revision               : 1,
    });
    const previewStore = createFakeStore({
        isOpen          : true,
        isReady         : false,
        transformId     : 0,
        safeAreaStage   : { left : 0, right : 0, top : 0, bottom : 0 },
        backdropEnabled : true,
        revision        : 1,
    });
    const container = createNoDisplayContainer();

    domHost.setRuntimeAdapterForTest({
        getEgretContainer     : () => container,
        getEgretHostSnapshot  : () => egretStore.getSnapshot(),
        subscribeEgretHost    : listener => egretStore.subscribe(listener),
        getMapPreviewSnapshot : () => previewStore.getSnapshot(),
        subscribeMapPreview   : listener => previewStore.subscribe(listener),
    });

    try {
        const uninstall = domHost.install();
        assert.equal(egretStore.getListenerCount(), 1);
        assert.equal(previewStore.getListenerCount(), 1);
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true);
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, true);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);

        previewStore.emit({ ...previewStore.getSnapshot(), isOpen : false, revision : 2 });
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, false);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);

        previewStore.emit({ ...previewStore.getSnapshot(), isOpen : true, revision : 3 });
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, true);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);

        uninstall();
        assert.equal(egretStore.getListenerCount(), 0);
        assert.equal(previewStore.getListenerCount(), 0);

        previewStore.emit({ ...previewStore.getSnapshot(), isOpen : false, revision : 4 });
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, true);
    } finally {
        domHost.resetForTest();
        surfaceBridge.resetForTest();
    }
});

test("DomHost manages loading overlay dismissal, async retry, and reload retry with missing-DOM fallbacks", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;

    // Missing DOM elements return false / no-op.
    domHost.setRuntimeAdapterForTest({
        getLoadingLayer : () => null,
        getLoadingText  : () => null,
        createButton    : () => null,
    });
    assert.doesNotThrow(() => domHost.dismissLoadingOverlay());
    assert.equal(await domHost.waitForLoadingRetry("msg"), false);
    assert.equal(domHost.showLoadingReloadRetry("msg"), false);

    // Full DOM simulation.
    let removed = false;
    let reloadCount = 0;
    const loadingLayer = {
        parentNode : {
            removeChild(node) {
                assert.equal(node, loadingLayer);
                removed = true;
            },
        },
    };
    const loadingChildren = [];
    const loadingText = {
        replaceChildren(...items) {
            loadingChildren.length = 0;
            loadingChildren.push(...items);
        },
    };
    const createdButtons = [];
    domHost.setRuntimeAdapterForTest({
        getLoadingLayer : () => (removed ? null : loadingLayer),
        getLoadingText  : () => loadingText,
        createButton    : label => {
            const btn = { textContent : label, disabled : false, onclick : null };
            createdButtons.push(btn);
            return btn;
        },
        reloadPage : () => { ++reloadCount; },
    });

    try {
        // waitForLoadingRetry resolves true on click after disabling button & updating text.
        let resolved = false;
        const retryPromise = domHost.waitForLoadingRetry("Load failed.", "Try Again", "Working...").then(ok => {
            resolved = true;
            return ok;
        });
        assert.equal(resolved, false);
        assert.equal(loadingChildren[0], "Load failed.");
        assert.equal(loadingChildren[1], " ");
        const retryBtn = loadingChildren[2];
        assert.equal(retryBtn.textContent, "Try Again");
        retryBtn.onclick();
        assert.equal(retryBtn.disabled, true);
        assert.deepEqual(loadingChildren, ["Working..."]);
        assert.equal(await retryPromise, true);

        // showLoadingReloadRetry renders reload button and invokes reloadPage.
        assert.equal(domHost.showLoadingReloadRetry("Lang failed.", "Reload"), true);
        assert.equal(loadingChildren[0], "Lang failed.");
        const reloadBtn = loadingChildren[2];
        assert.equal(reloadBtn.textContent, "Reload");
        reloadBtn.onclick();
        assert.equal(reloadCount, 1);

        // dismissLoadingOverlay removes overlay once and is idempotent.
        domHost.dismissLoadingOverlay();
        assert.equal(removed, true);
        assert.doesNotThrow(() => domHost.dismissLoadingOverlay());
    } finally {
        domHost.resetForTest();
    }
});

test("GamePanels_Manager reports only non-Bottom, non-exempt legacy foreground panels to CanvasSurfaceBridge", async () => {
    const { DisplayLayerId, manager, registry, surfaceBridge, createPanelClass } = createFakePanelManagerHarness();

    const bottomCfg = {
        panelId  : "LobbyBackgroundPanel",
        cls      : createPanelClass(),
        skinName : "LobbyBackgroundPanel.exml",
        layer    : DisplayLayerId.Bottom,
    };
    const broadcastCfg = {
        panelId  : "BroadcastPanel",
        cls      : createPanelClass(),
        skinName : "BroadcastPanel.exml",
        layer    : DisplayLayerId.Notify0,
    };
    const hudCfg = {
        panelId  : "CommonConfirmPanel",
        cls      : createPanelClass(),
        skinName : "CommonConfirmPanel.exml",
        layer    : DisplayLayerId.Notify1,
    };
    const overrideCfg = {
        panelId  : "MigratedPanel",
        cls      : createPanelClass(),
        skinName : "MigratedPanel.exml",
        layer    : DisplayLayerId.Hud1,
    };

    manager.setYieldExemptPanelIds(["BroadcastPanel"]);

    // Bottom layer and exempt BroadcastPanel never trigger yield.
    await manager.openPanel(bottomCfg, undefined);
    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);

    // Non-exempt foreground legacy panel triggers yield.
    await manager.openPanel(hudCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["CommonConfirmPanel"]);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);

    // Updating exempt list live updates already-open panels.
    manager.setYieldExemptPanelIds([]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel", "CommonConfirmPanel"]);

    // Override-handled panel is excluded from legacy foreground list.
    registry.registerOverride("MigratedPanel", { open() {}, close() {} });
    await manager.openPanel(overrideCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel", "CommonConfirmPanel"]);

    // Live-switching an open legacy panel to override removes it from activeLegacyForegroundPanelIds.
    registry.registerOverride("CommonConfirmPanel", { open() {}, close() {} });
    await flushAsync();
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel"]);

    // Closing remaining legacy panel or clearing report restores empty list.
    await manager.closePanel(broadcastCfg);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);

    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel"]);
    manager.clearLegacyForegroundPanelReport();
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);
});

test("LegacyUiShell wires DomHost, BroadcastPanel exemption, render lease, cleanup, and no-DOM error rethrow", async () => {
    const internal = {
        Graphics_Constants : { DisplayLayerId : { Bottom : 9, Hud1 : 6, Notify0 : 3, Notify1 : 2 } },
        Utils_ClientErrorCode : {
            ClientErrorCode : {
                PanelManager_OpenViaRunningPanel_00 : 1,
                PanelManager_OpenViaCachedPanel_00  : 2,
                PanelManager_AddToQueue_00          : 3,
                PanelManager_AddToQueue_01          : 4,
                PanelManager_AddToQueue_02          : 5,
            },
        },
        Helpers_Misc : {
            getExisted : v => v,
            newError   : (m, c) => Object.assign(new Error(m), { code : c }),
        },
        Stages_StageManager : {
            getLayer : () => ({ addUiChild() {}, removeUiChild() {} }),
        },
        ResManager             : { getSkin : () => ({}) },
        Ui_Utils_UiSkinHelpers : { loadSkin() {} },
        Logger                 : { warn() {}, error() {} },
        LocalData_Storage      : { getStageScale : () => 100 },
        AppSessions_LocalSettingsController : { setStageScaleApplier() {} },
        BaseWar_View_BwWarHudCoordinator    : { init() {} },
        Ui_Utils_UiSizerHelpers             : { init() {} },
        UiBridges_LegacyUiBridgeAdapter     : { install() {} },
        UiBridges_LegacyScenePanelSync      : { install : () => () => {} },
        Stages_BoardHost                    : { install : () => () => {} },
        Stages_MapPreviewHost               : { install : () => () => {} },
    };

    const leaseListeners = new Set();
    let leaseCount = 0;
    internal.Stages_EgretHost = {
        getSnapshot : () => ({
            isBooted               : false,
            isConfigLoaded         : false,
            isLegacySkinsLoaded    : false,
            isLegacyMainLoaded     : false,
            activeRenderLeaseCount : leaseCount,
            isRenderLoopAttached   : false,
            revision               : leaseCount,
        }),
        subscribe(listener) {
            leaseListeners.add(listener);
            return () => leaseListeners.delete(listener);
        },
        acquireRenderLease() {
            ++leaseCount;
            const snap = internal.Stages_EgretHost.getSnapshot();
            for (const l of leaseListeners) l(snap);
            return () => {
                --leaseCount;
                const next = internal.Stages_EgretHost.getSnapshot();
                for (const l of leaseListeners) l(next);
            };
        },
        isBooted                       : () => false,
        boot                           : async () => ({}),
        applyStageScale                : () => {},
        ensureLegacyUiReady            : async () => { throw new Error("ui-boom"); },
        ensureLegacyMainResourcesReady : async () => {},
    };
    internal.UiBridges_MapPreviewBridge = {
        getSnapshot : () => ({
            isOpen          : false,
            isReady         : false,
            transformId     : 0,
            safeAreaStage   : { left : 0, right : 0, top : 0, bottom : 0 },
            backdropEnabled : false,
            revision        : 0,
        }),
        subscribe : () => () => {},
    };
    internal.AppSessions_AppCore = {
        setUiReady() {},
        async bootstrap(options) {
            if (options.onLangTextError) {
                options.onLangTextError(new Error("lang-boom"));
            }
        },
    };
    internal.UiBridges_AppUiBridge = { confirmAsync : async () => false };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts"],
        ["GamePanels_Manager", "gamePanels/Manager.ts"],
        ["Stages_DomHost", "stages/DomHost.ts"],
        ["UiBridges_LegacyUiShell", "uiBridges/LegacyUiShell.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(new URL(`../src/${filename}`, import.meta.url), "utf8"),
            { compilerOptions : { target : ts.ScriptTarget.ES2023, module : ts.ModuleKind.CommonJS } },
        ).outputText;
        const ctx = {
            exports : {},
            console : { ...console, error() {}, warn() {} },
            Error,
            Map,
            Set,
            Array,
            Object,
            Boolean,
            Promise,
            require(specifier) {
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
    }

    const domHost = internal.Stages_DomHost;
    const manager = internal.GamePanels_Manager;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;
    const shell = internal.UiBridges_LegacyUiShell;
    const container = createNoDisplayContainer();
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => container,
        getLoadingText    : () => null,
        createButton      : () => null,
    });

    shell.install();
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true);
    assert.equal(container.rawStyle.visibility, "visible");
    assert.equal(container.rawStyle.pointerEvents, "auto");

    // BroadcastPanel is exempt by default after LegacyUiShell.install().
    class FakePanel {
        setPanelConfig() {}
        setOpenData() {}
        async open() {}
        async applyOpenData() {}
        async close() {}
    }
    const broadcastCfg = { panelId : "BroadcastPanel", cls : FakePanel, skinName : "b.exml", layer : 3 };
    const modalCfg = { panelId : "SomeModal", cls : FakePanel, skinName : "m.exml", layer : 2 };
    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    await manager.openPanel(modalCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["SomeModal"]);

    // Uninstall releases lease (canvas hidden), clears report & exemptions, uninstalls DomHost.
    shell.uninstallForTest();
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
    assert.equal(container.rawStyle.visibility, "hidden");
    assert.equal(container.rawStyle.pointerEvents, "none");
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);

    // No-DOM error paths rethrow the original error.
    await assert.rejects(() => shell.startLegacyApp(), /lang-boom/);
    shell.uninstallForTest();
    internal.AppSessions_AppCore.bootstrap = async options => {
        await options.onBeforeFirstLoginScene?.();
    };
    await assert.rejects(() => shell.startLegacyApp(), /ui-boom/);
    shell.uninstallForTest();
    domHost.resetForTest();
});

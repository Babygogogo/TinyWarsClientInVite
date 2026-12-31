import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadBoardInternalModules } from "./helpers/load-modules.mjs";

const internalBoardPath = new URL("../src/internalBoard.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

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

    function createPanelClass(backResult = "consumed") {
        return class FakePanel {
            constructor() {
                this.backCalls = 0;
            }
            setPanelConfig(config) { this.panelConfig = config; }
            setOpenData(data) { this.openData = data; }
            triggerBackAsEscape() {
                ++this.backCalls;
                return typeof backResult === "function" ? backResult(this) : backResult;
            }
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

    let registeredLegacyModalBackHandler = null;
    let legacyModalBackReleaseCount = 0;
    internal.AppSessions_NavigationBackController = {
        setLegacyModalBackHandler(handler) {
            registeredLegacyModalBackHandler = handler;
            return () => {
                ++legacyModalBackReleaseCount;
                if (registeredLegacyModalBackHandler === handler) {
                    registeredLegacyModalBackHandler = null;
                }
            };
        },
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
                if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                    return { default : "/assets/AllSkins-mock.json" };
                }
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
    const load = await loadBoardInternalModules();
    const internal = await load(internalBoardPath);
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
        canvas             : 0,
        legacyInput        : 10,
        legacyTouch        : 15,
        uiRoot             : 20,
        canvasOverlay      : 25,
        legacyInputOverlay : 26,
        legacyTouchOverlay : 27,
        modalRoot          : 30,
        loading            : 10000,
    });
    assert.ok(
        z.canvas < z.legacyInput
        && z.legacyInput < z.legacyTouch
        && z.legacyTouch < z.uiRoot
        && z.uiRoot < z.canvasOverlay
        && z.canvasOverlay < z.legacyInputOverlay
        && z.legacyInputOverlay < z.legacyTouchOverlay
        && z.legacyTouchOverlay < z.modalRoot
        && z.modalRoot < z.loading,
    );

    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, new RegExp(`--tw-z-canvas\\s*:\\s*${z.canvas}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-input\\s*:\\s*${z.legacyInput}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-touch\\s*:\\s*${z.legacyTouch}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-ui-root\\s*:\\s*${z.uiRoot}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-canvas-overlay\\s*:\\s*${z.canvasOverlay}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-input-overlay\\s*:\\s*${z.legacyInputOverlay}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-legacy-touch-overlay\\s*:\\s*${z.legacyTouchOverlay}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-modal-root\\s*:\\s*${z.modalRoot}\\s*;`));
    assert.match(html, new RegExp(`--tw-z-loading\\s*:\\s*${z.loading}\\s*;`));

    const fakeEgret = createNoDisplayContainer();
    const fakeTextInput = { id : "TextInputContainer" };
    const fakeUiRoot = { id : "tw-ui-root" };
    const fakeModalRoot = { id : "tw-modal-root" };
    assert.equal(domHost.getTextInputContainer(), null);
    domHost.setRuntimeAdapterForTest({
        getEgretContainer     : () => fakeEgret,
        getTextInputContainer : () => fakeTextInput,
        getUiRoot             : () => fakeUiRoot,
        getModalRoot          : () => fakeModalRoot,
    });
    assert.equal(domHost.getEgretContainer(), fakeEgret);
    assert.equal(domHost.getTextInputContainer(), fakeTextInput);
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
        assert.equal(domHost.isInstalled(), false);
        const uninstall1 = domHost.install();
        const uninstall2 = domHost.install();
        assert.equal(uninstall1, uninstall2);
        assert.equal(domHost.isInstalled(), true);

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
        assert.equal(domHost.isInstalled(), false);
        const releaseC = egretHost.acquireRenderLease("lease-c");
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true);
        assert.equal(surfaceBridge.getSnapshot().isBoardActive, true);
        assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["PanelX"]);
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");
        releaseC();
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);

        // resetForTest() clears installed state back to false.
        domHost.install();
        assert.equal(domHost.isInstalled(), true);
        domHost.resetForTest();
        assert.equal(domHost.isInstalled(), false);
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

    const canvasStore = createFakeStore({
        isCanvasActive                 : true,
        isBoardActive                  : false,
        isMapPreviewActive             : false,
        activeLegacyForegroundPanelIds : [],
        activeLegacyModalPanelIds      : [],
        shouldYieldOpaquePage          : false,
        shouldYieldOverlayInput        : false,
        webglContextState              : "ok",
        contextLostCount               : 0,
        contextRestoredCount           : 0,
        revision                       : 1,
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
        getEgretContainer        : () => container,
        getCanvasSurfaceSnapshot : () => canvasStore.getSnapshot(),
        subscribeCanvasSurface   : listener => canvasStore.subscribe(listener),
        getMapPreviewSnapshot    : () => previewStore.getSnapshot(),
        subscribeMapPreview      : listener => previewStore.subscribe(listener),
    });

    try {
        const uninstall = domHost.install();
        assert.equal(canvasStore.getListenerCount(), 1);
        assert.equal(previewStore.getListenerCount(), 1);
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, true);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);

        canvasStore.emit({ ...canvasStore.getSnapshot(), isCanvasActive : false, revision : 2 });
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");

        canvasStore.emit({ ...canvasStore.getSnapshot(), isCanvasActive : true, revision : 3 });
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

        previewStore.emit({ ...previewStore.getSnapshot(), isOpen : false, revision : 2 });
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, false);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);

        previewStore.emit({ ...previewStore.getSnapshot(), isOpen : true, revision : 3 });
        assert.equal(surfaceBridge.getSnapshot().isMapPreviewActive, true);
        assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);

        uninstall();
        assert.equal(canvasStore.getListenerCount(), 0);
        assert.equal(previewStore.getListenerCount(), 0);

        canvasStore.emit({ ...canvasStore.getSnapshot(), isCanvasActive : false, revision : 4 });
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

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
    const sceneCfg = {
        panelId  : "MpwMyRoomListPanel",
        cls      : createPanelClass(),
        skinName : "MpwMyRoomListPanel.exml",
        layer    : DisplayLayerId.Scene,
    };
    const broadcastCfg = {
        panelId  : "BroadcastPanel",
        cls      : createPanelClass(),
        skinName : "BroadcastPanel.exml",
        layer    : DisplayLayerId.Notify0,
    };
    const hudBarCfg = {
        panelId  : "MpwTopPanel",
        cls      : createPanelClass(),
        skinName : "MpwTopPanel.exml",
        layer    : DisplayLayerId.Hud0,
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
    manager.setModalExemptPanelIds(["MpwTopPanel", "BroadcastPanel"]);

    // Bottom layer and exempt BroadcastPanel never trigger yield.
    await manager.openPanel(bottomCfg, undefined);
    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);

    // Scene layer panel triggers foreground yield ONLY (excluded from modalPanelIds).
    await manager.openPanel(sceneCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["MpwMyRoomListPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);
    await manager.closePanel(sceneCfg);

    // Persistent HUD bar triggers foreground yield ONLY (not modal yield).
    await manager.openPanel(hudBarCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);

    // Non-exempt modal legacy panel triggers both foreground and modal yield.
    await manager.openPanel(hudCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["CommonConfirmPanel", "MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["CommonConfirmPanel"]);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, true);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, true);

    // Updating exempt lists live updates already-open panels.
    manager.setYieldExemptPanelIds([]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel", "CommonConfirmPanel", "MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["CommonConfirmPanel"]);
    manager.setModalExemptPanelIds([]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["BroadcastPanel", "CommonConfirmPanel", "MpwTopPanel"]);

    // Override-handled panel is excluded from both legacy lists.
    registry.registerOverride("MigratedPanel", { open() {}, close() {} });
    await manager.openPanel(overrideCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel", "CommonConfirmPanel", "MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["BroadcastPanel", "CommonConfirmPanel", "MpwTopPanel"]);

    // Live-switching an open legacy panel to override removes it from both lists.
    registry.registerOverride("CommonConfirmPanel", { open() {}, close() {} });
    await flushAsync();
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel", "MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["BroadcastPanel", "MpwTopPanel"]);

    // Closing remaining legacy panels or clearing report restores empty lists.
    await manager.closePanel(broadcastCfg);
    await manager.closePanel(hudBarCfg);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);

    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BroadcastPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["BroadcastPanel"]);
    manager.clearLegacyForegroundPanelReport();
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);
});

test("GamePanels_Manager.triggerTopLegacyModalBack respects inverted DisplayLayerId, openSeq, refresh stability, exemptions, and non-penetration", async () => {
    const { DisplayLayerId, manager, registry, createPanelClass } = createFakePanelManagerHarness();
    const order = [];

    // Empty / Bottom / Scene / exempt / override -> "none".
    assert.equal(manager.triggerTopLegacyModalBack(), "none");

    manager.setYieldExemptPanelIds(["BroadcastPanel"]);
    manager.setModalExemptPanelIds(["MpwTopPanel", "BroadcastPanel"]);

    const bottomCfg = { panelId : "BottomBg", cls : createPanelClass(() => { order.push("BottomBg"); return "consumed"; }), skinName : "b.exml", layer : DisplayLayerId.Bottom };
    const sceneCfg = { panelId : "ScenePanel", cls : createPanelClass(() => { order.push("ScenePanel"); return "consumed"; }), skinName : "s.exml", layer : DisplayLayerId.Scene };
    const exemptCfg = { panelId : "MpwTopPanel", cls : createPanelClass(() => { order.push("MpwTopPanel"); return "consumed"; }), skinName : "t.exml", layer : DisplayLayerId.Hud0 };
    const overrideCfg = { panelId : "OverrideModal", cls : createPanelClass(() => { order.push("OverrideModal"); return "consumed"; }), skinName : "o.exml", layer : DisplayLayerId.Notify1 };

    await manager.openPanel(bottomCfg, undefined);
    await manager.openPanel(sceneCfg, undefined);
    await manager.openPanel(exemptCfg, undefined);
    registry.registerOverride("OverrideModal", { open() {}, close() {} });
    await manager.openPanel(overrideCfg, undefined);
    assert.equal(manager.triggerTopLegacyModalBack(), "none");

    // Visual layer order: Notify1 (2) > Notify0 (3) > Hud1 (6) > Hud0 (7), even when lower layer opened later.
    const hud0ACfg = { panelId : "Hud0A", cls : createPanelClass(() => { order.push("Hud0A"); return "consumed"; }), skinName : "h0a.exml", layer : DisplayLayerId.Hud0 };
    const hud0BCfg = { panelId : "Hud0B", cls : createPanelClass(() => { order.push("Hud0B"); return "consumed"; }), skinName : "h0b.exml", layer : DisplayLayerId.Hud0 };
    const notify0Cfg = { panelId : "Notify0Block", cls : createPanelClass(() => { order.push("Notify0Block"); return "blocked"; }), skinName : "n0.exml", layer : DisplayLayerId.Notify0 };
    const notify1Cfg = { panelId : "Notify1Top", cls : createPanelClass(() => { order.push("Notify1Top"); return "consumed"; }), skinName : "n1.exml", layer : DisplayLayerId.Notify1 };
    const hud1LaterCfg = { panelId : "Hud1Later", cls : createPanelClass(() => { order.push("Hud1Later"); return "consumed"; }), skinName : "h1.exml", layer : DisplayLayerId.Hud1 };

    await manager.openPanel(hud0ACfg, undefined);
    await manager.openPanel(hud0BCfg, undefined);
    // Refreshing running Hud0A must NOT bump its openSeq above Hud0B.
    await manager.openPanel(hud0ACfg, { refreshed : true });
    assert.equal(manager.triggerTopLegacyModalBack(), "consumed");
    assert.deepEqual(order, ["Hud0B"]);

    // Open Notify0 (blocked), Notify1 (consumed), and later Hud1 (must NOT beat Notify1/Notify0).
    await manager.openPanel(notify0Cfg, undefined);
    await manager.openPanel(notify1Cfg, undefined);
    await manager.openPanel(hud1LaterCfg, undefined);
    assert.equal(manager.triggerTopLegacyModalBack(), "consumed");
    assert.deepEqual(order, ["Hud0B", "Notify1Top"]);

    // After Notify1 closes, Notify0 returning "blocked" must NOT penetrate to Hud1/Hud0.
    await manager.closePanel(notify1Cfg);
    assert.equal(manager.triggerTopLegacyModalBack(), "blocked");
    assert.deepEqual(order, ["Hud0B", "Notify1Top", "Notify0Block"]);
});

test("GamePanels_Manager separates Top error, CommonBlockPanel, and running-panel orderSeq while preserving openSeq stability", async () => {
    const { DisplayLayerId, manager, surfaceBridge, createPanelClass } = createFakePanelManagerHarness();
    const order = [];

    const hudACfg = { panelId : "HudA", cls : createPanelClass(() => { order.push("HudA"); return "consumed"; }), skinName : "ha.exml", layer : DisplayLayerId.Hud0 };
    const hudBCfg = { panelId : "HudB", cls : createPanelClass(() => { order.push("HudB"); return "consumed"; }), skinName : "hb.exml", layer : DisplayLayerId.Hud0 };
    const blockCfg = { panelId : "CommonBlockPanel", cls : createPanelClass(() => { order.push("CommonBlockPanel"); return "consumed"; }), skinName : "blk.exml", layer : DisplayLayerId.Notify0 };
    const errorCfg = { panelId : "CommonErrorPanel", cls : createPanelClass(() => { order.push("CommonErrorPanel"); return "consumed"; }), skinName : "err.exml", layer : DisplayLayerId.Top };

    await manager.openPanel(hudACfg, undefined);
    await manager.openPanel(hudBCfg, undefined);
    const seqAfterHudB = surfaceBridge.getSnapshot().legacyModalMaxOrderSeq;
    assert.ok(seqAfterHudB > 0);

    // Re-opening running HudA bumps cross-stack orderSeq but keeps intra-layer openSeq below HudB.
    await manager.openPanel(hudACfg, { refreshed : true });
    const seqAfterRefresh = surfaceBridge.getSnapshot().legacyModalMaxOrderSeq;
    assert.ok(seqAfterRefresh > seqAfterHudB);
    assert.equal(manager.triggerTopLegacyModalBack(), "consumed");
    assert.deepEqual(order, ["HudB"]);

    // CommonBlockPanel stays in foregroundPanelIds, reports legacyBlockOrderSeq, is excluded from modalPanelIds, and is skipped by triggerTopLegacyModalBack.
    await manager.openPanel(blockCfg, undefined);
    const withBlockSnap = surfaceBridge.getSnapshot();
    assert.equal(withBlockSnap.activeLegacyForegroundPanelIds.includes("CommonBlockPanel"), true);
    assert.equal(withBlockSnap.activeLegacyModalPanelIds.includes("CommonBlockPanel"), false);
    assert.ok(withBlockSnap.legacyBlockOrderSeq > seqAfterRefresh);
    assert.equal(withBlockSnap.yieldReactOverlaysBelowSeq, withBlockSnap.legacyBlockOrderSeq);
    assert.equal(manager.triggerTopLegacyModalBack(), "consumed");
    assert.deepEqual(order, ["HudB", "HudB"]);

    // DisplayLayerId.Top (CommonErrorPanel) reports legacyTopErrorOrderSeq, stays in modalPanelIds, and takes priority in triggerTopLegacyModalBack.
    await manager.openPanel(errorCfg, undefined);
    const withErrorSnap = surfaceBridge.getSnapshot();
    assert.equal(withErrorSnap.activeLegacyModalPanelIds.includes("CommonErrorPanel"), true);
    assert.ok(withErrorSnap.legacyTopErrorOrderSeq > withErrorSnap.legacyBlockOrderSeq);
    assert.equal(withErrorSnap.yieldReactOverlaysBelowSeq, withErrorSnap.legacyTopErrorOrderSeq);
    assert.equal(manager.triggerTopLegacyModalBack(), "consumed");
    assert.deepEqual(order, ["HudB", "HudB", "CommonErrorPanel"]);

    // clearLegacyForegroundPanelReport zeroes all orderSeq fields and yieldReactOverlaysBelowSeq.
    manager.clearLegacyForegroundPanelReport();
    const clearedSnap = surfaceBridge.getSnapshot();
    assert.equal(clearedSnap.legacyTopErrorOrderSeq, 0);
    assert.equal(clearedSnap.legacyBlockOrderSeq, 0);
    assert.equal(clearedSnap.legacyModalMaxOrderSeq, 0);
    assert.equal(clearedSnap.yieldReactOverlaysBelowSeq, 0);
});

test("LegacyUiShell wires DomHost, BroadcastPanel exemption, render lease, cleanup, and no-DOM error rethrow", async () => {
    let coordinatorUninstallCount = 0;
    let adapterUninstallCount = 0;
    const internal = {
        Graphics_Constants : { DisplayLayerId : { Bottom : 9, Scene : 8, Hud1 : 6, Notify0 : 3, Notify1 : 2 } },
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
        ResManager             : {
            getSkin           : () => ({}),
            setLegacySkinsUrl : () => {},
        },
        Ui_Utils_UiSkinHelpers : { loadSkin() {} },
        Logger                 : { warn() {}, error() {} },
        LocalData_Storage      : { getStageScale : () => 100 },
        AppSessions_LocalSettingsController : { setStageScaleApplier() {} },
        BaseWar_View_BwWarHudCoordinator    : {
            init() {},
            uninstallForTest() {
                ++coordinatorUninstallCount;
            },
        },
        UiBridges_LegacyUiBridgeAdapter     : {
            install() {},
            uninstallForTest() {
                ++adapterUninstallCount;
            },
        },
        UiBridges_LegacyScenePanelSync      : { install : () => () => {} },
        Helpers_InputGate                   : {
            subscribePointerBlocked : () => () => {},
            isPointerBlocked        : () => false,
        },
        Ui_Components_UiTextInput           : {
            blurActiveInput : () => false,
        },
    };

    let leaseCount = 0;
    internal.Stages_EgretHost = {
        acquireRenderLease() {
            ++leaseCount;
            internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(leaseCount > 0);
            return () => {
                --leaseCount;
                internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(leaseCount > 0);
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
    internal.AppSessions_ClientErrorReporter = {
        reportBootstrapError() {
            return false;
        },
    };
    internal.UiBridges_AppUiBridge = { confirmAsync : async () => false };

    let registeredLegacyModalBackHandler = null;
    let legacyModalBackReleaseCount = 0;
    internal.AppSessions_NavigationBackController = {
        setLegacyModalBackHandler(handler) {
            registeredLegacyModalBackHandler = handler;
            return () => {
                ++legacyModalBackReleaseCount;
                if (registeredLegacyModalBackHandler === handler) {
                    registeredLegacyModalBackHandler = null;
                }
            };
        },
    };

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
                if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                    return { default : "/assets/AllSkins-mock.json" };
                }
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

    assert.equal(typeof registeredLegacyModalBackHandler, "function");

    // BroadcastPanel is exempt by default after LegacyUiShell.install().
    class FakePanel {
        setPanelConfig() {}
        setOpenData() {}
        triggerBackAsEscape() { return "blocked"; }
        async open() {}
        async applyOpenData() {}
        async close() {}
    }
    const broadcastCfg = { panelId : "BroadcastPanel", cls : FakePanel, skinName : "b.exml", layer : 3 };
    const sceneCfg = { panelId : "MpwMyRoomListPanel", cls : FakePanel, skinName : "scene.exml", layer : 8 };
    const hudBarCfg = { panelId : "MpwTopPanel", cls : FakePanel, skinName : "hud.exml", layer : 7 };
    const loginCfg = { panelId : "UserLoginPanel", cls : FakePanel, skinName : "login.exml", layer : 7 };
    const modalCfg = { panelId : "SomeModal", cls : FakePanel, skinName : "m.exml", layer : 2 };
    const unitActionsCfg = { panelId : "BwUnitActionsPanel", cls : FakePanel, skinName : "u.exml", layer : 6 };
    await manager.openPanel(broadcastCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    await manager.openPanel(sceneCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["MpwMyRoomListPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(registeredLegacyModalBackHandler(), "none");
    await manager.openPanel(loginCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["MpwMyRoomListPanel", "UserLoginPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(registeredLegacyModalBackHandler(), "none");
    await manager.closePanel(loginCfg);
    await manager.openPanel(hudBarCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["MpwMyRoomListPanel", "MpwTopPanel"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    await manager.openPanel(modalCfg, undefined);
    await manager.openPanel(unitActionsCfg, undefined);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), ["BwUnitActionsPanel", "MpwMyRoomListPanel", "MpwTopPanel", "SomeModal"]);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), ["BwUnitActionsPanel", "SomeModal"]);
    assert.equal(registeredLegacyModalBackHandler(), "blocked");
    assert.equal(shell.LEGACY_MODAL_EXEMPT_PANEL_IDS.length, 16);
    assert.equal(shell.LEGACY_MODAL_EXEMPT_PANEL_IDS.includes("UserLoginPanel"), true);
    assert.equal(shell.LEGACY_MODAL_EXEMPT_PANEL_IDS.includes("BwUnitActionsPanel"), false);
    assert.equal(shell.LEGACY_MODAL_EXEMPT_PANEL_IDS.includes("BwProduceUnitPanel"), false);

    // Uninstall releases lease (canvas hidden), clears report & exemptions, uninstalls DomHost.
    shell.uninstallForTest();
    assert.equal(coordinatorUninstallCount, 1);
    assert.equal(adapterUninstallCount, 1);
    assert.equal(registeredLegacyModalBackHandler, null);
    assert.equal(legacyModalBackReleaseCount, 1);
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
    assert.equal(container.rawStyle.visibility, "hidden");
    assert.equal(container.rawStyle.pointerEvents, "none");
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(surfaceBridge.getSnapshot().activeLegacyModalPanelIds), []);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false);
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOverlayInput, false);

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

test("LegacyUiShell.install({ mode: 'full' }) and uninstallForTest() preserve externally installed DomHost", () => {
    const internal = {
        Graphics_Constants : { DisplayLayerId : { Bottom : 9, Scene : 8, Hud1 : 6, Notify0 : 3, Notify1 : 2 } },
        GamePanels_Manager : {
            setYieldExemptPanelIds() {},
            setModalExemptPanelIds() {},
            clearLegacyForegroundPanelReport() {},
            triggerTopLegacyModalBack         : () => "none",
            getActiveLegacyPanelCount         : () => 0,
            subscribeActiveLegacyPanelCount   : () => () => {},
        },
        AppSessions_NavigationBackController : {
            setLegacyModalBackHandler : () => () => {},
        },
        AppSessions_LocalSettingsController : { setStageScaleApplier() {} },
        BaseWar_View_BwWarHudCoordinator    : {
            init() {},
            uninstallForTest() {},
        },
        UiBridges_LegacyUiBridgeAdapter : {
            install() {},
            uninstallForTest() {},
        },
        UiBridges_LegacyScenePanelSync : { install : () => () => {} },
        Helpers_InputGate              : {
            subscribePointerBlocked : () => () => {},
            isPointerBlocked        : () => false,
        },
        Ui_Components_UiTextInput      : {
            blurActiveInput : () => false,
        },
        UiBridges_MapPreviewBridge     : {
            getSnapshot : () => ({
                isOpen          : false,
                isReady         : false,
                transformId     : 0,
                safeAreaStage   : { left : 0, right : 0, top : 0, bottom : 0 },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        UiBridges_PanelOverrideRegistry : { hasOverride : () => false },
        ResManager                      : { setLegacySkinsUrl() {} },
    };

    let leaseCount = 0;
    internal.Stages_EgretHost = {
        acquireRenderLease() {
            ++leaseCount;
            internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(leaseCount > 0);
            return () => {
                --leaseCount;
                internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(leaseCount > 0);
            };
        },
        applyStageScale() {},
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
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
                if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                    return { default : "/assets/AllSkins-mock.json" };
                }
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
    }

    const domHost = internal.Stages_DomHost;
    const shell = internal.UiBridges_LegacyUiShell;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;
    const container = createNoDisplayContainer();
    domHost.setRuntimeAdapterForTest({ getEgretContainer : () => container });

    try {
        assert.equal(domHost.isInstalled(), false);
        const uninstallExternal = domHost.install();
        assert.equal(domHost.isInstalled(), true);
        assert.equal(container.rawStyle.visibility, "hidden");

        shell.install({ mode : "full" });
        assert.equal(domHost.isInstalled(), true);
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

        // Uninstalling LegacyUiShell releases its lease while leaving the external DomHost installed & reactive.
        shell.uninstallForTest();
        assert.equal(domHost.isInstalled(), true);
        assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");

        const releaseBoard = internal.Stages_EgretHost.acquireRenderLease("board");
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");
        releaseBoard();
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");

        // Finally uninstalling the external owner tears down DomHost reactivity.
        uninstallExternal();
        assert.equal(domHost.isInstalled(), false);
        const releaseAfterExternal = internal.Stages_EgretHost.acquireRenderLease("board");
        assert.equal(container.rawStyle.visibility, "hidden");
        assert.equal(container.rawStyle.pointerEvents, "none");
        releaseAfterExternal();
    } finally {
        shell.uninstallForTest();
        domHost.resetForTest();
    }
});

test("DomHost TransparentTouchLayer arm/disarm prevents stuck overlay across override, pointercancel, blur, keydown, pointerup, and uninstall", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    const registry = internal.UiBridges_PanelOverrideRegistry;

    const layer = createNoDisplayContainer();
    layer.rawStyle.pointerEvents = "none";
    const captureListeners = new Map();
    const activeListenerCount = () => {
        let count = 0;
        for (const set of captureListeners.values()) {
            count += set.size;
        }
        return count;
    };
    const emitCapture = eventType => {
        for (const fn of Array.from(captureListeners.get(eventType) ?? [])) {
            fn();
        }
    };

    domHost.setRuntimeAdapterForTest({
        getTransparentTouchLayer : () => layer,
        addWindowCaptureListener : (type, listener) => {
            if (!captureListeners.has(type)) {
                captureListeners.set(type, new Set());
            }
            captureListeners.get(type).add(listener);
            return () => {
                captureListeners.get(type)?.delete(listener);
            };
        },
    });

    try {
        // Override on CommonConfirmPanel skips arming and keeps pointerEvents = "none".
        const unregister = registry.registerOverride("CommonConfirmPanel", { open() {}, close() {} });
        assert.equal(domHost.armLegacyTransparentTouchLayer(), false);
        assert.equal(layer.rawStyle.pointerEvents, "none");
        assert.equal(activeListenerCount(), 0);
        unregister();

        // Normal arm sets pointerEvents = "auto" and attaches 4 fallback listeners idempotently.
        assert.equal(domHost.armLegacyTransparentTouchLayer(), true);
        assert.equal(layer.rawStyle.pointerEvents, "auto");
        assert.equal(activeListenerCount(), 4);
        assert.equal(domHost.armLegacyTransparentTouchLayer(), true);
        assert.equal(activeListenerCount(), 4);

        // pointerup disarms on microtask so current pointerup can still hit the layer first.
        emitCapture("pointerup");
        assert.equal(layer.rawStyle.pointerEvents, "auto");
        await Promise.resolve();
        assert.equal(layer.rawStyle.pointerEvents, "none");
        assert.equal(activeListenerCount(), 0);

        // pointercancel, blur, keydown disarm synchronously.
        for (const eventType of ["pointercancel", "blur", "keydown"]) {
            assert.equal(domHost.armLegacyTransparentTouchLayer(), true);
            assert.equal(layer.rawStyle.pointerEvents, "auto");
            emitCapture(eventType);
            assert.equal(layer.rawStyle.pointerEvents, "none");
            assert.equal(activeListenerCount(), 0);
        }

        // uninstall() disarms an armed layer.
        const uninstall = domHost.install();
        assert.equal(domHost.armLegacyTransparentTouchLayer(), true);
        assert.equal(layer.rawStyle.pointerEvents, "auto");
        uninstall();
        assert.equal(layer.rawStyle.pointerEvents, "none");
        assert.equal(activeListenerCount(), 0);
    } finally {
        registry.resetForTest();
        domHost.resetForTest();
    }
});

test("LegacyUiShell.runWithLegacyClipboardGesture handles touched, override, confirm, cancel, close, and openPanel rejection", async () => {
    let isTouched = false;
    let hasOverride = false;
    let lastConfirmData = null;
    let shouldOpenReject = false;
    const events = [];

    const internal = {
        Common_Model_CommonModel : {
            getIsTransparentTouchLayerTouched : () => isTouched,
            setIsTransparentTouchLayerTouched : value => {
                isTouched = value;
                events.push(["setTouched", value]);
            },
        },
        UiBridges_PanelOverrideRegistry : {
            hasOverride : panelId => hasOverride && panelId === "CommonConfirmPanel",
        },
        GamePanels_Dict : {
            getDict : () => ({ CommonConfirmPanel : { panelId : "CommonConfirmPanel" } }),
        },
        GamePanels_Manager : {
            openPanel : async (_cfg, openData) => {
                lastConfirmData = openData;
                events.push(["openConfirm"]);
                if (shouldOpenReject) {
                    throw new Error("open-failed");
                }
            },
        },
        Lang_TextType : { TextType : { A0979 : 1, B0026 : 2 } },
        Lang_Utils    : { getText : code => `text-${code}` },
        AppSessions_ClientErrorReporter : {
            reportBootstrapError() {
                return false;
            },
        },
        Stages_DomHost : {
            armLegacyTransparentTouchLayer    : () => events.push(["arm"]),
            disarmLegacyTransparentTouchLayer : () => events.push(["disarm"]),
        },
        ResManager : { setLegacySkinsUrl() {} },
    };

    const compiled = ts.transpileModule(
        readFileSync(new URL("../src/uiBridges/LegacyUiShell.ts", import.meta.url), "utf8"),
        { compilerOptions : { target : ts.ScriptTarget.ES2023, module : ts.ModuleKind.CommonJS } },
    ).outputText;
    const ctx = {
        exports : {},
        console,
        Error,
        Object,
        Promise,
        require(specifier) {
            if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                return { default : "/assets/AllSkins-mock.json" };
            }
            assert.match(specifier, /\/internalLegacy(?:\.ts)?$/);
            return internal;
        },
    };
    vm.runInNewContext(compiled, ctx);
    const shell = ctx.exports;

    // 1. Override active bypasses arm & confirm panel entirely.
    hasOverride = true;
    await shell.runWithLegacyClipboardGesture(() => events.push(["action:override"]));
    assert.deepEqual(events, [["action:override"]]);

    // 2. Confirm path disarms, marks touched, and runs action.
    events.length = 0;
    hasOverride = false;
    await shell.runWithLegacyClipboardGesture(() => events.push(["action:confirm"]));
    assert.deepEqual(events, [["arm"], ["openConfirm"]]);
    await lastConfirmData.callback();
    assert.deepEqual(events, [["arm"], ["openConfirm"], ["disarm"], ["setTouched", true], ["action:confirm"]]);

    // 3. Already touched runs action directly.
    events.length = 0;
    await shell.runWithLegacyClipboardGesture(() => events.push(["action:touched"]));
    assert.deepEqual(events, [["action:touched"]]);

    // 4. Close path disarms without marking touched or running action.
    isTouched = false;
    events.length = 0;
    await shell.runWithLegacyClipboardGesture(() => events.push(["action:close"]));
    lastConfirmData.callbackOnClose();
    assert.deepEqual(events, [["arm"], ["openConfirm"], ["disarm"]]);
    assert.equal(isTouched, false);

    // 5. Cancel path disarms, marks touched, and runs action.
    events.length = 0;
    await shell.runWithLegacyClipboardGesture(() => events.push(["action:cancel"]));
    await lastConfirmData.callbackOnCancel();
    assert.deepEqual(events, [["arm"], ["openConfirm"], ["disarm"], ["setTouched", true], ["action:cancel"]]);

    // 6. openPanel rejection disarms and rethrows.
    isTouched = false;
    shouldOpenReject = true;
    events.length = 0;
    await assert.rejects(() => shell.runWithLegacyClipboardGesture(() => {}), /open-failed/);
    assert.deepEqual(events, [["arm"], ["openConfirm"], ["disarm"]]);
});

test("DomHost manages WebGL unrecoverable fallback overlay lifecycle and enableWebGlFallbackOverlay switch", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    const canvasStore = createFakeStore({
        isCanvasActive                 : true,
        isBoardActive                  : true,
        isMapPreviewActive             : false,
        activeLegacyForegroundPanelIds : [],
        activeLegacyModalPanelIds      : [],
        shouldYieldOpaquePage          : false,
        shouldYieldOverlayInput        : false,
        webglContextState              : "ok",
        contextLostCount               : 0,
        contextRestoredCount           : 0,
        revision                       : 1,
    });
    const container = createNoDisplayContainer();
    let mountCount = 0;
    let unmountCount = 0;
    let reloadCount = 0;
    let capturedOnReload = null;

    domHost.setRuntimeAdapterForTest({
        getEgretContainer        : () => container,
        getCanvasSurfaceSnapshot : () => canvasStore.getSnapshot(),
        subscribeCanvasSurface   : listener => canvasStore.subscribe(listener),
        reloadPage               : () => { ++reloadCount; },
        mountWebGlFallbackOverlay : onReload => {
            ++mountCount;
            capturedOnReload = onReload;
            let unmounted = false;
            return () => {
                if (unmounted) {
                    return;
                }
                unmounted = true;
                ++unmountCount;
            };
        },
    });

    try {
        const uninstall = domHost.install();
        assert.equal(mountCount, 0);
        assert.equal(unmountCount, 0);

        // lost alone does NOT mount the unrecoverable overlay.
        canvasStore.emit({ ...canvasStore.getSnapshot(), webglContextState : "lost", contextLostCount : 1, revision : 2 });
        assert.equal(mountCount, 0);

        // unrecoverable mounts once; duplicate unrecoverable emissions are idempotent.
        canvasStore.emit({ ...canvasStore.getSnapshot(), webglContextState : "unrecoverable", revision : 3 });
        canvasStore.emit({ ...canvasStore.getSnapshot(), webglContextState : "unrecoverable", revision : 4 });
        assert.equal(mountCount, 1);
        assert.equal(unmountCount, 0);
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");

        // Reload callback delegates to reloadPage().
        capturedOnReload();
        assert.equal(reloadCount, 1);

        // Late recovery to ok automatically unmounts overlay.
        canvasStore.emit({ ...canvasStore.getSnapshot(), webglContextState : "ok", contextRestoredCount : 1, revision : 5 });
        assert.equal(unmountCount, 1);

        // Re-entering unrecoverable mounts again; live toggle disables/re-enables overlay immediately.
        canvasStore.emit({ ...canvasStore.getSnapshot(), webglContextState : "unrecoverable", contextLostCount : 2, revision : 6 });
        assert.equal(mountCount, 2);
        domHost.setWebGlFallbackOverlayEnabled(false);
        assert.equal(unmountCount, 2);
        domHost.setWebGlFallbackOverlayEnabled(true);
        assert.equal(mountCount, 3);

        // Re-calling install({ enableWebGlFallbackOverlay: false }) while installed updates switch without duplicate subscriptions.
        assert.equal(domHost.install({ enableWebGlFallbackOverlay : false }), uninstall);
        assert.equal(unmountCount, 3);
        assert.equal(canvasStore.getListenerCount(), 1);

        // uninstall() cleans up mounted overlay and fresh install({ enableWebGlFallbackOverlay: false }) keeps it disabled.
        assert.equal(domHost.install({ enableWebGlFallbackOverlay : true }), uninstall);
        assert.equal(mountCount, 4);
        uninstall();
        assert.equal(unmountCount, 4);

        const uninstallDisabled = domHost.install({ enableWebGlFallbackOverlay : false });
        assert.equal(mountCount, 4);
        uninstallDisabled();

        // resetForTest() restores enableWebGlFallbackOverlay default (true), so install() mounts immediately when already unrecoverable.
        domHost.resetForTest();
        domHost.setRuntimeAdapterForTest({
            getEgretContainer         : () => container,
            getCanvasSurfaceSnapshot  : () => canvasStore.getSnapshot(),
            subscribeCanvasSurface    : listener => canvasStore.subscribe(listener),
            mountWebGlFallbackOverlay : onReload => {
                ++mountCount;
                capturedOnReload = onReload;
                return () => { ++unmountCount; };
            },
        });
        assert.equal(canvasStore.getSnapshot().webglContextState, "unrecoverable");
        const uninstallImmediate = domHost.install();
        assert.equal(mountCount, 5);
        uninstallImmediate();
        assert.equal(unmountCount, 5);
    } finally {
        domHost.resetForTest();
    }
});

test("DomHost default fallback overlay renders bilingual card in #tw-modal-root (with body fallback) and integrates with EgretHost 8s timeout", async () => {
    const createFakeElement = tagName => {
        const node = {
            tagName,
            attributes  : {},
            children    : [],
            parentNode  : null,
            textContent : "",
            type        : "",
            onclick     : null,
            style       : { cssText : "" },
            setAttribute(name, value) {
                this.attributes[name] = value;
            },
            appendChild(child) {
                child.parentNode = this;
                this.children.push(child);
                return child;
            },
            removeChild(child) {
                const idx = this.children.indexOf(child);
                if (idx >= 0) {
                    this.children.splice(idx, 1);
                    child.parentNode = null;
                }
                return child;
            },
        };
        return node;
    };

    const modalRoot = createFakeElement("div");
    modalRoot.id = "tw-modal-root";
    const bodyEl = createFakeElement("body");
    let currentModalRoot = modalRoot;
    let currentBody = bodyEl;
    let reloadCount = 0;

    const fakeDocument = {
        get body() {
            return currentBody;
        },
        createElement  : tag => createFakeElement(tag),
        getElementById : id => (id === "tw-modal-root" ? currentModalRoot : null),
        querySelector  : () => null,
    };

    const load = await loadBoardInternalModules({
        document : fakeDocument,
        window   : {
            URL,
            Number,
            CLIENT_VERSION : "DEVELOP",
            location       : { reload : () => { ++reloadCount; } },
            console        : { ...console, error : () => {} },
        },
    });
    const internal = await load(internalBoardPath);
    const egret = internal.Egret_Egret;
    const domHost = internal.Stages_DomHost;
    const egretHost = internal.Stages_EgretHost;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;

    const timers = [];
    let webGlListener = null;
    const container = createNoDisplayContainer();

    domHost.resetForTest();
    egretHost.resetForTest();
    surfaceBridge.resetForTest();
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => container,
    });
    egretHost.setRuntimeAdapterForTest({
        runEgret : options => {
            const rootInstance = new options.entryClass();
            rootInstance.$stage = { name : "stage" };
            rootInstance.dispatchEventWith(egret.Event.ADDED_TO_STAGE);
        },
        queryWebPlayer              : () => null,
        initStageManager            : () => {},
        attachWebGlContextListeners : listener => {
            webGlListener = listener;
            return () => { webGlListener = null; };
        },
        addVisibilityListeners      : () => () => {},
        addNetworkConnectedListener : () => () => {},
        isGameHidden                : () => false,
        requestWebGlRedraw          : () => {},
        resetTextureReloadFailures  : () => {},
        setTimeout                  : (cb, delayMs) => {
            const entry = { cb, delayMs, cleared : false };
            timers.push(entry);
            return entry;
        },
        clearTimeout : entry => { entry.cleared = true; },
    });

    try {
        domHost.install();
        const releaseLease = egretHost.acquireRenderLease("board");
        await egretHost.boot();

        // Trigger foreground context loss -> wait 8s timer -> verify overlay in #tw-modal-root while canvas stays visible.
        webGlListener.onContextLost();
        assert.equal(modalRoot.children.length, 0);
        assert.equal(timers.length, 1);
        assert.equal(timers[0].delayMs, 8000);
        timers[0].cb();

        assert.equal(surfaceBridge.getSnapshot().webglContextState, "unrecoverable");
        assert.equal(container.rawStyle.visibility, "visible");
        assert.equal(container.rawStyle.pointerEvents, "auto");
        assert.equal(modalRoot.children.length, 1);
        const overlay = modalRoot.children[0];
        assert.equal(overlay.attributes["data-tw-webgl-fallback"], "true");
        assert.match(overlay.style.cssText, /pointer-events:\s*auto/);
        const card = overlay.children[0];
        assert.equal(card.children[0].textContent, "图形渲染上下文暂时中断，请刷新页面恢复。");
        assert.equal(card.children[1].textContent, "Graphics rendering context lost. Please reload to recover.");
        const button = card.children[2];
        assert.equal(button.textContent, "刷新 / Reload");
        button.onclick();
        assert.equal(reloadCount, 1);

        // Late restore automatically unmounts overlay.
        webGlListener.onContextRestored();
        assert.equal(surfaceBridge.getSnapshot().webglContextState, "ok");
        assert.equal(modalRoot.children.length, 0);

        // Fallback to document.body when #tw-modal-root is absent.
        currentModalRoot = null;
        webGlListener.onContextRestoreFailed(new Error("boom"));
        assert.equal(modalRoot.children.length, 0);
        assert.equal(bodyEl.children.length, 1);
        assert.equal(bodyEl.children[0].attributes["data-tw-webgl-fallback"], "true");

        // Degrades cleanly when both #tw-modal-root and document.body are absent.
        webGlListener.onContextRestored();
        assert.equal(bodyEl.children.length, 0);
        currentBody = null;
        assert.doesNotThrow(() => webGlListener.onContextRestoreFailed(new Error("no-dom")));
        assert.equal(surfaceBridge.getSnapshot().webglContextState, "unrecoverable");

        domHost.resetForTest();
        assert.equal(modalRoot.children.length, 0);
        releaseLease();
    } finally {
        domHost.resetForTest();
        egretHost.resetForTest();
        surfaceBridge.resetForTest();
    }
});

test("DomHost dynamically elevates canvas, input, and touch z-index without touching display and resets on uninstall/resetForTest", async () => {
    const internal = await loadCoreModules();
    const domHost = internal.Stages_DomHost;
    const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge;

    const egretContainer = createNoDisplayContainer();
    const textInputContainer = createNoDisplayContainer();
    const touchLayer = createNoDisplayContainer();

    domHost.setRuntimeAdapterForTest({
        getEgretContainer        : () => egretContainer,
        getTextInputContainer    : () => textInputContainer,
        getTransparentTouchLayer : () => touchLayer,
    });

    try {
        const uninstall = domHost.install();
        assert.equal(egretContainer.rawStyle.zIndex, "");
        assert.equal(textInputContainer.rawStyle.zIndex, "");
        assert.equal(touchLayer.rawStyle.zIndex, "");

        // Pending legacy overlay elevates all 3 legacy layers above #tw-ui-root (20) and below #tw-modal-root (30).
        surfaceBridge.setPendingLegacyOverlay(true);
        assert.equal(egretContainer.rawStyle.zIndex, "25");
        assert.equal(textInputContainer.rawStyle.zIndex, "26");
        assert.equal(touchLayer.rawStyle.zIndex, "27");

        // Clearing elevation source resets all 3 inline z-index styles to "".
        surfaceBridge.setPendingLegacyOverlay(false);
        assert.equal(egretContainer.rawStyle.zIndex, "");
        assert.equal(textInputContainer.rawStyle.zIndex, "");
        assert.equal(touchLayer.rawStyle.zIndex, "");

        // Active modal also elevates; uninstall resets inline z-index.
        surfaceBridge.setActiveLegacyModalPanelIds(["SomeLegacyModal"]);
        assert.equal(egretContainer.rawStyle.zIndex, "25");
        assert.equal(textInputContainer.rawStyle.zIndex, "26");
        assert.equal(touchLayer.rawStyle.zIndex, "27");

        uninstall();
        assert.equal(egretContainer.rawStyle.zIndex, "");
        assert.equal(textInputContainer.rawStyle.zIndex, "");
        assert.equal(touchLayer.rawStyle.zIndex, "");

        // Direct applyCanvasElevation(true) followed by resetForTest() resets cleanly.
        domHost.applyCanvasElevation(true);
        assert.equal(egretContainer.rawStyle.zIndex, "25");
        assert.equal(textInputContainer.rawStyle.zIndex, "26");
        assert.equal(touchLayer.rawStyle.zIndex, "27");

        domHost.resetForTest();
        assert.equal(egretContainer.rawStyle.zIndex, "");
        assert.equal(textInputContainer.rawStyle.zIndex, "");
        assert.equal(touchLayer.rawStyle.zIndex, "");

        // Null containers are safe no-ops.
        domHost.setRuntimeAdapterForTest({
            getEgretContainer        : () => null,
            getTextInputContainer    : () => null,
            getTransparentTouchLayer : () => null,
        });
        assert.doesNotThrow(() => domHost.applyCanvasElevation(true));
        assert.doesNotThrow(() => domHost.applyCanvasElevation(false));
    } finally {
        domHost.resetForTest();
        surfaceBridge.resetForTest();
    }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadInternalModules, loadLegacyInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(root, "src");

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return {
        promise : promise,
        resolve : resolve,
        reject  : reject,
    };
}

function createStubHandle(tag = "default", overrides = {}) {
    return Object.freeze({
        tag                       : tag,
        startLegacyApp            : async () => {},
        install                   : () => {},
        uninstallForTest          : () => {},
        getInstalledMode          : () => null,
        ensureLegacyEmbeddedReady : async () => {},
        openPanelById             : async () => true,
        closePanelById            : async () => true,
        checkIsPanelOpenById      : () => false,
        syncHybridSceneRoute      : async () => true,
        clearHybridScene          : async () => {},
        ...overrides,
    });
}

function createIsolatedLegacyRuntime(options = {}) {
    const reports = [];
    const warnings = [];
    const navListeners = new Set();
    const registryListeners = new Set();
    let currentRoute = options.initialRoute ?? { type : "Boot" };
    let routeOwnerFn = options.isRouteOwnedByReact ?? (() => false);
    let topLevelNavAccessed = false;
    let isEvaluating = true;

    const internal = {
        AppSessions_ClientErrorReporter : {
            reportBootstrapError : (stage, error) => {
                reports.push({
                    stage : stage,
                    error : error,
                });
                if (options.onReport) {
                    return options.onReport(stage, error);
                }
                return true;
            },
        },
        Logger : {
            warn : (...args) => {
                warnings.push(args);
            },
        },
        AppSessions_NavigationStore : new Proxy({
            getCurrentRoute : () => currentRoute,
            subscribe       : (listener) => {
                navListeners.add(listener);
                let isUnsubscribed = false;
                return () => {
                    if (isUnsubscribed) {
                        return;
                    }
                    isUnsubscribed = true;
                    navListeners.delete(listener);
                };
            },
        }, {
            get : (target, prop) => {
                if (isEvaluating) {
                    topLevelNavAccessed = true;
                }
                return target[prop];
            },
        }),
        UiBridges_PanelOverrideRegistry : {
            isRouteOwnedByReact : (route) => routeOwnerFn(route),
            subscribe           : (listener) => {
                registryListeners.add(listener);
                let isUnsubscribed = false;
                return () => {
                    if (isUnsubscribed) {
                        return;
                    }
                    isUnsubscribed = true;
                    registryListeners.delete(listener);
                };
            },
        },
        UiBridges_AppUiBridge : {
            getBaseHandlerToken : () => 0,
            setBaseHandler      : () => {},
            clearBaseHandler    : () => {},
        },
        UiBridges_WarUiBridge : {
            getBaseHandlerToken : () => 0,
            setBaseHandler      : () => {},
            clearBaseHandler    : () => {},
        },
    };
    const source = readFileSync(path.join(srcDir, "uiBridges", "LegacyRuntime.ts"), "utf8");
    const compiled = ts.transpileModule(source, {
        compilerOptions : {
            target : ts.ScriptTarget.ES2023,
            module : ts.ModuleKind.CommonJS,
        },
    }).outputText;
    const ctx = {
        exports : {},
        Error   : Error,
        Object  : Object,
        Promise : Promise,
        Set     : Set,
        WeakSet : WeakSet,
        Array   : Array,
        String  : String,
        require : (specifier) => {
            assert.match(specifier, /\/internal(?:\.ts)?$/);
            return internal;
        },
    };
    vm.runInNewContext(compiled, ctx);
    isEvaluating = false;
    assert.equal(topLevelNavAccessed, false, "LegacyRuntime must not access AppSessions_NavigationStore at module top level (TDZ guard)");

    const emitNav = () => {
        for (const listener of Array.from(navListeners)) {
            if (navListeners.has(listener)) {
                listener({ currentRoute : currentRoute });
            }
        }
    };
    const emitRegistry = () => {
        for (const listener of Array.from(registryListeners)) {
            if (registryListeners.has(listener)) {
                listener({});
            }
        }
    };

    return {
        runtime               : ctx.exports,
        reports               : reports,
        warnings              : warnings,
        getRoute              : () => currentRoute,
        setRoute              : (nextRoute) => {
            currentRoute = nextRoute;
            emitNav();
        },
        setRouteSilent        : (nextRoute) => {
            currentRoute = nextRoute;
        },
        emitNav               : emitNav,
        setRouteOwner         : (fn) => {
            routeOwnerFn = fn;
        },
        emitRegistry          : emitRegistry,
        getNavListenerCount   : () => navListeners.size,
        getRegistryListenerCount : () => registryListeners.size,
    };
}

function createNoDisplayContainer() {
    const rawStyle = {
        visibility    : "",
        pointerEvents : "",
    };
    const style = new Proxy(rawStyle, {
        set : (target, prop, value) => {
            if (prop === "display") {
                throw new Error(`DomHost must never mutate style.display (attempted: ${String(value)})`);
            }
            target[prop] = value;
            return true;
        },
        get : (target, prop) => {
            if (prop === "display") {
                return undefined;
            }
            return target[prop];
        },
    });
    return {
        style    : style,
        rawStyle : rawStyle,
    };
}

function createPanelManagerHarness() {
    const events = [];
    const addUiChildSnapshots = [];
    const layers = new Map();
    let surfaceBridgeRef = null;
    const getLayer = (layerId) => {
        if (!layers.has(layerId)) {
            const children = new Set();
            layers.set(layerId, {
                children   : children,
                addUiChild : (child) => {
                    const snap = surfaceBridgeRef?.getSnapshot();
                    addUiChildSnapshots.push({
                        panelId                 : child.panelConfig?.panelId ?? "?",
                        hasPendingLegacyOverlay : snap?.hasPendingLegacyOverlay ?? false,
                        shouldElevateCanvas     : snap?.shouldElevateCanvas ?? false,
                    });
                    events.push(`addUiChild:${child.panelConfig?.panelId ?? "?"}`);
                    children.add(child);
                },
                removeUiChild : (child) => {
                    events.push(`removeUiChild:${child.panelConfig?.panelId ?? "?"}`);
                    children.delete(child);
                },
            });
        }
        return layers.get(layerId);
    };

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
            getExisted : (value, code) => {
                if (value == null) {
                    throw new Error(`Expected value (code ${code})`);
                }
                return value;
            },
            newError : (message, code) => Object.assign(new Error(message), { code : code }),
        },
        Stages_StageManager    : { getLayer : getLayer },
        ResManager             : { getSkin : (skinName) => ({ skinName : skinName }) },
        Ui_Utils_UiSkinHelpers : { loadSkin : () => {} },
        Logger                 : {
            warn  : () => {},
            error : () => {},
        },
        Graphics_Constants : { DisplayLayerId : DisplayLayerId },
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts"],
        ["GamePanels_Manager", "gamePanels/Manager.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const ctx = {
            exports : {},
            console : console,
            Error   : Error,
            Map     : Map,
            Set     : Set,
            Array   : Array,
            Object  : Object,
            Boolean : Boolean,
            Promise : Promise,
            require : (specifier) => {
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
        if (name === "UiBridges_CanvasSurfaceBridge") {
            surfaceBridgeRef = ctx.exports;
        }
    }

    return {
        DisplayLayerId      : DisplayLayerId,
        events              : events,
        addUiChildSnapshots : addUiChildSnapshots,
        internal            : internal,
        manager             : internal.GamePanels_Manager,
        registry            : internal.UiBridges_PanelOverrideRegistry,
        surfaceBridge       : internal.UiBridges_CanvasSurfaceBridge,
    };
}

function createLegacyShellModeHarness(options = {}) {
    const calls = [];
    const activeLeaseOwners = new Set();
    const leaseAcquires = [];
    const leaseReleases = [];
    const screenAdapterModeCalls = [];
    const applyStageScaleCalls = [];
    const capturedSnapshots = [];
    const restoredSnapshots = [];
    const container = createNoDisplayContainer();
    let currentScreenAdapterMode = options.initialScreenAdapterMode ?? "legacyScaled";
    const stageScale = options.stageScale ?? 100;
    let cameraSnapshot = options.cameraSnapshot ?? null;
    const layers = new Map();
    const getLayer = (layerId) => {
        if (!layers.has(layerId)) {
            layers.set(layerId, {
                addUiChild    : () => {},
                removeUiChild : () => {},
            });
        }
        return layers.get(layerId);
    };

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

    let registeredLegacyModalBackHandler = null;
    let sceneSyncInstallCount = 0;
    let sceneSyncUnsubscribeCount = 0;
    let adapterInstallCount = 0;
    let adapterUninstallCount = 0;
    let coordinatorInitCount = 0;
    let coordinatorUninstallCount = 0;
    let stageScaleApplierCalls = [];
    let domHostInstallCount = 0;
    let domHostUninstallCount = 0;
    let ensureLegacyUiReadyCalls = 0;
    let ensureLegacyMainResourcesReadyCalls = 0;
    let bootstrapCalls = 0;
    let isBooted = options.isBooted ?? false;
    let syncRouteImpl = options.syncRouteImpl ?? (() => true);
    const syncRouteCalls = [];
    let clearSceneCalls = 0;

    const internal = {
        Graphics_Constants    : { DisplayLayerId : DisplayLayerId },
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
            getExisted : (v) => v,
            newError   : (m, c) => Object.assign(new Error(m), { code : c }),
        },
        Stages_StageManager : {
            getLayer             : getLayer,
            getScreenAdapterMode : () => currentScreenAdapterMode,
        },
        Stages_BoardHost : {
            captureCameraSnapshot : () => {
                capturedSnapshots.push(cameraSnapshot);
                calls.push("Stages_BoardHost.captureCameraSnapshot");
                return cameraSnapshot;
            },
            restoreCameraSnapshot : (snapshot) => {
                restoredSnapshots.push(snapshot);
                calls.push("Stages_BoardHost.restoreCameraSnapshot");
                return snapshot != null;
            },
        },
        ResManager : {
            getSkin           : () => ({}),
            setLegacySkinsUrl : () => {},
        },
        Ui_Utils_UiSkinHelpers : { loadSkin : () => {} },
        Logger                 : {
            warn  : () => {},
            error : () => {},
        },
        LocalData_Storage                   : { getStageScale : () => stageScale },
        AppSessions_LocalSettingsController : {
            setStageScaleApplier : (applier) => {
                stageScaleApplierCalls.push(applier);
                calls.push(applier ? "LocalSettingsController.setStageScaleApplier:fn" : "LocalSettingsController.setStageScaleApplier:null");
            },
        },
        AppSessions_NavigationBackController : {
            setLegacyModalBackHandler : (handler) => {
                registeredLegacyModalBackHandler = handler;
                calls.push("NavigationBackController.setLegacyModalBackHandler:fn");
                return () => {
                    if (registeredLegacyModalBackHandler === handler) {
                        registeredLegacyModalBackHandler = null;
                    }
                    calls.push("NavigationBackController.releaseLegacyModalBackHandler");
                };
            },
        },
        BaseWar_View_BwWarHudCoordinator : {
            init : () => {
                ++coordinatorInitCount;
                calls.push("BwWarHudCoordinator.init");
            },
            uninstallForTest : () => {
                ++coordinatorUninstallCount;
                calls.push("BwWarHudCoordinator.uninstallForTest");
            },
        },
        UiBridges_LegacyUiBridgeAdapter : {
            install : () => {
                ++adapterInstallCount;
                calls.push("LegacyUiBridgeAdapter.install");
            },
            uninstallForTest : () => {
                ++adapterUninstallCount;
                calls.push("LegacyUiBridgeAdapter.uninstallForTest");
            },
        },
        UiBridges_LegacyScenePanelSync : {
            install : () => {
                ++sceneSyncInstallCount;
                calls.push("LegacyScenePanelSync.install");
                return () => {
                    ++sceneSyncUnsubscribeCount;
                    calls.push("LegacyScenePanelSync.unsubscribe");
                };
            },
            syncRoute : (route) => {
                calls.push(`LegacyScenePanelSync.syncRoute:${route.type}`);
                syncRouteCalls.push(route);
                return syncRouteImpl(route);
            },
            clearScene : async () => {
                ++clearSceneCalls;
                calls.push("LegacyScenePanelSync.clearScene");
            },
        },
        UiBridges_MapPreviewBridge : {
            getSnapshot : () => ({
                isOpen        : false,
                isReady       : false,
                transformId   : 0,
                safeAreaStage : {
                    left : 0, right : 0, top : 0, bottom : 0, 
                },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        AppSessions_AppCore : {
            setUiReady : () => {},
            bootstrap  : async () => {
                ++bootstrapCalls;
                calls.push("AppCore.bootstrap");
            },
        },
        AppSessions_ClientErrorReporter : { reportBootstrapError : () => false },
        UiBridges_AppUiBridge           : { confirmAsync : async () => false },
        Helpers_InputGate               : {
            subscribePointerBlocked : () => () => {},
            isPointerBlocked        : () => false,
        },
        Ui_Components_UiTextInput : {
            blurActiveInput : () => false,
        },
    };

    const leaseCountsByOwner = new Map();
    internal.Stages_EgretHost = {
        acquireRenderLease : (owner) => {
            leaseAcquires.push(owner);
            calls.push(`acquireRenderLease:${owner}`);
            const prev = leaseCountsByOwner.get(owner) ?? 0;
            leaseCountsByOwner.set(owner, prev + 1);
            activeLeaseOwners.add(owner);
            internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(activeLeaseOwners.size > 0);
            let released = false;
            return () => {
                if (released) {
                    return;
                }
                released = true;
                leaseReleases.push(owner);
                calls.push(`releaseRenderLease:${owner}`);
                const next = (leaseCountsByOwner.get(owner) ?? 1) - 1;
                if (next <= 0) {
                    leaseCountsByOwner.delete(owner);
                    activeLeaseOwners.delete(owner);
                } else {
                    leaseCountsByOwner.set(owner, next);
                }
                internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(activeLeaseOwners.size > 0);
            };
        },
        isBooted             : () => isBooted,
        boot                 : async () => ({}),
        setScreenAdapterMode : (mode) => {
            currentScreenAdapterMode = mode;
            screenAdapterModeCalls.push(mode);
            calls.push(`Stages_EgretHost.setScreenAdapterMode:${mode}`);
        },
        applyStageScale : (scale) => {
            applyStageScaleCalls.push(scale);
            calls.push(`Stages_EgretHost.applyStageScale:${scale}`);
        },
        ensureLegacyUiReady : async () => {
            ++ensureLegacyUiReadyCalls;
            calls.push("Stages_EgretHost.ensureLegacyUiReady");
        },
        ensureLegacyMainResourcesReady : async () => {
            ++ensureLegacyMainResourcesReadyCalls;
            calls.push("Stages_EgretHost.ensureLegacyMainResourcesReady");
        },
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts"],
        ["GamePanels_Manager", "gamePanels/Manager.ts"],
        ["Stages_DomHost", "stages/DomHost.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const ctx = {
            exports : {},
            console : {
                ...console,
                error : () => {},
                warn  : () => {},
            },
            Error   : Error,
            Map     : Map,
            Set     : Set,
            Array   : Array,
            Object  : Object,
            Boolean : Boolean,
            Promise : Promise,
            require : (specifier) => {
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
    }

    const domHost = internal.Stages_DomHost;
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => container,
        getLoadingText    : () => null,
        createButton      : () => null,
    });
    const origDomHostInstall = domHost.install;
    domHost.install = (opts) => {
        ++domHostInstallCount;
        calls.push("Stages_DomHost.install");
        const unsub = origDomHostInstall(opts);
        return () => {
            ++domHostUninstallCount;
            calls.push("Stages_DomHost.uninstall");
            unsub();
        };
    };

    const shellCompiled = ts.transpileModule(
        readFileSync(path.join(srcDir, "uiBridges", "LegacyUiShell.ts"), "utf8"),
        {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        },
    ).outputText;
    const shellCtx = {
        exports : {},
        console : {
            ...console,
            error : () => {},
            warn  : () => {},
        },
        Error   : Error,
        Object  : Object,
        Promise : Promise,
        require : (specifier) => {
            if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                return { default : "/assets/AllSkins-mock.json" };
            }
            assert.match(specifier, /\/internalLegacy(?:\.ts)?$/);
            return internal;
        },
    };
    vm.runInNewContext(shellCompiled, shellCtx);

    return {
        DisplayLayerId                      : DisplayLayerId,
        calls                               : calls,
        container                           : container,
        activeLeaseOwners                   : activeLeaseOwners,
        leaseAcquires                       : leaseAcquires,
        leaseReleases                       : leaseReleases,
        domHost                             : domHost,
        manager                             : internal.GamePanels_Manager,
        registry                            : internal.UiBridges_PanelOverrideRegistry,
        surfaceBridge                       : internal.UiBridges_CanvasSurfaceBridge,
        shell                               : shellCtx.exports,
        getRegisteredLegacyModalBackHandler : () => registeredLegacyModalBackHandler,
        getSceneSyncInstallCount            : () => sceneSyncInstallCount,
        getSceneSyncUnsubscribeCount        : () => sceneSyncUnsubscribeCount,
        getAdapterInstallCount              : () => adapterInstallCount,
        getAdapterUninstallCount            : () => adapterUninstallCount,
        getCoordinatorInitCount             : () => coordinatorInitCount,
        getCoordinatorUninstallCount        : () => coordinatorUninstallCount,
        getStageScaleApplierCalls           : () => stageScaleApplierCalls,
        getDomHostInstallCount              : () => domHostInstallCount,
        getDomHostUninstallCount            : () => domHostUninstallCount,
        getEnsureLegacyUiReadyCalls         : () => ensureLegacyUiReadyCalls,
        getEnsureLegacyMainResourcesCalls   : () => ensureLegacyMainResourcesReadyCalls,
        getBootstrapCalls                   : () => bootstrapCalls,
        setIsBootedForTest                  : (v) => {
            isBooted = v;
        },
        setSyncRouteImpl                    : (fn) => {
            syncRouteImpl = fn;
        },
        syncRouteCalls                      : syncRouteCalls,
        getClearSceneCalls                  : () => clearSceneCalls,
        getScreenAdapterMode                : () => currentScreenAdapterMode,
        setScreenAdapterModeForTest         : (mode) => {
            currentScreenAdapterMode = mode;
        },
        setCameraSnapshotForTest : (snapshot) => {
            cameraSnapshot = snapshot;
        },
        screenAdapterModeCalls : screenAdapterModeCalls,
        applyStageScaleCalls   : applyStageScaleCalls,
        capturedSnapshots      : capturedSnapshots,
        restoredSnapshots      : restoredSnapshots,
    };
}

test("UiBridges_LegacyRuntime handles real Core init, token-safe unregister, single-flight ensureLegacyLoaded, and snapshots", async () => {
    const load = await loadInternalModules();
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;

    try {
        lr.resetForTest();
        const s0 = lr.getSnapshot();
        assert.equal(Object.is(s0, lr.getSnapshot()), true);
        assert.equal(Object.isFrozen(s0), true);
        assert.deepEqual({ ...s0 }, {
            status                  : "idle",
            hasHandle               : false,
            lastErrorMessage        : null,
            hybridSceneStatus       : "idle",
            hybridSceneErrorMessage : null,
            revision                : 0,
        });
        assert.equal(lr.hasHandle(), false);
        assert.equal(lr.getHandle(), null);
        assert.throws(() => lr.requireHandle(), /Legacy runtime handle is not registered/);

        const snapshots = [];
        const unsubscribe = lr.subscribe((snap) => {
            snapshots.push(snap);
            if (snap.status === "loaded" && snapshots.length === 1) {
                unsubscribe();
            }
        });

        const handleA = createStubHandle("A");
        const handleB = createStubHandle("B");
        const unregA = lr.registerHandle(handleA);
        assert.equal(lr.hasHandle(), true);
        assert.equal(lr.getHandle(), handleA);
        assert.equal(lr.requireHandle(), handleA);
        assert.equal(lr.getSnapshot().status, "loaded");
        assert.equal(lr.getSnapshot().hasHandle, true);
        assert.equal(lr.getSnapshot().lastErrorMessage, null);
        assert.equal(lr.getSnapshot().revision, 1);
        assert.equal(snapshots.length, 1);

        // Unsubscribed inside callback; idempotent re-unsubscribe does not throw or notify.
        unsubscribe();
        const observed = [];
        const unsub2 = lr.subscribe((snap) => {
            observed.push(snap);
        });

        const unregB = lr.registerHandle(handleB);
        // Stale unregister callback must not clear handleB or emit state change.
        const revBeforeStale = lr.getSnapshot().revision;
        unregA();
        assert.equal(lr.hasHandle(), true);
        assert.equal(lr.requireHandle(), handleB);
        assert.equal(lr.getSnapshot().revision, revBeforeStale);

        // Active unregister transitions back to idle and is idempotent.
        unregB();
        unregB();
        assert.equal(lr.hasHandle(), false);
        assert.equal(lr.getHandle(), null);
        assert.equal(lr.getSnapshot().status, "idle");
        assert.equal(lr.getSnapshot().hasHandle, false);
        assert.equal(observed.map((s) => s.status).join(","), "idle");

        // Fast-path skips loader when handle is already registered.
        let loaderCalls = 0;
        lr.registerLegacyLoader(async () => {
            ++loaderCalls;
            return handleA;
        });
        const unregFast = lr.registerHandle(handleB);
        const fastHandle = await lr.ensureLegacyLoaded();
        assert.equal(fastHandle, handleB);
        assert.equal(loaderCalls, 0);
        unregFast();

        // Single-flight concurrent calls share the exact same Promise.
        const d1 = createDeferred();
        lr.registerLegacyLoader(() => {
            ++loaderCalls;
            return d1.promise;
        });
        const p1 = lr.ensureLegacyLoaded();
        const p2 = lr.ensureLegacyLoaded();
        assert.equal(p1, p2);
        assert.equal(loaderCalls, 1);
        assert.equal(lr.getSnapshot().status, "loading");

        // Unregistering while an in-flight load is active keeps status as "loading".
        const unregDuringLoad = lr.registerHandle(handleA);
        assert.equal(lr.getSnapshot().status, "loaded");
        unregDuringLoad();
        assert.equal(lr.getSnapshot().status, "loading");

        // Loader self-registering before resolve remains idempotent.
        lr.registerHandle(handleB);
        d1.resolve(handleB);
        const [r1, r2] = await Promise.all([p1, p2]);
        assert.equal(r1, handleB);
        assert.equal(r2, handleB);
        assert.equal(lr.getSnapshot().status, "loaded");
        assert.equal(lr.requireHandle(), handleB);

        unsub2();
        unsub2();
    } finally {
        lr.resetForTest();
    }
});

test("UiBridges_LegacyRuntime reports legacyChunk failures once, handles sync/async/primitive/null errors, telemetry throws, and resetForTest", async () => {
    const { runtime, reports } = createIsolatedLegacyRuntime();
    const observed = [];
    const unsubscribe = runtime.subscribe((snap) => {
        observed.push(snap);
    });

    try {
        // Missing loader rejects without reporting legacyChunk or leaving idle.
        await assert.rejects(() => runtime.ensureLegacyLoaded(), /Legacy loader is not registered/);
        assert.equal(reports.length, 0);
        assert.equal(runtime.getSnapshot().status, "idle");

        // Loader resolving null rejects, sets error, reports & marks legacyChunk, and clears in-flight slot.
        runtime.registerLegacyLoader(async () => null);
        let nullErr = null;
        await assert.rejects(
            () => runtime.ensureLegacyLoaded(),
            (err) => {
                nullErr = err;
                return /resolved without a valid runtime handle/.test(err.message);
            },
        );
        assert.equal(runtime.getSnapshot().status, "error");
        assert.equal(runtime.isReportedLegacyChunkError(nullErr), true);
        assert.equal(runtime.isReportedLegacyChunkError(new Error("unrelated")), false);
        assert.equal(reports.length, 1);
        assert.equal(reports[0].stage, "legacyChunk");
        assert.equal(reports[0].error, nullErr);

        // Synchronous throw preserves exact error, reports & marks legacyChunk, and clears slot for retry.
        const syncErr = new Error("sync legacy chunk boom");
        runtime.registerLegacyLoader(() => {
            throw syncErr;
        });
        await assert.rejects(() => runtime.ensureLegacyLoaded(), (err) => err === syncErr);
        assert.equal(runtime.getSnapshot().status, "error");
        assert.equal(runtime.getSnapshot().lastErrorMessage, "sync legacy chunk boom");
        assert.equal(runtime.isReportedLegacyChunkError(syncErr), true);
        assert.equal(reports.length, 2);
        assert.equal(reports[1].error, syncErr);

        // Primitive string error rejection is tracked accurately and cleared once a later load succeeds.
        const primitiveErr = "primitive-chunk-404";
        runtime.registerLegacyLoader(async () => {
            throw primitiveErr;
        });
        await assert.rejects(() => runtime.ensureLegacyLoaded(), (err) => err === primitiveErr);
        assert.equal(runtime.getSnapshot().status, "error");
        assert.equal(runtime.getSnapshot().lastErrorMessage, "primitive-chunk-404");
        assert.equal(runtime.isReportedLegacyChunkError(primitiveErr), true);
        assert.equal(runtime.isReportedLegacyChunkError("other"), false);
        assert.equal(reports.length, 3);
        assert.equal(reports[2].error, primitiveErr);

        const handleA = createStubHandle("retry-ok");
        runtime.registerLegacyLoader(async () => handleA);
        const recovered = await runtime.ensureLegacyLoaded();
        assert.equal(recovered, handleA);
        assert.equal(runtime.getSnapshot().status, "loaded");
        assert.equal(runtime.getSnapshot().lastErrorMessage, null);
        assert.equal(runtime.isReportedLegacyChunkError(primitiveErr), false);

        // Stale in-flight failure after resetForTest must not clobber state or report telemetry.
        const staleDeferred = createDeferred();
        const freshDeferred = createDeferred();
        const handleFresh = createStubHandle("fresh");
        runtime.resetForTest();
        runtime.registerLegacyLoader(() => staleDeferred.promise);
        const stalePromise = runtime.ensureLegacyLoaded();
        const reportsBeforeReset = reports.length;
        const staleErr = new Error("stale-chunk-err");

        runtime.resetForTest();
        assert.equal(runtime.getSnapshot().revision, 0);
        assert.equal(runtime.getSnapshot().status, "idle");
        runtime.registerLegacyLoader(() => freshDeferred.promise);
        const freshPromise = runtime.ensureLegacyLoaded();

        staleDeferred.reject(staleErr);
        await assert.rejects(() => stalePromise, (err) => err === staleErr);
        assert.equal(reports.length, reportsBeforeReset);
        assert.equal(runtime.getSnapshot().status, "loading");

        freshDeferred.resolve(handleFresh);
        await freshPromise;
        assert.equal(runtime.requireHandle(), handleFresh);
        assert.equal(runtime.getSnapshot().status, "loaded");
        assert.equal(observed.some((s) => s.status === "error"), true);
    } finally {
        unsubscribe();
        runtime.resetForTest();
    }

    // Telemetry throw must never mask the original chunk error.
    const telemetryBoom = createIsolatedLegacyRuntime({
        onReport : () => {
            throw new Error("telemetry unavailable");
        },
    });
    const origErr = new Error("original-legacy-404");
    telemetryBoom.runtime.registerLegacyLoader(async () => {
        throw origErr;
    });
    await assert.rejects(() => telemetryBoom.runtime.ensureLegacyLoaded(), (err) => err === origErr);
    assert.equal(telemetryBoom.runtime.isReportedLegacyChunkError(origErr), true);
    assert.equal(telemetryBoom.runtime.getSnapshot().status, "error");
    assert.equal(telemetryBoom.runtime.getSnapshot().lastErrorMessage, "original-legacy-404");
});

test("GamePanels_Manager tracks pending and running legacy panel counts without dip, leak, or override pollution", async () => {
    const h = createPanelManagerHarness();
    const counts = [];
    const unsubscribe = h.manager.subscribeActiveLegacyPanelCount((count) => {
        counts.push(count);
    });

    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);

    const makePanelClass = (hooks) => class FakePanel {
        setPanelConfig(config) {
            this.panelConfig = config;
        }
        setOpenData(data) {
            this.openData = data;
        }
        triggerBackAsEscape() {
            return "consumed";
        }
        open() {
            return hooks.open ? hooks.open(this) : Promise.resolve();
        }
        applyOpenData() {
            return hooks.applyOpenData ? hooks.applyOpenData(this) : Promise.resolve();
        }
        close() {
            return hooks.close ? hooks.close(this) : Promise.resolve();
        }
    };

    const createOpenDeferred = createDeferred();
    const createCloseDeferred = createDeferred();
    const cachedOpenDeferred = createDeferred();
    const cachedCloseDeferred = createDeferred();
    let isSecondCachedOpen = false;
    let openFailureDeferred = null;

    const cachedCfg = {
        panelId : "CachedLegacyPanel",
        cls     : makePanelClass({
            open : () => {
                if (!isSecondCachedOpen) {
                    return createOpenDeferred.promise;
                }
                if (openFailureDeferred != null) {
                    return openFailureDeferred.promise;
                }
                return cachedOpenDeferred.promise;
            },
            close : () => (isSecondCachedOpen ? cachedCloseDeferred.promise : createCloseDeferred.promise),
        }),
        skinName  : "cached.exml",
        layer     : h.DisplayLayerId.Hud1,
        needCache : true,
    };

    // 1. openViaCreatePanel pending phase increments immediately (before open() resolves) and transitions 1 -> 1 with zero dip.
    const openCreatePromise = h.manager.openPanel(cachedCfg, { step : 1 });
    await Promise.resolve();
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1]);

    createOpenDeferred.resolve();
    await openCreatePromise;
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1]);

    // 2. Refreshing an already-running panel keeps count at 1 without extra notification.
    await h.manager.openPanel(cachedCfg, { step : 2 });
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1]);

    // 3. closePanel keeps count 1 while close() is pending, drops to 0 only after removeUiChild runs.
    const closeCreatePromise = h.manager.closePanel(cachedCfg);
    await Promise.resolve();
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1]);

    createCloseDeferred.resolve();
    await closeCreatePromise;
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);
    assert.deepEqual(counts, [1, 0]);
    assert.equal(h.events.at(-1), "removeUiChild:CachedLegacyPanel");

    // 4. openViaCachedPanel pending phase increments to 1 immediately and transitions 1 -> 1 with zero dip.
    isSecondCachedOpen = true;
    const openCachedPromise = h.manager.openPanel(cachedCfg, { step : 3 });
    await Promise.resolve();
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1, 0, 1]);

    cachedOpenDeferred.resolve();
    await openCachedPromise;
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    assert.deepEqual(counts, [1, 0, 1]);

    const closeCachedPromise = h.manager.closePanel(cachedCfg);
    cachedCloseDeferred.resolve();
    await closeCachedPromise;
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);
    assert.deepEqual(counts, [1, 0, 1, 0]);

    // 5. Open failure in openViaCachedPanel cleans up _pendingLegacyOpenCount in finally (no leak).
    openFailureDeferred = createDeferred();
    const failingCachedPromise = h.manager.openPanel(cachedCfg, { step : 4 });
    await Promise.resolve();
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);
    openFailureDeferred.reject(new Error("cached-open-boom"));
    await assert.rejects(() => failingCachedPromise, /cached-open-boom/);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);
    assert.deepEqual(counts, [1, 0, 1, 0, 1, 0]);
    openFailureDeferred = null;

    // 6. Open failure in openViaCreatePanel cleans up _pendingLegacyOpenCount in finally (no leak).
    const failCreateCfg = {
        panelId  : "FailCreatePanel",
        cls      : makePanelClass({ open : () => Promise.reject(new Error("create-open-boom")) }),
        skinName : "fail.exml",
        layer    : h.DisplayLayerId.Hud1,
    };
    await assert.rejects(() => h.manager.openPanel(failCreateCfg, undefined), /create-open-boom/);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);
    assert.deepEqual(counts, [1, 0, 1, 0, 1, 0, 1, 0]);

    // 7. createPanel constructor failure before addUiChild leaves count at 0 with zero notification.
    const countsBeforeCtorFail = counts.length;
    const ctorFailCfg = {
        panelId : "CtorFailPanel",
        cls     : class BrokenPanel {
            constructor() {
                throw new Error("ctor-boom");
            }
        },
        skinName : "broken.exml",
        layer    : h.DisplayLayerId.Hud1,
    };
    await assert.rejects(() => h.manager.openPanel(ctorFailCfg, undefined), /ctor-boom/);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);
    assert.equal(counts.length, countsBeforeCtorFail);

    // 8. Multiple concurrent panels + Bottom/exempt legacy panels count, override panels do not.
    h.manager.setYieldExemptPanelIds(["BroadcastPanel"]);
    const bottomCfg = {
        panelId  : "BottomBgPanel",
        cls      : makePanelClass({}),
        skinName : "bottom.exml",
        layer    : h.DisplayLayerId.Bottom,
    };
    const exemptCfg = {
        panelId  : "BroadcastPanel",
        cls      : makePanelClass({}),
        skinName : "broadcast.exml",
        layer    : h.DisplayLayerId.Notify0,
    };
    const overrideCfg = {
        panelId  : "ReactOverridePanel",
        cls      : makePanelClass({}),
        skinName : "override.exml",
        layer    : h.DisplayLayerId.Hud2,
    };
    h.registry.registerOverride("ReactOverridePanel", {
        open  : () => {},
        close : () => {},
    });

    await h.manager.openPanel(overrideCfg, undefined);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);

    await h.manager.openPanel(bottomCfg, undefined);
    await h.manager.openPanel(exemptCfg, undefined);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 2);

    // Live-switching open legacy panel to override closes it and decrements count to 1.
    h.registry.registerOverride("BroadcastPanel", {
        open  : () => {},
        close : () => {},
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(h.manager.getActiveLegacyPanelCount(), 1);

    await h.manager.closePanel(bottomCfg);
    assert.equal(h.manager.getActiveLegacyPanelCount(), 0);

    // 9. Re-entrant unsubscribe inside listener is safe and idempotent.
    const reentrantCounts = [];
    const unsubReentrant = h.manager.subscribeActiveLegacyPanelCount((count) => {
        reentrantCounts.push(count);
        unsubReentrant();
    });
    const extraCfg = {
        panelId  : "ExtraPanel",
        cls      : makePanelClass({}),
        skinName : "extra.exml",
        layer    : h.DisplayLayerId.Hud0,
    };
    await h.manager.openPanel(extraCfg, undefined);
    await h.manager.closePanel(extraCfg);
    assert.deepEqual(reentrantCounts, [1]);
    unsubReentrant();
    unsubscribe();
    unsubscribe();
});

test("LegacyUiShell supports hybrid dynamic render lease, full/hybrid mode isolation, ensureLegacyEmbeddedReady, and createLegacyRuntimeHandle", async () => {
    const h = createLegacyShellModeHarness();
    const uninstallExternalDomHost = h.domHost.install();

    const makePanelClass = (hooks) => class FakePanel {
        setPanelConfig(config) {
            this.panelConfig = config;
        }
        setOpenData(data) {
            this.openData = data;
        }
        triggerBackAsEscape() {
            return "consumed";
        }
        open() {
            return hooks.open ? hooks.open() : Promise.resolve();
        }
        applyOpenData() {
            return Promise.resolve();
        }
        close() {
            return hooks.close ? hooks.close() : Promise.resolve();
        }
    };

    try {
        assert.equal(h.shell.getInstalledMode(), null);
        h.shell.install({ mode : "hybrid" });
        assert.equal(h.shell.getInstalledMode(), "hybrid");

        // Hybrid skips DomHost, SceneSync, WarHudCoordinator, and StageScaleApplier.
        assert.equal(h.getDomHostInstallCount(), 1);
        assert.equal(h.getSceneSyncInstallCount(), 0);
        assert.equal(h.getCoordinatorInitCount(), 0);
        assert.equal(h.getStageScaleApplierCalls().length, 0);
        assert.equal(h.getAdapterInstallCount(), 1);
        assert.equal(typeof h.getRegisteredLegacyModalBackHandler(), "function");

        // Idle hybrid holds no render lease and keeps canvas hidden.
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        assert.equal(h.surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(h.container.rawStyle.visibility, "hidden");
        assert.equal(h.container.rawStyle.pointerEvents, "none");

        // Calling install({ mode: "full" }) while already installed in hybrid is an idempotent no-op.
        h.shell.install({ mode : "full" });
        assert.equal(h.shell.getInstalledMode(), "hybrid");
        assert.equal(h.getCoordinatorInitCount(), 0);

        // Overridden panel never acquires legacy-ui-hybrid lease.
        h.registry.registerOverride("MigratedOnlyPanel", {
            open  : () => {},
            close : () => {},
        });
        await h.manager.openPanel({
            panelId  : "MigratedOnlyPanel",
            cls      : makePanelClass({}),
            skinName : "migrated.exml",
            layer    : h.DisplayLayerId.Hud1,
        }, undefined);
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        assert.equal(h.surfaceBridge.getSnapshot().isCanvasActive, false);

        // Pending open() immediately acquires legacy-ui-hybrid and shows canvas.
        const open1 = createDeferred();
        const close1 = createDeferred();
        const panel1Cfg = {
            panelId : "LegacyHybrid1",
            cls     : makePanelClass({
                open  : () => open1.promise,
                close : () => close1.promise,
            }),
            skinName : "h1.exml",
            layer    : h.DisplayLayerId.Hud1,
        };
        const p1Open = h.manager.openPanel(panel1Cfg, undefined);
        await Promise.resolve();
        assert.deepEqual(Array.from(h.activeLeaseOwners), ["legacy-ui-hybrid"]);
        assert.equal(h.leaseAcquires.length, 1);
        assert.equal(h.leaseReleases.length, 0);
        assert.equal(h.surfaceBridge.getSnapshot().isCanvasActive, true);
        assert.equal(h.container.rawStyle.visibility, "visible");
        assert.equal(h.container.rawStyle.pointerEvents, "auto");

        // Completing open keeps the single lease continuously held without churn.
        open1.resolve();
        await p1Open;
        assert.equal(h.leaseAcquires.length, 1);
        assert.equal(h.leaseReleases.length, 0);

        // Opening a second panel does not acquire a duplicate lease.
        const panel2Cfg = {
            panelId  : "LegacyHybrid2",
            cls      : makePanelClass({}),
            skinName : "h2.exml",
            layer    : h.DisplayLayerId.Hud1,
        };
        await h.manager.openPanel(panel2Cfg, undefined);
        assert.equal(h.leaseAcquires.length, 1);
        assert.equal(h.leaseReleases.length, 0);

        // Closing one of two panels keeps the lease held.
        await h.manager.closePanel(panel2Cfg);
        assert.deepEqual(Array.from(h.activeLeaseOwners), ["legacy-ui-hybrid"]);
        assert.equal(h.leaseReleases.length, 0);

        // Closing final panel holds lease while close() is pending, releases only once closed.
        const p1Close = h.manager.closePanel(panel1Cfg);
        await Promise.resolve();
        assert.deepEqual(Array.from(h.activeLeaseOwners), ["legacy-ui-hybrid"]);
        close1.resolve();
        await p1Close;
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        assert.equal(h.leaseReleases.length, 1);
        assert.equal(h.surfaceBridge.getSnapshot().isCanvasActive, false);
        assert.equal(h.container.rawStyle.visibility, "hidden");
        assert.equal(h.container.rawStyle.pointerEvents, "none");

        // Failed panel open acquires during pending and releases back to idle on rejection.
        const failPanelCfg = {
            panelId  : "LegacyHybridFail",
            cls      : makePanelClass({ open : () => Promise.reject(new Error("hybrid-open-fail")) }),
            skinName : "hf.exml",
            layer    : h.DisplayLayerId.Hud1,
        };
        await assert.rejects(() => h.manager.openPanel(failPanelCfg, undefined), /hybrid-open-fail/);
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        assert.equal(h.surfaceBridge.getSnapshot().isCanvasActive, false);

        // uninstallForTest in hybrid unsubscribes active panel listener and does not tear down uninstalled systems or external DomHost.
        h.shell.uninstallForTest();
        assert.equal(h.shell.getInstalledMode(), null);
        assert.equal(h.getCoordinatorUninstallCount(), 0);
        assert.equal(h.getSceneSyncUnsubscribeCount(), 0);
        assert.equal(h.getStageScaleApplierCalls().length, 0);
        assert.equal(h.getAdapterUninstallCount(), 1);
        assert.equal(h.getDomHostUninstallCount(), 0);
        assert.equal(h.domHost.isInstalled(), true);

        // Opening a panel while uninstalled does not acquire a lease.
        await h.manager.openPanel(panel2Cfg, undefined);
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);

        // Installing hybrid while a legacy panel is ALREADY open acquires legacy-ui-hybrid immediately.
        await h.shell.ensureLegacyEmbeddedReady();
        assert.equal(h.shell.getInstalledMode(), "hybrid");
        assert.deepEqual(Array.from(h.activeLeaseOwners), ["legacy-ui-hybrid"]);
        assert.equal(h.getEnsureLegacyUiReadyCalls(), 1);
        assert.equal(h.getBootstrapCalls(), 0);
        assert.equal(h.getEnsureLegacyMainResourcesCalls(), 0);

        // Uninstalling hybrid while a lease is held releases legacy-ui-hybrid and preserves external DomHost.
        h.shell.uninstallForTest();
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        assert.equal(h.domHost.isInstalled(), true);

        // createLegacyRuntimeHandle returns a frozen handle delegating to the shell exports.
        const handle = h.shell.createLegacyRuntimeHandle();
        assert.equal(Object.isFrozen(handle), true);
        assert.equal(handle.startLegacyApp, h.shell.startLegacyApp);
        assert.equal(handle.install, h.shell.install);
        assert.equal(handle.uninstallForTest, h.shell.uninstallForTest);
        assert.equal(handle.getInstalledMode, h.shell.getInstalledMode);
        assert.equal(handle.ensureLegacyEmbeddedReady, h.shell.ensureLegacyEmbeddedReady);
        assert.equal(handle.openPanelById, h.shell.openPanelById);
        assert.equal(handle.closePanelById, h.shell.closePanelById);
        assert.equal(handle.checkIsPanelOpenById, h.shell.checkIsPanelOpenById);
        assert.equal(handle.syncHybridSceneRoute, h.shell.syncHybridSceneRoute);
        assert.equal(handle.clearHybridScene, h.shell.clearHybridScene);
    } finally {
        h.shell.uninstallForTest();
        uninstallExternalDomHost();
        h.domHost.resetForTest();
    }
});

test("UiBridges_LegacyRuntime panel facade lazy-loads on open, preserves full mode, and keeps close/checkIsOpen zero-download", async () => {
    const { runtime } = createIsolatedLegacyRuntime();
    const calls = [];
    let loaderCalls = 0;
    let installedMode = null;

    const handle = createStubHandle("facade", {
        getInstalledMode          : () => installedMode,
        ensureLegacyEmbeddedReady : async () => {
            calls.push("ensureLegacyEmbeddedReady");
            installedMode = "hybrid";
        },
        openPanelById : async (panelId, openData) => {
            calls.push(["openPanelById", panelId, openData]);
            return panelId !== "UnknownPanel";
        },
        closePanelById : async (panelId) => {
            calls.push(["closePanelById", panelId]);
            return panelId !== "UnknownPanel";
        },
        checkIsPanelOpenById : (panelId) => {
            calls.push(["checkIsPanelOpenById", panelId]);
            return panelId === "LobbyPanel";
        },
    });

    runtime.registerLegacyLoader(async () => {
        ++loaderCalls;
        return handle;
    });

    try {
        // Invalid/empty panelId short-circuits without loading the legacy chunk.
        assert.equal(await runtime.openLegacyPanelUnsafe(""), false);
        assert.equal(await runtime.closeLegacyPanel(""), false);
        assert.equal(runtime.checkIsLegacyPanelOpen(""), false);
        assert.equal(loaderCalls, 0);

        // close/checkIsOpen before legacy chunk is loaded must NOT trigger loader.
        assert.equal(await runtime.closeLegacyPanel("LobbyPanel"), false);
        assert.equal(runtime.checkIsLegacyPanelOpen("LobbyPanel"), false);
        assert.equal(loaderCalls, 0);

        // openLegacyPanel loads chunk, ensures embedded ready in non-full mode, and delegates.
        assert.equal(await runtime.openLegacyPanel("LobbyPanel"), true);
        assert.equal(loaderCalls, 1);
        assert.deepEqual(calls, [
            "ensureLegacyEmbeddedReady",
            ["openPanelById", "LobbyPanel", undefined],
        ]);

        // Subsequent open when already in "hybrid" still calls ensureLegacyEmbeddedReady and passes openData.
        calls.length = 0;
        assert.equal(await runtime.openLegacyPanel("UserPanel", { userId : 42 }), true);
        assert.equal(loaderCalls, 1);
        assert.deepEqual(calls, [
            "ensureLegacyEmbeddedReady",
            ["openPanelById", "UserPanel", { userId : 42 }],
        ]);

        // When mode is "full", openLegacyPanelUnsafe must NOT downgrade via ensureLegacyEmbeddedReady.
        calls.length = 0;
        installedMode = "full";
        assert.equal(await runtime.openLegacyPanelUnsafe("UnknownPanel", { foo : 1 }), false);
        assert.deepEqual(calls, [
            ["openPanelById", "UnknownPanel", { foo : 1 }],
        ]);

        // Once loaded, closeLegacyPanel and checkIsLegacyPanelOpen delegate to handle.
        calls.length = 0;
        assert.equal(runtime.checkIsLegacyPanelOpen("LobbyPanel"), true);
        assert.equal(runtime.checkIsLegacyPanelOpen("UserPanel"), false);
        assert.equal(await runtime.closeLegacyPanel("LobbyPanel"), true);
        assert.equal(await runtime.closeLegacyPanel("UnknownPanel"), false);
        assert.deepEqual(calls, [
            ["checkIsPanelOpenById", "LobbyPanel"],
            ["checkIsPanelOpenById", "UserPanel"],
            ["closePanelById", "LobbyPanel"],
            ["closePanelById", "UnknownPanel"],
        ]);
    } finally {
        runtime.resetForTest();
    }
});

test("LegacyUiShell.openPanelById/closePanelById/checkIsPanelOpenById handle boot check, unknown IDs, and prototype keys", async () => {
    const events = [];
    const openedPanels = new Set();
    let isBooted = false;
    const fakeDict = {
        LobbyPanel : { panelId : "LobbyPanel" },
        UserPanel  : { panelId : "UserPanel" },
    };

    const internal = {
        GamePanels_Dict : {
            getDict : () => fakeDict,
        },
        GamePanels_Manager : {
            openPanel : async (config, openData) => {
                events.push(["openPanel", config.panelId, openData]);
                openedPanels.add(config.panelId);
            },
            closePanel : async (config) => {
                events.push(["closePanel", config.panelId]);
                openedPanels.delete(config.panelId);
            },
            checkIsPanelOpen : (config) => openedPanels.has(config.panelId),
        },
        Stages_EgretHost : {
            isBooted            : () => isBooted,
            ensureLegacyUiReady : async () => {
                events.push("ensureLegacyUiReady");
                isBooted = true;
            },
        },
        Logger : {
            warn  : (msg) => events.push(["warn", msg]),
            error : () => {},
        },
        ResManager : {
            setLegacySkinsUrl : () => {},
        },
    };

    const compiled = ts.transpileModule(
        readFileSync(path.join(srcDir, "uiBridges", "LegacyUiShell.ts"), "utf8"),
        {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        },
    ).outputText;
    const ctx = {
        exports : {},
        console : console,
        Error   : Error,
        Object  : Object,
        Promise : Promise,
        require : (specifier) => {
            if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                return { default : "/assets/AllSkins-mock.json" };
            }
            assert.match(specifier, /\/internalLegacy(?:\.ts)?$/);
            return internal;
        },
    };
    vm.runInNewContext(compiled, ctx);
    const shell = ctx.exports;

    // Unknown and prototype-chain keys must warn and return false without booting.
    for (const badId of ["", "DoesNotExist", "toString", "__proto__", "constructor"]) {
        assert.equal(await shell.openPanelById(badId, undefined), false);
        assert.equal(await shell.closePanelById(badId), false);
        assert.equal(shell.checkIsPanelOpenById(badId), false);
    }
    assert.equal(isBooted, false);

    // Valid open before boot triggers ensureLegacyUiReady once, then skips when already booted.
    events.length = 0;
    assert.equal(await shell.openPanelById("LobbyPanel", undefined), true);
    assert.equal(shell.checkIsPanelOpenById("LobbyPanel"), true);
    assert.equal(await shell.openPanelById("UserPanel", { userId : 7 }), true);
    assert.equal(shell.checkIsPanelOpenById("UserPanel"), true);
    assert.equal(await shell.closePanelById("LobbyPanel"), true);
    assert.equal(shell.checkIsPanelOpenById("LobbyPanel"), false);
    assert.deepEqual(events, [
        "ensureLegacyUiReady",
        ["openPanel", "LobbyPanel", undefined],
        ["openPanel", "UserPanel", { userId : 7 }],
        ["closePanel", "LobbyPanel"],
    ]);
});

test("GamePanels_Manager tracks _pendingLegacyElevationCount continuously with zero dip, error cleanup, and Bottom/exempt exclusion", async () => {
    const h = createPanelManagerHarness();
    const snapshots = [];
    const unsubscribe = h.surfaceBridge.subscribe((snap) => {
        snapshots.push({
            hasPendingLegacyOverlay : snap.hasPendingLegacyOverlay,
            shouldElevateCanvas     : snap.shouldElevateCanvas,
            foregroundCount         : snap.activeLegacyForegroundPanelIds.length,
        });
    });

    const makePanelClass = (hooks) => class FakePanel {
        setPanelConfig(config) {
            this.panelConfig = config;
        }
        setOpenData(data) {
            this.openData = data;
        }
        triggerBackAsEscape() {
            return "consumed";
        }
        open() {
            return hooks.open ? hooks.open(this) : Promise.resolve();
        }
        applyOpenData() {
            return hooks.applyOpenData ? hooks.applyOpenData(this) : Promise.resolve();
        }
        close() {
            return hooks.close ? hooks.close(this) : Promise.resolve();
        }
    };

    try {
        h.manager.setYieldExemptPanelIds(["BroadcastPanel"]);

        // 1. openViaCreatePanel elevates before addUiChild and stays continuously elevated across pending -> running.
        const open1 = createDeferred();
        let isSecondOpen = false;
        const open2 = createDeferred();
        const modalCfg = {
            panelId : "ModalElevatePanel",
            cls     : makePanelClass({
                open : () => (isSecondOpen ? open2.promise : open1.promise),
            }),
            skinName  : "modal.exml",
            layer     : h.DisplayLayerId.Hud1,
            needCache : true,
        };

        snapshots.length = 0;
        h.addUiChildSnapshots.length = 0;
        const p1 = h.manager.openPanel(modalCfg, undefined);
        await Promise.resolve();
        assert.deepEqual(h.addUiChildSnapshots, [{
            panelId                 : "ModalElevatePanel",
            hasPendingLegacyOverlay : true,
            shouldElevateCanvas     : true,
        }]);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);

        open1.resolve();
        await p1;
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);
        assert.equal(snapshots.length > 0, true);
        assert.equal(snapshots.every((s) => s.shouldElevateCanvas === true), true);

        await h.manager.closePanel(modalCfg);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, false);

        // 2. openViaCachedPanel keeps shouldElevateCanvas continuously true across pending -> running.
        isSecondOpen = true;
        snapshots.length = 0;
        h.addUiChildSnapshots.length = 0;
        const p2 = h.manager.openPanel(modalCfg, undefined);
        await Promise.resolve();
        assert.deepEqual(h.addUiChildSnapshots, [{
            panelId                 : "ModalElevatePanel",
            hasPendingLegacyOverlay : true,
            shouldElevateCanvas     : true,
        }]);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);
        open2.resolve();
        await p2;
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);
        assert.equal(snapshots.every((s) => s.shouldElevateCanvas === true), true);
        await h.manager.closePanel(modalCfg);

        // 3. Rejected open() in both openViaCreatePanel and openViaCachedPanel cleans up _pendingLegacyElevationCount in finally.
        const failCfg = {
            panelId  : "FailElevatePanel",
            cls      : makePanelClass({ open : () => Promise.reject(new Error("elev-fail")) }),
            skinName : "fail.exml",
            layer    : h.DisplayLayerId.Hud2,
        };
        await assert.rejects(() => h.manager.openPanel(failCfg, undefined), /elev-fail/);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, false);

        let shouldRejectCached = false;
        const cachedFailDeferred = createDeferred();
        const cachedFailCfg = {
            panelId : "CachedFailElevatePanel",
            cls     : makePanelClass({
                open : () => (shouldRejectCached ? cachedFailDeferred.promise : Promise.resolve()),
            }),
            skinName  : "cached-fail.exml",
            layer     : h.DisplayLayerId.Hud1,
            needCache : true,
        };
        await h.manager.openPanel(cachedFailCfg, undefined);
        await h.manager.closePanel(cachedFailCfg);
        shouldRejectCached = true;
        h.addUiChildSnapshots.length = 0;
        const pCachedFail = h.manager.openPanel(cachedFailCfg, undefined);
        await Promise.resolve();
        assert.deepEqual(h.addUiChildSnapshots, [{
            panelId                 : "CachedFailElevatePanel",
            hasPendingLegacyOverlay : true,
            shouldElevateCanvas     : true,
        }]);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);
        cachedFailDeferred.reject(new Error("cached-elev-fail"));
        await assert.rejects(() => pCachedFail, /cached-elev-fail/);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, false);

        // 4. Bottom layer and yield-exempt panels do NOT trigger elevation while pending.
        const bottomDeferred = createDeferred();
        const bottomCfg = {
            panelId  : "BottomPendingPanel",
            cls      : makePanelClass({ open : () => bottomDeferred.promise }),
            skinName : "bottom.exml",
            layer    : h.DisplayLayerId.Bottom,
        };
        const exemptDeferred = createDeferred();
        const exemptCfg = {
            panelId  : "BroadcastPanel",
            cls      : makePanelClass({ open : () => exemptDeferred.promise }),
            skinName : "broadcast.exml",
            layer    : h.DisplayLayerId.Notify0,
        };
        h.addUiChildSnapshots.length = 0;
        const pBottom = h.manager.openPanel(bottomCfg, undefined);
        const pExempt = h.manager.openPanel(exemptCfg, undefined);
        await Promise.resolve();
        assert.deepEqual(h.addUiChildSnapshots, [
            {
                panelId                 : "BottomPendingPanel",
                hasPendingLegacyOverlay : false,
                shouldElevateCanvas     : false,
            },
            {
                panelId                 : "BroadcastPanel",
                hasPendingLegacyOverlay : false,
                shouldElevateCanvas     : false,
            },
        ]);
        assert.equal(h.manager.getActiveLegacyPanelCount(), 2);
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, false);
        bottomDeferred.resolve();
        exemptDeferred.resolve();
        await Promise.all([pBottom, pExempt]);
        await Promise.all([h.manager.closePanel(bottomCfg), h.manager.closePanel(exemptCfg)]);

        // 5. Two concurrent elevating panels keep hasPendingLegacyOverlay true until BOTH settle,
        //    and clearLegacyForegroundPanelReport preserves active pending elevation.
        const c1 = createDeferred();
        const c2 = createDeferred();
        const cfg1 = {
            panelId  : "Concurrent1",
            cls      : makePanelClass({ open : () => c1.promise }),
            skinName : "c1.exml",
            layer    : h.DisplayLayerId.Hud1,
        };
        const cfg2 = {
            panelId  : "Concurrent2",
            cls      : makePanelClass({ open : () => c2.promise }),
            skinName : "c2.exml",
            layer    : h.DisplayLayerId.Hud2,
        };
        const pc1 = h.manager.openPanel(cfg1, undefined);
        const pc2 = h.manager.openPanel(cfg2, undefined);
        await Promise.resolve();
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);

        c1.resolve();
        await pc1;
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);

        h.manager.clearLegacyForegroundPanelReport();
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, true);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);

        c2.resolve();
        await pc2;
        assert.equal(h.surfaceBridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(h.surfaceBridge.getSnapshot().shouldElevateCanvas, true);
    } finally {
        unsubscribe();
        h.surfaceBridge.resetForTest();
    }
});

test("LegacyUiShell hybrid mode switches screenAdapterMode viewport <-> legacyScaled with camera snapshot protection", async () => {
    const fakeSnapshot = Object.freeze({
        war          : {},
        transformId  : 0,
        contentScale : 1.5,
        contentX     : 100,
        contentY     : -50,
        stageWidth   : 1280,
        stageHeight  : 720,
    });
    const h = createLegacyShellModeHarness({
        initialScreenAdapterMode : "viewport",
        stageScale               : 125,
        cameraSnapshot           : fakeSnapshot,
    });

    const makePanelClass = () => class FakePanel {
        setPanelConfig(config) {
            this.panelConfig = config;
        }
        setOpenData(data) {
            this.openData = data;
        }
        triggerBackAsEscape() {
            return "consumed";
        }
        open() {
            return Promise.resolve();
        }
        applyOpenData() {
            return Promise.resolve();
        }
        close() {
            return Promise.resolve();
        }
    };

    const panel1 = {
        panelId  : "HybridScalePanel1",
        cls      : makePanelClass(),
        skinName : "p1.exml",
        layer    : h.DisplayLayerId.Hud1,
    };
    const panel2 = {
        panelId  : "HybridScalePanel2",
        cls      : makePanelClass(),
        skinName : "p2.exml",
        layer    : h.DisplayLayerId.Hud2,
    };

    try {
        // 1. Default hybrid mode manages screenAdapterMode automatically.
        h.shell.install({ mode : "hybrid" });
        assert.equal(h.getScreenAdapterMode(), "viewport");

        // Opening 0 -> 1 saves mode, captures camera, applies stageScale, switches to legacyScaled before lease.
        h.calls.length = 0;
        await h.manager.openPanel(panel1, undefined);
        assert.equal(h.getScreenAdapterMode(), "legacyScaled");
        assert.deepEqual(h.applyStageScaleCalls, [125]);
        assert.deepEqual(h.screenAdapterModeCalls, ["legacyScaled"]);
        assert.deepEqual(h.capturedSnapshots, [fakeSnapshot]);
        assert.deepEqual(h.restoredSnapshots, []);
        const captureIdx = h.calls.indexOf("Stages_BoardHost.captureCameraSnapshot");
        const scaleIdx = h.calls.indexOf("Stages_EgretHost.applyStageScale:125");
        const modeIdx = h.calls.indexOf("Stages_EgretHost.setScreenAdapterMode:legacyScaled");
        const leaseIdx = h.calls.indexOf("acquireRenderLease:legacy-ui-hybrid");
        assert.ok(captureIdx >= 0 && captureIdx < scaleIdx && scaleIdx < modeIdx && modeIdx < leaseIdx);

        // Opening 1 -> 2 does NOT overwrite saved mode or re-capture snapshot.
        await h.manager.openPanel(panel2, undefined);
        assert.equal(h.capturedSnapshots.length, 1);
        assert.equal(h.screenAdapterModeCalls.length, 1);

        // Closing 2 -> 1 stays in legacyScaled without restoring.
        await h.manager.closePanel(panel2);
        assert.equal(h.getScreenAdapterMode(), "legacyScaled");
        assert.equal(h.restoredSnapshots.length, 0);

        // Closing 1 -> 0 releases lease, restores viewport and camera snapshot.
        h.calls.length = 0;
        await h.manager.closePanel(panel1);
        assert.equal(h.getScreenAdapterMode(), "viewport");
        assert.deepEqual(h.restoredSnapshots, [fakeSnapshot]);
        const releaseIdx = h.calls.indexOf("releaseRenderLease:legacy-ui-hybrid");
        const restoreModeIdx = h.calls.indexOf("Stages_EgretHost.setScreenAdapterMode:viewport");
        const restoreCamIdx = h.calls.indexOf("Stages_BoardHost.restoreCameraSnapshot");
        assert.ok(releaseIdx >= 0 && releaseIdx < restoreModeIdx && restoreModeIdx < restoreCamIdx);

        // 2. Starting already in legacyScaled skips capture/apply/switch/restore.
        h.capturedSnapshots.length = 0;
        h.restoredSnapshots.length = 0;
        h.applyStageScaleCalls.length = 0;
        h.screenAdapterModeCalls.length = 0;
        h.setScreenAdapterModeForTest("legacyScaled");
        await h.manager.openPanel(panel1, undefined);
        await h.manager.closePanel(panel1);
        assert.deepEqual(h.capturedSnapshots, []);
        assert.deepEqual(h.restoredSnapshots, []);
        assert.deepEqual(h.applyStageScaleCalls, []);
        assert.deepEqual(h.screenAdapterModeCalls, []);

        // 3. uninstallForTest while open in hybrid restores viewport + camera snapshot.
        h.setScreenAdapterModeForTest("viewport");
        await h.manager.openPanel(panel1, undefined);
        assert.equal(h.getScreenAdapterMode(), "legacyScaled");
        assert.equal(h.capturedSnapshots.length, 1);
        h.shell.uninstallForTest();
        assert.equal(h.getScreenAdapterMode(), "viewport");
        assert.deepEqual(h.restoredSnapshots, [fakeSnapshot]);
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
        await h.manager.closePanel(panel1);

        // 4. manageScreenAdapterMode: false opts out of switching while still managing render lease.
        h.capturedSnapshots.length = 0;
        h.restoredSnapshots.length = 0;
        h.applyStageScaleCalls.length = 0;
        h.screenAdapterModeCalls.length = 0;
        h.setScreenAdapterModeForTest("viewport");
        h.shell.install({ mode : "hybrid", manageScreenAdapterMode : false });
        await h.manager.openPanel(panel1, undefined);
        assert.equal(h.getScreenAdapterMode(), "viewport");
        assert.deepEqual(Array.from(h.activeLeaseOwners), ["legacy-ui-hybrid"]);
        assert.deepEqual(h.capturedSnapshots, []);
        assert.deepEqual(h.applyStageScaleCalls, []);
        assert.deepEqual(h.screenAdapterModeCalls, []);
        await h.manager.closePanel(panel1);
        assert.deepEqual(h.restoredSnapshots, []);
        assert.deepEqual(Array.from(h.activeLeaseOwners), []);
    } finally {
        h.shell.uninstallForTest();
        h.domHost.resetForTest();
    }
});

test("UiBridges_LegacyRuntime.installLazyBridgeFallback handles idempotency, patch preservation, zero-download read/close, and single-flight replay", async () => {
    const load = await loadInternalModules();
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;
    const app = internal.UiBridges_AppUiBridge;
    const war = internal.UiBridges_WarUiBridge;
    const blockStore = internal.AppSessions_BlockStore;

    const resetAll = () => {
        lr.resetForTest();
        app.resetHandler();
        war.resetHandler();
        blockStore.resetForTest();
    };

    try {
        resetAll();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);

        // Pre-existing React patches must survive install and uninstall.
        const patchEvents = [];
        const revokeToast = app.patchHandler({
            showToast : (text) => patchEvents.push(["toast", text]),
        });
        const revokeBeginTurn = war.patchHandler({
            showBeginTurn : async (opts) => {
                patchEvents.push(["beginTurn", opts.nickname]);
            },
        });

        const uninstall1 = lr.installLazyBridgeFallback();
        const uninstall2 = lr.installLazyBridgeFallback();
        assert.equal(uninstall1, uninstall2);
        assert.equal(lr.isLazyBridgeFallbackInstalled(), true);

        app.showToast("patched-before-load");
        await war.showBeginTurn({ gameConfig : {}, playerIndex : 1, teamIndex : 1, nickname : "PatchedP1", coId : 0, unitAndTileSkinId : 1 });
        assert.deepEqual(patchEvents, [
            ["toast", "patched-before-load"],
            ["beginTurn", "PatchedP1"],
        ]);

        // Zero-download isChatPanelOpen and closeBlock before load.
        let loaderCalls = 0;
        lr.registerLegacyLoader(async () => {
            ++loaderCalls;
            return createStubHandle("should-not-load");
        });
        assert.equal(app.isChatPanelOpen(), false);
        app.closeBlock();
        assert.equal(loaderCalls, 0);

        // With a handle already registered, isChatPanelOpen delegates without invoking loader.
        const unregReadHandle = lr.registerHandle(createStubHandle("chat-check", {
            checkIsPanelOpenById : (panelId) => panelId === "ChatPanel",
        }));
        assert.equal(app.isChatPanelOpen(), true);
        app.closeBlock();
        assert.equal(loaderCalls, 0);
        unregReadHandle();

        // Uninstall clears fallback base handlers and preserves patches; stale uninstall after re-install is a no-op.
        uninstall1();
        uninstall1();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);
        app.showToast("still-patched");
        assert.deepEqual(patchEvents.at(-1), ["toast", "still-patched"]);
        revokeToast();
        revokeBeginTurn();

        const reinstallUninstall = lr.installLazyBridgeFallback();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), true);
        uninstall1(); // stale
        assert.equal(lr.isLazyBridgeFallbackInstalled(), true);
        reinstallUninstall();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);

        // Single-flight load across concurrent AppUiBridge + WarUiBridge calls with accurate replay and mid-load patch respect.
        resetAll();
        const loaderDeferred = createDeferred();
        let ensureReadyCalls = 0;
        const baseCalls = [];
        const midLoadPatchCalls = [];
        let captureResolve = null;
        let currentMode = null;

        const realHandle = createStubHandle("real", {
            getInstalledMode          : () => currentMode,
            ensureLegacyEmbeddedReady : async () => {
                ++ensureReadyCalls;
                currentMode = "hybrid";
                app.setBaseHandler({
                    showError        : (content, onClose) => {
                        baseCalls.push(["showError", content]);
                        onClose?.();
                    },
                    showHelp         : (opts) => baseCalls.push(["showHelp", opts.getContent()]),
                    chooseSingleCoId : (opts) => {
                        baseCalls.push(["chooseSingleCoId", opts.currentCoId]);
                        opts.callbackOnConfirm(42);
                    },
                    showUserInfo : (userId) => baseCalls.push(["showUserInfo", userId]),
                });
                war.setBaseHandler({
                    showCaptureProgress : (opts) => new Promise((resolve) => {
                        baseCalls.push(["showCaptureProgress", opts.newValue]);
                        captureResolve = resolve;
                    }),
                    showBigDialogue : async (opts) => {
                        baseCalls.push(["showBigDialogue", opts.actionData.id]);
                    },
                });
            },
        });

        loaderCalls = 0;
        lr.registerLegacyLoader(() => {
            ++loaderCalls;
            return loaderDeferred.promise;
        });

        const uninstallSingleFlight = lr.installLazyBridgeFallback();
        app.showError("err-1");
        app.showHelp({ getContent : () => "help-1" });
        app.showUserInfo(7);
        const coPromise = app.chooseSingleCoIdAsync({
            currentCoId        : 5,
            availableCoIdArray : [5, 42],
            gameConfig         : {},
            isBan              : false,
        });
        let captureDone = false;
        const capturePromise = war.showCaptureProgress({ maxValue : 20, currentValue : 5, newValue : 15 }).then(() => {
            captureDone = true;
        });
        const dialoguePromise = war.showBigDialogue({ war : {}, actionData : { id : 99 } });

        // Install a React patch while legacy is still loading; replay must respect it.
        const revokeMidLoad = app.patchHandler({
            showUserInfo : (userId) => midLoadPatchCalls.push(["showUserInfo", userId]),
        });
        assert.equal(loaderCalls, 1);

        loaderDeferred.resolve(realHandle);
        await dialoguePromise;
        const coResult = await coPromise;
        assert.deepEqual({ ...coResult }, { type : "selected", coId : 42 });
        assert.equal(loaderCalls, 1);
        assert.equal(ensureReadyCalls, 1);
        assert.equal(captureDone, false);
        assert.deepEqual(midLoadPatchCalls, [["showUserInfo", 7]]);
        assert.deepEqual(baseCalls, [
            ["showError", "err-1"],
            ["showHelp", "help-1"],
            ["chooseSingleCoId", 5],
            ["showCaptureProgress", 15],
            ["showBigDialogue", 99],
        ]);
        captureResolve();
        await capturePromise;
        assert.equal(captureDone, true);
        revokeMidLoad();

        // Safe uninstall after full takeover must NOT clear the real base handlers.
        const appTokenAfterTakeover = app.getBaseHandlerToken();
        const warTokenAfterTakeover = war.getBaseHandlerToken();
        uninstallSingleFlight();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);
        assert.equal(app.getBaseHandlerToken(), appTokenAfterTakeover);
        assert.equal(war.getBaseHandlerToken(), warTokenAfterTakeover);
        app.showError("after-uninstall");
        assert.deepEqual(baseCalls.at(-1), ["showError", "after-uninstall"]);

        // Full mode skips ensureLegacyEmbeddedReady when already installed in "full".
        resetAll();
        let fullEnsureReadyCalls = 0;
        const fullToasts = [];
        lr.registerLegacyLoader(async () => createStubHandle("full", {
            getInstalledMode          : () => "full",
            ensureLegacyEmbeddedReady : async () => {
                ++fullEnsureReadyCalls;
            },
        }));
        const unregFull = lr.registerHandle(createStubHandle("full", {
            getInstalledMode          : () => "full",
            ensureLegacyEmbeddedReady : async () => {
                ++fullEnsureReadyCalls;
                app.setBaseHandler({});
            },
        }));
        const uninstallFull = lr.installLazyBridgeFallback();
        // Replace with a loader that switches baseHandler without calling ensureLegacyEmbeddedReady.
        unregFull();
        let fullModeCalls = 0;
        lr.registerLegacyLoader(async () => {
            ++fullModeCalls;
            app.setBaseHandler({
                showToast : (text) => fullToasts.push(text),
            });
            return createStubHandle("full-real", {
                getInstalledMode          : () => "full",
                ensureLegacyEmbeddedReady : async () => {
                    ++fullEnsureReadyCalls;
                },
            });
        });
        app.showToast("full-mode-toast");
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(fullModeCalls, 1);
        assert.equal(fullEnsureReadyCalls, 0);
        assert.deepEqual(fullToasts, ["full-mode-toast"]);
        uninstallFull();
    } finally {
        resetAll();
    }
});

test("UiBridges_LegacyRuntime.installLazyBridgeFallback handles openBlock sync, failure settlement, recursion guard, partial takeover, and resetForTest", async () => {
    const load = await loadInternalModules();
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;
    const app = internal.UiBridges_AppUiBridge;
    const war = internal.UiBridges_WarUiBridge;
    const blockStore = internal.AppSessions_BlockStore;

    const resetAll = () => {
        lr.resetForTest();
        app.resetHandler();
        war.resetHandler();
        blockStore.resetForTest();
    };

    try {
        // 1a. openBlock stays active across load -> real openBlock called once, release calls closeBlock once.
        resetAll();
        const blockEvents = [];
        let blockDeferred = createDeferred();
        lr.registerLegacyLoader(() => blockDeferred.promise);
        lr.installLazyBridgeFallback();

        const release1 = app.acquireBlock({ title : "Loading", content : "Please wait" });
        blockDeferred.resolve(createStubHandle("blk-1", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    openBlock  : (opts) => blockEvents.push(["open", opts.title, opts.content]),
                    closeBlock : () => blockEvents.push(["close"]),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(blockEvents, [["open", "Loading", "Please wait"]]);
        release1();
        assert.deepEqual(blockEvents, [["open", "Loading", "Please wait"], ["close"]]);

        // 1b. openBlock released before load completes -> real openBlock called 0 times.
        resetAll();
        blockEvents.length = 0;
        blockDeferred = createDeferred();
        lr.registerLegacyLoader(() => blockDeferred.promise);
        lr.installLazyBridgeFallback();

        const release2 = app.acquireBlock({ title : "Transient", content : "Gone" });
        release2();
        blockDeferred.resolve(createStubHandle("blk-2", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    openBlock  : (opts) => blockEvents.push(["open", opts.title, opts.content]),
                    closeBlock : () => blockEvents.push(["close"]),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(blockEvents, []);

        // 1c. Pre-existing active block before installLazyBridgeFallback triggers lazy load and opens strictly once.
        resetAll();
        blockEvents.length = 0;
        let preBlockLoaderCalls = 0;
        lr.registerLegacyLoader(async () => {
            ++preBlockLoaderCalls;
            return createStubHandle("blk-pre", {
                getInstalledMode          : () => null,
                ensureLegacyEmbeddedReady : async () => {
                    app.setBaseHandler({
                        openBlock  : (opts) => blockEvents.push(["open", opts.title, opts.content]),
                        closeBlock : () => blockEvents.push(["close"]),
                    });
                },
            });
        });
        const releasePre = app.acquireBlock({ title : "PreExisting", content : "Active" });
        assert.equal(preBlockLoaderCalls, 0);
        lr.installLazyBridgeFallback();
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(preBlockLoaderCalls, 1);
        assert.deepEqual(blockEvents, [["open", "PreExisting", "Active"]]);
        releasePre();
        assert.deepEqual(blockEvents, [["open", "PreExisting", "Active"], ["close"]]);

        // 2. Chunk 404/rejection settles all 19 *Async methods, direct Alert/Confirm, throwing callbacks, and all 4 WarUiBridge methods safely.
        resetAll();
        lr.registerLegacyLoader(async () => {
            throw new Error("chunk-404");
        });
        lr.installLazyBridgeFallback();

        assert.equal(await app.alertAsync({ getTitle : () => "t", getContent : () => "c" }), undefined);
        assert.equal(await app.confirmAsync({ getContent : () => "c" }), false);
        assert.equal(await app.confirmChoiceAsync({ getContent : () => "c" }), "dismiss");
        assert.equal(await app.inputTextAsync({ title : "t", currentValue : "", tips : null, maxChars : 10, charRestrict : null }), null);
        assert.equal(await app.inputIntegerAsync({ getTitle : () => "t", currentValue : 1, minValue : 0, maxValue : 10 }), null);
        assert.deepEqual({ ...(await app.inputNullableIntegerAsync({ getTitle : () => "t", currentValue : 1, minValue : 0, maxValue : 10 })) }, { confirmed : false });
        assert.equal(await app.inputShortLangTextAsync({ currentTextArray : [], maxTextLength : 10 }), null);
        assert.equal(await app.inputLanguageTextAsync({ maxLength : 10, currentTextArray : null, getTitle : () => "t" }), null);
        assert.equal(await app.inputDurationAsync({ title : "t", currentValue : 60, minValue : 0, maxValue : 3600, tips : null }), null);
        assert.equal(await app.chooseSingleNumberAsync({ currentNumber : 0, availableNumberArray : [0], getTitleText : () => "t", getNumberMainText : () => "m" }), null);
        assert.equal(await app.chooseMultiNumberAsync({ currentNumberArray : [], availableNumberArray : [1], getTitleText : () => "t", getNumberMainText : () => "m" }), null);
        assert.equal(await app.chooseMultiIntegerAsync({ currentIntegerArray : [], availableIntegerArray : [1], getTitleText : () => "t" }), null);
        assert.equal(await app.chooseCoAndColorAsync({ gcData : {}, availableCoIdArray : [0], availableSkinIdArray : [1], currentCoId : 0, currentSkinId : 1 }), null);
        assert.equal(await app.chooseSingleMapEditorSlotAsync({ currentSlotIndex : 0, needConfirmOverwrite : false, needNonEmptySlot : false, getHelpText : null }), null);
        assert.equal(await app.chooseSingleSkinIdAsync({ currentSkinId : 1, availableSkinIdArray : [1] }), null);
        assert.deepEqual({ ...(await app.chooseSingleCoIdAsync({ currentCoId : 0, availableCoIdArray : [0], gameConfig : {}, isBan : false })) }, { type : "cancelled" });
        assert.equal(await app.chooseMultiUnitTypeAsync({ gameConfig : {}, currentUnitTypeArray : [], availableUnitTypeArray : [1] }), null);
        assert.equal(await app.chooseSingleNormalMapIdAsync({ availableNormalMapIdArray : [1], getTitleText : () => "t" }), null);
        assert.equal(await app.chooseSingleSpmSaveSlotAsync({ currentSlotIndex : 0, needComment : false, needConfirmOverwrite : false }), null);

        // Direct showAlert (callbackOnClose ?? callback) & showConfirm (callbackOnClose ?? callbackOnCancel, never callback).
        const directEvents = [];
        app.showAlert({ getTitle : () => "t", getContent : () => "c", callback : () => directEvents.push("alert-cb") });
        app.showAlert({ getTitle : () => "t", getContent : () => "c", callback : () => directEvents.push("alert-cb-skip"), callbackOnClose : () => directEvents.push("alert-close") });
        app.showConfirm({ getContent : () => "c", callback : () => directEvents.push("confirm-ok-bad"), callbackOnCancel : () => directEvents.push("confirm-cancel") });
        app.showConfirm({ getContent : () => "c", callback : () => directEvents.push("confirm-ok-bad2"), callbackOnCancel : () => directEvents.push("confirm-cancel-skip"), callbackOnClose : () => directEvents.push("confirm-close") });
        // Throwing fallback callback must be caught without unhandled rejection.
        app.inputText({
            title            : "t",
            currentValue     : "",
            tips             : null,
            maxChars         : 10,
            charRestrict     : null,
            callback         : () => {},
            callbackOnCancel : () => {
                throw new Error("sync-cancel-boom");
            },
        });
        app.showToast("fail-toast");
        app.showToastLang(0);
        app.showMap({});
        app.showCoInfo({ gameConfig : {}, coId : 0 });
        app.openRlwPostBattleConfirm();
        app.openRlwTalentReward();
        app.openRlwRunSummary({});

        await Promise.all([
            war.showBeginTurn({ gameConfig : {}, playerIndex : 1, teamIndex : 1, nickname : "P1", coId : 0, unitAndTileSkinId : 1 }),
            war.showCaptureProgress({ maxValue : 20, currentValue : 5, newValue : 15 }),
            war.showBigDialogue({ war : {}, actionData : {} }),
            war.showSmallDialogue({ war : {}, actionData : {} }),
        ]);
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(directEvents, ["alert-cb", "alert-close", "confirm-cancel", "confirm-close"]);

        // Recovery after transient failure works when a healthy loader is registered.
        const recoveredToasts = [];
        lr.registerLegacyLoader(async () => createStubHandle("recovered", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    showToast : (text) => recoveredToasts.push(text),
                });
            },
        }));
        app.showToast("recovered-msg");
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(recoveredToasts, ["recovered-msg"]);

        // 3. Token unchanged (broken mock fails to replace baseHandler) must NEVER recurse infinitely.
        resetAll();
        lr.registerLegacyLoader(async () => createStubHandle("broken-no-install"));
        lr.installLazyBridgeFallback();
        const noRecursionEvents = [];
        app.showError("no-recursion-err");
        app.showAlert({ getTitle : () => "t", getContent : () => "c", callbackOnClose : () => noRecursionEvents.push("alert-fb") });
        app.showConfirm({ getContent : () => "c", callback : () => noRecursionEvents.push("confirm-ok-bad"), callbackOnCancel : () => noRecursionEvents.push("confirm-fb") });
        app.acquireBlock({ title : "NoRec", content : "NoRec" });
        const noRecInput = await app.inputIntegerAsync({ getTitle : () => "t", currentValue : 1, minValue : 0, maxValue : 10 });
        await Promise.all([
            war.showBeginTurn({ gameConfig : {}, playerIndex : 1, teamIndex : 1, nickname : "P1", coId : 0, unitAndTileSkinId : 1 }),
            war.showCaptureProgress({ maxValue : 20, currentValue : 5, newValue : 15 }),
            war.showBigDialogue({ war : {}, actionData : {} }),
            war.showSmallDialogue({ war : {}, actionData : {} }),
        ]);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(noRecInput, null);
        assert.deepEqual(noRecursionEvents, ["alert-fb", "confirm-fb"]);

        // 4. uninstall() during in-flight load skips ensureLegacyEmbeddedReady and settles callers safely.
        resetAll();
        const inFlightDeferred = createDeferred();
        let skippedEnsureReadyCalls = 0;
        lr.registerLegacyLoader(() => inFlightDeferred.promise);
        const uninstallMidLoad = lr.installLazyBridgeFallback();
        const midLoadConfirmPromise = app.confirmAsync({ getContent : () => "c" });
        const midLoadWarPromise = war.showSmallDialogue({ war : {}, actionData : {} });
        uninstallMidLoad();
        inFlightDeferred.resolve(createStubHandle("late", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                ++skippedEnsureReadyCalls;
            },
        }));
        assert.equal(await midLoadConfirmPromise, false);
        assert.equal(await midLoadWarPromise, undefined);
        assert.equal(skippedEnsureReadyCalls, 0);

        // 5. Partial takeover: uninstall clears only the bridge still holding fallback token.
        resetAll();
        const uninstallPartial = lr.installLazyBridgeFallback();
        app.setBaseHandler({ showToast : () => {} });
        const takenOverAppToken = app.getBaseHandlerToken();
        const fallbackWarToken = war.getBaseHandlerToken();
        uninstallPartial();
        assert.equal(app.getBaseHandlerToken(), takenOverAppToken);
        assert.equal(war.getBaseHandlerToken() > fallbackWarToken, true);

        // 6. resetForTest() symmetrically tears down active fallback and leaves taken-over adapters intact.
        resetAll();
        const uninstallReset = lr.installLazyBridgeFallback();
        const beforeResetAppToken = app.getBaseHandlerToken();
        const beforeResetWarToken = war.getBaseHandlerToken();
        lr.resetForTest();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);
        assert.equal(app.getBaseHandlerToken() > beforeResetAppToken, true);
        assert.equal(war.getBaseHandlerToken() > beforeResetWarToken, true);
        const afterResetAppToken = app.getBaseHandlerToken();
        uninstallReset(); // now a no-op
        assert.equal(app.getBaseHandlerToken(), afterResetAppToken);

        lr.installLazyBridgeFallback();
        app.setBaseHandler({ showToast : () => {} });
        war.setBaseHandler({ showBeginTurn : async () => {} });
        const takenApp = app.getBaseHandlerToken();
        const takenWar = war.getBaseHandlerToken();
        lr.resetForTest();
        assert.equal(lr.isLazyBridgeFallbackInstalled(), false);
        assert.equal(app.getBaseHandlerToken(), takenApp);
        assert.equal(war.getBaseHandlerToken(), takenWar);
    } finally {
        resetAll();
    }
});

test("UiBridges_LegacyRuntime.installLazyBridgeFallback replays active Alert/Confirm/Error without deadlock, respects patches and clearPendingDialogs, and settles fallback from rawOptions", async () => {
    const load = await loadInternalModules();
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;
    const app = internal.UiBridges_AppUiBridge;
    const war = internal.UiBridges_WarUiBridge;
    const blockStore = internal.AppSessions_BlockStore;

    const resetAll = () => {
        lr.resetForTest();
        app.resetHandler();
        war.resetHandler();
        blockStore.resetForTest();
    };

    try {
        // 1. Active Alert + queued Confirm + active Error + queued Error replay without deadlock;
        //    second modal opens strictly after first closes.
        resetAll();
        const deferred = createDeferred();
        const baseModals = [];
        const baseErrors = [];
        const events = [];

        lr.registerLegacyLoader(() => deferred.promise);
        lr.installLazyBridgeFallback();

        app.showAlert({
            getTitle        : () => "A1",
            getContent      : () => "alert-1",
            callback        : () => events.push("A1:ok"),
            callbackOnClose : () => events.push("A1:close"),
        });
        const c2Promise = app.confirmAsync({ getContent : () => "confirm-2" });
        app.showError("err-1", () => events.push("err-1:closed"));
        app.showError("err-2", () => events.push("err-2:closed"));

        assert.equal(baseModals.length, 0);
        assert.equal(baseErrors.length, 0);

        deferred.resolve(createStubHandle("replay-ok", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    showAlert   : (opts) => baseModals.push({ kind : "alert", opts }),
                    showConfirm : (opts) => baseModals.push({ kind : "confirm", opts }),
                    showError   : (content, onClose) => baseErrors.push({ content, onClose }),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));

        // Only active A1 and active err-1 were replayed; confirm-2 and err-2 remain queued.
        assert.equal(baseModals.length, 1);
        assert.equal(baseModals[0].kind, "alert");
        assert.equal(baseModals[0].opts.getTitle(), "A1");
        assert.equal(baseErrors.length, 1);
        assert.equal(baseErrors[0].content, "err-1");
        assert.equal(app.getDialogQueueSnapshot().pendingModalCount, 1);
        assert.equal(app.getDialogQueueSnapshot().pendingErrorCount, 1);

        baseModals[0].opts.callback();
        assert.deepEqual(events, ["A1:ok"]);
        assert.equal(baseModals.length, 2);
        assert.equal(baseModals[1].kind, "confirm");
        baseModals[1].opts.callback();
        assert.equal(await c2Promise, true);

        baseErrors[0].onClose();
        assert.equal(baseErrors.length, 2);
        assert.equal(baseErrors[1].content, "err-2");
        baseErrors[1].onClose();
        assert.deepEqual(events, ["A1:ok", "err-1:closed", "err-2:closed"]);

        // 2. Mid-load patchHandler intercepts replayed active modal and error.
        resetAll();
        const patchDeferred = createDeferred();
        const patchCalls = [];
        const baseSkipped = [];
        lr.registerLegacyLoader(() => patchDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showConfirm({
            getContent : () => "patched-c",
            callback   : () => patchCalls.push("confirmed"),
        });
        app.showError("patched-err", () => patchCalls.push("err-closed"));

        const revokePatch = app.patchHandler({
            showConfirm : (opts) => {
                patchCalls.push(["patchConfirm", opts.getContent()]);
                opts.callback();
            },
            showError : (content, onClose) => {
                patchCalls.push(["patchError", content]);
                onClose?.();
            },
        });
        patchDeferred.resolve(createStubHandle("patch-ok", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    showConfirm : (opts) => baseSkipped.push(opts),
                    showError   : (content) => baseSkipped.push(content),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(baseSkipped, []);
        assert.deepEqual(patchCalls, [
            ["patchConfirm", "patched-c"],
            "confirmed",
            ["patchError", "patched-err"],
            "err-closed",
        ]);
        revokePatch();

        // 3. Mid-load clearPendingDialogs({ clearActive: true, preserveLoginReset: false }) cancels stale replay.
        resetAll();
        const cancelDeferred = createDeferred();
        const staleRealCalls = [];
        lr.registerLegacyLoader(() => cancelDeferred.promise);
        lr.installLazyBridgeFallback();

        const canceledConfirm = app.confirmAsync({ getContent : () => "stale-c" });
        let staleErrClosed = 0;
        app.showError("stale-err", () => { ++staleErrClosed; });
        app.clearPendingDialogs({ clearActive : true, preserveLoginReset : false });
        assert.equal(await canceledConfirm, false);
        assert.equal(staleErrClosed, 1);

        cancelDeferred.resolve(createStubHandle("cancel-ok", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    showConfirm : (opts) => staleRealCalls.push(["confirm", opts]),
                    showError   : (content) => staleRealCalls.push(["error", content]),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(staleRealCalls, []);

        // 4. Chunk failure settles active Alert/Confirm/Error from rawOptions (never Confirm.callback) and pumps queued entries.
        resetAll();
        const failDeferred = createDeferred();
        const fbEvents = [];
        lr.registerLegacyLoader(() => failDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showAlert({
            getTitle        : () => "fb-a1",
            getContent      : () => "fb-a1",
            callback        : () => fbEvents.push("a1-ok"),
            callbackOnClose : () => fbEvents.push("a1-close"),
        });
        const queuedConfirmPromise = app.confirmAsync({ getContent : () => "fb-c2" });
        app.showError("fb-e1", () => fbEvents.push("e1-raw"));
        app.showError("fb-e1", () => fbEvents.push("e1-extra"));
        app.showError("fb-e2", () => fbEvents.push("e2-queued"));

        failDeferred.reject(new Error("chunk-404"));
        await new Promise((resolve) => setImmediate(resolve));

        assert.equal(await queuedConfirmPromise, false);
        assert.deepEqual(fbEvents, ["a1-close", "e1-raw", "e1-extra", "e2-queued"]);
        assert.deepEqual({ ...app.getDialogQueueSnapshot() }, {
            activeModalKind   : null,
            pendingModalCount : 0,
            hasActiveError    : false,
            pendingErrorCount : 0,
        });

        // Direct Confirm fallback uses callbackOnClose ?? callbackOnCancel and never callback.
        const confirmFbEvents = [];
        app.showConfirm({
            getContent       : () => "fb-confirm",
            callback         : () => confirmFbEvents.push("BAD-OK"),
            callbackOnCancel : () => confirmFbEvents.push("cancel-used"),
        });
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(confirmFbEvents, ["cancel-used"]);
    } finally {
        resetAll();
    }
});

test("UiBridges_LegacyRuntime.installLazyBridgeFallback covers active Confirm replay, exact rawOptions fallback matrix, unchanged base-token fallback, and throwing/rejecting fallback callbacks", async () => {
    const warnings = [];
    const testConsole = {
        ...console,
        warn : (...args) => warnings.push(args),
    };
    const load = await loadInternalModules({
        console : testConsole,
        window  : {
            URL            : URL,
            Number         : Number,
            CLIENT_VERSION : "DEVELOP",
            console        : testConsole,
        },
    });
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;
    const app = internal.UiBridges_AppUiBridge;
    const war = internal.UiBridges_WarUiBridge;
    const blockStore = internal.AppSessions_BlockStore;

    const resetAll = () => {
        lr.resetForTest();
        app.resetHandler();
        war.resetHandler();
        blockStore.resetForTest();
    };

    try {
        // 1. Active Confirm + queued Alert replay without deadlock; confirming pumps queued Alert.
        resetAll();
        const confirmDeferred = createDeferred();
        const modals = [];
        const events = [];
        lr.registerLegacyLoader(() => confirmDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showConfirm({
            getContent : () => "confirm-1",
            callback   : () => events.push("C1:ok"),
        });
        app.showAlert({
            getTitle        : () => "A2",
            getContent      : () => "alert-2",
            callbackOnClose : () => events.push("A2:close"),
        });
        confirmDeferred.resolve(createStubHandle("confirm-ok", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                app.setBaseHandler({
                    showAlert   : (opts) => modals.push({ kind : "alert", opts }),
                    showConfirm : (opts) => modals.push({ kind : "confirm", opts }),
                });
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(modals.length, 1);
        assert.equal(modals[0].kind, "confirm");
        modals[0].opts.callback();
        assert.equal(modals.length, 2);
        assert.equal(modals[1].kind, "alert");
        modals[1].opts.callbackOnClose();
        assert.deepEqual(events, ["C1:ok", "A2:close"]);

        // 2. Chunk failure rawOptions exact matrix:
        //    - Alert with only callback invokes callback.
        //    - Confirm with only callback never invokes callback and pumps next queued dialog.
        resetAll();
        const matrixDeferred = createDeferred();
        const matrixEvents = [];
        lr.registerLegacyLoader(() => matrixDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showAlert({
            getTitle   : () => "only-ok",
            getContent : () => "a",
            callback   : () => matrixEvents.push("alert-callback"),
        });
        const nextConfirm = app.confirmAsync({ getContent : () => "queued-after-alert" });
        matrixDeferred.reject(new Error("chunk-fail"));
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(await nextConfirm, false);
        assert.deepEqual(matrixEvents, ["alert-callback"]);

        app.showConfirm({
            getContent : () => "confirm-only-ok",
            callback   : () => matrixEvents.push("BAD-CONFIRM-OK"),
        });
        const afterConfirmAlert = app.alertAsync({ getTitle : () => "after", getContent : () => "x" });
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(await afterConfirmAlert, undefined);
        assert.deepEqual(matrixEvents, ["alert-callback"]);

        // 3. Base token unchanged after loader resolves falls back cleanly from rawOptions without recursion.
        resetAll();
        const unchangedDeferred = createDeferred();
        const unchangedEvents = [];
        lr.registerLegacyLoader(() => unchangedDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showAlert({
            getTitle   : () => "unchanged-a",
            getContent : () => "a",
            callback   : () => unchangedEvents.push("a:ok"),
        });
        app.showConfirm({
            getContent       : () => "unchanged-c",
            callback         : () => unchangedEvents.push("BAD-c:ok"),
            callbackOnCancel : () => unchangedEvents.push("c:cancel"),
        });
        app.showError("unchanged-e", () => unchangedEvents.push("e:close"));

        unchangedDeferred.resolve(createStubHandle("no-base-swap", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                // Intentionally does NOT call app.setBaseHandler(...)
            },
        }));
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(unchangedEvents, ["a:ok", "e:close", "c:cancel"]);
        assert.deepEqual({ ...app.getDialogQueueSnapshot() }, {
            activeModalKind   : null,
            pendingModalCount : 0,
            hasActiveError    : false,
            pendingErrorCount : 0,
        });

        // 4. Sync throw and async rejection inside fallback callbacks are logged via Logger.warn and still pump queued entries.
        resetAll();
        warnings.length = 0;
        const rejectDeferred = createDeferred();
        const drained = [];
        lr.registerLegacyLoader(() => rejectDeferred.promise);
        lr.installLazyBridgeFallback();

        app.showAlert({
            getTitle        : () => "throw-alert",
            getContent      : () => "t",
            callbackOnClose : () => { throw new Error("lazy-alert-sync-boom"); },
        });
        app.showConfirm({
            getContent       : () => "reject-confirm",
            callback         : () => drained.push("BAD"),
            callbackOnCancel : () => Promise.reject(new Error("lazy-confirm-async-boom")),
        });
        app.showAlert({
            getTitle        : () => "after-reject",
            getContent      : () => "ok",
            callbackOnClose : () => drained.push("modal-drained"),
        });
        app.showError("reject-error", () => Promise.reject(new Error("lazy-error-async-boom")));
        app.showError("after-reject-error", () => drained.push("error-drained"));

        rejectDeferred.reject(new Error("chunk-down"));
        await new Promise((resolve) => setImmediate(resolve));

        assert.deepEqual(drained, ["error-drained", "modal-drained"]);
        const warnText = warnings.map((args) => args.map(String).join(" ")).join("\n");
        assert.match(warnText, /showAlert/);
        assert.match(warnText, /showConfirm/);
        assert.match(warnText, /showError/);
    } finally {
        resetAll();
    }
});

test("UiBridges_LegacyRuntime.installHybridSceneSync handles zero-download React routes, disabledReactSlices hot-fallback, race guards, cleanup rules, full-mode non-interference, error retry, and resetForTest", async () => {
    const flush = async (count = 12) => {
        for (let i = 0; i < count; ++i) {
            await Promise.resolve();
        }
    };

    const bootRoute = Object.freeze({ type : "Boot" });
    const loginRoute = Object.freeze({ type : "Login" });
    const lobbyRoute = Object.freeze({ type : "Lobby" });
    const lobbyMenuMcr = Object.freeze({ type : "LobbyMenu", menu : "Mcr" });
    const lobbyMenuSpm = Object.freeze({ type : "LobbyMenu", menu : "Spm" });
    const mpwListRoute = Object.freeze({ type : "MpwMyWarList" });
    const roomListRoute = Object.freeze({ type : "MpwMyRoomList" });

    // 1. Idempotency, zero download on Boot / React routes, single-flight load, hot-fallback, and cleanup rules.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : bootRoute,
            isRouteOwnedByReact : (route) => (route.type === "Lobby") || (route.type === "Login") || (route.type === "LobbyMenu" && route.menu === "Mcr"),
        });
        const lr = env.runtime;
        const calls = [];
        let loaderCalls = 0;
        let currentMode = null;
        let clearError = null;
        const handle = createStubHandle("hybrid-sync", {
            getInstalledMode          : () => currentMode,
            ensureLegacyEmbeddedReady : async () => {
                calls.push("ensureLegacyEmbeddedReady");
                currentMode = "hybrid";
            },
            syncHybridSceneRoute : async (route) => {
                calls.push(["syncHybridSceneRoute", route]);
                return true;
            },
            clearHybridScene : async () => {
                calls.push("clearHybridScene");
                if (clearError != null) {
                    throw clearError;
                }
            },
        });
        lr.registerLegacyLoader(async () => {
            ++loaderCalls;
            calls.push("loader");
            return handle;
        });

        try {
            assert.equal(lr.isHybridSceneSyncInstalled(), false);
            const unsub1 = lr.installHybridSceneSync();
            const unsub2 = lr.installHybridSceneSync();
            assert.equal(unsub1, unsub2);
            assert.equal(lr.isHybridSceneSyncInstalled(), true);
            assert.equal(env.getNavListenerCount(), 1);
            assert.equal(env.getRegistryListenerCount(), 1);

            // Boot and React-owned routes with !hasHandle() trigger zero legacy download.
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            env.setRoute(lobbyRoute);
            env.setRoute(loginRoute);
            await flush();
            assert.equal(loaderCalls, 0);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.deepEqual(calls, []);

            // Switching to unmigrated route loads legacy once and transitions loading -> active.
            const transitions = [];
            const unsubSnap = lr.subscribe((snap) => transitions.push(`${snap.status}/${snap.hybridSceneStatus}`));
            env.setRoute(mpwListRoute);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "loading");
            // Redundant notifications while loading do not start another load or clear.
            env.emitRegistry();
            env.emitNav();
            await flush();
            assert.equal(loaderCalls, 1);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
            assert.deepEqual(calls, [
                "loader",
                "ensureLegacyEmbeddedReady",
                ["syncHybridSceneRoute", mpwListRoute],
            ]);
            assert.deepEqual(transitions, [
                "idle/loading",
                "loading/loading",
                "loaded/loading",
                "loaded/active",
            ]);

            // Redundant notification for already-synced active Legacy route is an idempotent no-op.
            calls.length = 0;
            env.emitRegistry();
            env.emitNav();
            await flush();
            assert.deepEqual(calls, []);

            // Legacy -> React calls clearHybridScene and transitions to idle.
            env.setRoute(lobbyRoute);
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.deepEqual(calls, ["clearHybridScene"]);

            // Same React route with only PanelOverrideRegistry modal change or overlay change MUST NOT clear.
            calls.length = 0;
            env.emitRegistry();
            env.emitNav();
            await flush();
            assert.deepEqual(calls, []);

            // React A -> React B (with handle loaded) MUST call clearHybridScene.
            env.setRoute(lobbyMenuMcr);
            await flush();
            assert.deepEqual(calls, ["clearHybridScene"]);

            // clearHybridScene rejection logs warning without breaking React idle state.
            calls.length = 0;
            clearError = new Error("clear-boom");
            env.setRoute(lobbyRoute);
            await flush();
            assert.deepEqual(calls, ["clearHybridScene"]);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.equal(env.warnings.length, 1);
            clearError = null;

            // Hot-fallback via disabledReactSlices on the SAME route switches React -> Legacy -> React cleanly.
            calls.length = 0;
            env.setRouteOwner(() => false);
            env.emitRegistry();
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.deepEqual(calls, [
                "ensureLegacyEmbeddedReady",
                ["syncHybridSceneRoute", lobbyRoute],
            ]);

            // Re-enabling slice on same route triggers clearHybridScene -> idle.
            calls.length = 0;
            env.setRouteOwner((route) => route.type === "Lobby");
            env.emitRegistry();
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.deepEqual(calls, ["clearHybridScene"]);

            // Transitioning Legacy -> Boot clears active Legacy scene.
            env.setRoute(lobbyMenuSpm);
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            calls.length = 0;
            env.setRoute(bootRoute);
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.deepEqual(calls, ["clearHybridScene"]);

            // Stale uninstall after re-install is a no-op; active uninstall cleans listeners.
            unsubSnap();
            unsub1();
            unsub1();
            assert.equal(lr.isHybridSceneSyncInstalled(), false);
            assert.equal(env.getNavListenerCount(), 0);
            assert.equal(env.getRegistryListenerCount(), 0);
            const unsubReinstall = lr.installHybridSceneSync();
            unsub1();
            assert.equal(lr.isHybridSceneSyncInstalled(), true);
            unsubReinstall();
            assert.equal(lr.isHybridSceneSyncInstalled(), false);
            assert.equal(env.getNavListenerCount(), 0);
            assert.equal(env.getRegistryListenerCount(), 0);
        } finally {
            lr.resetForTest();
        }
    }

    // 2. Generation race guards: returning to React or switching routes during load / ready / failure.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : lobbyRoute,
            isRouteOwnedByReact : (route) => route.type === "Lobby",
        });
        const lr = env.runtime;
        const loadDeferred = createDeferred();
        const readyDeferred1 = createDeferred();
        const readyDeferred2 = createDeferred();
        let readyCount = 0;
        const syncedRoutes = [];
        let clearCalls = 0;

        lr.registerLegacyLoader(() => loadDeferred.promise);
        try {
            lr.installHybridSceneSync();
            env.setRoute(mpwListRoute);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "loading");

            // Return to React while chunk is still downloading -> stale resolution must NOT call syncHybridSceneRoute.
            env.setRoute(lobbyRoute);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            loadDeferred.resolve(createStubHandle("race-1", {
                getInstalledMode          : () => null,
                ensureLegacyEmbeddedReady : () => {
                    ++readyCount;
                    return readyCount === 1 ? readyDeferred1.promise : readyDeferred2.promise;
                },
                syncHybridSceneRoute : async (route) => {
                    syncedRoutes.push(route);
                    return true;
                },
                clearHybridScene : async () => {
                    ++clearCalls;
                },
            }));
            await flush();
            assert.equal(readyCount, 0);
            assert.deepEqual(syncedRoutes, []);
            assert.equal(clearCalls, 0);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");

            // Switch Legacy A -> Legacy B while ensureLegacyEmbeddedReady is in flight -> only Legacy B syncs.
            env.setRoute(mpwListRoute);
            await flush();
            assert.equal(readyCount, 1);
            env.setRoute(roomListRoute);
            await flush();
            assert.equal(readyCount, 2);
            readyDeferred1.resolve();
            await flush();
            assert.deepEqual(syncedRoutes, []);
            readyDeferred2.resolve();
            await flush();
            assert.deepEqual(syncedRoutes, [roomListRoute]);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");

            // Stale rejection after switching back to React must NOT flip status to "error".
            lr.resetForTest();
            const failDeferred = createDeferred();
            lr.registerLegacyLoader(() => failDeferred.promise);
            env.setRouteSilent(mpwListRoute);
            lr.installHybridSceneSync();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "loading");
            env.setRoute(lobbyRoute);
            failDeferred.reject(new Error("stale-hybrid-boom"));
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
        } finally {
            lr.resetForTest();
        }
    }

    // 3. Full mode non-interference (installHybridSceneSync & retryHybridSceneSync).
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : mpwListRoute,
            isRouteOwnedByReact : () => false,
        });
        const lr = env.runtime;
        let syncCalls = 0;
        let clearCalls = 0;
        lr.registerHandle(createStubHandle("full-mode", {
            getInstalledMode     : () => "full",
            syncHybridSceneRoute : async () => {
                ++syncCalls;
                return true;
            },
            clearHybridScene : async () => {
                ++clearCalls;
            },
        }));
        try {
            lr.installHybridSceneSync();
            env.setRoute(lobbyRoute);
            lr.retryHybridSceneSync();
            await flush();
            assert.equal(syncCalls, 0);
            assert.equal(clearCalls, 0);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
        } finally {
            lr.resetForTest();
        }
    }

    // 4. Error state + retryHybridSceneSync recovery + resetForTest symmetric teardown.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : mpwListRoute,
            isRouteOwnedByReact : (route) => route.type === "Lobby",
        });
        const lr = env.runtime;
        let attempts = 0;
        lr.registerLegacyLoader(async () => {
            ++attempts;
            if (attempts === 1) {
                throw new Error("hybrid-chunk-404");
            }
            return createStubHandle("recovered-hybrid", {
                getInstalledMode          : () => null,
                ensureLegacyEmbeddedReady : async () => {},
                syncHybridSceneRoute      : async () => true,
            });
        });

        try {
            // retryHybridSceneSync before install is a safe no-op.
            lr.retryHybridSceneSync();
            assert.equal(attempts, 0);

            lr.installHybridSceneSync();
            await flush();
            assert.equal(attempts, 1);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "error");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, "hybrid-chunk-404");

            // Redundant notifications in error state do NOT auto-spam retries.
            env.emitRegistry();
            env.emitNav();
            await flush();
            assert.equal(attempts, 1);

            // retryHybridSceneSync recovers to active and clears error message.
            lr.retryHybridSceneSync();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "loading");
            await flush();
            assert.equal(attempts, 2);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);

            // retryHybridSceneSync on Boot / React route is a safe no-op.
            env.setRoute(lobbyRoute);
            await flush();
            lr.retryHybridSceneSync();
            assert.equal(attempts, 2);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");

            // resetForTest cancels in-flight sync, unsubscribes both stores, and resets snapshot.
            const pendingDeferred = createDeferred();
            lr.resetForTest();
            assert.equal(lr.isHybridSceneSyncInstalled(), false);
            assert.equal(env.getNavListenerCount(), 0);
            assert.equal(env.getRegistryListenerCount(), 0);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
            assert.equal(lr.getSnapshot().revision, 0);

            lr.registerLegacyLoader(() => pendingDeferred.promise);
            env.setRouteSilent(mpwListRoute);
            lr.installHybridSceneSync();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "loading");
            assert.equal(env.getNavListenerCount(), 1);
            assert.equal(env.getRegistryListenerCount(), 1);
            lr.resetForTest();
            assert.equal(env.getNavListenerCount(), 0);
            assert.equal(env.getRegistryListenerCount(), 0);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.equal(lr.getSnapshot().revision, 0);
            pendingDeferred.resolve(createStubHandle("after-reset"));
            await flush();
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
        } finally {
            lr.resetForTest();
        }
    }
});

test("LegacyUiShell.syncHybridSceneRoute and clearHybridScene manage BwWarHudCoordinator exclusively for the 4 war routes", async () => {
    const h = createLegacyShellModeHarness();
    try {
        // First call while uninstalled/not booted triggers ensureLegacyEmbeddedReady once.
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "MpwMyWarList" }), true);
        assert.equal(h.getEnsureLegacyUiReadyCalls(), 1);
        assert.equal(h.shell.getInstalledMode(), "hybrid");
        assert.equal(h.getCoordinatorInitCount(), 0);
        assert.equal(h.getCoordinatorUninstallCount(), 0);

        // Once installed and booted, subsequent sync skips ensureLegacyEmbeddedReady.
        h.setIsBootedForTest(true);
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "Lobby" }), true);
        assert.equal(h.getEnsureLegacyUiReadyCalls(), 1);
        assert.equal(h.getCoordinatorInitCount(), 0);

        // MapEditorWar must NOT activate BwWarHudCoordinator.
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "MapEditorWar", slotIndex : 0, isReview : false }), true);
        assert.equal(h.getCoordinatorInitCount(), 0);

        // All 4 regular/replay war routes activate coordinator when syncRoute returns true, and deactivate on leave/clear.
        const warRoutes = [
            { type : "MultiPlayerWar", warId : 1 },
            { type : "SinglePlayerWar", slotIndex : 0 },
            { type : "ReplayWar", replayId : 2 },
            { type : "HalfwayReplayWar", warId : 3 },
        ];
        for (let i = 0; i < warRoutes.length; ++i) {
            const route = warRoutes[i];
            assert.equal(await h.shell.syncHybridSceneRoute(route), true);
            assert.equal(h.getCoordinatorInitCount(), i + 1);
            assert.equal(h.getCoordinatorUninstallCount(), i);
            await h.shell.clearHybridScene();
            assert.equal(h.getCoordinatorUninstallCount(), i + 1);
            assert.equal(h.getClearSceneCalls(), i + 1);
        }

        // Entering a war route when syncRoute returns false must NOT activate BwWarHudCoordinator.
        h.setSyncRouteImpl(() => false);
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "MultiPlayerWar", warId : 9 }), false);
        assert.equal(h.getCoordinatorInitCount(), 4);

        // Leaving a war route to Lobby or MapEditorWar deactivates coordinator before/without leaking.
        h.setSyncRouteImpl(() => true);
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "SinglePlayerWar", slotIndex : 1 }), true);
        assert.equal(h.getCoordinatorInitCount(), 5);
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "MapEditorWar", slotIndex : 0, isReview : false }), true);
        assert.equal(h.getCoordinatorUninstallCount(), 5);

        // uninstallForTest while hybrid coordinator is active symmetrically tears it down.
        assert.equal(await h.shell.syncHybridSceneRoute({ type : "ReplayWar", replayId : 10 }), true);
        assert.equal(h.getCoordinatorInitCount(), 6);
        h.shell.uninstallForTest();
        assert.equal(h.getCoordinatorUninstallCount(), 6);

        // In "full" mode, install() owns the coordinator globally; clearHybridScene must NOT uninstall it.
        h.shell.install({ mode : "full" });
        assert.equal(h.getCoordinatorInitCount(), 7);
        await h.shell.clearHybridScene();
        assert.equal(h.getCoordinatorUninstallCount(), 6);
        h.shell.uninstallForTest();
        assert.equal(h.getCoordinatorUninstallCount(), 7);
    } finally {
        h.shell.uninstallForTest();
        h.domHost.resetForTest();
    }
});

test("UiBridges_LegacyRuntime.installHybridSceneSync works with real Core barrel without TDZ using PanelOverrideRegistry route ownership", async () => {
    const load = await loadInternalModules();
    const internal = await load(path.join(srcDir, "internal.ts"));
    const lr = internal.UiBridges_LegacyRuntime;
    const nav = internal.AppSessions_NavigationStore;
    const registry = internal.UiBridges_PanelOverrideRegistry;

    let loaderCalls = 0;
    const syncedRoutes = [];
    let clearCalls = 0;
    let currentMode = null;

    const resetAll = () => {
        lr.resetForTest();
        registry.resetForTest();
        nav.resetForTest();
    };

    try {
        resetAll();
        const unregLobby = registry.registerReactRoute("Lobby", { sliceId : "lobby" });
        lr.registerLegacyLoader(async () => {
            ++loaderCalls;
            return createStubHandle("real-core-hybrid", {
                getInstalledMode          : () => currentMode,
                ensureLegacyEmbeddedReady : async () => {
                    currentMode = "hybrid";
                },
                syncHybridSceneRoute : async (route) => {
                    syncedRoutes.push(route);
                    return true;
                },
                clearHybridScene : async () => {
                    ++clearCalls;
                },
            });
        });

        const uninstall = lr.installHybridSceneSync();
        nav.resetRoute({ type : "Lobby" }, { force : true });
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(loaderCalls, 0);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");

        // Disabling "lobby" via disabledReactSlices hot-falls back to Legacy.
        registry.setDisabledSlices(["lobby"]);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(loaderCalls, 1);
        assert.equal(syncedRoutes.length, 1);
        assert.equal(syncedRoutes[0].type, "Lobby");
        assert.equal(lr.getSnapshot().hybridSceneStatus, "active");

        // Re-enabling "lobby" clears Legacy scene and returns to idle.
        registry.setDisabledSlices([]);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(clearCalls, 1);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");

        unregLobby();
        uninstall();
    } finally {
        resetAll();
    }
});

test("UiBridges_LegacyRuntime.installHybridSceneSync handles embedded-ready/sync rejections and synchronous missing-draft redirects", async () => {
    const flush = async (count = 16) => {
        for (let i = 0; i < count; ++i) {
            await Promise.resolve();
        }
    };

    const mpwListRoute = Object.freeze({ type : "MpwMyWarList" });
    const createSettingsRoute = Object.freeze({ type : "CreateSettings", mode : "Mcr", draftId : "missing-1" });
    const createMapListRoute = Object.freeze({ type : "CreateMapList", mode : "Mcr" });

    // 1. ensureLegacyEmbeddedReady rejection -> error + retryHybridSceneSync recovery.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : mpwListRoute,
            isRouteOwnedByReact : () => false,
        });
        const lr = env.runtime;
        let readyAttempts = 0;
        lr.registerHandle(createStubHandle("ready-fail", {
            getInstalledMode          : () => null,
            ensureLegacyEmbeddedReady : async () => {
                ++readyAttempts;
                if (readyAttempts === 1) {
                    throw new Error("embedded-ready-failed");
                }
            },
            syncHybridSceneRoute : async () => true,
        }));
        try {
            lr.installHybridSceneSync();
            await flush();
            assert.equal(readyAttempts, 1);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "error");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, "embedded-ready-failed");

            lr.retryHybridSceneSync();
            await flush();
            assert.equal(readyAttempts, 2);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
        } finally {
            lr.resetForTest();
        }
    }

    // 2. syncHybridSceneRoute rejection -> error + retryHybridSceneSync recovery.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : mpwListRoute,
            isRouteOwnedByReact : () => false,
        });
        const lr = env.runtime;
        let syncAttempts = 0;
        lr.registerHandle(createStubHandle("sync-fail", {
            getInstalledMode          : () => "hybrid",
            ensureLegacyEmbeddedReady : async () => {},
            syncHybridSceneRoute      : async () => {
                ++syncAttempts;
                if (syncAttempts === 1) {
                    throw new Error("sync-route-failed");
                }
                return true;
            },
        }));
        try {
            lr.installHybridSceneSync();
            await flush();
            assert.equal(syncAttempts, 1);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "error");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, "sync-route-failed");

            lr.retryHybridSceneSync();
            await flush();
            assert.equal(syncAttempts, 2);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
        } finally {
            lr.resetForTest();
        }
    }

    // 3a. Synchronous fallback redirect inside syncHybridSceneRoute to a Legacy route.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : createSettingsRoute,
            isRouteOwnedByReact : () => false,
        });
        const lr = env.runtime;
        const synced = [];
        lr.registerHandle(createStubHandle("redirect-legacy", {
            getInstalledMode          : () => "hybrid",
            ensureLegacyEmbeddedReady : async () => {},
            syncHybridSceneRoute      : async (route) => {
                synced.push(route.type);
                if (route.type === "CreateSettings") {
                    env.setRoute(createMapListRoute);
                    return false;
                }
                return true;
            },
        }));
        try {
            lr.installHybridSceneSync();
            await flush();
            assert.deepEqual(synced, ["CreateSettings", "CreateMapList"]);
            assert.equal(env.getRoute().type, "CreateMapList");
            assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
        } finally {
            lr.resetForTest();
        }
    }

    // 3b. Synchronous fallback redirect inside syncHybridSceneRoute to a React-owned route.
    {
        const env = createIsolatedLegacyRuntime({
            initialRoute        : createSettingsRoute,
            isRouteOwnedByReact : (route) => route.type === "CreateMapList",
        });
        const lr = env.runtime;
        const synced = [];
        let clearCalls = 0;
        lr.registerHandle(createStubHandle("redirect-react", {
            getInstalledMode          : () => "hybrid",
            ensureLegacyEmbeddedReady : async () => {},
            syncHybridSceneRoute      : async (route) => {
                synced.push(route.type);
                if (route.type === "CreateSettings") {
                    env.setRoute(createMapListRoute);
                    return false;
                }
                return true;
            },
            clearHybridScene : async () => {
                ++clearCalls;
            },
        }));
        try {
            lr.installHybridSceneSync();
            await flush();
            assert.deepEqual(synced, ["CreateSettings"]);
            assert.equal(env.getRoute().type, "CreateMapList");
            assert.equal(clearCalls, 1);
            assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
            assert.equal(lr.getSnapshot().hybridSceneErrorMessage, null);
        } finally {
            lr.resetForTest();
        }
    }
});

test("End-to-end hybrid route handoff integrates LegacyRuntime, LegacyUiShell, LegacyScenePanelSync, GamePanels_Manager, DomHost, BlockStore, and PanelOverrideRegistry", async () => {
    const flush = async () => {
        for (let i = 0; i < 20; ++i) {
            await Promise.resolve();
        }
        await new Promise((resolve) => setImmediate(resolve));
        for (let i = 0; i < 10; ++i) {
            await Promise.resolve();
        }
    };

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

    const layers = new Map();
    const getLayer = (layerId) => {
        if (!layers.has(layerId)) {
            const children = new Set();
            layers.set(layerId, {
                children      : children,
                addUiChild    : (child) => children.add(child),
                removeUiChild : (child) => children.delete(child),
            });
        }
        return layers.get(layerId);
    };

    class FakePanel {
        setPanelConfig(config) {
            this.panelConfig = config;
        }
        setOpenData(data) {
            this.openData = data;
        }
        async open() {}
        async applyOpenData() {}
        async close() {}
    }

    const panelDefs = [
        ["LobbyBackgroundPanel", DisplayLayerId.Bottom],
        ["BroadcastPanel", DisplayLayerId.Notify0],
        ["BwBackgroundPanel", DisplayLayerId.Bottom],
        ["SpwTopPanel", DisplayLayerId.Hud0],
        ["SpwSidePanel", DisplayLayerId.Hud0],
        ["ActionPlannerPanel", DisplayLayerId.Hud0],
        ["BwTileBriefPanel", DisplayLayerId.Hud0],
        ["BwUnitBriefPanel", DisplayLayerId.Hud0],
        ["McrMainMenuPanel", DisplayLayerId.Scene],
        ["LobbyTopPanel", DisplayLayerId.Hud0],
        ["LobbyBottomPanel", DisplayLayerId.Hud0],
        ["LobbyTopRightPanel", DisplayLayerId.Hud0],
        ["UserPanel", DisplayLayerId.Hud1],
        ["CommonBlockPanel", DisplayLayerId.Notify1],
        ["CommonErrorPanel", DisplayLayerId.Top],
    ];
    const dict = {};
    for (const [panelId, layer] of panelDefs) {
        dict[panelId] = {
            panelId  : panelId,
            cls      : FakePanel,
            skinName : `${panelId}.exml`,
            layer    : layer,
        };
    }

    const activeLeaseOwners = new Set();
    const leaseCountsByOwner = new Map();
    const capturedSnapshots = [];
    const restoredSnapshots = [];
    const savedCameraSnapshot = {
        zoom : 2,
        x    : 10,
        y    : 20,
    };
    let currentScreenAdapterMode = "viewport";
    let isBooted = false;
    let coordinatorInitCount = 0;
    let coordinatorUninstallCount = 0;

    const internal = {
        Graphics_Constants    : { DisplayLayerId : DisplayLayerId },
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
            getExisted : (v) => v,
            newError   : (m, c) => Object.assign(new Error(m), { code : c }),
        },
        Stages_StageManager : {
            getLayer             : getLayer,
            getScreenAdapterMode : () => currentScreenAdapterMode,
        },
        Stages_BoardHost : {
            captureCameraSnapshot : () => {
                capturedSnapshots.push(savedCameraSnapshot);
                return savedCameraSnapshot;
            },
            restoreCameraSnapshot : (snapshot) => {
                restoredSnapshots.push(snapshot);
                return snapshot != null;
            },
        },
        ResManager : {
            getSkin           : (skinName) => ({ skinName : skinName }),
            setLegacySkinsUrl : () => {},
        },
        Ui_Utils_UiSkinHelpers : { loadSkin : () => {} },
        Logger                 : {
            warn  : () => {},
            error : () => {},
        },
        LocalData_Storage                   : { getStageScale : () => 100 },
        AppSessions_LocalSettingsController : { setStageScaleApplier : () => {} },
        AppSessions_NavigationBackController : {
            setLegacyModalBackHandler : () => () => {},
        },
        BaseWar_View_BwWarHudCoordinator : {
            init : () => {
                ++coordinatorInitCount;
            },
            uninstallForTest : () => {
                ++coordinatorUninstallCount;
            },
        },
        UiBridges_LegacyUiBridgeAdapter : {
            install          : () => {},
            uninstallForTest : () => {},
        },
        UiBridges_MapPreviewBridge : {
            getSnapshot : () => ({
                isOpen        : false,
                isReady       : false,
                transformId   : 0,
                safeAreaStage : {
                    left : 0, right : 0, top : 0, bottom : 0,
                },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        AppSessions_AppCore : {
            setUiReady : () => {},
            bootstrap  : async () => {},
        },
        AppSessions_ClientErrorReporter : { reportBootstrapError : () => false },
        UiBridges_AppUiBridge           : {
            getBaseHandlerToken : () => 0,
            setBaseHandler      : () => {},
            clearBaseHandler    : () => {},
            confirmAsync        : async () => false,
        },
        UiBridges_WarUiBridge : {
            getBaseHandlerToken : () => 0,
            setBaseHandler      : () => {},
            clearBaseHandler    : () => {},
        },
        MultiPlayerRooms_Constants : {
            MultiPlayerRoomType : {
                Atr : 0, Ccr : 1, Mcr : 2, Mfr : 3, Mmr : 4, Mrr : 5,
            },
        },
        GamePanels_Dict : { getDict : () => dict },
        Helpers_InputGate : {
            subscribePointerBlocked : () => () => {},
            isPointerBlocked        : () => false,
        },
        Ui_Components_UiTextInput : {
            blurActiveInput : () => false,
        },
    };

    internal.Stages_EgretHost = {
        acquireRenderLease : (owner) => {
            leaseCountsByOwner.set(owner, (leaseCountsByOwner.get(owner) ?? 0) + 1);
            activeLeaseOwners.add(owner);
            internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(activeLeaseOwners.size > 0);
            let released = false;
            return () => {
                if (released) {
                    return;
                }
                released = true;
                const next = (leaseCountsByOwner.get(owner) ?? 1) - 1;
                if (next <= 0) {
                    leaseCountsByOwner.delete(owner);
                    activeLeaseOwners.delete(owner);
                } else {
                    leaseCountsByOwner.set(owner, next);
                }
                internal.UiBridges_CanvasSurfaceBridge.setCanvasActive(activeLeaseOwners.size > 0);
            };
        },
        isBooted             : () => isBooted,
        boot                 : async () => ({}),
        setScreenAdapterMode : (mode) => {
            currentScreenAdapterMode = mode;
        },
        applyStageScale     : () => {},
        ensureLegacyUiReady : async () => {
            isBooted = true;
        },
        ensureLegacyMainResourcesReady : async () => {},
    };

    const moduleFiles = [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["AppSessions_BlockStore", "appSessions/BlockStore.ts"],
        ["AppSessions_SessionDraftStore", "appSessions/SessionDraftStore.ts"],
        ["AppSessions_ActiveWarStore", "appSessions/ActiveWarStore.ts"],
        ["AppSessions_NavigationStore", "appSessions/NavigationStore.ts"],
        ["UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts"],
        ["UiBridges_LegacyRuntime", "uiBridges/LegacyRuntime.ts"],
        ["GamePanels_Manager", "gamePanels/Manager.ts"],
        ["Stages_DomHost", "stages/DomHost.ts"],
        ["UiBridges_LegacyScenePanelSync", "uiBridges/LegacyScenePanelSync.ts"],
        ["UiBridges_LegacyUiShell", "uiBridges/LegacyUiShell.ts"],
    ];
    for (const [name, filename] of moduleFiles) {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const ctx = {
            exports : {},
            console : {
                ...console,
                warn  : () => {},
                error : () => {},
            },
            Error   : Error,
            Map     : Map,
            Set     : Set,
            WeakSet : WeakSet,
            Array   : Array,
            Object  : Object,
            Boolean : Boolean,
            Promise : Promise,
            String  : String,
            require : (specifier) => {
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
    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => createNoDisplayContainer(),
        getLoadingText    : () => null,
        createButton      : () => null,
    });
    const nav = internal.AppSessions_NavigationStore;
    const activeWar = internal.AppSessions_ActiveWarStore;
    const blockStore = internal.AppSessions_BlockStore;
    const registry = internal.UiBridges_PanelOverrideRegistry;
    const lr = internal.UiBridges_LegacyRuntime;
    const manager = internal.GamePanels_Manager;
    const shell = internal.UiBridges_LegacyUiShell;

    let loaderCalls = 0;
    const unregLobby = registry.registerReactRoute("Lobby", { sliceId : "lobby" });
    const unregMenuMcr = registry.registerReactRoute("LobbyMenu", {
        sliceId : "lobby-menu-mcr",
        match   : (route) => route.menu === "Mcr",
    });
    lr.registerLegacyLoader(async () => {
        ++loaderCalls;
        return shell.createLegacyRuntimeHandle();
    });
    const unsubHybrid = lr.installHybridSceneSync();

    try {
        // 1. React Lobby with no Legacy handle -> zero download, no lease, viewport mode, coordinator inactive.
        nav.resetRoute({ type : "Lobby" }, { force : true });
        await flush();
        assert.equal(loaderCalls, 0);
        assert.equal(activeLeaseOwners.has("legacy-ui-hybrid"), false);
        assert.equal(currentScreenAdapterMode, "viewport");
        assert.equal(coordinatorInitCount, 0);

        // 2. Navigate to Legacy SinglePlayerWar -> lazy loads once, opens war panels, acquires lease, switches to legacyScaled, starts coordinator.
        activeWar.setActiveWar({ kind : "SinglePlayerWar", war : { id : "spw-e2e" } });
        nav.resetRoute({ type : "SinglePlayerWar", slotIndex : 0 }, { force : true });
        await flush();
        assert.equal(loaderCalls, 1);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "active");
        assert.equal(manager.checkIsPanelOpen(dict.SpwTopPanel), true);
        assert.equal(manager.checkIsPanelOpen(dict.BwBackgroundPanel), true);
        assert.equal(manager.checkIsPanelOpen(dict.BroadcastPanel), true);
        assert.equal(activeLeaseOwners.has("legacy-ui-hybrid"), true);
        assert.equal(currentScreenAdapterMode, "legacyScaled");
        assert.deepEqual(capturedSnapshots, [savedCameraSnapshot]);
        assert.equal(coordinatorInitCount, 1);
        assert.equal(coordinatorUninstallCount, 0);

        // 3. Return to React Lobby -> stops coordinator, closes war panels, releases lease, restores viewport & camera snapshot.
        nav.resetRoute({ type : "Lobby" }, { force : true });
        await flush();
        assert.equal(coordinatorUninstallCount, 1);
        assert.equal(manager.checkIsPanelOpen(dict.SpwTopPanel), false);
        assert.equal(manager.checkIsPanelOpen(dict.BwBackgroundPanel), false);
        assert.equal(manager.checkIsPanelOpen(dict.BroadcastPanel), false);
        assert.equal(manager.getActiveLegacyPanelCount(), 0);
        assert.equal(activeLeaseOwners.has("legacy-ui-hybrid"), false);
        assert.equal(currentScreenAdapterMode, "viewport");
        assert.deepEqual(restoredSnapshots, [savedCameraSnapshot]);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");

        // 4. Open Legacy modal UserPanel while on React Lobby -> acquires hybrid lease.
        assert.equal(await lr.openLegacyPanel("UserPanel", { userId : 1 }), true);
        await flush();
        assert.equal(manager.checkIsPanelOpen(dict.UserPanel), true);
        assert.equal(activeLeaseOwners.has("legacy-ui-hybrid"), true);

        // 5. Registering unrelated modal override on the SAME React Lobby route must NOT close UserPanel.
        const unregChat = registry.registerOverride("ChatPanel", {
            open  : () => {},
            close : () => {},
        });
        await flush();
        assert.equal(manager.checkIsPanelOpen(dict.UserPanel), true);
        unregChat();

        // 6. Active CommonBlockPanel + CommonErrorPanel survive React A -> React B route clear while UserPanel closes.
        const releaseBlock = blockStore.acquireBlock({ title : "Busy", content : "Saving" });
        await manager.openPanel(dict.CommonBlockPanel, {});
        await manager.openPanel(dict.CommonErrorPanel, {});
        nav.resetRoute({ type : "LobbyMenu", menu : "Mcr" }, { force : true });
        await flush();
        assert.equal(manager.checkIsPanelOpen(dict.UserPanel), false);
        assert.equal(manager.checkIsPanelOpen(dict.CommonBlockPanel), true);
        assert.equal(manager.checkIsPanelOpen(dict.CommonErrorPanel), true);

        releaseBlock();
        await manager.closePanel(dict.CommonBlockPanel);
        await manager.closePanel(dict.CommonErrorPanel);
        await flush();
        assert.equal(manager.getActiveLegacyPanelCount(), 0);
        assert.equal(activeLeaseOwners.has("legacy-ui-hybrid"), false);
        assert.equal(currentScreenAdapterMode, "viewport");

        // 7. Wildcard kill-switch hot-degrades LobbyMenu (Mcr) to Legacy and restores React on clear.
        registry.setDisabledSlices(["*"]);
        await flush();
        assert.equal(manager.checkIsPanelOpen(dict.McrMainMenuPanel), true);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "active");

        registry.setDisabledSlices([]);
        await flush();
        assert.equal(manager.checkIsPanelOpen(dict.McrMainMenuPanel), false);
        assert.equal(lr.getSnapshot().hybridSceneStatus, "idle");
    } finally {
        unsubHybrid();
        unregLobby();
        unregMenuMcr();
        lr.resetForTest();
        shell.uninstallForTest();
        domHost.resetForTest();
        registry.resetForTest();
        activeWar.clearActiveWar();
        nav.resetForTest();
    }
});

test("LegacyUiShell auto-blurs active Legacy UiTextInput via InputGate, React root focusin, clearHybridScene, and uninstallForTest", async () => {
    const events = [];
    const createMockNode = (id) => {
        const node = {
            id       : id,
            children : [],
            style    : {
                visibility    : "",
                pointerEvents : "none",
                zIndex        : "",
            },
            appendChild : (child) => {
                node.children.push(child);
                return child;
            },
            contains : (target) => {
                if (target === node) {
                    return true;
                }
                return node.children.some((child) => child.contains(target));
            },
        };
        return node;
    };

    const uiRoot = createMockNode("tw-ui-root");
    const uiInput = uiRoot.appendChild(createMockNode("react-ui-input"));
    const modalRoot = createMockNode("tw-modal-root");
    const modalInput = modalRoot.appendChild(createMockNode("react-modal-input"));
    const textInputContainer = createMockNode("TextInputContainer");
    const textInputChild = textInputContainer.appendChild(createMockNode("legacy-dom-input"));
    const body = createMockNode("body");
    const unrelated = createMockNode("unrelated");

    const focusInCaptureListeners = new Set();
    const documentObj = {
        body             : body,
        activeElement    : null,
        addEventListener : (type, listener, useCapture) => {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.add(listener);
            }
        },
        removeEventListener : (type, listener, useCapture) => {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.delete(listener);
            }
        },
        getElementById : (id) => {
            if (id === "tw-ui-root") return uiRoot;
            if (id === "tw-modal-root") return modalRoot;
            if (id === "TextInputContainer") return textInputContainer;
            return null;
        },
        querySelector : () => null,
        createElement : () => createMockNode("el"),
    };
    const emitFocusIn = (target) => {
        const event = {
            type   : "focusin",
            target : target,
        };
        for (const listener of Array.from(focusInCaptureListeners)) {
            listener(event);
        }
    };

    let blurCalls = 0;
    const internal = {
        Keyboard_KbManager : {
            pushBlocker : () => () => {},
        },
        GamePanels_Manager : {
            setYieldExemptPanelIds() {},
            setModalExemptPanelIds() {},
            clearLegacyForegroundPanelReport() {},
            triggerTopLegacyModalBack       : () => "none",
            getActiveLegacyPanelCount       : () => 0,
            subscribeActiveLegacyPanelCount : () => () => {},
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
        UiBridges_LegacyScenePanelSync : {
            install    : () => () => {},
            clearScene : async () => {
                events.push("clearScene");
            },
        },
        Stages_EgretHost : {
            acquireRenderLease : () => () => {},
            applyStageScale() {},
            setScreenAdapterMode() {},
            isBooted            : () => true,
            ensureLegacyUiReady : async () => {},
        },
        Stages_StageManager : {
            getScreenAdapterMode : () => "viewport",
        },
        Stages_BoardHost : {
            captureCameraSnapshot : () => null,
            restoreCameraSnapshot : () => false,
        },
        LocalData_Storage : {
            getStageScale : () => 100,
        },
        UiBridges_MapPreviewBridge : {
            getSnapshot : () => ({
                isOpen        : false,
                isReady       : false,
                transformId   : 0,
                safeAreaStage : {
                    left : 0, right : 0, top : 0, bottom : 0,
                },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        UiBridges_PanelOverrideRegistry : {
            hasOverride : () => false,
        },
        ResManager : {
            setLegacySkinsUrl() {},
        },
        Ui_Components_UiTextInput : {
            blurActiveInput : () => {
                ++blurCalls;
                events.push("blurActiveInput");
                return true;
            },
        },
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["Helpers_InputGate", "helpers/InputGate.ts"],
        ["Stages_DomHost", "stages/DomHost.ts"],
        ["UiBridges_LegacyUiShell", "uiBridges/LegacyUiShell.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const ctx = {
            exports  : {},
            document : documentObj,
            console  : {
                ...console,
                warn  : () => {},
                error : () => {},
            },
            Error   : Error,
            Map     : Map,
            Set     : Set,
            Array   : Array,
            Object  : Object,
            Boolean : Boolean,
            Promise : Promise,
            require : (specifier) => {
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

    const inputGate = internal.Helpers_InputGate;
    const domHost = internal.Stages_DomHost;
    const shell = internal.UiBridges_LegacyUiShell;

    try {
        // 1. Pre-existing pointer blocker triggers immediate blur on install().
        const releasePreExisting = inputGate.pushPointerBlocker();
        assert.equal(inputGate.isPointerBlocked(), true);
        shell.install({ mode : "hybrid" });
        assert.equal(blurCalls, 1);
        assert.equal(focusInCaptureListeners.size, 1);

        // Releasing pre-existing blocker does not blur again.
        releasePreExisting();
        assert.equal(blurCalls, 1);

        // 2. pushPointerBlocker() triggers on false -> true only (nested acquire and releases do not trigger).
        const releasePtr1 = inputGate.pushPointerBlocker();
        assert.equal(blurCalls, 2);
        const releasePtr2 = inputGate.pushPointerBlocker();
        assert.equal(blurCalls, 2);
        releasePtr1();
        releasePtr2();
        assert.equal(blurCalls, 2);

        // 3. pushModalBlocker() triggers on false -> true only.
        const releaseModal = inputGate.pushModalBlocker();
        assert.equal(blurCalls, 3);
        releaseModal();
        assert.equal(blurCalls, 3);

        // 4. Capture-phase focusin blurs for #tw-ui-root, #tw-modal-root, and descendants; ignores others.
        emitFocusIn(uiRoot);
        assert.equal(blurCalls, 4);
        emitFocusIn(uiInput);
        assert.equal(blurCalls, 5);
        emitFocusIn(modalRoot);
        assert.equal(blurCalls, 6);
        emitFocusIn(modalInput);
        assert.equal(blurCalls, 7);

        emitFocusIn(textInputContainer);
        emitFocusIn(textInputChild);
        emitFocusIn(body);
        emitFocusIn(unrelated);
        emitFocusIn(null);
        assert.equal(blurCalls, 7);

        // 5. clearHybridScene() blurs strictly BEFORE LegacyScenePanelSync.clearScene().
        events.length = 0;
        await shell.clearHybridScene();
        assert.deepEqual(events, ["blurActiveInput", "clearScene"]);
        assert.equal(blurCalls, 8);

        // 6. uninstallForTest() removes listeners, unsubscribes InputGate, and blurs once.
        shell.uninstallForTest();
        assert.equal(blurCalls, 9);
        assert.equal(focusInCaptureListeners.size, 0);

        // Repeated uninstallForTest(), blocker transitions, and focusin do not trigger blurActiveInput().
        shell.uninstallForTest();
        const releaseAfterUninstall = inputGate.pushPointerBlocker();
        releaseAfterUninstall();
        const releaseModalAfterUninstall = inputGate.pushModalBlocker();
        releaseModalAfterUninstall();
        emitFocusIn(uiInput);
        emitFocusIn(modalInput);
        assert.equal(blurCalls, 9);
    } finally {
        shell.uninstallForTest();
        domHost.resetForTest();
        inputGate.resetForTest();
    }
});

test("LegacyUiShell integrates with real internalLegacy.ts barrel and real Ui_Components_UiTextInput without TDZ", async () => {
    const loadLegacy = await loadLegacyInternalModules({
        window : {
            URL          : URL,
            Number       : Number,
            GAME_VERSION : "Legacy",
        },
    });
    const shell = await loadLegacy(path.join(srcDir, "uiBridges", "LegacyUiShell.ts"));
    const inputGate = await loadLegacy(path.join(srcDir, "helpers", "InputGate.ts"));
    const uiTextInput = await loadLegacy(path.join(srcDir, "ui", "components", "UiTextInput.ts"));
    const domHost = await loadLegacy(path.join(srcDir, "stages", "DomHost.ts"));

    try {
        assert.equal(typeof uiTextInput.hasActiveFocusedInput, "function");
        assert.equal(typeof uiTextInput.blurActiveInput, "function");
        assert.equal(uiTextInput.hasActiveFocusedInput(), false);
        assert.equal(uiTextInput.blurActiveInput(), false);

        domHost.setRuntimeAdapterForTest({
            getEgretContainer : () => null,
        });
        shell.install({
            mode           : "hybrid",
            installDomHost : false,
        });
        const releaseBlocker = inputGate.pushPointerBlocker();
        releaseBlocker();
        shell.uninstallForTest();
    } finally {
        shell.uninstallForTest();
        domHost.resetForTest();
        inputGate.resetForTest();
    }
});

test("LegacyUiShell enforces zero top-level Ui_Components_UiTextInput access (TDZ guard), supports full-mode auto-blur, is idempotent on repeat install, and no-ops uninstallForTest when idle", () => {
    const createMockNode = (id) => {
        const node = {
            id       : id,
            children : [],
            style    : {
                visibility    : "",
                pointerEvents : "none",
                zIndex        : "",
            },
            appendChild : (child) => {
                node.children.push(child);
                return child;
            },
            contains : (target) => {
                if (target === node) {
                    return true;
                }
                return node.children.some((child) => child.contains(target));
            },
        };
        return node;
    };

    const uiRoot = createMockNode("tw-ui-root");
    const uiInput = uiRoot.appendChild(createMockNode("react-ui-input"));
    const modalRoot = createMockNode("tw-modal-root");
    const modalInput = modalRoot.appendChild(createMockNode("react-modal-input"));
    const focusInCaptureListeners = new Set();
    const documentObj = {
        body             : createMockNode("body"),
        activeElement    : null,
        addEventListener : (type, listener, useCapture) => {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.add(listener);
            }
        },
        removeEventListener : (type, listener, useCapture) => {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.delete(listener);
            }
        },
        getElementById : (id) => {
            if (id === "tw-ui-root") return uiRoot;
            if (id === "tw-modal-root") return modalRoot;
            return null;
        },
        querySelector : () => null,
        createElement : () => createMockNode("el"),
    };
    const emitFocusIn = (target) => {
        const event = {
            type   : "focusin",
            target : target,
        };
        for (const listener of Array.from(focusInCaptureListeners)) {
            listener(event);
        }
    };

    let blurCalls = 0;
    let isEvaluating = true;
    let topLevelUiTextInputAccessed = false;
    const uiTextInputProxy = new Proxy({
        blurActiveInput : () => {
            ++blurCalls;
            return true;
        },
    }, {
        get : (target, prop) => {
            if (isEvaluating) {
                topLevelUiTextInputAccessed = true;
            }
            return target[prop];
        },
    });

    const internal = {
        Keyboard_KbManager : {
            pushBlocker : () => () => {},
        },
        GamePanels_Manager : {
            setYieldExemptPanelIds() {},
            setModalExemptPanelIds() {},
            clearLegacyForegroundPanelReport() {},
            triggerTopLegacyModalBack       : () => "none",
            getActiveLegacyPanelCount       : () => 0,
            subscribeActiveLegacyPanelCount : () => () => {},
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
        UiBridges_LegacyScenePanelSync : {
            install    : () => () => {},
            clearScene : async () => {},
        },
        Stages_EgretHost : {
            acquireRenderLease : () => () => {},
            applyStageScale() {},
            setScreenAdapterMode() {},
            isBooted            : () => true,
            ensureLegacyUiReady : async () => {},
        },
        Stages_StageManager : {
            getScreenAdapterMode : () => "viewport",
        },
        Stages_BoardHost : {
            captureCameraSnapshot : () => null,
            restoreCameraSnapshot : () => false,
        },
        LocalData_Storage : {
            getStageScale : () => 100,
        },
        UiBridges_MapPreviewBridge : {
            getSnapshot : () => ({
                isOpen        : false,
                isReady       : false,
                transformId   : 0,
                safeAreaStage : {
                    left : 0, right : 0, top : 0, bottom : 0,
                },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        UiBridges_PanelOverrideRegistry : {
            hasOverride : () => false,
        },
        ResManager : {
            setLegacySkinsUrl() {},
        },
        Ui_Components_UiTextInput : uiTextInputProxy,
    };

    for (const [name, filename] of [
        ["AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts"],
        ["UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts"],
        ["Helpers_InputGate", "helpers/InputGate.ts"],
        ["Stages_DomHost", "stages/DomHost.ts"],
    ]) {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const ctx = {
            exports  : {},
            document : documentObj,
            console  : {
                ...console,
                warn  : () => {},
                error : () => {},
            },
            Error   : Error,
            Map     : Map,
            Set     : Set,
            Array   : Array,
            Object  : Object,
            Boolean : Boolean,
            Promise : Promise,
            require : (specifier) => {
                assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
                return internal;
            },
        };
        vm.runInNewContext(compiled, ctx);
        internal[name] = ctx.exports;
    }

    const shellCompiled = ts.transpileModule(
        readFileSync(path.join(srcDir, "uiBridges", "LegacyUiShell.ts"), "utf8"),
        {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        },
    ).outputText;
    const shellCtx = {
        exports  : {},
        document : documentObj,
        console  : {
            ...console,
            warn  : () => {},
            error : () => {},
        },
        Error   : Error,
        Object  : Object,
        Promise : Promise,
        require : (specifier) => {
            if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                return { default : "/assets/AllSkins-mock.json" };
            }
            assert.match(specifier, /\/internalLegacy(?:\.ts)?$/);
            return internal;
        },
    };
    vm.runInNewContext(shellCompiled, shellCtx);
    isEvaluating = false;
    assert.equal(
        topLevelUiTextInputAccessed,
        false,
        "LegacyUiShell must not read Ui_Components_UiTextInput at module top level (TDZ guard)",
    );

    const inputGate = internal.Helpers_InputGate;
    const domHost = internal.Stages_DomHost;
    const shell = shellCtx.exports;

    try {
        // Uninstalling when idle is a no-op and must not call blurActiveInput().
        shell.uninstallForTest();
        assert.equal(blurCalls, 0);

        // Repeat install({ mode: "full" }) is idempotent and registers capture focusin once.
        shell.install({ mode : "full" });
        shell.install({ mode : "full" });
        assert.equal(focusInCaptureListeners.size, 1);

        const releasePtr = inputGate.pushPointerBlocker();
        assert.equal(blurCalls, 1);
        releasePtr();

        const releaseModal = inputGate.pushModalBlocker();
        assert.equal(blurCalls, 2);
        releaseModal();

        emitFocusIn(uiInput);
        assert.equal(blurCalls, 3);
        emitFocusIn(modalInput);
        assert.equal(blurCalls, 4);

        shell.uninstallForTest();
        assert.equal(focusInCaptureListeners.size, 0);
        assert.equal(blurCalls, 5);

        const releaseAfter = inputGate.pushPointerBlocker();
        releaseAfter();
        const releaseModalAfter = inputGate.pushModalBlocker();
        releaseModalAfter();
        emitFocusIn(uiInput);
        emitFocusIn(modalInput);
        assert.equal(blurCalls, 5);
    } finally {
        shell.uninstallForTest();
        domHost.resetForTest();
        inputGate.resetForTest();
    }
});

test("End-to-end hybrid integration: LegacyUiShell + real InputGate + DomHost + mobile UiTextInput + LegacyRuntime route handoff auto-blur cleanly without stealing React focus", async () => {
    const flush = async () => {
        for (let i = 0; i < 20; ++i) {
            await Promise.resolve();
        }
        await new Promise((resolve) => setImmediate(resolve));
        for (let i = 0; i < 10; ++i) {
            await Promise.resolve();
        }
    };

    const createMockClassList = () => {
        const classes = new Set();
        return {
            add    : (...names) => {
                for (const name of names) classes.add(name);
            },
            remove : (...names) => {
                for (const name of names) classes.delete(name);
            },
            contains : (name) => classes.has(name),
        };
    };

    class MockDomNode {
        constructor(tagName, id = "") {
            this.nodeName = tagName.toUpperCase();
            this.tagName = this.nodeName;
            this.id = id;
            this.style = {
                visibility    : "",
                pointerEvents : "",
                zIndex        : "",
            };
            this.children = [];
            this.parentNode = null;
            this.listeners = new Map();
            this.attributes = new Map();
            this.classList = createMockClassList();
            this.value = "";
            this.placeholder = "";
            this.textContent = "";
            this.type = "";
            this.enterKeyHint = "";
            this.selectionStart = 0;
            this.selectionEnd = 0;
            this.focusCount = 0;
            this.blurCount = 0;
        }
        appendChild(child) {
            if (child.parentNode && child.parentNode !== this) {
                child.parentNode.removeChild(child);
            }
            if (!this.children.includes(child)) {
                this.children.push(child);
            }
            child.parentNode = this;
            return child;
        }
        insertBefore(newNode, referenceNode) {
            if (newNode.parentNode && newNode.parentNode !== this) {
                newNode.parentNode.removeChild(newNode);
            }
            const existingIndex = this.children.indexOf(newNode);
            if (existingIndex >= 0) {
                this.children.splice(existingIndex, 1);
            }
            if (referenceNode == null) {
                this.children.push(newNode);
            } else {
                const idx = this.children.indexOf(referenceNode);
                if (idx < 0) {
                    this.children.push(newNode);
                } else {
                    this.children.splice(idx, 0, newNode);
                }
            }
            newNode.parentNode = this;
            return newNode;
        }
        removeChild(child) {
            const idx = this.children.indexOf(child);
            if (idx >= 0) {
                this.children.splice(idx, 1);
                child.parentNode = null;
            }
            return child;
        }
        contains(target) {
            if (target === this) {
                return true;
            }
            return this.children.some((child) => child.contains(target));
        }
        addEventListener(type, listener) {
            let list = this.listeners.get(type);
            if (!list) {
                list = [];
                this.listeners.set(type, list);
            }
            if (!list.includes(listener)) {
                list.push(listener);
            }
        }
        removeEventListener(type, listener) {
            const list = this.listeners.get(type);
            if (!list) return;
            const idx = list.indexOf(listener);
            if (idx >= 0) {
                list.splice(idx, 1);
            }
        }
        dispatchEvent(type, event = {}) {
            const list = [...(this.listeners.get(type) ?? [])];
            const ev = {
                type           : type,
                target         : this,
                defaultPrevented : false,
                preventDefault() {
                    this.defaultPrevented = true;
                },
                ...event,
            };
            for (const listener of list) {
                listener(ev);
            }
            return ev;
        }
        setAttribute(key, value) {
            this.attributes.set(key, String(value));
        }
        removeAttribute(key) {
            this.attributes.delete(key);
        }
        setSelectionRange(start, end) {
            this.selectionStart = start;
            this.selectionEnd = end;
        }
        focus() {
            this.focusCount += 1;
            this.dispatchEvent("focus");
        }
        blur() {
            this.blurCount += 1;
            this.dispatchEvent("blur");
        }
        select() {}
    }

    const visualViewportListeners = new Map();
    const visualViewport = {
        offsetLeft : 0,
        offsetTop  : 0,
        width      : 390,
        height     : 420,
        addEventListener(type, listener) {
            let list = visualViewportListeners.get(type);
            if (!list) {
                list = [];
                visualViewportListeners.set(type, list);
            }
            if (!list.includes(listener)) {
                list.push(listener);
            }
        },
        removeEventListener(type, listener) {
            const list = visualViewportListeners.get(type);
            if (!list) return;
            const idx = list.indexOf(listener);
            if (idx >= 0) {
                list.splice(idx, 1);
            }
        },
        listenerCount(type) {
            return (visualViewportListeners.get(type) ?? []).length;
        },
    };

    const uiRoot = new MockDomNode("div", "tw-ui-root");
    const uiReactInput = uiRoot.appendChild(new MockDomNode("input", "react-ui-input"));
    const modalRoot = new MockDomNode("div", "tw-modal-root");
    const modalReactInput = modalRoot.appendChild(new MockDomNode("input", "react-modal-input"));
    const textInputContainer = new MockDomNode("div", "TextInputContainer");
    textInputContainer.style.pointerEvents = "none";
    const egretContainer = new MockDomNode("div", "egret-player");
    const focusInCaptureListeners = new Set();

    const documentObj = {
        body          : new MockDomNode("body", "body"),
        activeElement : null,
        addEventListener(type, listener, useCapture) {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.add(listener);
            }
        },
        removeEventListener(type, listener, useCapture) {
            if (type === "focusin" && useCapture === true) {
                focusInCaptureListeners.delete(listener);
            }
        },
        getElementById(id) {
            if (id === "tw-ui-root") return uiRoot;
            if (id === "tw-modal-root") return modalRoot;
            if (id === "TextInputContainer") return textInputContainer;
            return null;
        },
        querySelector : () => null,
        createElement : (tag) => new MockDomNode(tag),
    };
    const emitCaptureFocusIn = (target) => {
        const ev = {
            type   : "focusin",
            target : target,
        };
        for (const listener of Array.from(focusInCaptureListeners)) {
            listener(ev);
        }
    };

    class MockUiContainerBase {
        constructor() {
            this._children = [];
            this._events = new Map();
            this._eventListeners = new Map();
            this._eventAgent = {
                addAutoEnterFrameListener : (cb, thisObj) => this._register("enterFrame", cb, thisObj),
                addUiCommonEventListener  : (type, cb, thisObj) => this._register(type, cb, thisObj),
                addPointerEventListener   : (type, cb, thisObj) => this._register(type, cb, thisObj),
            };
            this._manualWidth = undefined;
            this._manualHeight = undefined;
            this._x = 0;
            this._y = 0;
        }
        _register(type, cb, thisObj) {
            let list = this._eventListeners.get(type);
            if (!list) {
                list = [];
                this._eventListeners.set(type, list);
            }
            list.push({ cb : cb, thisObj : thisObj });
        }
        emitLifecycle(type) {
            for (const entry of [...(this._eventListeners.get(type) ?? [])]) {
                entry.cb.call(entry.thisObj);
            }
        }
        getEventAgent() {
            return this._eventAgent;
        }
        addChild(child) {
            this._children.push(child);
            return child;
        }
        setMouseStyle() {}
        setIsTouchEnabled() {}
        setUnscaledManualWidth(w) {
            if (this._manualWidth === w) return false;
            this._manualWidth = w;
            return true;
        }
        getUnscaledManualWidth() {
            return this._manualWidth;
        }
        setUnscaledManualHeight(h) {
            if (this._manualHeight === h) return false;
            this._manualHeight = h;
            return true;
        }
        getUnscaledManualHeight() {
            return this._manualHeight;
        }
        applySizeFromSizerInfo(w, h) {
            this._manualWidth = w;
            this._manualHeight = h;
            return true;
        }
        setX(x) {
            this._x = x;
        }
        setY(y) {
            this._y = y;
        }
        setScaleX() {}
        setScaleY() {}
        setAnchorOffsetX() {}
        setAnchorOffsetY() {}
        setAlpha() {}
        setIsVisible() {}
        setRotationInDegree() {}
        _checkAndAddAutoSizerInfo() {}
        localToGlobal(x, y) {
            return { x : this._x + x, y : this._y + y };
        }
        dispatchEventWith(type, _bubbles, data) {
            let list = this._events.get(type);
            if (!list) {
                list = [];
                this._events.set(type, list);
            }
            list.push(data);
        }
    }

    class MockUiLabel {
        constructor() {
            this._text = "";
            this._fontFamily = "Arial";
            this._fontSize = 20;
            this._textColor = 0xffffff;
            this._isItalic = false;
            this._isBold = false;
            this._lineSpacing = 0;
            this._strokeWidth = 0;
            this._strokeColor = 0;
            this._hAlign = 0;
            this._vAlign = 0;
            this._visible = true;
            this._matrix = {
                equals : () => true,
                clone() {
                    return { scale() {}, equals : () => true };
                },
            };
        }
        setIsVisible(v) {
            this._visible = v;
        }
        getIsVisible() {
            return this._visible;
        }
        getText() {
            return this._text;
        }
        setText(t) {
            this._text = t;
        }
        getFontFamily() {
            return this._fontFamily;
        }
        setFontFamily(f) {
            this._fontFamily = f;
        }
        getFontSize() {
            return this._fontSize;
        }
        setFontSize(s) {
            this._fontSize = s;
        }
        getTextColor() {
            return this._textColor;
        }
        setTextColor(c) {
            this._textColor = c;
        }
        getIsItalic() {
            return this._isItalic;
        }
        setIsItalic(v) {
            this._isItalic = v;
        }
        getIsBold() {
            return this._isBold;
        }
        setIsBold(v) {
            this._isBold = v;
        }
        getLineSpacing() {
            return this._lineSpacing;
        }
        setLineSpacing(s) {
            this._lineSpacing = s;
        }
        getStrokeWidth() {
            return this._strokeWidth;
        }
        setStrokeWidth(w) {
            this._strokeWidth = w;
        }
        getStrokeColor() {
            return this._strokeColor;
        }
        setStrokeColor(c) {
            this._strokeColor = c;
        }
        getHorizontalAlign() {
            return this._hAlign;
        }
        setHorizontalAlign(a) {
            this._hAlign = a;
        }
        getVerticalAlign() {
            return this._vAlign;
        }
        setVerticalAlign(a) {
            this._vAlign = a;
        }
        setUnscaledManualWidth() {}
        setAutoShrinkWidth() {}
        setUnscaledManualHeight() {}
        setAutoShrinkHeight() {}
        $getConcatenatedMatrix() {
            return this._matrix;
        }
    }

    const clearSceneObservations = [];
    const internal = {
        Keyboard_KbManager : {
            pushBlocker : () => () => {},
        },
        GamePanels_Manager : {
            setYieldExemptPanelIds() {},
            setModalExemptPanelIds() {},
            clearLegacyForegroundPanelReport() {},
            triggerTopLegacyModalBack       : () => "none",
            getActiveLegacyPanelCount       : () => 0,
            subscribeActiveLegacyPanelCount : () => () => {},
        },
        AppSessions_NavigationBackController : {
            setLegacyModalBackHandler : () => () => {},
        },
        AppSessions_LocalSettingsController : { setStageScaleApplier() {} },
        AppSessions_ClientErrorReporter     : { reportBootstrapError : () => false },
        BaseWar_View_BwWarHudCoordinator    : {
            init() {},
            uninstallForTest() {},
        },
        UiBridges_LegacyUiBridgeAdapter : {
            install() {},
            uninstallForTest() {},
        },
        UiBridges_LegacyScenePanelSync : {
            install    : () => () => {},
            syncRoute  : () => true,
            clearScene : async () => {
                clearSceneObservations.push({
                    stage                 : "clearScene",
                    hasActiveFocusedInput : internal.Ui_Components_UiTextInput.hasActiveFocusedInput(),
                    pointerEvents         : textInputContainer.style.pointerEvents,
                });
            },
        },
        Stages_EgretHost : {
            acquireRenderLease : () => () => {},
            applyStageScale() {},
            setScreenAdapterMode() {},
            isBooted            : () => true,
            ensureLegacyUiReady : async () => {},
        },
        Stages_StageManager : {
            getScreenAdapterMode        : () => "viewport",
            getCanvasBoundingClientRect : () => ({ left : 0, top : 0, width : 390, height : 844 }),
            getStage                    : () => ({ stageWidth : 540, stageHeight : 1168 }),
        },
        Stages_BoardHost : {
            captureCameraSnapshot : () => null,
            restoreCameraSnapshot : () => false,
        },
        LocalData_Storage : {
            getStageScale : () => 100,
        },
        UiBridges_MapPreviewBridge : {
            getSnapshot : () => ({
                isOpen        : false,
                isReady       : false,
                transformId   : 0,
                safeAreaStage : {
                    left : 0, right : 0, top : 0, bottom : 0,
                },
                backdropEnabled : false,
                revision        : 0,
            }),
            subscribe : () => () => {},
        },
        UiBridges_AppUiBridge : {
            getBaseHandlerToken : () => 0,
            setBaseHandler() {},
            clearBaseHandler() {},
        },
        UiBridges_WarUiBridge : {
            getBaseHandlerToken : () => 0,
            setBaseHandler() {},
            clearBaseHandler() {},
        },
        ResManager : {
            setLegacySkinsUrl() {},
        },
        Logger : {
            warn() {},
            error() {},
        },
        Helpers_Misc : {
            getExisted : (v) => v,
            newError   : (msg) => new Error(msg),
        },
        Helpers_Compatibility : { isPc : false },
        Helpers_AppEnv        : { getApkBridge : () => null },
        Helpers_PointerInput  : {
            MouseStyleType   : { Text : "text" },
            PointerEventType : { Tap : "tap" },
        },
        Lang_TextType : {
            TextType : { B0026 : 1026 },
        },
        Lang_Utils : {
            getText : () => "Confirm",
        },
        Ui_Types_UiCommonEventType : {
            UiCommonEventType : {
                AddedToStage     : "addedToStage",
                RemovedFromStage : "removedFromStage",
            },
        },
        Ui_Components_UiContainerBase : {
            UiContainerBase : MockUiContainerBase,
        },
        Ui_Types_UiHorizontalAlign : {
            UiHorizontalAlign : { Left : 0, Center : 1, Right : 2 },
        },
        Ui_Types_UiInputEventType : {
            UiInputEventType : {
                KeyDown  : "KeyDown",
                KeyUp    : "KeyUp",
                KeyInput : "KeyInput",
                FocusIn  : "FocusIn",
                FocusOut : "FocusOut",
            },
        },
        Ui_Components_UiLabel : {
            UiLabel : MockUiLabel,
        },
        Ui_Types_UiVerticalAlign : {
            UiVerticalAlign : { Top : 0, Middle : 1, Bottom : 2 },
        },
        Ui_Utils_UiSizerHelpers : {
            loadSizerOptions() {},
            checkAndAddAutoSizerInfo() {},
        },
        Ui_Utils_UiSkinHelpers : {
            getRevisedAttrValue : () => ({ needChange : false, value : undefined }),
        },
        Ui_Utils_UiHelpers : {
            getWorldVisible : () => true,
            getWorldAlpha   : () => 1,
        },
    };

    const vmContext = vm.createContext({
        scrollX        : 0,
        scrollY        : 0,
        scrollTo() {},
        visualViewport : visualViewport,
        document       : documentObj,
        console        : {
            ...console,
            warn  : () => {},
            error : () => {},
        },
        Number  : Number,
        Error   : Error,
        Map     : Map,
        Set     : Set,
        WeakSet : WeakSet,
        Array   : Array,
        Object  : Object,
        Boolean : Boolean,
        Promise : Promise,
        String  : String,
    });
    vm.runInContext("globalThis.window = globalThis", vmContext);

    const loadRealModule = (name, filename) => {
        const compiled = ts.transpileModule(
            readFileSync(path.join(srcDir, filename), "utf8"),
            {
                compilerOptions : {
                    target : ts.ScriptTarget.ES2023,
                    module : ts.ModuleKind.CommonJS,
                },
            },
        ).outputText;
        const moduleExports = {};
        const fn = vm.runInContext(
            "(function (exports, require) { " + compiled + "\n})",
            vmContext,
        );
        fn(moduleExports, (specifier) => {
            if (specifier === "../assets/resource/AllSkins.json?url&no-inline") {
                return { default : "/assets/AllSkins-mock.json" };
            }
            assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/);
            return internal;
        });
        internal[name] = moduleExports;
        return moduleExports;
    };

    loadRealModule("AuxiliaryTypes_ExternalStore", "auxiliaryTypes/ExternalStore.ts");
    loadRealModule("UiBridges_CanvasSurfaceBridge", "uiBridges/CanvasSurfaceBridge.ts");
    loadRealModule("AppSessions_BlockStore", "appSessions/BlockStore.ts");
    loadRealModule("AppSessions_SessionDraftStore", "appSessions/SessionDraftStore.ts");
    const inputGate = loadRealModule("Helpers_InputGate", "helpers/InputGate.ts");
    const domHost = loadRealModule("Stages_DomHost", "stages/DomHost.ts");
    const nav = loadRealModule("AppSessions_NavigationStore", "appSessions/NavigationStore.ts");
    const registry = loadRealModule("UiBridges_PanelOverrideRegistry", "uiBridges/PanelOverrideRegistry.ts");
    const lr = loadRealModule("UiBridges_LegacyRuntime", "uiBridges/LegacyRuntime.ts");
    const uiTextInput = loadRealModule("Ui_Components_UiTextInput", "ui/components/UiTextInput.ts");
    const shell = loadRealModule("UiBridges_LegacyUiShell", "uiBridges/LegacyUiShell.ts");

    domHost.setRuntimeAdapterForTest({
        getEgretContainer : () => egretContainer,
        getLoadingText    : () => null,
        createButton      : () => null,
    });

    let unregLobby = () => {};
    let unsubHybrid = () => {};
    try {
        // 1. InputGate modal blocker deactivates active mobile UiTextInput.
        shell.install({ mode : "hybrid" });
        const legacyInput = new uiTextInput.UiTextInput();
        legacyInput.emitLifecycle("addedToStage");
        legacyInput.focus();
        const card = textInputContainer.children[0];
        const domField = card.children[0];

        assert.equal(uiTextInput.hasActiveFocusedInput(), true);
        assert.equal(textInputContainer.style.pointerEvents, "auto");
        assert.equal(textInputContainer.classList.contains("tw-mobile-input-active"), true);
        assert.equal(visualViewport.listenerCount("resize"), 1);

        const releaseModal = inputGate.pushModalBlocker();
        assert.equal(uiTextInput.hasActiveFocusedInput(), false);
        assert.equal(textInputContainer.style.pointerEvents, "none");
        assert.equal(textInputContainer.classList.contains("tw-mobile-input-active"), false);
        assert.equal(visualViewport.listenerCount("resize"), 0);
        assert.equal((legacyInput._events.get("FocusOut") ?? []).length, 1);
        releaseModal();

        // 2. Mobile backdrop tap + React root focusin closes card without stealing React focus.
        for (const reactTarget of [modalReactInput, uiReactInput]) {
            const focusOutBefore = (legacyInput._events.get("FocusOut") ?? []).length;
            legacyInput.focus();
            assert.equal(uiTextInput.hasActiveFocusedInput(), true);
            textInputContainer.dispatchEvent("pointerdown", { target : textInputContainer });
            assert.equal(uiTextInput.hasActiveFocusedInput(), true);
            assert.equal(card.style.display, "flex");

            documentObj.activeElement = reactTarget;
            const blurBeforeFocusIn = domField.blurCount;
            emitCaptureFocusIn(reactTarget);
            assert.equal(uiTextInput.hasActiveFocusedInput(), false);
            assert.equal(textInputContainer.style.pointerEvents, "none");
            assert.equal(textInputContainer.classList.contains("tw-mobile-input-active"), false);
            assert.equal(domField.blurCount, blurBeforeFocusIn);
            assert.equal((legacyInput._events.get("FocusOut") ?? []).length, focusOutBefore + 1);
        }

        // 3. Hybrid route handoff: LegacyRuntime -> LegacyUiShell.clearHybridScene() blurs before clearScene().
        unregLobby = registry.registerReactRoute("Lobby", { sliceId : "lobby" });
        lr.registerLegacyLoader(async () => shell.createLegacyRuntimeHandle());
        unsubHybrid = lr.installHybridSceneSync();

        nav.resetRoute({ type : "LobbyMenu", menu : "Mcr" }, { force : true });
        await flush();
        assert.equal(lr.getSnapshot().hybridSceneStatus, "active");

        const focusOutBeforeRouteClear = (legacyInput._events.get("FocusOut") ?? []).length;
        legacyInput.focus();
        assert.equal(uiTextInput.hasActiveFocusedInput(), true);
        clearSceneObservations.length = 0;

        nav.resetRoute({ type : "Lobby" }, { force : true });
        await flush();
        assert.equal(clearSceneObservations.length, 1);
        assert.deepEqual(clearSceneObservations[0], {
            stage                 : "clearScene",
            hasActiveFocusedInput : false,
            pointerEvents         : "none",
        });
        assert.equal((legacyInput._events.get("FocusOut") ?? []).length, focusOutBeforeRouteClear + 1);

        // 4. uninstallForTest() blurs active mobile UiTextInput and detaches listeners cleanly.
        legacyInput.focus();
        assert.equal(uiTextInput.hasActiveFocusedInput(), true);
        shell.uninstallForTest();
        assert.equal(uiTextInput.hasActiveFocusedInput(), false);
        assert.equal(textInputContainer.style.pointerEvents, "none");
        assert.equal(textInputContainer.classList.contains("tw-mobile-input-active"), false);
        assert.equal(visualViewport.listenerCount("resize"), 0);
        assert.equal(visualViewport.listenerCount("scroll"), 0);
        assert.equal(focusInCaptureListeners.size, 0);

        const releasePostUninstall = inputGate.pushModalBlocker();
        releasePostUninstall();
        emitCaptureFocusIn(modalReactInput);
        assert.equal(uiTextInput.hasActiveFocusedInput(), false);
    } finally {
        unsubHybrid();
        unregLobby();
        lr.resetForTest();
        shell.uninstallForTest();
        domHost.resetForTest();
        registry.resetForTest();
        nav.resetForTest();
        inputGate.resetForTest();
    }
});

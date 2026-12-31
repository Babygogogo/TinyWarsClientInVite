import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(root, "src");

const toPlain = value => JSON.parse(JSON.stringify(value));

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function createFakeTimers() {
    let nextId = 0;
    const timers = new Map();
    return {
        timers,
        setTimeout(cb, delay) {
            const id = ++nextId;
            timers.set(id, { cb, delay });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        runNext() {
            const first = timers.entries().next();
            if (first.done) {
                return null;
            }
            const [id, entry] = first.value;
            timers.delete(id);
            entry.cb();
            return entry.delay;
        },
    };
}

function makeAuthSettings(overrides = {}) {
    return Object.freeze({
        textureVersion                : 0,
        isSetPathMode                 : false,
        isShowGridBorder              : false,
        isAutoScrollMap               : false,
        isUnitFlickeringOnFullEnergy  : true,
        isReplayResultVisible         : true,
        canAcceptNotFollowingMessages : false,
        unitMoveAniSpeedMultiplierPct : 100,
        isScreenVibrationEnabled      : true,
        lobbyBgmCode                  : 10000,
        mapEditorBgmCode              : 10100,
        mapEditorAutoSaveTime         : null,
        opacitySettings               : null,
        coBgmSettings                 : Object.freeze([]),
        ...overrides,
    });
}

async function setupController() {
    const load = await loadInternalModules();
    const controller = await load(path.join(srcDir, "appSessions", "UserSettingsController.ts"));
    const authUserStore = await load(path.join(srcDir, "appSessions", "AuthUserStore.ts"));
    const graphicsConstants = await load(path.join(srcDir, "graphics", "Constants.ts"));
    const { ServerErrorCode } = await load(path.join(srcDir, "utils", "ServerErrorCode.ts"));
    const { UserOpacitySettings } = await load(path.join(srcDir, "proto", "schema", "CommonProto", "User", "UserOpacitySettings.ts"));
    const registry = await load(path.join(srcDir, "appSessions", "DomainReadModelRegistry.ts"));

    controller.resetForTest();
    return {
        controller,
        authUserStore,
        graphicsConstants,
        ServerErrorCode,
        UserOpacitySettings,
        registry,
    };
}

test("UserSettingsController coalesces rapid scalar toggles over 250ms, overlays effective settings without mutating authoritative state, and maps textureVersion", async () => {
    const { controller, graphicsConstants } = await setupController();
    const timers = createFakeTimers();
    let authSettings = makeAuthSettings();
    let textureResolution = graphicsConstants.TextureResolutionId.Dor;
    let cannotChangeToasts = 0;
    const rpcCalls = [];

    controller.setRuntimeAdapterForTest({
        getAuthSettingsSnapshot      : () => authSettings,
        getTextureResolutionTypeId   : () => textureResolution,
        showCannotChangeTextureToast : () => { ++cannotChangeToasts; },
        setTimeout                   : timers.setTimeout,
        clearTimeout                 : timers.clearTimeout,
        reqUserSetSettings           : async (payload, options) => {
            rpcCalls.push({ payload, options });
            authSettings = makeAuthSettings({
                ...authSettings,
                textureVersion                : payload.unitAndTileTextureVersion ?? authSettings.textureVersion,
                isShowGridBorder              : payload.isShowGridBorder ?? authSettings.isShowGridBorder,
                isAutoScrollMap               : payload.isAutoScrollMap ?? authSettings.isAutoScrollMap,
                isUnitFlickeringOnFullEnergy  : payload.isUnitFlickeringOnFullEnergy ?? authSettings.isUnitFlickeringOnFullEnergy,
                unitMoveAniSpeedMultiplierPct : payload.unitMoveAniSpeedMultiplierPct ?? authSettings.unitMoveAniSpeedMultiplierPct,
            });
            return { ok : true, data : {} };
        },
    });

    try {
        assert.equal(controller.DEFAULT_DEBOUNCE_MS, 250);
        const initialSnap = controller.getSnapshot();
        assert.equal(Object.isFrozen(initialSnap), true);
        assert.equal(controller.getEffectiveSettings(), authSettings);

        // Multiple toggles within debounce window coalesce into 1 RPC, and same-key double toggle flips back using overlay.
        controller.toggleShowGridBorder();
        controller.toggleAutoScrollMap();
        controller.toggleAutoScrollMap();
        controller.toggleUnitMoveFaster();
        assert.equal(controller.toggleTextureVersion(), true);

        assert.equal(timers.timers.size, 1);
        assert.equal([...timers.timers.values()][0].delay, 250);
        assert.equal(rpcCalls.length, 0);

        // Authoritative settings remain untouched while effective settings reflect pendingPatch immediately.
        assert.equal(authSettings.isShowGridBorder, false);
        assert.equal(authSettings.isAutoScrollMap, false);
        assert.equal(authSettings.unitMoveAniSpeedMultiplierPct, 100);
        assert.equal(authSettings.textureVersion, graphicsConstants.TextureVersionId.V0);

        const effective = controller.getEffectiveSettings();
        assert.equal(Object.isFrozen(effective), true);
        assert.equal(effective.isShowGridBorder, true);
        assert.equal(effective.isAutoScrollMap, false);
        assert.equal(effective.unitMoveAniSpeedMultiplierPct, 300);
        assert.equal(effective.textureVersion, graphicsConstants.TextureVersionId.V1);

        // Trilogy resolution blocks texture switching and shows toast without queuing RPC patch.
        textureResolution = graphicsConstants.TextureResolutionId.Trilogy;
        assert.equal(controller.toggleTextureVersion(), false);
        assert.equal(cannotChangeToasts, 1);
        assert.equal(controller.getEffectiveSettings().textureVersion, graphicsConstants.TextureVersionId.V1);

        // Firing the debounce timer sends 1 coalesced RPC.
        assert.equal(timers.runNext(), 250);
        await controller.flushPendingSettings();

        assert.equal(rpcCalls.length, 1);
        assert.deepEqual(toPlain(rpcCalls[0].payload), {
            isShowGridBorder              : true,
            isAutoScrollMap               : false,
            unitMoveAniSpeedMultiplierPct : 300,
            unitAndTileTextureVersion     : graphicsConstants.TextureVersionId.V1,
            coBgmSettings                 : [],
        });
        assert.equal(controller.getSnapshot().isFlushing, false);
        assert.deepEqual({ ...controller.getSnapshot().pendingPatch }, {});
        assert.equal(controller.getEffectiveSettings().isShowGridBorder, true);
        assert.equal(controller.getEffectiveSettings().textureVersion, graphicsConstants.TextureVersionId.V1);
    } finally {
        controller.resetForTest();
    }
});

test("UserSettingsController serializes follow-up flush, rolls back unoverwritten fields on failure, and supports immediate/silent aggregation", async () => {
    const { controller, ServerErrorCode } = await setupController();
    const timers = createFakeTimers();
    const authSettings = makeAuthSettings();
    const rpcCalls = [];
    const deferreds = [];

    controller.setRuntimeAdapterForTest({
        getAuthSettingsSnapshot : () => authSettings,
        setTimeout              : timers.setTimeout,
        clearTimeout            : timers.clearTimeout,
        reqUserSetSettings      : (payload, options) => {
            const d = createDeferred();
            rpcCalls.push({ payload, options });
            deferreds.push(d);
            return d.promise;
        },
    });

    try {
        // Immediate patch triggers flush immediately without scheduling a timer.
        const firstFlush = controller.patchSettings({ isShowGridBorder : true }, { immediate : true, silentErrorToast : true });
        assert.equal(timers.timers.size, 0);
        assert.equal(rpcCalls.length, 1);
        assert.deepEqual(toPlain(rpcCalls[0].options), { silentErrorToast : true });
        assert.equal(controller.getSnapshot().isFlushing, true);

        // Queue another change while first RPC is in-flight; must NOT start a second concurrent RPC.
        controller.patchSettings({ isSetPathMode : true, isShowGridBorder : false });
        assert.equal(rpcCalls.length, 1);
        assert.equal(controller.getEffectiveSettings().isSetPathMode, true);
        assert.equal(controller.getEffectiveSettings().isShowGridBorder, false);

        // Completing the first RPC with failure records error code, keeps queued follow-up, and starts serial RPC #2.
        deferreds[0].resolve({
            ok        : false,
            reason    : "serverError",
            errorCode : ServerErrorCode.Common_RequestTooFrequent_0000,
        });
        for (let i = 0; i < 6; ++i) {
            await Promise.resolve();
        }

        assert.equal(rpcCalls.length, 2);
        assert.equal(rpcCalls[1].options, undefined);
        assert.deepEqual(toPlain(rpcCalls[1].payload), {
            isSetPathMode    : true,
            isShowGridBorder : false,
            coBgmSettings    : [],
        });
        assert.equal(controller.getSnapshot().lastErrorCode, ServerErrorCode.Common_RequestTooFrequent_0000);
        assert.equal(controller.getSnapshot().lastFailureReason, "serverError");

        // Failing the follow-up clears pendingPatch and snaps effective settings back to authoritative state.
        deferreds[1].resolve({
            ok        : false,
            reason    : "serverError",
            errorCode : ServerErrorCode.UserGuestPrivilege_0000,
        });
        assert.equal(await firstFlush, false);
        assert.equal(controller.getSnapshot().isFlushing, false);
        assert.deepEqual({ ...controller.getSnapshot().pendingPatch }, {});
        assert.equal(controller.getSnapshot().lastErrorCode, ServerErrorCode.UserGuestPrivilege_0000);
        assert.equal(controller.getEffectiveSettings().isShowGridBorder, false);
        assert.equal(controller.getEffectiveSettings().isSetPathMode, false);

        // Subsequent non-silent + silent aggregation: mixed batch disables silentErrorToast.
        controller.patchSettings({ isReplayResultVisible : false }, { silentErrorToast : true });
        controller.patchSettings({ isScreenVibrationEnabled : false }, { silentErrorToast : false });
        const mixedFlush = controller.flushPendingSettings();
        assert.equal(rpcCalls.length, 3);
        assert.equal(rpcCalls[2].options, undefined);
        deferreds[2].resolve({ ok : true, data : {} });
        assert.equal(await mixedFlush, true);
        assert.equal(controller.getSnapshot().lastErrorCode, null);
        assert.equal(controller.getSnapshot().lastFailureReason, null);
    } finally {
        controller.resetForTest();
    }
});

test("UserSettingsController opacity preview/reset/revert/commit never mutates shared proto, skips no-op RPC, rolls back on error, and cycles tickUnitOpacity", async () => {
    const { controller, UserOpacitySettings, ServerErrorCode } = await setupController();
    const initialProto = UserOpacitySettings.fromJson({
        unitOpacity           : 80,
        tileBaseOpacity       : 90,
        tileObjectOpacity     : 70,
        tileDecorationOpacity : 60,
    });
    let currentProto = initialProto;
    const writtenProtos = [];
    const rpcCalls = [];
    let nextRpcResult = { ok : true, data : {} };

    controller.setRuntimeAdapterForTest({
        getSelfOpacitySettings : () => currentProto,
        setSelfOpacitySettings : proto => {
            writtenProtos.push(proto);
            currentProto = proto;
        },
        reqUserSetSettings : async (payload, options) => {
            rpcCalls.push({ payload, options });
            return nextRpcResult;
        },
    });

    try {
        const baseline = controller.beginOpacityPreview();
        assert.deepEqual({ ...baseline }, {
            unitOpacity           : 80,
            tileBaseOpacity       : 90,
            tileObjectOpacity     : 70,
            tileDecorationOpacity : 60,
        });
        assert.equal(controller.getSnapshot().isOpacityPreviewActive, true);

        // No-op commit skips RPC completely.
        assert.equal(await controller.commitOpacityPreview(), true);
        assert.equal(rpcCalls.length, 0);
        assert.equal(controller.getSnapshot().isOpacityPreviewActive, false);

        // Preview clamps values and always writes a fresh proto instance (initialProto stays untouched).
        const previewed = controller.previewOpacity({ unitOpacity : 145.6, tileBaseOpacity : -5.2 });
        assert.deepEqual({ ...previewed }, {
            unitOpacity           : 100,
            tileBaseOpacity       : 0,
            tileObjectOpacity     : 70,
            tileDecorationOpacity : 60,
        });
        assert.notEqual(currentProto, initialProto);
        assert.equal(initialProto.getUnitOpacity(), 80);
        assert.equal(initialProto.getTileBaseOpacity(), 90);

        // Reset to default sets all four to 100 via a new proto.
        const prevRef = currentProto;
        const defaulted = controller.resetOpacityPreviewToDefault();
        assert.deepEqual({ ...defaulted }, {
            unitOpacity           : 100,
            tileBaseOpacity       : 100,
            tileObjectOpacity     : 100,
            tileDecorationOpacity : 100,
        });
        assert.notEqual(currentProto, prevRef);

        // Revert restores baseline via a fresh proto instance.
        controller.revertOpacityPreview();
        assert.equal(controller.getSnapshot().isOpacityPreviewActive, false);
        assert.notEqual(currentProto, initialProto);
        assert.deepEqual(toPlain(currentProto.toJson()), {
            unitOpacity           : 80,
            tileBaseOpacity       : 90,
            tileObjectOpacity     : 70,
            tileDecorationOpacity : 60,
        });

        // Failed commit (e.g. guest privilege) rolls back opacity to baseline and records errorCode.
        controller.beginOpacityPreview();
        controller.previewOpacity({ tileObjectOpacity : 25 });
        nextRpcResult = {
            ok        : false,
            reason    : "serverError",
            errorCode : ServerErrorCode.UserGuestPrivilege_0000,
        };
        assert.equal(await controller.commitOpacityPreview(), false);
        assert.equal(rpcCalls.length, 1);
        assert.equal(controller.getSnapshot().isOpacityPreviewActive, false);
        assert.equal(controller.getSnapshot().lastErrorCode, ServerErrorCode.UserGuestPrivilege_0000);
        assert.equal(currentProto.getTileObjectOpacity(), 70);

        // tickUnitOpacity cycles 100/null -> 75 -> 50 -> 0 -> 100.
        nextRpcResult = { ok : true, data : {} };
        const expectedCycle = [
            [null, 75],
            [100, 75],
            [75, 50],
            [50, 0],
            [0, 100],
        ];
        for (const [startVal, expectedNext] of expectedCycle) {
            currentProto = UserOpacitySettings.fromJson({ unitOpacity : startVal });
            assert.equal(await controller.tickUnitOpacity(), true);
            assert.deepEqual(toPlain(rpcCalls.at(-1).payload), {
                opacitySettings : { unitOpacity : expectedNext },
                coBgmSettings   : [],
            });
        }
        assert.ok(writtenProtos.length >= 4);
    } finally {
        controller.resetForTest();
    }
});

test("UserSettingsController drops stale in-flight responses on disconnect/logout/resetForTest and stays out of DomainReadModelRegistry (84 entries)", async () => {
    const { controller, UserOpacitySettings, ServerErrorCode, registry } = await setupController();
    const timers = createFakeTimers();
    const baseProto = UserOpacitySettings.fromJson({
        unitOpacity           : 85,
        tileBaseOpacity       : 85,
        tileObjectOpacity     : 85,
        tileDecorationOpacity : 85,
    });
    let currentProto = baseProto;
    const deferreds = [];

    controller.setRuntimeAdapterForTest({
        getSelfOpacitySettings : () => currentProto,
        setSelfOpacitySettings : proto => { currentProto = proto; },
        setTimeout             : timers.setTimeout,
        clearTimeout           : timers.clearTimeout,
        reqUserSetSettings     : () => {
            const d = createDeferred();
            deferreds.push(d);
            return d.promise;
        },
    });

    try {
        // 1. Disconnect cancels pending timer, clears in-flight patch, restores opacity preview, and ignores stale error.
        controller.beginOpacityPreview();
        controller.previewOpacity({ unitOpacity : 10 });
        const disconnectFlush = controller.patchSettings({ isShowGridBorder : true }, { immediate : true });
        controller.handleNetworkDisconnected();

        assert.equal(controller.getSnapshot().isFlushing, false);
        assert.equal(controller.getSnapshot().isOpacityPreviewActive, false);
        assert.deepEqual({ ...controller.getSnapshot().pendingPatch }, {});
        assert.equal(currentProto.getUnitOpacity(), 85);

        deferreds[0].resolve({
            ok        : false,
            reason    : "serverError",
            errorCode : ServerErrorCode.UserGuestPrivilege_0000,
        });
        assert.equal(await disconnectFlush, false);
        assert.equal(controller.getSnapshot().lastErrorCode, null);

        // 2. Logout clears lastErrorCode and discards stale in-flight response.
        const logoutFlush = controller.patchSettings({ isAutoScrollMap : true }, { immediate : true });
        controller.handleUserLogout();
        deferreds[1].resolve({
            ok        : false,
            reason    : "serverError",
            errorCode : ServerErrorCode.Common_RequestTooFrequent_0000,
        });
        assert.equal(await logoutFlush, false);
        assert.equal(controller.getSnapshot().lastErrorCode, null);
        assert.equal(controller.getSnapshot().lastFailureReason, null);

        // 3. DomainReadModelRegistry must remain at exactly 84 entries and exclude UserSettingsController.
        const entries = registry.getRegisteredEntries();
        assert.equal(entries.length, 84);
        assert.equal(entries.some(e => e.id.includes("UserSettingsController")), false);
    } finally {
        controller.resetForTest();
    }
});

test("Users_Model.reqTickSelfSettingsUnitOpacity delegates to AppSessions_UserSettingsController.tickUnitOpacity", async () => {
    const load = await loadInternalModules();
    const controller = await load(path.join(srcDir, "appSessions", "UserSettingsController.ts"));
    const usersModel = await load(path.join(srcDir, "users", "Model.ts"));
    const { UserOpacitySettings } = await load(path.join(srcDir, "proto", "schema", "CommonProto", "User", "UserOpacitySettings.ts"));

    let currentOpacity = 100;
    const rpcCalls = [];
    controller.resetForTest();
    controller.setRuntimeAdapterForTest({
        getSelfOpacitySettings : () => UserOpacitySettings.fromJson({ unitOpacity : currentOpacity }),
        reqUserSetSettings     : async (payload) => {
            rpcCalls.push(payload);
            return { ok : true, data : {} };
        },
    });

    try {
        usersModel.reqTickSelfSettingsUnitOpacity();
        for (let i = 0; i < 6; ++i) {
            await Promise.resolve();
        }
        assert.equal(rpcCalls.length, 1);
        assert.deepEqual(toPlain(rpcCalls[0]), {
            opacitySettings : { unitOpacity : 75 },
            coBgmSettings   : [],
        });

        currentOpacity = 50;
        usersModel.reqTickSelfSettingsUnitOpacity();
        for (let i = 0; i < 6; ++i) {
            await Promise.resolve();
        }
        assert.equal(rpcCalls.length, 2);
        assert.deepEqual(toPlain(rpcCalls[1]), {
            opacitySettings : { unitOpacity : 0 },
            coBgmSettings   : [],
        });
    } finally {
        controller.resetForTest();
    }
});

test("AST guard: Legacy settings panels and Users_Model.reqTickSelfSettingsUnitOpacity use UserSettingsController without direct Users_Proxy or proto mutation", () => {
    function parseTs(relPath) {
        const fullPath = path.join(srcDir, relPath);
        return ts.createSourceFile(fullPath, readFileSync(fullPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    }

    function collectIdentifiers(rootNode) {
        const names = new Set();
        function scan(node) {
            if (ts.isIdentifier(node)) {
                names.add(node.text);
            }
            ts.forEachChild(node, scan);
        }
        scan(rootNode);
        return names;
    }

    function collectPropertyAccesses(rootNode, objectName) {
        const members = new Set();
        function scan(node) {
            if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === objectName) {
                members.add(node.name.text);
            }
            ts.forEachChild(node, scan);
        }
        scan(rootNode);
        return members;
    }

    const forbiddenOpacitySetters = [
        "setUnitOpacity",
        "setTileBaseOpacity",
        "setTileObjectOpacity",
        "setTileDecorationOpacity",
    ];

    const panelExpectations = [
        {
            relPath : path.join("users", "views", "UserGraphicSettingsPanel.ts"),
            methods : [
                "toggleTextureVersion",
                "toggleShowGridBorder",
                "toggleUnitFlickeringOnFullEnergy",
                "toggleUnitMoveFaster",
                "toggleScreenVibrationEnabled",
                "getEffectiveSettings",
                "subscribe",
            ],
        },
        {
            relPath : path.join("users", "views", "UserMiscSettingsPanel.ts"),
            methods : [
                "toggleAutoScrollMap",
                "toggleReplayResultVisible",
                "toggleSetPathMode",
                "toggleCanAcceptNotFollowingMessages",
                "getEffectiveSettings",
                "subscribe",
            ],
        },
        {
            relPath : path.join("users", "views", "UserSetOpacityPanel.ts"),
            methods : [
                "beginOpacityPreview",
                "previewOpacity",
                "resetOpacityPreviewToDefault",
                "revertOpacityPreview",
                "commitOpacityPreview",
            ],
        },
    ];

    for (const { relPath, methods } of panelExpectations) {
        const source = parseTs(relPath);
        const identifiers = collectIdentifiers(source);
        assert.equal(identifiers.has("Users_Proxy"), false, `${relPath} must not reference Users_Proxy`);
        assert.equal(identifiers.has("UserOpacitySettings"), false, `${relPath} must not import or reference UserOpacitySettings`);
        for (const setter of forbiddenOpacitySetters) {
            assert.equal(identifiers.has(setter), false, `${relPath} must not mutate opacity proto via ${setter}`);
        }
        const controllerCalls = collectPropertyAccesses(source, "AppSessions_UserSettingsController");
        for (const method of methods) {
            assert.equal(controllerCalls.has(method), true, `${relPath} must call AppSessions_UserSettingsController.${method}`);
        }
    }

    const modelSource = parseTs(path.join("users", "Model.ts"));
    let tickFn = null;
    for (const stmt of modelSource.statements) {
        if (ts.isFunctionDeclaration(stmt) && stmt.name?.text === "reqTickSelfSettingsUnitOpacity") {
            tickFn = stmt;
            break;
        }
    }
    assert.ok(tickFn && tickFn.body, "Expected reqTickSelfSettingsUnitOpacity declaration in src/users/Model.ts");
    const tickIds = collectIdentifiers(tickFn.body);
    assert.equal(tickIds.has("Users_Proxy"), false, "reqTickSelfSettingsUnitOpacity must not reference Users_Proxy");
    const tickCalls = collectPropertyAccesses(tickFn.body, "AppSessions_UserSettingsController");
    assert.equal(tickCalls.has("tickUnitOpacity"), true, "reqTickSelfSettingsUnitOpacity must delegate to AppSessions_UserSettingsController.tickUnitOpacity");
});

test("Legacy settings panels runtime harness: selective switch tweening, subscription lifecycle, and opacity preview/confirm/revert", async () => {
    function compileLegacyPanel(relPath, internal) {
        const fullPath = path.join(srcDir, relPath);
        const compiled = ts.transpileModule(readFileSync(fullPath, "utf8"), {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        }).outputText;
        const ctx = {
            exports : {},
            require(specifier) {
                if (/\/internalLegacy(?:\.ts)?$/.test(specifier)) {
                    return internal;
                }
                throw new Error(`Unexpected require in ${relPath}: ${specifier}`);
            },
        };
        vm.runInNewContext(compiled, ctx);
        return ctx.exports.Panel;
    }

    function createFakeSwitch() {
        let isOn = false;
        let callback = null;
        const calls = [];
        return {
            calls,
            get tweenCalls() {
                return calls.filter(c => c.isTween).length;
            },
            setCallbackOnTouch(cb) {
                callback = cb;
            },
            tap() {
                callback?.();
            },
            getIsSwitchOn() {
                return isOn;
            },
            setIsSwitchOn(nextOn, isTween) {
                isOn = nextOn;
                calls.push({ isOn : nextOn, isTween });
            },
        };
    }

    function createFakeLabel() {
        return { setLangText() {}, setText() {} };
    }

    function createFakeLayout() {
        return { arrangeItems() {} };
    }

    function createFakeOpacityGroup() {
        return {
            getUnscaledWidth : () => 200,
            globalToLocal    : (x, y) => ({ x, y }),
        };
    }

    class FakeUiPanel {
        _setNotifyListenerArray() {}
        _setUiListenerArray() {}
        _setIsTouchMaskEnabled() {}
        _setIsCloseOnTouchedMask() {}
        _enableKeyEscapeToClosePanel() {}
        _enableDefaultOpenAndCloseAnimation() {}
        async _onClosed() {}
        closePanel() {
            this._closePanelCount = (this._closePanelCount ?? 0) + 1;
        }
    }

    // 1. UserGraphicSettingsPanel & UserMiscSettingsPanel subscription and selective tweening.
    {
        const subscribers = new Set();
        let effective = makeAuthSettings();
        const notify = () => {
            for (const listener of [...subscribers]) {
                listener();
            }
        };
        const controllerMock = {
            subscribe(listener) {
                subscribers.add(listener);
                return () => subscribers.delete(listener);
            },
            getEffectiveSettings : () => effective,
            toggleTextureVersion() {
                effective = makeAuthSettings({ ...effective, textureVersion : effective.textureVersion === 1 ? 0 : 1 });
                notify();
            },
            toggleShowGridBorder() {
                effective = makeAuthSettings({ ...effective, isShowGridBorder : !effective.isShowGridBorder });
                notify();
            },
            toggleUnitFlickeringOnFullEnergy() {
                effective = makeAuthSettings({ ...effective, isUnitFlickeringOnFullEnergy : !effective.isUnitFlickeringOnFullEnergy });
                notify();
            },
            toggleUnitMoveFaster() {
                effective = makeAuthSettings({ ...effective, unitMoveAniSpeedMultiplierPct : effective.unitMoveAniSpeedMultiplierPct === 100 ? 300 : 100 });
                notify();
            },
            toggleScreenVibrationEnabled() {
                effective = makeAuthSettings({ ...effective, isScreenVibrationEnabled : !effective.isScreenVibrationEnabled });
                notify();
            },
            toggleAutoScrollMap() {
                effective = makeAuthSettings({ ...effective, isAutoScrollMap : !effective.isAutoScrollMap });
                notify();
            },
            toggleReplayResultVisible() {
                effective = makeAuthSettings({ ...effective, isReplayResultVisible : !effective.isReplayResultVisible });
                notify();
            },
            toggleSetPathMode() {
                effective = makeAuthSettings({ ...effective, isSetPathMode : !effective.isSetPathMode });
                notify();
            },
            toggleCanAcceptNotFollowingMessages() {
                effective = makeAuthSettings({ ...effective, canAcceptNotFollowingMessages : !effective.canAcceptNotFollowingMessages });
                notify();
            },
        };
        const commonInternal = {
            AppSessions_LocalSettingsController : { setShowUnitAnimation() {}, setShowTileAnimation() {}, setShowWeatherAnimation() {} },
            AppSessions_UserSettingsController  : controllerMock,
            FloatText                           : { showLang() {} },
            GamePanels_Dict                     : { getDict : () => ({}) },
            GamePanels_Manager                  : { openPanel() {} },
            Graphics_Constants                  : { TextureVersionId : { V0 : 0, V1 : 1 } },
            Helpers_AppEnv                      : { getApkBridge : () => null },
            Helpers_Compatibility               : { isPc : true },
            Lang_Constants                      : { UndefinedError : "?", LanguageType : { Chinese : 0, English : 1, Spanish : 2 } },
            Lang_TextType                       : { TextType : new Proxy({}, { get : (_t, k) => String(k) }) },
            Lang_Utils                          : { getText : k => String(k), getLanguageTypeName : () => "EN", getCurrentLanguageType : () => 0 },
            LocalData_Storage                   : { getShowUnitAnimation : () => true, getShowTileAnimation : () => true, getShowWeatherAnimation : () => true },
            Sounds_Constants                    : { ShortSfxCode : { ButtonNeutral01 : 1 } },
            Sounds_SoundPlayer                  : { playShortSfx() {} },
            Ui_Components_UiPanel               : { UiPanel : FakeUiPanel },
        };

        const GraphicPanel = compileLegacyPanel(path.join("users", "views", "UserGraphicSettingsPanel.ts"), commonInternal);
        const graphic = new GraphicPanel();
        graphic._labelTitle = createFakeLabel();
        graphic._labelNewTexture = createFakeLabel();
        graphic._labelShowGridBorder = createFakeLabel();
        graphic._labelUnitFlickering = createFakeLabel();
        graphic._labelUnitMoveFaster = createFakeLabel();
        graphic._labelUnitAnimation = createFakeLabel();
        graphic._labelTileAnimation = createFakeLabel();
        graphic._labelWeatherAnimation = createFakeLabel();
        graphic._labelScreenVibration = createFakeLabel();
        graphic._btnSetOpacity = createFakeLabel();
        graphic._btnSetOrientation = createFakeLabel();
        graphic._btnSetStageScaler = createFakeLabel();
        graphic._uiSwitchNewTexture = createFakeSwitch();
        graphic._uiSwitchShowGridBorder = createFakeSwitch();
        graphic._uiSwitchUnitFlickering = createFakeSwitch();
        graphic._uiSwitchUnitMoveFaster = createFakeSwitch();
        graphic._uiSwitchUnitAnimation = createFakeSwitch();
        graphic._uiSwitchTileAnimation = createFakeSwitch();
        graphic._uiSwitchWeatherAnimation = createFakeSwitch();
        graphic._uiSwitchScreenVibration = createFakeSwitch();

        graphic.updateOnLoadedSkin();
        graphic._doApplyOpenData();
        assert.equal(subscribers.size, 1);

        graphic._uiSwitchShowGridBorder.tap();
        assert.equal(graphic._uiSwitchShowGridBorder.getIsSwitchOn(), true);
        assert.equal(graphic._uiSwitchShowGridBorder.tweenCalls, 1);
        for (const untouched of [
            graphic._uiSwitchNewTexture,
            graphic._uiSwitchUnitFlickering,
            graphic._uiSwitchUnitMoveFaster,
            graphic._uiSwitchScreenVibration,
        ]) {
            assert.equal(untouched.tweenCalls, 0);
        }

        // Rollback notifies subscriber and tweens only the rolled-back switch.
        effective = makeAuthSettings({ ...effective, isShowGridBorder : false });
        notify();
        assert.equal(graphic._uiSwitchShowGridBorder.getIsSwitchOn(), false);
        assert.equal(graphic._uiSwitchShowGridBorder.tweenCalls, 2);
        assert.equal(graphic._uiSwitchNewTexture.tweenCalls, 0);

        await graphic._onClosed();
        assert.equal(subscribers.size, 0);

        const MiscPanel = compileLegacyPanel(path.join("users", "views", "UserMiscSettingsPanel.ts"), commonInternal);
        const misc = new MiscPanel();
        misc._labelTitle = createFakeLabel();
        misc._labelLanguage = createFakeLabel();
        misc._btnLanguage = createFakeLabel();
        misc._groupHelpAutoScrollMap = createFakeLayout();
        misc._labelAutoScrollMap = createFakeLabel();
        misc._groupHelpIsReplayResultVisible = createFakeLayout();
        misc._labelIsReplayResultVisible = createFakeLabel();
        misc._groupHelpSetPath = createFakeLayout();
        misc._labelSetPath = createFakeLabel();
        misc._groupHelpCanAcceptNotFollowingMessages = createFakeLayout();
        misc._labelCanAcceptNotFollowingMessages = createFakeLabel();
        misc._uiSwitchAutoScrollMap = createFakeSwitch();
        misc._uiSwitchIsReplayResultVisible = createFakeSwitch();
        misc._uiSwitchSetPath = createFakeSwitch();
        misc._uiSwitchCanAcceptNotFollowingMessages = createFakeSwitch();

        misc.updateOnLoadedSkin();
        misc._doApplyOpenData();
        assert.equal(subscribers.size, 1);

        misc._uiSwitchAutoScrollMap.tap();
        assert.equal(misc._uiSwitchAutoScrollMap.getIsSwitchOn(), true);
        assert.equal(misc._uiSwitchAutoScrollMap.tweenCalls, 1);
        for (const untouched of [
            misc._uiSwitchIsReplayResultVisible,
            misc._uiSwitchSetPath,
            misc._uiSwitchCanAcceptNotFollowingMessages,
        ]) {
            assert.equal(untouched.tweenCalls, 0);
        }

        effective = makeAuthSettings({ ...effective, isAutoScrollMap : false });
        notify();
        assert.equal(misc._uiSwitchAutoScrollMap.getIsSwitchOn(), false);
        assert.equal(misc._uiSwitchAutoScrollMap.tweenCalls, 2);
        assert.equal(misc._uiSwitchSetPath.tweenCalls, 0);

        await misc._onClosed();
        assert.equal(subscribers.size, 0);
    }

    // 2. UserSetOpacityPanel preview / default / revert / external close / confirm lifecycle.
    {
        const calls = [];
        const opacityInternal = {
            AppSessions_UserSettingsController : {
                beginOpacityPreview() {
                    calls.push(["begin"]);
                },
                previewOpacity(partial) {
                    calls.push(["preview", { ...partial }]);
                },
                resetOpacityPreviewToDefault() {
                    calls.push(["default"]);
                },
                revertOpacityPreview() {
                    calls.push(["revert"]);
                },
                commitOpacityPreview() {
                    calls.push(["commit"]);
                    return Promise.resolve(true);
                },
            },
            Helpers_Misc          : { getExisted : v => v },
            Helpers_PointerInput  : { PointerEventType : { PressMove : "PressMove" } },
            Lang_Constants        : {},
            Lang_TextType         : { TextType : new Proxy({}, { get : (_t, k) => String(k) }) },
            Sounds_Constants      : { ShortSfxCode : { ButtonCancel01 : 1 } },
            Sounds_SoundPlayer    : { playShortSfx() {} },
            Ui_Components_UiPanel : { UiPanel : FakeUiPanel },
            Users_Model           : { getSelfSettingsOpacitySettings : () => null },
        };

        const OpacityPanel = compileLegacyPanel(path.join("users", "views", "UserSetOpacityPanel.ts"), opacityInternal);
        const panel = new OpacityPanel();
        panel._labelTitle = createFakeLabel();
        panel._labelUnitTitle = createFakeLabel();
        panel._labelTileBaseTitle = createFakeLabel();
        panel._labelTileObjectTitle = createFakeLabel();
        panel._labelTileDecoratorTitle = createFakeLabel();
        panel._btnConfirm = createFakeLabel();
        panel._btnDefault = createFakeLabel();
        panel._btnClose = createFakeLabel();
        panel._layoutUnit = createFakeLayout();
        panel._layoutTileBase = createFakeLayout();
        panel._layoutTileDecoration = createFakeLayout();
        panel._layoutTileObject = createFakeLayout();
        panel._layoutContent = createFakeLayout();
        panel._groupUnitOpacity = createFakeOpacityGroup();
        panel._groupTileBaseOpacity = createFakeOpacityGroup();
        panel._groupTileObjectOpacity = createFakeOpacityGroup();
        panel._groupTileDecoratorOpacity = createFakeOpacityGroup();
        panel._imgUnitPoint = { setX() {} };
        panel._imgUnitBar = { setUnscaledManualWidth() {} };
        panel._labelUnitOpacity = createFakeLabel();
        panel._imgTileBasePoint = { setX() {} };
        panel._imgTileBaseBar = { setUnscaledManualWidth() {} };
        panel._labelTileBaseOpacity = createFakeLabel();
        panel._imgTileObjectPoint = { setX() {} };
        panel._imgTileObjectBar = { setUnscaledManualWidth() {} };
        panel._labelTileObjectOpacity = createFakeLabel();
        panel._imgTileDecoratorPoint = { setX() {} };
        panel._imgTileDecoratorBar = { setUnscaledManualWidth() {} };
        panel._labelTileDecoratorOpacity = createFakeLabel();

        // Cancel flow: begin -> drag all 4 -> default -> close button -> revert.
        await panel._doApplyOpenData();
        panel._handleTouchGroupUnitOpacity({ data : { stageX : 50, stageY : 0 } });
        panel._handleTouchGroupTileBaseOpacity({ data : { stageX : 100, stageY : 0 } });
        panel._handleTouchGroupTileObjectOpacity({ data : { stageX : 150, stageY : 0 } });
        panel._handleTouchGroupTileDecorationOpacity({ data : { stageX : 200, stageY : 0 } });
        panel._onTouchedBtnDefault();
        panel._onTouchedBtnClose();
        assert.equal(panel._closePanelCount, 1);
        assert.deepEqual(calls, [
            ["begin"],
            ["preview", { unitOpacity : 25 }],
            ["preview", { tileBaseOpacity : 50 }],
            ["preview", { tileObjectOpacity : 75 }],
            ["preview", { tileDecorationOpacity : 100 }],
            ["default"],
            ["revert"],
        ]);

        // External close (without confirm) reverts safely.
        calls.length = 0;
        await panel._doApplyOpenData();
        await panel._onClosed();
        assert.deepEqual(calls, [["begin"], ["revert"]]);

        // Confirm flow: begin -> confirm -> _onClosed must NOT revert in-flight commit.
        calls.length = 0;
        await panel._doApplyOpenData();
        panel._onTouchedBtnConfirm();
        await panel._onClosed();
        assert.equal(panel._closePanelCount, 2);
        assert.deepEqual(calls, [["begin"], ["commit"]]);
    }
});

test("UserSettingsController.getEffectiveSettings caches by (authSettings, pendingPatch) reference and clears on lifecycle resets", async () => {
    const { controller } = await setupController();
    const timers = createFakeTimers();
    let authSettings = makeAuthSettings();
    const deferreds = [];

    controller.setRuntimeAdapterForTest({
        getAuthSettingsSnapshot : () => authSettings,
        setTimeout              : timers.setTimeout,
        clearTimeout            : timers.clearTimeout,
        reqUserSetSettings      : () => {
            const d = createDeferred();
            deferreds.push(d);
            return d.promise;
        },
    });

    try {
        // Empty pendingPatch returns authSettings directly.
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);

        // Non-empty pendingPatch returns a frozen, Object.is-stable object across repeated calls.
        controller.patchSettings({ isShowGridBorder : true });
        const eff1 = controller.getEffectiveSettings();
        const eff2 = controller.getEffectiveSettings();
        assert.equal(Object.isFrozen(eff1), true);
        assert.equal(eff1.isShowGridBorder, true);
        assert.equal(Object.is(eff1, eff2), true);

        // No-op re-patch with shallow-equal pendingPatch preserves cached effective reference.
        controller.patchSettings({ isShowGridBorder : true });
        assert.equal(Object.is(controller.getEffectiveSettings(), eff1), true);

        // Updating pendingPatch produces a new frozen object that stays stable on repeated reads.
        controller.patchSettings({ isAutoScrollMap : true });
        const eff3 = controller.getEffectiveSettings();
        assert.notEqual(eff3, eff1);
        assert.equal(eff3.isAutoScrollMap, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), eff3), true);

        // Updating authSettings reference while pendingPatch is unchanged produces a new cached object.
        authSettings = makeAuthSettings({ lobbyBgmCode : 10099 });
        const eff4 = controller.getEffectiveSettings();
        assert.notEqual(eff4, eff3);
        assert.equal(eff4.lobbyBgmCode, 10099);
        assert.equal(eff4.isShowGridBorder, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), eff4), true);

        // handleNetworkDisconnected clears cache and reverts to authSettings.
        controller.handleNetworkDisconnected();
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);

        // handleUserLogout clears cache and reverts to authSettings.
        controller.patchSettings({ isSetPathMode : true });
        const effLogout = controller.getEffectiveSettings();
        assert.notEqual(effLogout, authSettings);
        controller.handleUserLogout();
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);

        // Re-patching after logout produces a fresh object; resetForTest clears cache.
        controller.patchSettings({ isSetPathMode : true });
        const effAfterLogout = controller.getEffectiveSettings();
        assert.notEqual(effAfterLogout, effLogout);
        assert.equal(Object.is(controller.getEffectiveSettings(), effAfterLogout), true);
        controller.resetForTest();
        controller.setRuntimeAdapterForTest({
            getAuthSettingsSnapshot : () => authSettings,
        });
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);
    } finally {
        controller.resetForTest();
    }
});

test("UserSettingsController.getEffectiveSettings maintains cache stability across flush in-flight, commit, and failure rollback", async () => {
    const { controller } = await setupController();
    const timers = createFakeTimers();
    let authSettings = makeAuthSettings();
    const deferreds = [];

    controller.setRuntimeAdapterForTest({
        getAuthSettingsSnapshot : () => authSettings,
        setTimeout              : timers.setTimeout,
        clearTimeout            : timers.clearTimeout,
        reqUserSetSettings      : () => {
            const d = createDeferred();
            deferreds.push(d);
            return d.promise;
        },
    });

    try {
        // 1. Pending patch produces a frozen, Object.is-stable snapshot.
        controller.patchSettings({ isShowGridBorder : true });
        const effPending = controller.getEffectiveSettings();
        assert.equal(Object.isFrozen(effPending), true);
        assert.equal(effPending.isShowGridBorder, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), effPending), true);

        // 2. While flush is in-flight, effective settings reference remains stable.
        const p1 = controller.flushPendingSettings();
        assert.equal(controller.getSnapshot().isFlushing, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), effPending), true);
        assert.equal(Object.is(controller.getEffectiveSettings(), effPending), true);

        // 3. Commit success updates authSettings and clears cache instead of returning stale optimistic snapshot.
        authSettings = makeAuthSettings({ isShowGridBorder : true });
        deferreds[0].resolve({ ok : true, data : {} });
        assert.equal(await p1, true);
        assert.equal(Object.keys(controller.getSnapshot().pendingPatch).length, 0);
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);

        // 4. Failure rollback clears cache and reverts directly to authSettings.
        controller.patchSettings({ isAutoScrollMap : true });
        const effFail = controller.getEffectiveSettings();
        assert.notEqual(effFail, authSettings);
        assert.equal(effFail.isAutoScrollMap, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), effFail), true);

        const p2 = controller.flushPendingSettings();
        deferreds[1].resolve({ ok : false, reason : "serverError", errorCode : 1 });
        assert.equal(await p2, false);
        assert.equal(Object.keys(controller.getSnapshot().pendingPatch).length, 0);
        assert.equal(Object.is(controller.getEffectiveSettings(), authSettings), true);

        // 5. Re-applying the same patch creates a fresh cached reference that remains stable.
        controller.patchSettings({ isAutoScrollMap : true });
        const effRetry = controller.getEffectiveSettings();
        assert.notEqual(effRetry, effFail);
        assert.equal(effRetry.isAutoScrollMap, true);
        assert.equal(Object.is(controller.getEffectiveSettings(), effRetry), true);
    } finally {
        controller.resetForTest();
    }
});

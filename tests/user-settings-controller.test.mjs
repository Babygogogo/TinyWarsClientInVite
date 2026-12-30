import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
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

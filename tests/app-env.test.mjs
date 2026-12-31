import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(root, "src");

function loadAppEnvWithoutWindow() {
    const compiled = ts.transpileModule(
        readFileSync(path.join(srcDir, "helpers", "AppEnv.ts"), "utf8"),
        { compilerOptions : { target : ts.ScriptTarget.ES2023, module : ts.ModuleKind.CommonJS } },
    ).outputText;
    const exportsObj = {};
    const ctx = { exports : exportsObj };
    vm.runInNewContext(compiled, ctx);
    return exportsObj;
}

test("Helpers_AppEnv handles missing window and missing window properties safely", async () => {
    const noWinEnv = loadAppEnvWithoutWindow();
    assert.equal(noWinEnv.getClientVersion(), "");
    assert.equal(noWinEnv.isDevelopClient(), false);
    assert.equal(noWinEnv.getGameVersion(), "");
    assert.equal(noWinEnv.getApkBridge(), null);

    noWinEnv.setEnvForTest({
        clientVersion : "DEVELOP",
        gameVersion   : "Dor",
        apkBridge     : {
            getScreenOrientation : () => 2,
            setScreenOrientation : () => {},
        },
    });
    assert.equal(noWinEnv.getClientVersion(), "DEVELOP");
    assert.equal(noWinEnv.isDevelopClient(), true);
    assert.equal(noWinEnv.getGameVersion(), "Dor");
    assert.equal(noWinEnv.getApkBridge()?.getScreenOrientation(), 2);

    noWinEnv.resetForTest();
    assert.equal(noWinEnv.getClientVersion(), "");
    assert.equal(noWinEnv.isDevelopClient(), false);
    assert.equal(noWinEnv.getGameVersion(), "");
    assert.equal(noWinEnv.getApkBridge(), null);

    const load = await loadInternalModules({
        window : { URL : URL, Number : Number },
    });
    const appEnv = await load(path.join(srcDir, "helpers", "AppEnv.ts"));
    assert.equal(appEnv.getClientVersion(), "");
    assert.equal(appEnv.isDevelopClient(), false);
    assert.equal(appEnv.getGameVersion(), "");
    assert.equal(appEnv.getApkBridge(), null);
});

test("Helpers_AppEnv reads window globals dynamically and supports test overrides without mutating window", async () => {
    const bridgeA = {
        getScreenOrientation : () => 1,
        setScreenOrientation : () => {},
    };
    const bridgeB = {
        getScreenOrientation : () => 3,
        setScreenOrientation : () => {},
    };
    const win = {
        URL            : URL,
        Number         : Number,
        CLIENT_VERSION : "DEVELOP",
        GAME_VERSION   : "Legacy",
        TW_APK_INJECT  : bridgeA,
    };

    const load = await loadInternalModules({ window : win });
    const appEnv = await load(path.join(srcDir, "helpers", "AppEnv.ts"));

    try {
        assert.equal(appEnv.getClientVersion(), "DEVELOP");
        assert.equal(appEnv.isDevelopClient(), true);
        assert.equal(appEnv.getGameVersion(), "Legacy");
        assert.equal(appEnv.getApkBridge(), bridgeA);

        // Dynamic reflection when window properties mutate.
        win.CLIENT_VERSION = "1.2.3";
        win.GAME_VERSION = "Trilogy";
        delete win.TW_APK_INJECT;
        assert.equal(appEnv.getClientVersion(), "1.2.3");
        assert.equal(appEnv.isDevelopClient(), false);
        assert.equal(appEnv.getGameVersion(), "Trilogy");
        assert.equal(appEnv.getApkBridge(), null);

        win.TW_APK_INJECT = bridgeA;
        assert.equal(appEnv.getApkBridge(), bridgeA);

        // Partial override leaves other fields reading from window; defensive copy ignores external mutation.
        const overrides = { clientVersion : "DEVELOP" };
        appEnv.setEnvForTest(overrides);
        overrides.clientVersion = "MUTATED";
        assert.equal(appEnv.getClientVersion(), "DEVELOP");
        assert.equal(appEnv.isDevelopClient(), true);
        assert.equal(appEnv.getGameVersion(), "Trilogy");
        assert.equal(appEnv.getApkBridge(), bridgeA);

        // Explicit apkBridge: null overrides a present window.TW_APK_INJECT.
        appEnv.setEnvForTest({ apkBridge : null });
        assert.equal(appEnv.getApkBridge(), null);
        assert.equal(appEnv.getClientVersion(), "1.2.3");
        assert.equal(appEnv.getGameVersion(), "Trilogy");

        // Subsequent setEnvForTest replaces prior overrides.
        appEnv.setEnvForTest({
            gameVersion : "Dor",
            apkBridge   : bridgeB,
        });
        assert.equal(appEnv.getClientVersion(), "1.2.3");
        assert.equal(appEnv.getGameVersion(), "Dor");
        assert.equal(appEnv.getApkBridge(), bridgeB);

        // setEnvForTest(null) and resetForTest() restore window reads without altering window.
        appEnv.setEnvForTest(null);
        assert.equal(appEnv.getGameVersion(), "Trilogy");
        assert.equal(appEnv.getApkBridge(), bridgeA);
        assert.equal(win.CLIENT_VERSION, "1.2.3");
        assert.equal(win.GAME_VERSION, "Trilogy");
        assert.equal(win.TW_APK_INJECT, bridgeA);

        appEnv.setEnvForTest({ gameVersion : "Test" });
        assert.equal(appEnv.getGameVersion(), "Test");
        appEnv.resetForTest();
        assert.equal(appEnv.getGameVersion(), "Trilogy");
    } finally {
        appEnv.resetForTest();
    }
});

test("GameVersions_Utils and LocalData_Utils respect Helpers_AppEnv overrides", async () => {
    const load = await loadInternalModules({
        window : {
            URL          : URL,
            Number       : Number,
            GAME_VERSION : "Legacy",
        },
    });
    const appEnv = await load(path.join(srcDir, "helpers", "AppEnv.ts"));
    const gameVersionsUtils = await load(path.join(srcDir, "gameVersions", "Utils.ts"));
    const localDataUtils = await load(path.join(srcDir, "localData", "Utils.ts"));

    try {
        assert.equal(gameVersionsUtils.getCurrentGameEssentialConfig().clientUrl, "https://classic.tinywars.online");
        assert.equal(localDataUtils.getKeyPrefix(), "TinyWarsStorage_Legacy_");
        assert.equal(localDataUtils.getOldDatabaseName(), "TinyWarsDb_Legacy");

        appEnv.setEnvForTest({ gameVersion : "Trilogy" });
        assert.equal(gameVersionsUtils.getCurrentGameEssentialConfig().clientUrl, "https://trilogy.tinywars.online");
        assert.equal(localDataUtils.getKeyPrefix(), "TinyWarsStorage_Trilogy_");
        assert.equal(localDataUtils.getOldDatabaseName(), "TinyWarsDb_Trilogy");

        appEnv.resetForTest();
        assert.equal(localDataUtils.getKeyPrefix(), "TinyWarsStorage_Legacy_");
        assert.equal(localDataUtils.getOldDatabaseName(), "TinyWarsDb_Legacy");
    } finally {
        appEnv.resetForTest();
    }
});

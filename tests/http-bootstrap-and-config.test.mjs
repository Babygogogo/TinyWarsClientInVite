import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { deflate } from "pako";
import { readGameConfigBytes } from "./helpers/load-game-config.mjs";
import { loadInternalModules } from "./helpers/load-modules.mjs";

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

async function flushMicrotasks(count = 12) {
    for (let i = 0; i < count; ++i) {
        await Promise.resolve();
    }
}

function toArrayBuffer(bytes) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function createJsonResponse(payload, status = 200) {
    return {
        ok      : status >= 200 && status < 300,
        status  : status,
        headers : { get : () => null },
        json    : async () => payload,
    };
}

function createBinaryResponse(bytes, { status = 200, etag = null } = {}) {
    return {
        ok      : status >= 200 && status < 300,
        status  : status,
        headers : {
            get : name => {
                const lower = String(name).toLowerCase();
                if (lower === "etag") {
                    return etag;
                }
                return null;
            },
        },
        arrayBuffer : async () => toArrayBuffer(bytes),
    };
}

test("Urls_Utils.deriveServerHttpUrl handles ws/wss/http/https, base paths, query filtering, invalid inputs, and window.URL fallback", async () => {
    // 1. Standard global URL present.
    const load = await loadInternalModules({ URL : URL });
    const urlsUtils = await load(path.join(srcDir, "urls", "Utils.ts"));

    assert.equal(
        urlsUtils.deriveServerHttpUrl("wss://ws_legacy.tinywars.online", "/api/bootstrap"),
        "https://ws_legacy.tinywars.online/api/bootstrap",
    );
    assert.equal(
        urlsUtils.deriveServerHttpUrl("ws://127.0.0.1:4000/", "api/config/D0000000.bin", {
            h     : "0123456789ab",
            empty : "",
            nil   : null,
            undef : undefined,
            num   : 42,
        }),
        "http://127.0.0.1:4000/api/config/D0000000.bin?h=0123456789ab&num=42",
    );
    assert.equal(
        urlsUtils.deriveServerHttpUrl("  https://example.com:8443/prefix///?token=secret#hash  ", "/api/client-error"),
        "https://example.com:8443/prefix/api/client-error",
    );
    assert.equal(
        urlsUtils.deriveServerHttpUrl("http://localhost:4000/sub", "/healthz"),
        "http://localhost:4000/sub/healthz",
    );
    for (const invalid of ["", "   ", null, undefined, "ftp://example.com/ws", "not-a-url", "javascript:alert(1)"]) {
        assert.equal(urlsUtils.deriveServerHttpUrl(invalid, "/api/bootstrap"), null, `Expected null for ${String(invalid)}`);
    }

    // 2. Fallback to window.URL when global URL is undefined inside VM realm.
    const loadFallback = await loadInternalModules({
        URL    : undefined,
        window : { URL : URL, Number : Number },
    });
    const urlsFallback = await loadFallback(path.join(srcDir, "urls", "Utils.ts"));
    assert.equal(urlsFallback.checkIsValidHttp("https://classic.tinywars.online"), true);
    assert.equal(urlsFallback.checkIsValidHttp("ws://127.0.0.1:4000"), false);
    assert.equal(urlsFallback.checkIsValidHttp("not-a-url"), false);
    assert.equal(
        urlsFallback.deriveServerHttpUrl("ws://127.0.0.1:4000", "/api/bootstrap"),
        "http://127.0.0.1:4000/api/bootstrap",
    );

    // 3. ClientErrorReporter.deriveEndpointUrl delegates cleanly to Urls_Utils.deriveServerHttpUrl.
    const reporter = await load(path.join(srcDir, "appSessions", "ClientErrorReporter.ts"));
    assert.equal(
        reporter.deriveEndpointUrl("wss://ws_legacy.tinywars.online/"),
        "https://ws_legacy.tinywars.online/api/client-error",
    );
    assert.equal(reporter.deriveEndpointUrl("ftp://invalid"), null);
});

test("LocalData_Storage.StoreGameConfig upgrades IDB v9 -> v10 losslessly, round-trips cross-realm pako bytes, and evicts corrupted records", async () => {
    const existingStoreNames = [
        "NormalMapBriefData",
        "NormalMapRawData",
        "MpmFullReplayInfo",
        "MpmFullReplayData",
        "SpmReplayData",
        "SpmWarSaveSlotFullData",
        "MeFullData",
        "CampaignMapRawData",
        "RlwMapRawData",
        "RlwUserSave",
        "McrRoomStaticInfo",
        "CcrRoomStaticInfo",
        "MfrRoomStaticInfo",
        "MpwWarSettings",
        "MpwWarProgressInfo",
        "MpwHalfwayReplayData",
        "MpwWatchWarData",
        "MpwOngoingWarData",
        "MpwUnitStatistics",
    ];
    const records = new Map();
    const deletedKeys = [];
    const createdStores = [];
    const deletedStores = [];
    const upgradeEvents = [];
    const objectStoreNames = new Set(existingStoreNames);
    const fakeDb = {
        version          : 10,
        objectStoreNames : {
            contains : name => objectStoreNames.has(name),
        },
        createObjectStore : name => {
            createdStores.push(name);
            objectStoreNames.add(name);
            return {};
        },
        deleteObjectStore : name => {
            deletedStores.push(name);
            objectStoreNames.delete(name);
        },
        transaction : () => {
            let inFlight = 0;
            let completionScheduled = false;
            const tx = {
                oncomplete : null,
                onerror    : null,
                onabort    : null,
                objectStore : () => {
                    const scheduleCompletion = () => {
                        if (completionScheduled || (inFlight !== 0)) {
                            return;
                        }
                        completionScheduled = true;
                        queueMicrotask(() => {
                            completionScheduled = false;
                            if (inFlight === 0) {
                                tx.oncomplete?.();
                            }
                        });
                    };
                    const runRequest = (fn) => {
                        inFlight++;
                        const req = { result : undefined, error : null, onsuccess : null, onerror : null };
                        queueMicrotask(() => {
                            req.result = fn();
                            req.onsuccess?.();
                            inFlight--;
                            scheduleCompletion();
                        });
                        return req;
                    };
                    return {
                        get : key => runRequest(() => records.get(key)),
                        delete : key => runRequest(() => {
                            deletedKeys.push(key);
                            records.delete(key);
                            return undefined;
                        }),
                        put : entry => runRequest(() => {
                            records.set(entry.key, entry);
                            return entry.key;
                        }),
                    };
                },
            };
            return tx;
        },
        close : () => {},
    };

    // Intentionally do NOT override Uint8Array so pako's host-realm Uint8Array tests cross-realm safety.
    const load = await loadInternalModules({
        console : { ...console, warn : () => {} },
        window  : {
            URL       : URL,
            Number    : Number,
            indexedDB : {
                open : (_name, version) => {
                    const req = { result : fakeDb, error : null, onupgradeneeded : null, onsuccess : null, onerror : null };
                    queueMicrotask(() => {
                        upgradeEvents.push({ oldVersion : 9, newVersion : version });
                        req.onupgradeneeded?.({ oldVersion : 9, newVersion : version });
                        req.onsuccess?.();
                    });
                    return req;
                },
            },
        },
    });

    const utils = await load(path.join(srcDir, "localData", "Utils.ts"));
    const storage = await load(path.join(srcDir, "localData", "Storage.ts"));
    const accessor = await load(path.join(srcDir, "localData", "IndexedDbAccessor.ts"));

    try {
        assert.equal(utils.getNewDatabaseVersion(), 10);

        await storage.init();
        assert.deepEqual(upgradeEvents, [{ oldVersion : 9, newVersion : 10 }]);
        assert.deepEqual(createdStores, ["GameConfig"]);
        assert.deepEqual(deletedStores, []);
        assert.equal(objectStoreNames.size, 20);

        // Round-trip real FullConfigD0000000.bin bytes across realms.
        const rawBytes = new Uint8Array(readGameConfigBytes("FullConfigD0000000.bin"));
        const sha256 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        await storage.StoreGameConfig.setData("D0000000", {
            sha256   : sha256,
            rawBytes : rawBytes,
        });
        storage.StoreGameConfig.clearMemoryCache();
        const loaded = await storage.StoreGameConfig.getData("D0000000");
        assert.ok(loaded != null);
        assert.equal(loaded.sha256, sha256);
        assert.deepEqual(Array.from(loaded.rawBytes), Array.from(rawBytes));

        // Corrupted shapes & corrupted compressed bytes trigger eviction on read.
        const badEntries = [
            ["BAD_NULL", null],
            ["BAD_SHA", { sha256 : 123, compressedBytes : deflate(new Uint8Array([1, 2, 3])) }],
            ["BAD_TYPE", { sha256 : "abc", compressedBytes : [1, 2, 3] }],
            ["BAD_DEFLATE", { sha256 : "abc", compressedBytes : new Uint8Array([255, 254, 253, 252]) }],
        ];
        for (const [key, value] of badEntries) {
            records.set(key, { key : key, value : value });
            const decoded = await storage.StoreGameConfig.getData(key);
            assert.equal(decoded, null, `Expected null after evicting ${key}`);
        }
        await flushMicrotasks();
        assert.deepEqual(deletedKeys.sort(), badEntries.map(([k]) => k).sort());
    } finally {
        accessor.resetForTest();
    }
});

test("GameConfigs_Provider.fetchHttpBootstrap handles single-flight, timeout, invalid schema/errors, clock sync, and resetForTest", async () => {
    const warnings = [];
    const mockConsole = {
        ...console,
        warn : (...args) => warnings.push(args),
    };
    const load = await loadInternalModules({
        URL             : URL,
        AbortController : globalThis.AbortController,
        console         : mockConsole,
        window          : {
            URL            : URL,
            Number         : Number,
            CLIENT_VERSION : "DEVELOP",
            console        : mockConsole,
        },
    });
    const provider = await load(path.join(srcDir, "gameConfigs", "Provider.ts"));
    const timerModel = await load(path.join(srcDir, "timer", "TimerModel.ts"));

    try {
        // 1. Empty/invalid serverUrl returns null without calling fetch.
        let fetchCount = 0;
        provider.setRuntimeAdapterForTest({
            getServerUrl : () => "",
            fetch        : async () => {
                ++fetchCount;
                return createJsonResponse({});
            },
        });
        assert.equal(await provider.fetchHttpBootstrap(), null);
        assert.equal(fetchCount, 0);

        // 2. Single-flight deduplication + success updates latest version, configHashes, and TimerModel clock.
        const deferred = createDeferred();
        const fetchCalls = [];
        provider.setRuntimeAdapterForTest({
            getServerUrl : () => "wss://ws_legacy.tinywars.online",
            fetch        : (url, init) => {
                fetchCalls.push({ url : url, init : init });
                return deferred.promise;
            },
        });

        const p1 = provider.fetchHttpBootstrap();
        const p2 = provider.fetchHttpBootstrap();
        assert.equal(p1, p2);
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, "https://ws_legacy.tinywars.online/api/bootstrap");
        assert.equal(fetchCalls[0].init.method, "GET");
        assert.equal(fetchCalls[0].init.credentials, "omit");

        const hashD = "ABCDEF0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
        deferred.resolve(createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.2.3",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_123,
            configHashes        : { D0000000 : hashD },
        }));

        const [r1, r2] = await Promise.all([p1, p2]);
        assert.equal(r1, r2);
        assert.equal(Object.isFrozen(r1), true);
        assert.equal(Object.isFrozen(r1.configHashes), true);
        assert.equal(r1.latestConfigVersion, "D0000000");
        assert.equal(r1.serverTimestamp, 1_700_000_123);
        assert.equal(provider.getCachedConfigHash("D0000000"), hashD.toLowerCase());
        assert.equal(provider.LatestVersionResource.getSnapshot(null).data, "D0000000");
        assert.equal(timerModel.getServerTimestamp(), 1_700_000_123);
        assert.equal(timerModel.getSnapshot().isSynced, true);

        // 3. Timeout aborts via AbortController and resolves null with warning.
        let didAbort = false;
        warnings.length = 0;
        provider.setRuntimeAdapterForTest({
            getServerUrl : () => "wss://ws_legacy.tinywars.online",
            fetch        : (_url, init) => {
                init?.signal?.addEventListener("abort", () => {
                    didAbort = true;
                });
                return new Promise(() => {});
            },
        });
        assert.equal(await provider.fetchHttpBootstrap({ timeoutMs : 25 }), null);
        assert.equal(didAbort, true);
        assert.ok(warnings.length >= 1);

        // 4. Non-ok status, rejected fetch, invalid JSON, and invalid schema payloads all return null.
        const badCases = [
            () => Promise.resolve(createJsonResponse({}, 503)),
            () => Promise.reject(new Error("offline")),
            () => Promise.resolve({ ok : true, status : 200, headers : { get : () => null }, json : async () => { throw new Error("bad json"); } }),
            () => Promise.resolve(createJsonResponse({ schemaVersion : 2, serverVersion : "1", latestConfigVersion : "D0000000", serverTimestamp : 10, configHashes : {} })),
            () => Promise.resolve(createJsonResponse({ schemaVersion : 1, serverVersion : "1", latestConfigVersion : "", serverTimestamp : 10, configHashes : {} })),
            () => Promise.resolve(createJsonResponse({ schemaVersion : 1, serverVersion : "1", latestConfigVersion : "D0000000", serverTimestamp : -1, configHashes : {} })),
            () => Promise.resolve(createJsonResponse({ schemaVersion : 1, serverVersion : "1", latestConfigVersion : "D0000000", serverTimestamp : 10, configHashes : { D0000000 : 123 } })),
            () => Promise.resolve(createJsonResponse({ schemaVersion : 1, serverVersion : "1", latestConfigVersion : "D0000000", serverTimestamp : 10, configHashes : [] })),
        ];
        for (const makeFetch of badCases) {
            warnings.length = 0;
            provider.setRuntimeAdapterForTest({
                getServerUrl : () => "wss://ws_legacy.tinywars.online",
                fetch        : makeFetch,
            });
            assert.equal(await provider.fetchHttpBootstrap(), null);
            assert.ok(warnings.length >= 1);
        }

        // 5. resetForTest() invalidates in-flight bootstrap so late completion is ignored.
        provider.resetForTest();
        timerModel.resetForTest();
        const staleDeferred = createDeferred();
        provider.setRuntimeAdapterForTest({
            getServerUrl : () => "wss://ws_legacy.tinywars.online",
            fetch        : () => staleDeferred.promise,
        });
        const stalePromise = provider.fetchHttpBootstrap();
        provider.resetForTest();
        staleDeferred.resolve(createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "9.9.9",
            latestConfigVersion : "Z9999999",
            serverTimestamp     : 1_800_000_000,
            configHashes        : { Z9999999 : hashD },
        }));
        assert.equal(await stalePromise, null);
        assert.equal(provider.getCachedConfigHash("Z9999999"), null);
        assert.equal(provider.LatestVersionResource.getSnapshot(null).data, null);
        assert.equal(timerModel.getServerTimestamp(), 0);
    } finally {
        provider.resetForTest();
        timerModel.resetForTest();
    }
});

test("GameConfigs_Provider.GameConfigResource layered cache: cold fetch, warm IDB/memory hit, hotfix invalidation, error safety, corrupted IDB recovery, offline fallback, weak/strong ETag, ABA & logout", async () => {
    const realBytes = new Uint8Array(readGameConfigBytes("FullConfigD0000000.bin"));
    const hash1 = "111111111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const hash2 = "222222222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    const load = await loadInternalModules({
        URL             : URL,
        Uint8Array      : globalThis.Uint8Array,
        ArrayBuffer     : globalThis.ArrayBuffer,
        AbortController : globalThis.AbortController,
        console         : { ...console, warn : () => {} },
    });
    const provider = await load(path.join(srcDir, "gameConfigs", "Provider.ts"));
    const registry = await load(path.join(srcDir, "appSessions", "DomainReadModelRegistry.ts"));

    const idb = new Map();
    let idbReadCount = 0;
    let idbWriteCount = 0;
    const fetchCalls = [];
    let fetchImpl = async () => createJsonResponse({}, 503);

    function wireAdapter() {
        provider.setRuntimeAdapterForTest({
            getServerUrl     : () => "wss://ws_legacy.tinywars.online",
            fetch            : (url, init) => {
                fetchCalls.push({ url : url, init : init });
                return fetchImpl(url, init);
            },
            readLocalConfig  : async version => {
                ++idbReadCount;
                return idb.get(version) ?? null;
            },
            writeLocalConfig : async (version, data) => {
                ++idbWriteCount;
                idb.set(version, data);
            },
            updateServerClock : () => {},
        });
    }

    try {
        // 1. Cold start: IDB miss -> fetches ?h=<first12> -> decodes -> persists to IDB.
        wireAdapter();
        fetchImpl = async url => {
            if (url.endsWith("/api/bootstrap")) {
                return createJsonResponse({
                    schemaVersion       : 1,
                    serverVersion       : "1.0.0",
                    latestConfigVersion : "D0000000",
                    serverTimestamp     : 1_700_000_001,
                    configHashes        : { D0000000 : hash1 },
                });
            }
            return createBinaryResponse(realBytes, { etag : `W/"${hash1}"` });
        };

        await provider.fetchHttpBootstrap();
        fetchCalls.length = 0;
        idbReadCount = 0;
        idbWriteCount = 0;

        const coldCfg = await provider.getGameConfig("D0000000");
        assert.equal(coldCfg.getVersion(), "D0000000");
        assert.equal(idbReadCount, 1);
        assert.equal(idbWriteCount, 1);
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, `https://ws_legacy.tinywars.online/api/config/D0000000.bin?h=${hash1.slice(0, 12)}`);
        assert.equal(fetchCalls[0].init.credentials, "omit");
        assert.equal(idb.get("D0000000")?.sha256, hash1);

        // 2. Warm start: reset memory (keep IDB) -> bootstrap returns H1 -> IDB hit with 0 config fetches;
        //    next load hits memory with 0 IDB reads and 0 config fetches.
        provider.resetForTest();
        wireAdapter();
        await provider.fetchHttpBootstrap();
        fetchCalls.length = 0;
        idbReadCount = 0;
        idbWriteCount = 0;

        const warmIdbCfg = await provider.getGameConfig("D0000000");
        assert.equal(warmIdbCfg.getVersion(), "D0000000");
        assert.equal(idbReadCount, 1);
        assert.equal(fetchCalls.length, 0);
        assert.equal(idbWriteCount, 0);

        const warmMemCfg = await provider.getGameConfig("D0000000");
        assert.equal(warmMemCfg, warmIdbCfg);
        assert.equal(idbReadCount, 1);
        assert.equal(fetchCalls.length, 0);

        // 3. Hotfix hash change (H1 -> H2) invalidates stale memory/IDB without flashing old config, then overwrites IDB.
        fetchImpl = async url => {
            if (url.endsWith("/api/bootstrap")) {
                return createJsonResponse({
                    schemaVersion       : 1,
                    serverVersion       : "1.0.1",
                    latestConfigVersion : "D0000000",
                    serverTimestamp     : 1_700_000_002,
                    configHashes        : { D0000000 : hash2 },
                });
            }
            return createBinaryResponse(realBytes, { etag : `"${hash2}"` });
        };
        await provider.fetchHttpBootstrap();
        fetchCalls.length = 0;
        idbWriteCount = 0;

        const observedSnapshots = [];
        const unsub = provider.GameConfigResource.subscribe("D0000000", () => {
            observedSnapshots.push(provider.GameConfigResource.getSnapshot("D0000000"));
        });
        const hotfixCfg = await provider.getGameConfig("D0000000");
        unsub();

        assert.equal(hotfixCfg.getVersion(), "D0000000");
        assert.notEqual(hotfixCfg, warmMemCfg);
        assert.equal(observedSnapshots.some(s => s.data === warmMemCfg), false);
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, `https://ws_legacy.tinywars.online/api/config/D0000000.bin?h=${hash2.slice(0, 12)}`);
        assert.equal(idbWriteCount, 1);
        assert.equal(idb.get("D0000000")?.sha256, hash2);

        // 4. Logout preserves public cache & configHashes.
        registry.handleUserLogout();
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "ready");
        assert.equal(provider.getCachedConfigHash("D0000000"), hash2);

        // 5. Server non-ok (404/503), empty body, and corrupt protobuf bytes never write IDB.
        for (const [ver, makeRes] of [
            ["X0000001", () => createBinaryResponse(new Uint8Array(), { status : 404 })],
            ["X0000002", () => createBinaryResponse(new Uint8Array(), { status : 503 })],
            ["X0000003", () => createBinaryResponse(new Uint8Array(), { status : 200, etag : `W/"${hash1}"` })],
            ["X0000004", () => createBinaryResponse(new Uint8Array([0xff, 0xff, 0xff, 0x7f, 0x01]), { status : 200, etag : `W/"${hash1}"` })],
        ]) {
            idbWriteCount = 0;
            fetchImpl = async () => makeRes();
            const res = await provider.GameConfigResource.load(ver);
            assert.equal(res, null, `Expected null for ${ver}`);
            assert.equal(provider.GameConfigResource.getSnapshot(ver).status, "error", `Expected error status for ${ver}`);
            assert.equal(idbWriteCount, 0, `Must not write IDB on failed response for ${ver}`);
            assert.equal(idb.has(ver), false);
        }

        // 6. Corrupted protobuf in IDB falls through to HTTP fetch and overwrites IDB cleanly.
        idb.set("D0000000", { sha256 : hash2, rawBytes : new Uint8Array([0xff, 0xff, 0xff, 0x7f, 0x01]) });
        provider.resetForTest();
        wireAdapter();
        fetchCalls.length = 0;
        idbWriteCount = 0;
        fetchImpl = async () => createBinaryResponse(realBytes, { etag : `W/"${hash2}"` });
        const recoveredCfg = await provider.getGameConfig("D0000000");
        assert.equal(recoveredCfg.getVersion(), "D0000000");
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, "https://ws_legacy.tinywars.online/api/config/D0000000.bin");
        assert.equal(idbWriteCount, 1);
        assert.equal(idb.get("D0000000")?.sha256, hash2);

        // 7. Bootstrap failure offline fallback:
        //    (a) With IDB populated -> reuses IDB with 0 config fetches.
        provider.resetForTest();
        wireAdapter();
        fetchImpl = async () => createJsonResponse({}, 503);
        assert.equal(await provider.fetchHttpBootstrap(), null);
        fetchCalls.length = 0;
        idbReadCount = 0;
        const offlineCfg = await provider.getGameConfig("D0000000");
        assert.equal(offlineCfg.getVersion(), "D0000000");
        assert.equal(idbReadCount, 1);
        assert.equal(fetchCalls.length, 0);

        //    (b) With IDB empty -> fetches unparameterized URL and parses weak ETag.
        idb.clear();
        provider.resetForTest();
        wireAdapter();
        fetchCalls.length = 0;
        idbWriteCount = 0;
        fetchImpl = async () => createBinaryResponse(realBytes, { etag : `W/"${hash1.toUpperCase()}"` });
        const fallbackCfg = await provider.getGameConfig("D0000000");
        assert.equal(fallbackCfg.getVersion(), "D0000000");
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].url, "https://ws_legacy.tinywars.online/api/config/D0000000.bin");
        assert.equal(idbWriteCount, 1);
        assert.equal(idb.get("D0000000")?.sha256, hash1);

        // 8. Concurrent load dedup & resetForTest clears everything.
        idb.clear();
        provider.resetForTest();
        wireAdapter();
        const cfgDeferred = createDeferred();
        fetchCalls.length = 0;
        fetchImpl = () => cfgDeferred.promise;
        const c1 = provider.GameConfigResource.load("D0000000");
        const c2 = provider.GameConfigResource.load("D0000000");
        await flushMicrotasks();
        assert.equal(fetchCalls.length, 1);
        cfgDeferred.resolve(createBinaryResponse(realBytes, { etag : `"${hash2}"` }));
        const [res1, res2] = await Promise.all([c1, c2]);
        assert.equal(res1, res2);
        assert.equal(res1.getVersion(), "D0000000");

        // 9. NetworkDisconnected abort prevents late resolve from populating memory.
        idb.clear();
        provider.resetForTest();
        wireAdapter();
        const abortDeferred = createDeferred();
        fetchCalls.length = 0;
        fetchImpl = () => abortDeferred.promise;
        const pAbort = provider.GameConfigResource.load("D0000000");
        await flushMicrotasks();
        assert.equal(fetchCalls.length, 1);
        registry.handleNetworkDisconnected();
        assert.equal(await pAbort, null);
        abortDeferred.resolve(createBinaryResponse(realBytes, { etag : `W/"${hash1}"` }));
        await flushMicrotasks();
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "idle");

        provider.resetForTest();
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "idle");
        assert.equal(provider.getCachedConfigHash("D0000000"), null);
    } finally {
        provider.resetForTest();
    }
});

test("GameConfigs_Provider bootstrap version negotiation, compatibility evaluation, cooldown, and cached config invalidation", async () => {
    const realBytes = new Uint8Array(readGameConfigBytes("FullConfigD0000000.bin"));
    const hash1 = "111111111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const hash2 = "222222222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    const load = await loadInternalModules({
        URL             : URL,
        Uint8Array      : globalThis.Uint8Array,
        ArrayBuffer     : globalThis.ArrayBuffer,
        AbortController : globalThis.AbortController,
        console         : { ...console, warn : () => {} },
    });
    const provider = await load(path.join(srcDir, "gameConfigs", "Provider.ts"));

    try {
        assert.equal(provider.CLIENT_PROTOCOL_VERSION, 1);

        // 1. compareClientVersion boundaries.
        assert.equal(provider.compareClientVersion("26.1229.1000", "26.1230.0001"), -1);
        assert.equal(provider.compareClientVersion("26.1230.0001", "26.1230.0001"), 0);
        assert.equal(provider.compareClientVersion("27.0101.0000", "26.1230.2359"), 1);
        assert.equal(provider.compareClientVersion("26.1230.9", "26.1230.10"), -1);
        assert.equal(provider.compareClientVersion("DEVELOP", "26.1230.0001"), null);
        assert.equal(provider.compareClientVersion("", "26.1230.0001"), null);
        assert.equal(provider.compareClientVersion("26.12", "26.1230.0001"), null);
        assert.equal(provider.compareClientVersion("26.1230.abc", "26.1230.0001"), null);

        // 2. evaluateBootstrapCompatibility rules & precedence.
        assert.deepEqual(
            { ...provider.evaluateBootstrapCompatibility(null, "26.0101.0001") },
            {
                status                   : "ok",
                reason                   : "none",
                requiredMinClientVersion : null,
                serverProtocolVersion    : null,
            },
        );
        const mkInfo = (minClientVersion, protocolVersion) => ({
            schemaVersion       : 1,
            serverVersion       : "1.0.0",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_000,
            configHashes        : {},
            minClientVersion    : minClientVersion,
            protocolVersion     : protocolVersion,
        });
        assert.equal(provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 1), "DEVELOP").status, "ok");
        assert.deepEqual(
            { ...provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 2), "DEVELOP") },
            {
                status                   : "updateRecommended",
                reason                   : "protocolVersionMismatch",
                requiredMinClientVersion : "26.1230.0001",
                serverProtocolVersion    : 2,
            },
        );
        assert.deepEqual(
            { ...provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 1), "26.1229.2359") },
            {
                status                   : "updateRecommended",
                reason                   : "minClientVersion",
                requiredMinClientVersion : "26.1230.0001",
                serverProtocolVersion    : 1,
            },
        );
        assert.equal(provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 1), "26.1230.0001").status, "ok");
        assert.equal(provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 1), "26.1231.0000").status, "ok");
        assert.equal(provider.evaluateBootstrapCompatibility(mkInfo("26.1230.0001", 2), "26.0101.0000").reason, "protocolVersionMismatch");

        // 3. Parsing backward compatibility + invalid new fields rejected.
        let nowMs = 10_000;
        let fetchCalls = 0;
        let payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.0",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_001,
            configHashes        : { D0000000 : hash1 },
        });
        provider.setRuntimeAdapterForTest({
            getServerUrl     : () => "wss://ws_legacy.tinywars.online",
            now              : () => nowMs,
            updateServerClock : () => {},
            readLocalConfig  : async () => null,
            writeLocalConfig : async () => {},
            fetch            : async url => {
                if (url.endsWith("/api/bootstrap")) {
                    ++fetchCalls;
                    return payloadFactory();
                }
                return createBinaryResponse(realBytes, { etag : `W/"${hash1}"` });
            },
        });

        const legacyInfo = await provider.fetchHttpBootstrap();
        assert.equal(legacyInfo.minClientVersion, "");
        assert.equal(legacyInfo.protocolVersion, null);
        assert.equal(fetchCalls, 1);

        // 4. minIntervalMs cooldown skips within window, refreshes after window or forceRefresh.
        nowMs = 15_000;
        assert.equal(await provider.fetchHttpBootstrap({ minIntervalMs : 15_000 }), legacyInfo);
        assert.equal(fetchCalls, 1);

        // Failed refresh does NOT reset cooldown or overwrite cached bootstrapInfo.
        payloadFactory = () => createJsonResponse({}, 503);
        assert.equal(await provider.fetchHttpBootstrap({ forceRefresh : true }), null);
        assert.equal(fetchCalls, 2);

        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.1",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_002,
            configHashes        : { D0000000 : hash1 },
            minClientVersion    : " 26.1230.0001 ",
            protocolVersion     : 1,
        });
        nowMs = 25_000;
        const refreshed = await provider.fetchHttpBootstrap({ minIntervalMs : 15_000 });
        assert.equal(refreshed.minClientVersion, "26.1230.0001");
        assert.equal(refreshed.protocolVersion, 1);
        assert.equal(fetchCalls, 3);

        // After full cooldown passes -> refetches and invalidates cached config ONLY when hash changes.
        const cfg1 = await provider.getGameConfig("D0000000");
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "ready");
        nowMs = 45_000;
        await provider.fetchHttpBootstrap({ minIntervalMs : 15_000 });
        assert.equal(fetchCalls, 4);
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").data, cfg1);
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "ready");

        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.2",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_003,
            configHashes        : { D0000000 : hash2 },
            minClientVersion    : "",
            protocolVersion     : 1,
        });
        nowMs = 65_000;
        await provider.fetchHttpBootstrap({ minIntervalMs : 15_000 });
        assert.equal(fetchCalls, 5);
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").data, null);
        assert.equal(provider.GameConfigResource.getSnapshot("D0000000").status, "idle");

        // 5. Invalid minClientVersion / protocolVersion / disabledReactSlices schemas return null.
        const invalidExtras = [
            { minClientVersion : 123 },
            { minClientVersion : null },
            { minClientVersion : {} },
            { protocolVersion : 0 },
            { protocolVersion : -1 },
            { protocolVersion : 1.5 },
            { protocolVersion : "1" },
            { protocolVersion : null },
            { disabledReactSlices : "settings" },
            { disabledReactSlices : null },
            { disabledReactSlices : [123] },
            { disabledReactSlices : ["settings", null] },
        ];
        for (const extra of invalidExtras) {
            payloadFactory = () => createJsonResponse({
                schemaVersion       : 1,
                serverVersion       : "1.0.2",
                latestConfigVersion : "D0000000",
                serverTimestamp     : 1_700_000_004,
                configHashes        : { D0000000 : hash2 },
                ...extra,
            });
            assert.equal(await provider.fetchHttpBootstrap({ forceRefresh : true }), null, `Expected null for ${JSON.stringify(extra)}`);
        }

        // 6. disabledReactSlices defaults to frozen [] when absent and trims/deduplicates/sorts/freezes when present.
        assert.deepEqual(Array.from(legacyInfo.disabledReactSlices), []);
        assert.equal(Object.isFrozen(legacyInfo.disabledReactSlices), true);
        assert.equal(legacyInfo.maintenanceNotice, null);
        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.3",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_005,
            configHashes        : { D0000000 : hash2 },
            disabledReactSlices : ["  settings ", "lobby", "", "   ", "settings", "*"],
        });
        const withDisabled = await provider.fetchHttpBootstrap({ forceRefresh : true });
        assert.equal(Object.isFrozen(withDisabled.disabledReactSlices), true);
        assert.deepEqual(Array.from(withDisabled.disabledReactSlices), ["*", "lobby", "settings"]);
        assert.equal(withDisabled.maintenanceNotice, null);

        // 7. maintenanceNotice parsing: explicit null, valid trilingual (trimmed & frozen), partial/optional fields, all-empty -> null, and invalid shapes -> null payload.
        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.4",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_006,
            configHashes        : { D0000000 : hash2 },
            maintenanceNotice   : null,
        });
        assert.equal((await provider.fetchHttpBootstrap({ forceRefresh : true })).maintenanceNotice, null);

        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.5",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_007,
            configHashes        : { D0000000 : hash2 },
            maintenanceNotice   : {
                messageZh             : "  维护中  ",
                messageEn             : "  Maintenance  ",
                messageEs             : "  Mantenimiento  ",
                estimatedEndTimestamp : 1_700_003_600,
            },
        });
        const withNotice = await provider.fetchHttpBootstrap({ forceRefresh : true });
        assert.equal(Object.isFrozen(withNotice.maintenanceNotice), true);
        assert.deepEqual(
            { ...withNotice.maintenanceNotice },
            {
                messageZh             : "维护中",
                messageEn             : "Maintenance",
                messageEs             : "Mantenimiento",
                estimatedEndTimestamp : 1_700_003_600,
            },
        );

        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.6",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_008,
            configHashes        : { D0000000 : hash2 },
            maintenanceNotice   : {
                messageEn             : "  English only  ",
                estimatedEndTimestamp : null,
            },
        });
        const withPartialNotice = await provider.fetchHttpBootstrap({ forceRefresh : true });
        assert.deepEqual(
            { ...withPartialNotice.maintenanceNotice },
            {
                messageZh             : "",
                messageEn             : "English only",
                messageEs             : "",
                estimatedEndTimestamp : null,
            },
        );

        payloadFactory = () => createJsonResponse({
            schemaVersion       : 1,
            serverVersion       : "1.0.7",
            latestConfigVersion : "D0000000",
            serverTimestamp     : 1_700_000_009,
            configHashes        : { D0000000 : hash2 },
            maintenanceNotice   : {
                messageZh             : "   ",
                messageEn             : "",
                estimatedEndTimestamp : 1_700_003_600,
            },
        });
        assert.equal((await provider.fetchHttpBootstrap({ forceRefresh : true })).maintenanceNotice, null);

        const invalidNotices = [
            "maintenance",
            123,
            [],
            { messageZh : 123 },
            { messageEn : null },
            { messageEs : {} },
            { messageEn : "ok", estimatedEndTimestamp : 0 },
            { messageEn : "ok", estimatedEndTimestamp : -1 },
            { messageEn : "ok", estimatedEndTimestamp : 1.5 },
            { messageEn : "ok", estimatedEndTimestamp : "1700000000" },
            { messageEn : "ok", estimatedEndTimestamp : Number.MAX_SAFE_INTEGER + 1 },
            { messageZh : "", estimatedEndTimestamp : -1 },
        ];
        for (const maintenanceNotice of invalidNotices) {
            payloadFactory = () => createJsonResponse({
                schemaVersion       : 1,
                serverVersion       : "1.0.8",
                latestConfigVersion : "D0000000",
                serverTimestamp     : 1_700_000_010,
                configHashes        : { D0000000 : hash2 },
                maintenanceNotice   : maintenanceNotice,
            });
            assert.equal(
                await provider.fetchHttpBootstrap({ forceRefresh : true }),
                null,
                `Expected null for invalid maintenanceNotice ${JSON.stringify(maintenanceNotice)}`,
            );
        }
    } finally {
        provider.resetForTest();
    }
});

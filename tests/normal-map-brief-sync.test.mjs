import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function createStorageMock() {
    const map = new Map();
    return {
        map,
        getItem(key) {
            return map.has(key) ? map.get(key) : null;
        },
        setItem(key, value) {
            map.set(key, String(value));
        },
        removeItem(key) {
            map.delete(key);
        },
        clear() {
            map.clear();
        },
    };
}

const mockLocalStorage = createStorageMock();
let currentFetch = async () => {
    throw new Error("Unexpected fetch in test");
};

const windowObj = {
    URL,
    Number,
    GAME_VERSION: "Dor",
    localStorage: mockLocalStorage,
};

const load = await loadInternalModules({
    window: windowObj,
    fetch: (...args) => currentFetch(...args),
    Response,
    AbortController,
    Uint8Array,
    setTimeout,
    clearTimeout,
});

const NetworksManager = await load(path.join(root, "src", "networks", "Manager.ts"));
const LocalDataStorage = await load(path.join(root, "src", "localData", "Storage.ts"));
const CachedDataAccessorModule = await load(path.join(root, "src", "auxiliaryTypes", "CachedDataAccessor.ts"));
const HelpersMiscModule = await load(path.join(root, "src", "helpers", "Misc.ts"));
const { MessageCodes } = await load(path.join(root, "src", "networks", "MessageCodes.ts"));

const { NormalMapBriefData } = await load(
    path.join(root, "src", "proto", "schema", "CommonProto", "Map", "NormalMapBriefData.ts"),
);
const { S: VersionsResponse } = await load(
    path.join(root, "src", "proto", "schema", "CommonProto", "NetMessage", "MsgNormalMapGetAllEnabledBriefDataVersions", "S.ts"),
);
const { S: BriefArrayResponse } = await load(
    path.join(root, "src", "proto", "schema", "CommonProto", "NetMessage", "MsgNormalMapGetBriefDataArray", "S.ts"),
);

function makeBrief(id, dataVersion) {
    return NormalMapBriefData.fromJson({
        normalMapExtraData: {
            normalMapId: id,
            isEnabled: true,
            totalRating: 10,
            totalRaters: 2,
        },
        dataVersion,
        playersCountUnneutral: 2,
        designerName: "Designer",
        mapNameArray: [{ languageType: 1, text: `Map ${id}` }],
        mapTagIdFlags: 0,
        ruleAvailability: { canScw: true },
        hasDescription: false,
        mapModifiedTime: 1000 + id,
        mapWidth: 10,
        mapHeight: 10,
    });
}

function createModelAndProxyRuntime({ initialStore = new Map(), onBriefArrayRequest = null } = {}) {
    const storeMap = new Map(initialStore);
    const registeredListeners = new Map();
    const dispatchedNotifications = [];
    const wsRequests = [];

    const internal = {
        AuxiliaryTypes_CachedDataAccessor: CachedDataAccessorModule,
        Helpers_Misc: HelpersMiscModule,
        Utils_ClientErrorCode: { ClientErrorCode: {} },
        Users_Model: {},
        Lang_Utils: {},
        Maps_Constants: { SortType: {} },
        Networks_MessageCodes: { MessageCodes },
        Networks_Manager: {
            getNormalMapBriefSnapshotUrl: (wsUrl) => NetworksManager.getNormalMapBriefSnapshotUrl(wsUrl),
            addListeners: (listeners) => {
                for (const item of listeners) {
                    registeredListeners.set(item.msgCode, item.callback);
                }
            },
            send: () => {},
        },
        Notifications_Dispatcher: {
            dispatch: (name, payload) => {
                dispatchedNotifications.push({ name, payload });
            },
        },
        LocalData_Storage: {
            getNormalMapBriefSnapshotEtag: () => LocalDataStorage.getNormalMapBriefSnapshotEtag(),
            setNormalMapBriefSnapshotEtag: (etag) => LocalDataStorage.setNormalMapBriefSnapshotEtag(etag),
            StoreNormalMapBriefData: {
                getAllDataDict: async () => new Map(storeMap),
                getData: async (id) => storeMap.get(id) ?? null,
                setData: async (id, data) => {
                    if (data == null) {
                        storeMap.delete(id);
                    } else {
                        storeMap.set(id, data);
                    }
                },
            },
            StoreNormalMapRawData: {
                getData: async () => null,
                setData: async () => {},
            },
        },
        NormalMap_Model_NormalMapModel: null,
        NormalMap_Model_NormalMapProxy: null,
    };

    function loadCjsTs(relPath) {
        const source = readFileSync(path.join(root, "src", relPath), "utf8");
        const compiled = ts.transpileModule(source, {
            compilerOptions: {
                target: ts.ScriptTarget.ES2023,
                module: ts.ModuleKind.CommonJS,
            },
        }).outputText;

        const context = {
            exports: {},
            fetch: (...args) => currentFetch(...args),
            AbortController,
            Uint8Array,
            setTimeout,
            clearTimeout,
            Promise,
            Map,
            Set,
            require(specifier) {
                if (/\/internal(?:\.ts)?$/.test(specifier)) {
                    return internal;
                }
                if (specifier.endsWith("NormalMapBriefData.ts")) {
                    return { NormalMapBriefData };
                }
                if (specifier.endsWith("MsgNormalMapGetBriefDataArray/S.ts")) {
                    return { S: BriefArrayResponse };
                }
                if (/\/proto\//.test(specifier)) {
                    return {};
                }
                throw new Error(`Unexpected require in ${relPath}: ${specifier}`);
            },
        };
        vm.runInNewContext(compiled, context);
        return context.exports;
    }

    const proxy = loadCjsTs(path.join("normalMap", "model", "NormalMapProxy.ts"));
    const proxySpy = {
        ...proxy,
        reqNormalMapGetBriefDataArray: (reqIds) => {
            wsRequests.push(reqIds);
            if (onBriefArrayRequest) {
                onBriefArrayRequest(reqIds, {
                    emitBriefArrayResponse: async (resData) => {
                        const cb = registeredListeners.get(MessageCodes.MsgNormalMapGetBriefDataArray);
                        await cb({ data: resData });
                    },
                });
            }
        },
    };
    internal.NormalMap_Model_NormalMapProxy = proxySpy;

    const model = loadCjsTs(path.join("normalMap", "model", "NormalMapModel.ts"));
    internal.NormalMap_Model_NormalMapModel = model;
    proxy.init();

    return {
        model,
        proxy: proxySpy,
        storeMap,
        wsRequests,
        dispatchedNotifications,
        registeredListeners,
    };
}

function resetPerTest() {
    mockLocalStorage.clear();
    windowObj.GAME_VERSION = "Dor";
    currentFetch = async () => {
        throw new Error("Unexpected fetch in test");
    };
}

test("derives HTTP snapshot URLs from ws:// and wss:// endpoints", () => {
    resetPerTest();
    assert.equal(
        NetworksManager.getHttpBaseUrl("wss://ws_dor.tinywars.online/"),
        "https://ws_dor.tinywars.online",
    );
    assert.equal(
        NetworksManager.getHttpBaseUrl("ws://localhost:4000/"),
        "http://localhost:4000",
    );
    assert.equal(
        NetworksManager.getNormalMapBriefSnapshotUrl("ws://localhost:4000/"),
        "http://localhost:4000/api/normal-maps/brief-snapshot",
    );
    assert.equal(
        NetworksManager.getNormalMapBriefSnapshotUrl("https://ws_dor.tinywars.online"),
        null,
    );
    assert.equal(
        NetworksManager.getNormalMapBriefSnapshotUrl(),
        "https://ws_dor.tinywars.online/api/normal-maps/brief-snapshot",
    );
});

test("persists and isolates snapshot ETag by window.GAME_VERSION", () => {
    resetPerTest();
    windowObj.GAME_VERSION = "Dor";
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), null);
    LocalDataStorage.setNormalMapBriefSnapshotEtag('"etag-dor"');
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), '"etag-dor"');

    windowObj.GAME_VERSION = "Trilogy";
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), null);
    LocalDataStorage.setNormalMapBriefSnapshotEtag('"etag-tri"');

    windowObj.GAME_VERSION = "Dor";
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), '"etag-dor"');
    LocalDataStorage.setNormalMapBriefSnapshotEtag(null);
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), null);
});

test("skips HTTP snapshot and WS batch requests when all enabled versions match cache", async () => {
    resetPerTest();
    let fetchCount = 0;
    currentFetch = async () => {
        fetchCount += 1;
        throw new Error("Should not fetch");
    };

    const { model, wsRequests } = createModelAndProxyRuntime({
        initialStore: new Map([
            [0, makeBrief(0, 3)],
            [1, makeBrief(1, 5)],
        ]),
    });

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: [
                { normalMapId: 0, dataVersion: 3 },
                { normalMapId: 1, dataVersion: 5 },
            ],
        }),
    );

    assert.equal(fetchCount, 0);
    assert.equal(wsRequests.length, 0);
});

test("uses HTTP snapshot for >=30 missing maps including normalMapId 0, caches briefs and ETag", async () => {
    resetPerTest();
    const ids = Array.from({ length: 35 }, (_, i) => i);
    const snapshotBytes = BriefArrayResponse.fromJson({
        errorCode: 0,
        encodedBriefDataArray: ids.map(id => makeBrief(id, 4).encode()),
    }).encode();

    const fetchCalls = [];
    currentFetch = async (url, init) => {
        fetchCalls.push({ url, init });
        return new Response(new Uint8Array(snapshotBytes), {
            status: 200,
            headers: { ETag: '"snap-v4"' },
        });
    };

    const { model, storeMap, wsRequests } = createModelAndProxyRuntime();

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: ids.map(id => ({ normalMapId: id, dataVersion: 4 })),
        }),
    );

    assert.equal(fetchCalls.length, 1);
    assert.equal(
        fetchCalls[0].url,
        "https://ws_dor.tinywars.online/api/normal-maps/brief-snapshot",
    );
    assert.equal(wsRequests.length, 0);
    assert.equal(storeMap.size, 35);
    assert.equal(storeMap.get(0)?.getDataVersion(), 4);
    assert.equal(LocalDataStorage.getNormalMapBriefSnapshotEtag(), '"snap-v4"');
});

test("sends If-None-Match on cached ETag, handles 304, and delta-fetches stale IDs over WS", async () => {
    resetPerTest();
    const ids = Array.from({ length: 32 }, (_, i) => i);
    LocalDataStorage.setNormalMapBriefSnapshotEtag('"etag-v1"');

    const fetchCalls = [];
    currentFetch = async (url, init) => {
        fetchCalls.push({ url, init });
        return new Response(null, { status: 304 });
    };

    const { model, storeMap, wsRequests } = createModelAndProxyRuntime({
        initialStore: new Map(ids.map(id => [id, makeBrief(id, 1)])),
        onBriefArrayRequest: (reqIds, { emitBriefArrayResponse }) => {
            queueMicrotask(() => {
                void emitBriefArrayResponse(
                    BriefArrayResponse.fromJson({
                        errorCode: 0,
                        encodedBriefDataArray: reqIds.map(id => makeBrief(id, 2).encode()),
                    }),
                );
            });
        },
    });

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: ids.map(id => ({
                normalMapId: id,
                dataVersion: id < 30 ? 2 : 1,
            })),
        }),
    );

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].init.headers["If-None-Match"], '"etag-v1"');
    assert.equal(wsRequests.length, 1);
    assert.equal(wsRequests[0].length, 30);
    assert.equal(storeMap.get(0)?.getDataVersion(), 2);
    assert.equal(storeMap.get(31)?.getDataVersion(), 1);
});

test("falls back to single WS request for >200 maps when HTTP snapshot returns 404 (legacy server)", async () => {
    resetPerTest();
    const ids = Array.from({ length: 250 }, (_, i) => i);
    currentFetch = async () => new Response(null, { status: 404 });

    const { model, storeMap, wsRequests } = createModelAndProxyRuntime({
        onBriefArrayRequest: (reqIds, { emitBriefArrayResponse }) => {
            queueMicrotask(() => {
                void emitBriefArrayResponse(
                    BriefArrayResponse.fromJson({
                        errorCode: 0,
                        encodedBriefDataArray: reqIds.map(id => makeBrief(id, 1).encode()),
                    }),
                );
            });
        },
    });

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: ids.map(id => ({ normalMapId: id, dataVersion: 1 })),
        }),
    );

    assert.equal(wsRequests.length, 1);
    assert.equal(wsRequests[0].length, 250);
    assert.equal(storeMap.size, 250);
});

test("uses progressive 200+50 sequential WS batches when updated server returns HTTP snapshot 200 with stale versions", async () => {
    resetPerTest();
    const ids = Array.from({ length: 250 }, (_, i) => i);
    const staleSnapshotBytes = BriefArrayResponse.fromJson({
        errorCode: 0,
        encodedBriefDataArray: ids.map(id => makeBrief(id, 1).encode()),
    }).encode();

    currentFetch = async () => new Response(new Uint8Array(staleSnapshotBytes), {
        status: 200,
        headers: { ETag: '"snap-v1"' },
    });

    const { model, storeMap, wsRequests } = createModelAndProxyRuntime({
        onBriefArrayRequest: (reqIds, { emitBriefArrayResponse }) => {
            queueMicrotask(() => {
                void emitBriefArrayResponse(
                    BriefArrayResponse.fromJson({
                        errorCode: 0,
                        encodedBriefDataArray: reqIds.map(id => makeBrief(id, 2).encode()),
                    }),
                );
            });
        },
    });

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: ids.map(id => ({ normalMapId: id, dataVersion: 2 })),
        }),
    );

    assert.equal(wsRequests.length, 2);
    assert.equal(wsRequests[0].length, 200);
    assert.equal(wsRequests[1].length, 50);
    assert.equal(storeMap.get(0)?.getDataVersion(), 2);
    assert.equal(storeMap.get(249)?.getDataVersion(), 2);
});

test("settles cleanly without hanging when a WS batch fails via NormalMapProxy", async () => {
    resetPerTest();
    const { model, wsRequests, dispatchedNotifications } = createModelAndProxyRuntime({
        onBriefArrayRequest: (_reqIds, { emitBriefArrayResponse }) => {
            queueMicrotask(() => {
                void emitBriefArrayResponse(
                    BriefArrayResponse.fromJson({ errorCode: 3, encodedBriefDataArray: [] }),
                );
            });
        },
    });

    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
        VersionsResponse.fromJson({
            errorCode: 0,
            infoArray: [
                { normalMapId: 0, dataVersion: 1 },
                { normalMapId: 1, dataVersion: 1 },
            ],
        }),
    );

    assert.equal(wsRequests.length, 1);
    assert.deepEqual(Array.from(wsRequests[0]), [0, 1]);
    assert.equal(dispatchedNotifications.length, 0);
});

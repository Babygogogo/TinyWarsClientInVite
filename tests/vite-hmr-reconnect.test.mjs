import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import {
    HMR_SESSION_STATE_ENDPOINT,
    HMR_STATE_EVENT,
    patchViteClientForSilentHmrReconnect,
    preserveStateOnHmrReconnectPlugin,
} from "../utils/vite/preserveStateOnHmrReconnect.ts";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const viteClientPath = path.join(rootDir, "node_modules", "vite", "dist", "client", "client.mjs");

function readViteClientSource() {
    return readFileSync(viteClientPath, "utf8");
}

function replaceClientPlaceholders(code) {
    return code
        .replace(`__MODE__`, JSON.stringify("development"))
        .replace(/__BASE__/g, JSON.stringify("/"))
        .replace(`__SERVER_HOST__`, JSON.stringify("127.0.0.1:5173/"))
        .replace(`__HMR_PROTOCOL__`, JSON.stringify(null))
        .replace(`__HMR_HOSTNAME__`, JSON.stringify(null))
        .replace(`__HMR_PORT__`, JSON.stringify(null))
        .replace(`__HMR_DIRECT_TARGET__`, JSON.stringify("127.0.0.1:5173/"))
        .replace(`__HMR_BASE__`, JSON.stringify("/"))
        .replace(`__HMR_TIMEOUT__`, JSON.stringify(30000))
        .replace(`__HMR_ENABLE_OVERLAY__`, JSON.stringify(false))
        .replace(`__HMR_CONFIG_NAME__`, JSON.stringify("vite.config.ts"))
        .replace(`__HMR_PARTIAL_ACCEPT__`, JSON.stringify(false))
        .replace(`__WS_TOKEN__`, JSON.stringify("test-token"))
        .replace(`__SERVER_FORWARD_CONSOLE__`, JSON.stringify(false));
}

async function flushAsyncTurns(count = 20) {
    for (let i = 0; i < count; ++i) {
        await Promise.resolve();
    }
}

function createMockServerHarness({ base = "/", shareClientHot = true } = {}) {
    const middlewares = [];
    const customListeners = new Map();
    const sentPayloads = [];
    const ws = {
        send(...args) {
            sentPayloads.push(args);
        },
        on(event, fn) {
            let list = customListeners.get(event);
            if (!list) {
                list = [];
                customListeners.set(event, list);
            }
            list.push(fn);
        },
    };
    const distinctClientHotSent = [];
    const clientHot = shareClientHot
        ? ws
        : {
            send(...args) {
                distinctClientHotSent.push(args);
            },
        };
    const server = {
        config: { base },
        middlewares: {
            use(fn) {
                middlewares.push(fn);
            },
        },
        ws,
        environments: {
            client: {
                hot: clientHot,
            },
        },
    };

    const plugin = preserveStateOnHmrReconnectPlugin();
    plugin.configureServer(server);

    const request = (url, method = "GET") => {
        const headers = new Map();
        let body = "";
        let statusCode = 0;
        let nextCalled = false;
        const res = {
            get statusCode() {
                return statusCode;
            },
            set statusCode(val) {
                statusCode = val;
            },
            setHeader(k, v) {
                headers.set(k.toLowerCase(), v);
            },
            end(chunk = "") {
                body = String(chunk);
            },
        };
        for (const mw of middlewares) {
            let advanced = false;
            mw({ url, method }, res, () => {
                advanced = true;
            });
            if (!advanced) {
                return { statusCode, headers, body, nextCalled: false };
            }
            nextCalled = true;
        }
        return { statusCode, headers, body, nextCalled };
    };

    const emitConnect = () => {
        const clientSent = [];
        const client = {
            send(event, data) {
                clientSent.push({ event, data });
            },
        };
        for (const fn of customListeners.get("vite:client:connect") ?? []) {
            fn(undefined, client);
        }
        return clientSent;
    };

    return { ws, clientHot, sentPayloads, distinctClientHotSent, request, emitConnect };
}

async function createPatchedViteClientEnv({
    fetchHandler,
    openPingImmediately = true,
    onSocketConnect,
} = {}) {
    const raw = readViteClientSource();
    const patched = patchViteClientForSilentHmrReconnect(raw);
    assert.equal(patched.changed, true);
    assert.deepEqual(patched.missingAnchors, []);
    const transformed = replaceClientPlaceholders(patched.code);

    const sockets = [];
    const pingSockets = [];
    const windowListeners = new Map();
    const docListeners = new Map();
    const activeIntervals = new Set();
    let nextIntervalId = 0;
    let nextTimeoutId = 0;
    const timeouts = new Map();
    let reloadCount = 0;
    const fetchCalls = [];
    let visibilityState = "visible";

    class MockWebSocket {
        static CONNECTING = 0;
        static OPEN = 1;
        static CLOSING = 2;
        static CLOSED = 3;

        constructor(url, protocol) {
            this.url = url;
            this.protocol = protocol;
            this.readyState = MockWebSocket.CONNECTING;
            this.listeners = new Map();
            this.sent = [];
            this.closed = false;
            if (protocol === "vite-ping") {
                pingSockets.push(this);
                if (openPingImmediately) {
                    queueMicrotask(() => {
                        if (!this.closed) {
                            this.readyState = MockWebSocket.OPEN;
                            this.emit("open");
                        }
                    });
                }
            } else {
                sockets.push(this);
                queueMicrotask(() => {
                    onSocketConnect?.(this, sockets.length);
                });
            }
        }
        addEventListener(type, fn, options) {
            let list = this.listeners.get(type);
            if (!list) {
                list = [];
                this.listeners.set(type, list);
            }
            const wrapped = options?.once
                ? (event) => {
                    this.removeEventListener(type, wrapped);
                    fn(event);
                }
                : fn;
            fn.__wrapped = wrapped;
            list.push({ orig: fn, wrapped });
        }
        removeEventListener(type, fn) {
            const list = this.listeners.get(type);
            if (!list) return;
            const idx = list.findIndex(item => item.orig === fn || item.wrapped === fn);
            if (idx >= 0) list.splice(idx, 1);
        }
        emit(type, event = {}) {
            const list = (this.listeners.get(type) ?? []).slice();
            for (const entry of list) {
                entry.wrapped(event);
            }
        }
        open() {
            this.readyState = MockWebSocket.OPEN;
            this.emit("open");
        }
        sendMessage(payload) {
            this.emit("message", { data: JSON.stringify(payload) });
        }
        send(data) {
            this.sent.push(data);
        }
        close() {
            this.closed = true;
            this.readyState = MockWebSocket.CLOSED;
        }
    }

    const addMapListener = (map, type, fn) => {
        let list = map.get(type);
        if (!list) {
            list = [];
            map.set(type, list);
        }
        list.push(fn);
    };
    const removeMapListener = (map, type, fn) => {
        const list = map.get(type);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
    };
    const emitMapEvent = (map, type, event = {}) => {
        for (const fn of (map.get(type) ?? []).slice()) {
            fn(event);
        }
    };

    const mockDocument = {
        get visibilityState() {
            return visibilityState;
        },
        querySelectorAll: () => [],
        querySelector: () => null,
        addEventListener: (type, fn) => addMapListener(docListeners, type, fn),
        removeEventListener: (type, fn) => removeMapListener(docListeners, type, fn),
        head: { appendChild() {}, removeChild() {} },
        body: { appendChild() {} },
    };

    const mockLocation = {
        href: "http://192.168.1.20:5173/?ui=react",
        pathname: "/",
        origin: "http://192.168.1.20:5173",
        reload: () => {
            ++reloadCount;
        },
    };

    const mockWindow = {
        addEventListener: (type, fn) => addMapListener(windowListeners, type, fn),
        removeEventListener: (type, fn) => removeMapListener(windowListeners, type, fn),
    };

    const mockConsole = {
        trace: () => {},
        debug: () => {},
        log: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
    };

    const context = vm.createContext({
        URL,
        Math,
        Date,
        JSON,
        Promise,
        WeakSet,
        Set,
        Map,
        Array,
        Object,
        Error,
        console: mockConsole,
        WebSocket: MockWebSocket,
        SharedWorker: undefined,
        document: mockDocument,
        window: mockWindow,
        location: mockLocation,
        setInterval: (cb, ms) => {
            const id = ++nextIntervalId;
            activeIntervals.add({ id, cb, ms });
            return id;
        },
        clearInterval: (id) => {
            for (const entry of activeIntervals) {
                if (entry.id === id) {
                    activeIntervals.delete(entry);
                    break;
                }
            }
        },
        setTimeout: (cb, ms) => {
            const id = ++nextTimeoutId;
            timeouts.set(id, { cb, ms });
            return id;
        },
        clearTimeout: (id) => {
            timeouts.delete(id);
        },
        fetch: async (url, init) => {
            fetchCalls.push({ url, init });
            return fetchHandler(url, init, fetchCalls.length);
        },
    });

    const mod = new vm.SourceTextModule(transformed, {
        identifier: "http://192.168.1.20:5173/@vite/client",
        context,
        initializeImportMeta(meta) {
            meta.url = "http://192.168.1.20:5173/@vite/client";
        },
    });
    const envStub = new vm.SyntheticModule([], () => {}, { context, identifier: "@vite/env" });
    await mod.link(specifier => {
        if (specifier === "@vite/env") {
            return envStub;
        }
        throw new Error(`Unexpected import: ${specifier}`);
    });
    await mod.evaluate();
    await flushAsyncTurns(10);

    return {
        sockets,
        pingSockets,
        fetchCalls,
        activeIntervals,
        timeouts,
        getReloadCount: () => reloadCount,
        getVisibilityListenerCount: () => (docListeners.get("visibilitychange") ?? []).length,
        setVisibilityState: (next) => {
            visibilityState = next;
            emitMapEvent(docListeners, "visibilitychange");
        },
        fireBeforeUnload: () => emitMapEvent(windowListeners, "beforeunload"),
        fireNextTimeout: () => {
            const first = timeouts.entries().next();
            if (first.done) return false;
            const [id, entry] = first.value;
            timeouts.delete(id);
            entry.cb();
            return true;
        },
    };
}

test("patchViteClientForSilentHmrReconnect patches real Vite client cleanly and plugin is serve-only", () => {
    const raw = readViteClientSource();
    const result = patchViteClientForSilentHmrReconnect(raw);
    assert.equal(result.changed, true);
    assert.deepEqual(result.missingAnchors, []);
    assert.match(result.code, new RegExp(HMR_SESSION_STATE_ENDPOINT));
    assert.match(result.code, new RegExp(HMR_STATE_EVENT));
    assert.match(result.code, /void __twHandleWsDisconnect\(url\.href\);/);

    const plugin = preserveStateOnHmrReconnectPlugin();
    assert.equal(plugin.apply, "serve");
    assert.equal(plugin.transform("export const x = 1;", "/project/src/Main.ts"), null);

    const warnings = [];
    const missingResult = plugin.transform.call(
        { warn: (msg) => warnings.push(msg) },
        "export const unrelated = true;",
        "/app/node_modules/vite/dist/client/client.mjs?v=123",
    );
    assert.equal(missingResult, null);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /missing anchors/);

    const patchedByPlugin = plugin.transform.call(
        { warn: (msg) => warnings.push(msg) },
        raw,
        "D:\\proj\\node_modules\\vite\\dist\\client\\client.mjs?v=123",
    );
    assert.ok(patchedByPlugin);
    assert.equal(patchedByPlugin.code, result.code);
    assert.equal(patchedByPlugin.map, null);
    assert.equal(warnings.length, 1);
});

test("configureServer serves HMR session state, tracks mutating sends, deduplicates shared channels, and isolates bootIds", () => {
    const h1 = createMockServerHarness({ shareClientHot: true });
    const h2 = createMockServerHarness({ shareClientHot: false });

    const r0 = h1.request(`/${HMR_SESSION_STATE_ENDPOINT}?t=1`);
    assert.equal(r0.nextCalled, false);
    assert.equal(r0.statusCode, 200);
    assert.equal(r0.headers.get("cache-control"), "no-store");
    const state0 = JSON.parse(r0.body);
    assert.equal(typeof state0.bootId, "string");
    assert.ok(state0.bootId.length > 0);
    assert.equal(state0.revision, 0);

    const headRes = h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`, "HEAD");
    assert.equal(headRes.statusCode, 200);
    assert.equal(headRes.body, "");

    const unrelated = h1.request("/src/Main.ts");
    assert.equal(unrelated.nextCalled, true);

    const secondState = JSON.parse(h2.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body);
    assert.notEqual(secondState.bootId, state0.bootId);
    assert.equal(secondState.revision, 0);

    // vite:client:connect emits current state without bumping revision.
    const connectMessages = h1.emitConnect();
    assert.deepEqual(connectMessages, [
        { event: HMR_STATE_EVENT, data: { bootId: state0.bootId, revision: 0 } },
    ]);
    assert.equal(JSON.parse(h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 0);

    // update bumps revision and broadcasts tw:hmr-state.
    h1.sentPayloads.length = 0;
    h1.ws.send({ type: "update", updates: [] });
    assert.equal(JSON.parse(h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 1);
    assert.deepEqual(h1.sentPayloads, [
        [{ type: "update", updates: [] }],
        [{ type: "custom", event: HMR_STATE_EVENT, data: { bootId: state0.bootId, revision: 1 } }],
    ]);

    // full-reload bumps revision without broadcasting tw:hmr-state.
    h1.sentPayloads.length = 0;
    h1.ws.send({ type: "full-reload" });
    assert.equal(JSON.parse(h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 2);
    assert.deepEqual(h1.sentPayloads, [[{ type: "full-reload" }]]);

    // prune bumps revision and broadcasts tw:hmr-state.
    h1.sentPayloads.length = 0;
    h1.ws.send({ type: "prune", paths: [] });
    assert.equal(JSON.parse(h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 3);
    assert.deepEqual(h1.sentPayloads, [
        [{ type: "prune", paths: [] }],
        [{ type: "custom", event: HMR_STATE_EVENT, data: { bootId: state0.bootId, revision: 3 } }],
    ]);

    // Non-mutating sends do not bump revision.
    h1.sentPayloads.length = 0;
    h1.ws.send({ type: "custom", event: "foo", data: {} });
    h1.ws.send("custom-event", { ok: true });
    assert.equal(JSON.parse(h1.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 3);

    // Distinct clientHot channel is also wrapped.
    h2.clientHot.send({ type: "bundled-dev-update", updates: [] });
    assert.equal(JSON.parse(h2.request(`/${HMR_SESSION_STATE_ENDPOINT}`).body).revision, 1);
    assert.deepEqual(h2.distinctClientHotSent, [
        [{ type: "bundled-dev-update", updates: [] }],
        [{ type: "custom", event: HMR_STATE_EVENT, data: { bootId: secondState.bootId, revision: 1 } }],
    ]);
});

test("patched Vite client reconnects silently across repeated sleep/wake cycles without leaking timers or listeners", async () => {
    const serverState = { bootId: "boot-1", revision: 0 };
    const env = await createPatchedViteClientEnv({
        fetchHandler: async () => ({ ok: true, json: async () => ({ ...serverState }) }),
        onSocketConnect: (ws) => {
            ws.open();
            ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { ...serverState } });
            ws.sendMessage({ type: "connected" });
        },
    });

    assert.equal(env.sockets.length, 1);
    assert.equal(env.activeIntervals.size, 1);
    assert.equal(env.getReloadCount(), 0);

    // Cycle 1: disconnect -> reconnect silently.
    env.sockets[0].emit("close");
    await flushAsyncTurns(40);
    assert.equal(env.getReloadCount(), 0);
    assert.equal(env.sockets.length, 2);
    assert.equal(env.activeIntervals.size, 1);
    assert.equal(env.getVisibilityListenerCount(), 0);
    assert.equal(env.fetchCalls[0].url, `http://192.168.1.20:5173/${HMR_SESSION_STATE_ENDPOINT}`);

    // Cycle 2: live HMR update advances revision, then disconnect -> reconnect silently.
    serverState.revision = 1;
    env.sockets[1].sendMessage({ type: "update", updates: [] });
    env.sockets[1].sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { ...serverState } });
    await flushAsyncTurns(20);

    env.sockets[1].emit("close");
    await flushAsyncTurns(40);
    assert.equal(env.getReloadCount(), 0);
    assert.equal(env.sockets.length, 3);
    assert.equal(env.activeIntervals.size, 1);
    assert.equal(env.getVisibilityListenerCount(), 0);
});

test("patched Vite client reloads when revision or bootId changed while asleep", async () => {
    // 1. Revision changed while asleep.
    {
        const serverState = { bootId: "boot-1", revision: 0 };
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => ({ ok: true, json: async () => ({ ...serverState }) }),
            onSocketConnect: (ws) => {
                ws.open();
                ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { ...serverState } });
                ws.sendMessage({ type: "connected" });
            },
        });
        serverState.revision = 1;
        env.sockets[0].emit("close");
        await flushAsyncTurns(30);
        assert.equal(env.getReloadCount(), 1);
        assert.equal(env.sockets.length, 1);
    }

    // 2. Server restarted (bootId changed).
    {
        const serverState = { bootId: "boot-1", revision: 0 };
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => ({ ok: true, json: async () => ({ ...serverState }) }),
            onSocketConnect: (ws) => {
                ws.open();
                ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { ...serverState } });
                ws.sendMessage({ type: "connected" });
            },
        });
        serverState.bootId = "boot-2";
        env.sockets[0].emit("close");
        await flushAsyncTurns(30);
        assert.equal(env.getReloadCount(), 1);
        assert.equal(env.sockets.length, 1);
    }
});

test("patched Vite client reloads on race where state changes between HTTP check and WS reconnect, and on HTTP 404", async () => {
    // 1. Race between fetch returning revision:0 and WS #2 emitting revision:1.
    {
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => ({ ok: true, json: async () => ({ bootId: "boot-1", revision: 0 }) }),
            onSocketConnect: (ws, index) => {
                ws.open();
                ws.sendMessage({
                    type: "custom",
                    event: HMR_STATE_EVENT,
                    data: { bootId: "boot-1", revision: index === 1 ? 0 : 1 },
                });
                ws.sendMessage({ type: "connected" });
            },
        });
        env.sockets[0].emit("close");
        await flushAsyncTurns(40);
        assert.equal(env.sockets.length, 2);
        assert.equal(env.getReloadCount(), 1);
    }

    // 2. HTTP 404 from state endpoint triggers reload.
    {
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => ({ ok: false, status: 404, json: async () => ({}) }),
            onSocketConnect: (ws) => {
                ws.open();
                ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { bootId: "boot-1", revision: 0 } });
                ws.sendMessage({ type: "connected" });
            },
        });
        env.sockets[0].emit("close");
        await flushAsyncTurns(30);
        assert.equal(env.getReloadCount(), 1);
        assert.equal(env.sockets.length, 1);
    }
});

test("patched Vite client retries on transient fetch network error without reloading, and ignores disconnect after beforeunload", async () => {
    // 1. Transient fetch failure retries and reconnects silently.
    {
        let attempt = 0;
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => {
                ++attempt;
                if (attempt === 1) {
                    throw new TypeError("Failed to fetch");
                }
                return { ok: true, json: async () => ({ bootId: "boot-1", revision: 0 }) };
            },
            onSocketConnect: (ws) => {
                ws.open();
                ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { bootId: "boot-1", revision: 0 } });
                ws.sendMessage({ type: "connected" });
            },
        });
        env.sockets[0].emit("close");
        await flushAsyncTurns(30);
        assert.equal(attempt, 1);
        assert.equal(env.getReloadCount(), 0);
        assert.equal(env.sockets.length, 1);

        assert.equal(env.fireNextTimeout(), true);
        await flushAsyncTurns(40);
        assert.equal(attempt, 2);
        assert.equal(env.getReloadCount(), 0);
        assert.equal(env.sockets.length, 2);
        assert.equal(env.getVisibilityListenerCount(), 0);
    }

    // 2. beforeunload prevents reload and reconnect.
    {
        const env = await createPatchedViteClientEnv({
            fetchHandler: async () => ({ ok: true, json: async () => ({ bootId: "boot-1", revision: 99 }) }),
            onSocketConnect: (ws) => {
                ws.open();
                ws.sendMessage({ type: "custom", event: HMR_STATE_EVENT, data: { bootId: "boot-1", revision: 0 } });
                ws.sendMessage({ type: "connected" });
            },
        });
        env.fireBeforeUnload();
        env.sockets[0].emit("close");
        await flushAsyncTurns(30);
        assert.equal(env.getReloadCount(), 0);
        assert.equal(env.sockets.length, 1);
        assert.equal(env.fetchCalls.length, 0);
    }
});

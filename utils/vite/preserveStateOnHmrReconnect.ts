import { randomUUID } from "node:crypto";
import type { Plugin } from "vite";

export const HMR_SESSION_STATE_ENDPOINT = "__vite_hmr_session_state";
export const HMR_STATE_EVENT = "tw:hmr-state";

export type ViteClientPatchResult = Readonly<{
    code           : string;
    changed        : boolean;
    missingAnchors : readonly string[];
}>;

type PatchStep = Readonly<{
    name        : string;
    anchor      : string;
    replacement : string;
}>;

type MutatingHmrPayload = {
    readonly type? : unknown;
};

type HotChannelLike = {
    send : (...args: unknown[]) => unknown;
};

const MUTATING_HMR_TYPES = new Set<string>([
    "update",
    "full-reload",
    "prune",
    "bundled-dev-update",
]);

const SILENT_RECONNECT_HELPER_CODE = [
    `let __twHmrBootId = null;`,
    `let __twHmrRevision = null;`,
    `let __twHmrAwaitingReconnectState = false;`,
    `let __twHmrReconnectInFlight = false;`,
    `function __twHandleHmrStateEvent(data) {`,
    `\tif (!data || typeof data.bootId !== "string" || typeof data.revision !== "number") return;`,
    `\tif (__twHmrAwaitingReconnectState) {`,
    `\t\t__twHmrAwaitingReconnectState = false;`,
    `\t\tif (__twHmrBootId !== data.bootId || __twHmrRevision !== data.revision) {`,
    `\t\t\tlocation.reload();`,
    `\t\t}`,
    `\t\treturn;`,
    `\t}`,
    `\tif (__twHmrBootId === null) {`,
    `\t\t__twHmrBootId = data.bootId;`,
    `\t\t__twHmrRevision = data.revision;`,
    `\t\treturn;`,
    `\t}`,
    `\tif (__twHmrBootId === data.bootId) {`,
    `\t\t__twHmrRevision = data.revision;`,
    `\t} else {`,
    `\t\tlocation.reload();`,
    `\t}`,
    `}`,
    `async function __twHandleWsDisconnect(socketUrl) {`,
    `\tif (__twHmrReconnectInFlight) return;`,
    `\t__twHmrReconnectInFlight = true;`,
    `\ttry {`,
    `\t\tconst statePath = (base.endsWith("/") ? base : base + "/") + "${HMR_SESSION_STATE_ENDPOINT}";`,
    `\t\tconst stateUrl = new URL(statePath, importMetaUrl.origin).href;`,
    `\t\twhile (!willUnload) {`,
    `\t\t\tawait waitForSuccessfulPing(socketUrl);`,
    `\t\t\tif (willUnload) return;`,
    `\t\t\tlet response;`,
    `\t\t\ttry {`,
    `\t\t\t\tresponse = await fetch(stateUrl, { cache: "no-store", headers: { accept: "application/json" } });`,
    `\t\t\t} catch {`,
    `\t\t\t\tawait new Promise((resolve) => setTimeout(resolve, 1000));`,
    `\t\t\t\tcontinue;`,
    `\t\t\t}`,
    `\t\t\tif (willUnload) return;`,
    `\t\t\tif (!response.ok) {`,
    `\t\t\t\tlocation.reload();`,
    `\t\t\t\treturn;`,
    `\t\t\t}`,
    `\t\t\tlet state;`,
    `\t\t\ttry {`,
    `\t\t\t\tstate = await response.json();`,
    `\t\t\t} catch {`,
    `\t\t\t\tlocation.reload();`,
    `\t\t\t\treturn;`,
    `\t\t\t}`,
    `\t\t\tif (!state || typeof state.bootId !== "string" || typeof state.revision !== "number" || __twHmrBootId === null || state.bootId !== __twHmrBootId || state.revision !== __twHmrRevision) {`,
    `\t\t\t\tlocation.reload();`,
    `\t\t\t\treturn;`,
    `\t\t\t}`,
    `\t\t\tlet didOpen = false;`,
    `\t\t\t__twHmrAwaitingReconnectState = true;`,
    `\t\t\ttry {`,
    `\t\t\t\tconst nextHandler = createHMRHandler(handleMessage);`,
    `\t\t\t\tawait transport.connect((msg) => {`,
    `\t\t\t\t\tif (msg && msg.type === "custom" && msg.event === "vite:ws:connect") {`,
    `\t\t\t\t\t\tdidOpen = true;`,
    `\t\t\t\t\t}`,
    `\t\t\t\t\treturn nextHandler(msg);`,
    `\t\t\t\t});`,
    `\t\t\t} catch {`,
    `\t\t\t\tdidOpen = false;`,
    `\t\t\t}`,
    `\t\t\tif (didOpen) {`,
    `\t\t\t\tconsole.debug("[vite] server connection restored without reload.");`,
    `\t\t\t\treturn;`,
    `\t\t\t}`,
    `\t\t\t__twHmrAwaitingReconnectState = false;`,
    `\t\t\ttry {`,
    `\t\t\t\tawait transport.disconnect();`,
    `\t\t\t} catch {}`,
    `\t\t\tawait new Promise((resolve) => setTimeout(resolve, 1000));`,
    `\t\t}`,
    `\t} finally {`,
    `\t\t__twHmrReconnectInFlight = false;`,
    `\t}`,
    `}`,
    `async function handleMessage(payload) {`,
].join("\n");

const PATCH_STEPS: readonly PatchStep[] = Object.freeze([
    Object.freeze({
        name   : "normalizeModuleRunnerTransport:clearConnectingPromise",
        anchor : [
            `\t\t\tif (maybePromise) {`,
            `\t\t\t\tconnectingPromise = maybePromise;`,
            `\t\t\t\tawait connectingPromise;`,
            `\t\t\t\tconnectingPromise = void 0;`,
            `\t\t\t}`,
        ].join("\n"),
        replacement : [
            `\t\t\tif (maybePromise) {`,
            `\t\t\t\tconnectingPromise = maybePromise;`,
            `\t\t\t\ttry {`,
            `\t\t\t\t\tawait connectingPromise;`,
            `\t\t\t\t} finally {`,
            `\t\t\t\t\tconnectingPromise = void 0;`,
            `\t\t\t\t}`,
            `\t\t\t}`,
        ].join("\n"),
    }),
    Object.freeze({
        name   : "createWebSocketModuleRunnerTransport:clearPingOnClose",
        anchor : [
            `\t\t\t\t\tif (!isOpened) {`,
            `\t\t\t\t\t\treject(/* @__PURE__ */ new Error("WebSocket closed without opened."));`,
            `\t\t\t\t\t\treturn;`,
            `\t\t\t\t\t}`,
            `\t\t\t\t\tonMessage({`,
            `\t\t\t\t\t\ttype: "custom",`,
            `\t\t\t\t\t\tevent: "vite:ws:disconnect",`,
            `\t\t\t\t\t\tdata: { webSocket: socket }`,
            `\t\t\t\t\t});`,
            `\t\t\t\t\tonDisconnection();`,
        ].join("\n"),
        replacement : [
            `\t\t\t\t\tif (!isOpened) {`,
            `\t\t\t\t\t\treject(/* @__PURE__ */ new Error("WebSocket closed without opened."));`,
            `\t\t\t\t\t\treturn;`,
            `\t\t\t\t\t}`,
            `\t\t\t\t\tclearInterval(pingIntervalId);`,
            `\t\t\t\t\tonMessage({`,
            `\t\t\t\t\t\ttype: "custom",`,
            `\t\t\t\t\t\tevent: "vite:ws:disconnect",`,
            `\t\t\t\t\t\tdata: { webSocket: socket }`,
            `\t\t\t\t\t});`,
            `\t\t\t\t\tonDisconnection();`,
        ].join("\n"),
    }),
    Object.freeze({
        name   : "createWebSocketModuleRunnerTransport:clearPingBeforeStart",
        anchor : [
            `\t\t\tws = socket;`,
            `\t\t\tpingIntervalId = setInterval(() => {`,
        ].join("\n"),
        replacement : [
            `\t\t\tws = socket;`,
            `\t\t\tclearInterval(pingIntervalId);`,
            `\t\t\tpingIntervalId = setInterval(() => {`,
        ].join("\n"),
    }),
    Object.freeze({
        name   : "waitForSuccessfulPing:cleanupVisibilityListener",
        anchor : [
            `\t\tdocument.addEventListener("visibilitychange", onVisibilityChange);`,
            `\t\treturn waitForSuccessfulPingInternal(socketUrl, visibilityManager);`,
        ].join("\n"),
        replacement : [
            `\t\tdocument.addEventListener("visibilitychange", onVisibilityChange);`,
            `\t\treturn waitForSuccessfulPingInternal(socketUrl, visibilityManager).finally(() => {`,
            `\t\t\tdocument.removeEventListener("visibilitychange", onVisibilityChange);`,
            `\t\t});`,
        ].join("\n"),
    }),
    Object.freeze({
        name   : "waitForSuccessfulPing:revokeSharedWorkerBlobUrl",
        anchor : [
            `\t\tsharedWorker.port.addEventListener("message", (event) => {`,
            `\t\t\tdocument.removeEventListener("visibilitychange", onVisibilityChange);`,
            `\t\t\tsharedWorker.port.close();`,
        ].join("\n"),
        replacement : [
            `\t\tsharedWorker.port.addEventListener("message", (event) => {`,
            `\t\t\tdocument.removeEventListener("visibilitychange", onVisibilityChange);`,
            `\t\t\tsharedWorker.port.close();`,
            `\t\t\tURL.revokeObjectURL(objURL);`,
        ].join("\n"),
    }),
    Object.freeze({
        name        : "handleMessage:prependSilentReconnectHelpers",
        anchor      : `async function handleMessage(payload) {`,
        replacement : SILENT_RECONNECT_HELPER_CODE,
    }),
    Object.freeze({
        name   : "handleMessage:replaceUnconditionalDisconnectReload",
        anchor : [
            `\t\tcase "custom":`,
            `\t\t\tawait activeHmrClient.notifyListeners(payload.event, payload.data);`,
            `\t\t\tif (payload.event === "vite:ws:disconnect") {`,
            `\t\t\t\tif (hasDocument && !willUnload) {`,
            `\t\t\t\t\tconsole.log(\`[vite] server connection lost. Polling for restart...\`);`,
            `\t\t\t\t\tconst socket = payload.data.webSocket;`,
            `\t\t\t\t\tconst url = new URL(socket.url);`,
            `\t\t\t\t\turl.search = "";`,
            `\t\t\t\t\tawait waitForSuccessfulPing(url.href);`,
            `\t\t\t\t\tlocation.reload();`,
            `\t\t\t\t}`,
            `\t\t\t}`,
            `\t\t\tbreak;`,
        ].join("\n"),
        replacement : [
            `\t\tcase "custom":`,
            `\t\t\tawait activeHmrClient.notifyListeners(payload.event, payload.data);`,
            `\t\t\tif (payload.event === "${HMR_STATE_EVENT}") {`,
            `\t\t\t\t__twHandleHmrStateEvent(payload.data);`,
            `\t\t\t} else if (payload.event === "vite:ws:disconnect") {`,
            `\t\t\t\tif (hasDocument && !willUnload) {`,
            `\t\t\t\t\tconsole.log(\`[vite] server connection lost. Polling for restart...\`);`,
            `\t\t\t\t\tconst socket = payload.data.webSocket;`,
            `\t\t\t\t\tconst url = new URL(socket.url);`,
            `\t\t\t\t\turl.search = "";`,
            `\t\t\t\t\tvoid __twHandleWsDisconnect(url.href);`,
            `\t\t\t\t}`,
            `\t\t\t}`,
            `\t\t\tbreak;`,
        ].join("\n"),
    }),
]);

function stripQueryAndHash(id: string): string {
    const queryIndex = id.indexOf("?");
    const hashIndex = id.indexOf("#");
    let end = id.length;
    if ((queryIndex >= 0) && (queryIndex < end)) {
        end = queryIndex;
    }
    if ((hashIndex >= 0) && (hashIndex < end)) {
        end = hashIndex;
    }
    return id.slice(0, end);
}

function isViteClientModule(id: string): boolean {
    const normalized = stripQueryAndHash(id).replaceAll("\\", "/").toLowerCase();
    return normalized.endsWith("/vite/dist/client/client.mjs");
}

function normalizeStateEndpointPath(base: string | undefined): string {
    const resolvedBase = (typeof base === "string") && (base.length > 0) ? base : "/";
    const baseWithSlash = resolvedBase.endsWith("/") ? resolvedBase : `${resolvedBase}/`;
    return `${baseWithSlash}${HMR_SESSION_STATE_ENDPOINT}`;
}

export function patchViteClientForSilentHmrReconnect(code: string): ViteClientPatchResult {
    const usesCrlf = code.includes("\r\n");
    let nextCode = usesCrlf ? code.replaceAll("\r\n", "\n") : code;
    const missingAnchors: string[] = [];

    for (const step of PATCH_STEPS) {
        if (!nextCode.includes(step.anchor)) {
            missingAnchors.push(step.name);
            continue;
        }
        nextCode = nextCode.replace(step.anchor, () => step.replacement);
    }

    if (missingAnchors.length > 0) {
        return Object.freeze({
            code           : code,
            changed        : false,
            missingAnchors : Object.freeze(missingAnchors),
        });
    }

    const finalCode = usesCrlf ? nextCode.replaceAll("\n", "\r\n") : nextCode;
    return Object.freeze({
        code           : finalCode,
        changed        : finalCode !== code,
        missingAnchors : Object.freeze([]),
    });
}

export function preserveStateOnHmrReconnectPlugin(): Plugin {
    return {
        name            : "tw:preserve-state-on-hmr-reconnect",
        apply           : "serve",
        configureServer : function(server) {
            const bootId = randomUUID();
            let revision = 0;
            const stateEndpointPath = normalizeStateEndpointPath(server.config?.base);
            const wrappedChannels = new WeakSet<object>();

            const wrapChannelSend = (channel: HotChannelLike | null | undefined): void => {
                if ((channel == null) || (typeof channel !== "object") || (typeof channel.send !== "function")) {
                    return;
                }
                if (wrappedChannels.has(channel)) {
                    return;
                }
                wrappedChannels.add(channel);

                const originalSend = channel.send;
                channel.send = (...args: unknown[]): unknown => {
                    const first = args[0];
                    const payloadType = ((first != null) && (typeof first === "object"))
                        ? (first as MutatingHmrPayload).type
                        : undefined;
                    if ((typeof payloadType === "string") && MUTATING_HMR_TYPES.has(payloadType)) {
                        ++revision;
                        const sendResult = originalSend.apply(channel, args);
                        if (payloadType !== "full-reload") {
                            originalSend.call(channel, {
                                type  : "custom",
                                event : HMR_STATE_EVENT,
                                data  : {
                                    bootId   : bootId,
                                    revision : revision,
                                },
                            });
                        }
                        return sendResult;
                    }
                    return originalSend.apply(channel, args);
                };
            };

            server.middlewares.use((req, res, next) => {
                const rawUrl = req.url ?? "";
                const queryIndex = rawUrl.indexOf("?");
                const pathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
                if ((pathname === stateEndpointPath) && ((req.method === "GET") || (req.method === "HEAD"))) {
                    res.statusCode = 200;
                    res.setHeader("Content-Type", "application/json; charset=utf-8");
                    res.setHeader("Cache-Control", "no-store");
                    res.end(req.method === "HEAD"
                        ? ""
                        : JSON.stringify({
                            bootId   : bootId,
                            revision : revision,
                        }));
                    return;
                }
                next();
            });

            wrapChannelSend(server.ws as unknown as HotChannelLike);
            wrapChannelSend(server.environments?.client?.hot as unknown as HotChannelLike | undefined);

            server.ws.on("vite:client:connect", (_data: unknown, client: { send : (event: string, data: unknown) => void }) => {
                client.send(HMR_STATE_EVENT, {
                    bootId   : bootId,
                    revision : revision,
                });
            });
        },
        transform : function(code, id) {
            if (!isViteClientModule(id)) {
                return null;
            }
            const result = patchViteClientForSilentHmrReconnect(code);
            if (result.missingAnchors.length > 0) {
                this.warn(
                    `[tw:preserve-state-on-hmr-reconnect] Skipped patching Vite client; missing anchors: ${result.missingAnchors.join(", ")}`,
                );
                return null;
            }
            return {
                code : result.code,
                map  : null,
            };
        },
    };
}

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type ProxyOptions } from "vite";
import { inlineConstantMapsPlugin } from "./utils/vite/inlineConstantMaps.ts";
import { preserveStateOnHmrReconnectPlugin } from "./utils/vite/preserveStateOnHmrReconnect.ts";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const srcDir = path.join(rootDir, "src");

function normalizeId(id: string): string {
    const queryIndex = id.indexOf("?");
    const clean = queryIndex >= 0 ? id.slice(0, queryIndex) : id;
    return path.resolve(clean).split(path.sep).join("/").toLowerCase();
}

function loadBarrelModuleSet(barrelName: string): Set<string> {
    const barrelPath = path.join(srcDir, barrelName);
    const content = readFileSync(barrelPath, "utf8");
    const result = new Set<string>([normalizeId(barrelPath)]);
    const exportRegex = /^export\s+\*\s+as\s+\w+\s+from\s+"(\.\/[^"]+\.ts)";$/gm;
    for (const match of content.matchAll(exportRegex)) {
        result.add(normalizeId(path.resolve(srcDir, match[1])));
    }
    return result;
}

const coreFiles = loadBarrelModuleSet("internal.ts");
const boardFiles = loadBarrelModuleSet("internalBoard.ts");
const legacyFiles = loadBarrelModuleSet("internalLegacy.ts");
const protoPrefix = `${normalizeId(path.join(srcDir, "proto"))}/`;
const reactPrefix = `${normalizeId(path.join(srcDir, "react"))}/`;
const reactEditorPrefix = `${reactPrefix}features/editor/`.toLowerCase();
const reactWarEventPrefix = `${reactPrefix}features/warEvent/`.toLowerCase();
const reactAdminPrefix = `${reactPrefix}features/admin/`.toLowerCase();
const reactWarHudPrefix = `${reactPrefix}features/warHud/`.toLowerCase();
const reactWarDialogsPrefix = `${reactPrefix}features/warDialogs/`.toLowerCase();
const reactRoomsPrefix = `${reactPrefix}features/rooms/`.toLowerCase();
const reactWatchReplayPrefix = `${reactPrefix}features/watchReplay/`.toLowerCase();
const reactSpmPrefix = `${reactPrefix}features/spm/`.toLowerCase();
const reactVendorRegex = /\/node_modules\/(?:react|react-dom|scheduler|@base-ui|lucide-react|clsx|tailwind-merge|@tanstack)\//;

function isReactLazyFeature(normalized: string): boolean {
    return normalized.startsWith(reactEditorPrefix)
        || normalized.startsWith(reactWarEventPrefix)
        || normalized.startsWith(reactAdminPrefix)
        || normalized.startsWith(reactWarHudPrefix)
        || normalized.startsWith(reactWarDialogsPrefix)
        || normalized.startsWith(reactRoomsPrefix)
        || normalized.startsWith(reactWatchReplayPrefix)
        || normalized.startsWith(reactSpmPrefix);
}

function createProdServerProxy(prefix: string, target: string, allowedOrigin: string): ProxyOptions {
    const prefixRegex = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    return {
        target,
        changeOrigin : true,
        ws           : true,
        rewrite      : (reqPath: string) => {
            const rest = reqPath.replace(prefixRegex, "");
            return ((rest.length === 0) || rest.startsWith("?")) ? `/${rest}` : rest;
        },
        // Use lowercase "origin" so http-proxy-3 overwrites req.headers.origin instead of sending a duplicate header.
        headers   : {
            origin : allowedOrigin,
        },
        configure : (proxy) => {
            proxy.on("proxyReq", (proxyReq) => {
                proxyReq.setHeader("origin", allowedOrigin);
            });
            proxy.on("proxyReqWs", (proxyReq) => {
                proxyReq.setHeader("origin", allowedOrigin);
            });
        },
    };
}

export default defineConfig({
    plugins : [inlineConstantMapsPlugin(srcDir), preserveStateOnHmrReconnectPlugin(), tailwindcss(), react()],
    server  : {
        proxy : {
            "^/__prod_ws/legacy(?=/|\\?|$)"  : createProdServerProxy("/__prod_ws/legacy",  "https://ws_legacy.tinywars.online",  "https://classic.tinywars.online"),
            "^/__prod_ws/test(?=/|\\?|$)"    : createProdServerProxy("/__prod_ws/test",    "https://ws_test.tinywars.online",    "https://experimental.tinywars.online"),
            "^/__prod_ws/dor(?=/|\\?|$)"     : createProdServerProxy("/__prod_ws/dor",     "https://ws_dor.tinywars.online",     "https://dor.tinywars.online"),
            "^/__prod_ws/tw2(?=/|\\?|$)"     : createProdServerProxy("/__prod_ws/tw2",     "https://ws_test2.tinywars.online",   "https://tw2.tinywars.online"),
            "^/__prod_ws/trilogy(?=/|\\?|$)" : createProdServerProxy("/__prod_ws/trilogy", "https://ws_trilogy.tinywars.online", "https://trilogy.tinywars.online"),
            "^/__prod_ws(?=/|\\?|$)"         : createProdServerProxy("/__prod_ws",         "https://ws_legacy.tinywars.online",  "https://classic.tinywars.online"),
        },
    },
    preview : {
        proxy : {},
    },
    build   : {
        outDir          : "dist",
        sourcemap       : "hidden",
        rolldownOptions : {
            output : {
                codeSplitting : {
                    groups : [
                        {
                            name     : "react-vendor",
                            priority : 50,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return reactVendorRegex.test(normalizeId(id));
                            },
                        },
                        {
                            name     : "core",
                            priority : 40,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                const normalized = normalizeId(id);
                                return coreFiles.has(normalized) || normalized.startsWith(protoPrefix);
                            },
                        },
                        {
                            name     : "board",
                            priority : 30,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return boardFiles.has(normalizeId(id));
                            },
                        },
                        {
                            name     : "legacy",
                            priority : 25,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return legacyFiles.has(normalizeId(id));
                            },
                        },
                        {
                            name     : "react-shell",
                            priority : 20,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                const normalized = normalizeId(id);
                                return normalized.startsWith(reactPrefix) && (!isReactLazyFeature(normalized));
                            },
                        },
                        {
                            name     : "react-war-hud",
                            priority : 15,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return normalizeId(id).startsWith(reactWarHudPrefix);
                            },
                        },
                        {
                            name     : "react-war-dialogs",
                            priority : 15,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return normalizeId(id).startsWith(reactWarDialogsPrefix);
                            },
                        },
                        {
                            name     : "react-rooms",
                            priority : 14,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                const normalized = normalizeId(id);
                                return normalized.startsWith(reactRoomsPrefix)
                                    || normalized.startsWith(reactWatchReplayPrefix);
                            },
                        },
                        {
                            name     : "react-spm",
                            priority : 13,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return normalizeId(id).startsWith(reactSpmPrefix);
                            },
                        },
                        {
                            name     : "react-editor",
                            priority : 12,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                const normalized = normalizeId(id);
                                return normalized.startsWith(reactEditorPrefix)
                                    || normalized.startsWith(reactWarEventPrefix)
                                    || normalized.startsWith(reactAdminPrefix);
                            },
                        },
                    ],
                },
            },
        },
    },
});

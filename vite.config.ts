import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { inlineConstantMapsPlugin } from "./utils/vite/inlineConstantMaps.ts";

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

export default defineConfig({
    plugins : [inlineConstantMapsPlugin(srcDir)],
    build   : {
        outDir          : "dist",
        sourcemap       : "hidden",
        rolldownOptions : {
            output : {
                codeSplitting : {
                    groups : [
                        {
                            name     : "core",
                            priority : 30,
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
                            priority : 20,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return boardFiles.has(normalizeId(id));
                            },
                        },
                        {
                            name     : "legacy",
                            priority : 10,
                            test     : (id: string) => {
                                if (!id || id.startsWith("\0")) {
                                    return false;
                                }
                                return legacyFiles.has(normalizeId(id));
                            },
                        },
                    ],
                },
            },
        },
    },
});

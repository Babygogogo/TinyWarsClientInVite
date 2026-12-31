import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
    inlineConstantMapsPlugin,
    loadConstantMapsFromSources,
    transformConstantMapReferences,
} from "../utils/vite/inlineConstantMaps.ts";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(rootDir, "src");
const distAssetsDir = path.join(rootDir, "dist", "assets");

function collectTsAndTsxFiles(dir) {
    const files = [];
    for (const entry of readdirSync(dir, { withFileTypes : true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...collectTsAndTsxFiles(fullPath));
        } else if ((entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) && !entry.name.endsWith(".d.ts")) {
            files.push(fullPath);
        }
    }
    return files;
}

function normalizeForSet(filePath) {
    return path.resolve(filePath).split(path.sep).join("/").toLowerCase();
}

function writeSyntheticConstantSources(tempSrcDir, overrides = {}) {
    mkdirSync(path.join(tempSrcDir, "utils"), { recursive : true });
    mkdirSync(path.join(tempSrcDir, "lang"), { recursive : true });
    writeFileSync(
        path.join(tempSrcDir, "utils", "ServerErrorCode.ts"),
        overrides.server ?? `export const ServerErrorCode = {\n    NoError : 0,\n    NegCode : -42,\n} as const;\n`,
        "utf8",
    );
    writeFileSync(
        path.join(tempSrcDir, "utils", "ClientErrorCode.ts"),
        overrides.client ?? `export const ClientErrorCode = {\n    NoError : 0,\n} as const;\n`,
        "utf8",
    );
    writeFileSync(
        path.join(tempSrcDir, "lang", "TextType.ts"),
        overrides.text ?? `export const TextType = {\n    A0000 : 0,\n} as const;\n`,
        "utf8",
    );
}

test("loadConstantMapsFromSources parses all 3 generated sources and rejects malformed maps", () => {
    const registry = loadConstantMapsFromSources(srcDir);

    const server = registry.byNamespace.get("Utils_ServerErrorCode");
    const client = registry.byNamespace.get("Utils_ClientErrorCode");
    const text = registry.byNamespace.get("Lang_TextType");

    assert.ok(server);
    assert.ok(client);
    assert.ok(text);

    assert.ok(server.values.size > 18000, `Expected >18000 ServerErrorCode keys, got ${server.values.size}`);
    assert.equal(server.values.get("NoError"), 0);
    assert.equal(Number.isInteger(server.values.get("Common_RequestTooFrequent_0001")), true);

    assert.ok(client.values.size > 6000, `Expected >6000 ClientErrorCode keys, got ${client.values.size}`);
    assert.equal(Number.isInteger(client.values.get("Lang_GetText_00")), true);

    assert.ok(text.values.size > 3600, `Expected >3600 TextType keys, got ${text.values.size}`);
    assert.equal(Number.isInteger(text.values.get("A0014")), true);
    assert.equal(Number.isInteger(text.values.get("B0452")), true);
    assert.ok(text.values.get("F0000") < text.values.get("R0000"));
    assert.equal(text.values.get("LoginSavedPasswordPrompt"), text.values.get("B1569"));

    for (const rel of [
        "internal.ts",
        "internalBoard.ts",
        "internalLegacy.ts",
    ]) {
        assert.equal(
            registry.barrelPaths.has(normalizeForSet(path.join(srcDir, rel))),
            true,
            `Expected ${rel} in barrelPaths`,
        );
    }

    for (const rel of [
        "internal.ts",
        "internalBoard.ts",
        "internalLegacy.ts",
        "utils/ServerErrorCode.ts",
        "utils/ClientErrorCode.ts",
        "lang/TextType.ts",
    ]) {
        assert.equal(
            registry.skippedPaths.has(normalizeForSet(path.join(srcDir, rel))),
            true,
            `Expected ${rel} in skippedPaths`,
        );
    }

    const tempBase = mkdtempSync(path.join(os.tmpdir(), "tw-inline-maps-"));
    try {
        const dupDir = path.join(tempBase, "dup");
        writeSyntheticConstantSources(dupDir, {
            server : `export const ServerErrorCode = {\n    Dup : 1,\n    Dup : 2,\n} as const;\n`,
        });
        assert.throws(() => loadConstantMapsFromSources(dupDir), /Duplicate key/);

        const nonNumDir = path.join(tempBase, "non-num");
        writeSyntheticConstantSources(nonNumDir, {
            client : `export const ClientErrorCode = {\n    Bad : "nope",\n} as const;\n`,
        });
        assert.throws(() => loadConstantMapsFromSources(nonNumDir), /Non-numeric value/);

        const emptyDir = path.join(tempBase, "empty");
        writeSyntheticConstantSources(emptyDir, {
            text : `export const TextType = {} as const;\n`,
        });
        assert.throws(() => loadConstantMapsFromSources(emptyDir), /is empty/);
    } finally {
        rmSync(tempBase, { recursive : true, force : true });
    }
});

test("transformConstantMapReferences inlines .ts and .tsx runtime references while preserving imports, types, and skipped files", () => {
    const tempBase = mkdtempSync(path.join(os.tmpdir(), "tw-inline-pos-"));
    try {
        const tempSrc = path.join(tempBase, "src");
        writeSyntheticConstantSources(tempSrc, {
            server : `export const ServerErrorCode = {\n    NoError : 0,\n    Common_RequestTooFrequent_0001 : 77,\n    NegCode : -42,\n} as const;\n`,
            client : `export const ClientErrorCode = {\n    Lang_GetText_00 : 12,\n} as const;\n`,
            text   : `export const TextType = {\n    A0000 : 5,\n    B0452 : 99,\n} as const;\n`,
        });
        const registry = loadConstantMapsFromSources(tempSrc);

        const tsSource = [
            `import { Utils_ServerErrorCode, Utils_ClientErrorCode, Lang_TextType } from "../internal.ts";`,
            `export type SrvCode = Utils_ServerErrorCode.ServerErrorCode;`,
            `export type MapShape = typeof Utils_ClientErrorCode.ClientErrorCode;`,
            `export function demo(code: Lang_TextType.TextType) {`,
            `    const a = Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001;`,
            `    const b = Utils_ServerErrorCode.ServerErrorCode.NegCode;`,
            `    const c = Utils_ClientErrorCode.ClientErrorCode.Lang_GetText_00.toString();`,
            `    const msg = \`id=\${Lang_TextType.TextType.A0000}\`;`,
            `    const dict = { [Lang_TextType.TextType.B0452] : a + b };`,
            `    return { a, b, c, msg, dict, code };`,
            `}`,
        ].join("\n");

        const tsResult = transformConstantMapReferences(path.join(tempSrc, "feature.ts"), tsSource, registry);
        assert.deepEqual(tsResult.violations, []);
        assert.equal(tsResult.changed, true);
        assert.equal(tsResult.replacementCount, 5);
        assert.match(tsResult.code, /^import \{ Utils_ServerErrorCode, Utils_ClientErrorCode, Lang_TextType \} from "\.\.\/internal\.ts";/m);
        assert.match(tsResult.code, /export type SrvCode = Utils_ServerErrorCode\.ServerErrorCode;/);
        assert.match(tsResult.code, /export type MapShape = typeof Utils_ClientErrorCode\.ClientErrorCode;/);
        assert.match(tsResult.code, /const a = 77;/);
        assert.match(tsResult.code, /const b = \(-42\);/);
        assert.match(tsResult.code, /const c = \(12\)\.toString\(\);/);
        assert.match(tsResult.code, /const msg = `id=\$\{5\}`;/);
        assert.match(tsResult.code, /const dict = \{ \[99\] : a \+ b \};/);

        const tsxSource = [
            `import { Utils_ServerErrorCode, Lang_TextType } from "../internal.ts";`,
            `export function Banner() {`,
            `    return <div data-code={Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001} data-text={Lang_TextType.TextType.A0000} />;`,
            `}`,
        ].join("\n");

        const tsxResult = transformConstantMapReferences(path.join(tempSrc, "react", "Banner.tsx"), tsxSource, registry);
        assert.deepEqual(tsxResult.violations, []);
        assert.equal(tsxResult.changed, true);
        assert.equal(tsxResult.replacementCount, 2);
        assert.match(tsxResult.code, /data-code=\{77\} data-text=\{5\}/);

        for (const rel of ["internal.ts", "utils/ServerErrorCode.ts", "utils/ClientErrorCode.ts", "lang/TextType.ts"]) {
            const skippedResult = transformConstantMapReferences(path.join(tempSrc, rel), tsSource, registry);
            assert.equal(skippedResult.changed, false);
            assert.equal(skippedResult.replacementCount, 0);
            assert.deepEqual(skippedResult.violations, []);
        }
    } finally {
        rmSync(tempBase, { recursive : true, force : true });
    }
});

test("transformConstantMapReferences rejects dynamic access, escaped references, and unknown members", () => {
    const registry = loadConstantMapsFromSources(srcDir);
    const dummyFile = path.join(srcDir, "__synthetic_negative__.ts");

    const cases = [
        {
            name    : "dynamic map subscript",
            code    : `const key = "NoError";\nexport const v = Utils_ServerErrorCode.ServerErrorCode[key];`,
            kind    : "dynamicAccess",
            line    : 2,
            snippet : "Utils_ServerErrorCode.ServerErrorCode[key]",
        },
        {
            name    : "dynamic namespace subscript",
            code    : `const nsKey = "ServerErrorCode";\nexport const v = Utils_ServerErrorCode[nsKey];`,
            kind    : "dynamicAccess",
            line    : 2,
            snippet : "Utils_ServerErrorCode[nsKey]",
        },
        {
            name    : "aliased map object",
            code    : `const C = Utils_ClientErrorCode.ClientErrorCode;\nexport { C };`,
            kind    : "escapedReference",
            line    : 1,
            snippet : "Utils_ClientErrorCode.ClientErrorCode",
        },
        {
            name    : "Object.keys on map",
            code    : `export const keys = Object.keys(Lang_TextType.TextType);`,
            kind    : "escapedReference",
            line    : 1,
            snippet : "Lang_TextType.TextType",
        },
        {
            name    : "destructured map object",
            code    : `const { A0000 } = Lang_TextType.TextType;\nexport { A0000 };`,
            kind    : "escapedReference",
            line    : 1,
            snippet : "Lang_TextType.TextType",
        },
        {
            name    : "unknown member access",
            code    : `export const t = Lang_TextType.TextType.DOES_NOT_EXIST;`,
            kind    : "unknownMember",
            line    : 1,
            snippet : "Lang_TextType.TextType.DOES_NOT_EXIST",
        },
        {
            name    : "bare namespace value",
            code    : `console.log(Utils_ServerErrorCode);`,
            kind    : "escapedReference",
            line    : 1,
            snippet : "Utils_ServerErrorCode",
        },
        {
            name    : "optional chaining escape",
            code    : `export const v = Utils_ServerErrorCode.ServerErrorCode?.NoError;`,
            kind    : "escapedReference",
            line    : 1,
            snippet : "Utils_ServerErrorCode.ServerErrorCode",
        },
    ];

    for (const testCase of cases) {
        const result = transformConstantMapReferences(dummyFile, testCase.code, registry);
        assert.equal(result.violations.length, 1, `${testCase.name}: expected exactly 1 violation, got ${result.violations.length}`);
        const violation = result.violations[0];
        assert.equal(violation.kind, testCase.kind, testCase.name);
        assert.equal(violation.line, testCase.line, testCase.name);
        assert.ok(violation.column >= 1, `${testCase.name}: expected positive column`);
        assert.equal(violation.snippet, testCase.snippet, testCase.name);
    }
});

test("transformConstantMapReferences blocks aliased, namespace-barrel, and direct constant-source imports while allowing type-only forms", () => {
    const registry = loadConstantMapsFromSources(srcDir);
    const dummyNestedFile = path.join(srcDir, "react", "__synthetic_import_guard__.ts");

    const forbiddenCases = [
        {
            name : "aliased Lang_TextType import",
            code : `import { Lang_TextType as T } from "../internal.ts";\nexport const v = T;`,
        },
        {
            name : "aliased Utils_ServerErrorCode import",
            code : `import { Utils_ServerErrorCode as S } from "../internal.ts";\nexport const v = S;`,
        },
        {
            name : "aliased Utils_ClientErrorCode import",
            code : `import { Utils_ClientErrorCode as C } from "../internal.ts";\nexport const v = C;`,
        },
        {
            name : "aliased Utils_ServerErrorCode import from internalBoard.ts",
            code : `import { Utils_ServerErrorCode as SB } from "../internalBoard.ts";\nexport const v = SB;`,
        },
        {
            name : "aliased Utils_ClientErrorCode import from internalLegacy.ts",
            code : `import { Utils_ClientErrorCode as CL } from "../internalLegacy.ts";\nexport const v = CL;`,
        },
        {
            name : "aliased barrel re-export",
            code : `export { Lang_TextType as T } from "../internal.ts";`,
        },
        {
            name : "aliased Utils_ServerErrorCode re-export from internalBoard.ts",
            code : `export { Utils_ServerErrorCode as S } from "../internalBoard.ts";`,
        },
        {
            name : "aliased Utils_ClientErrorCode re-export from internalLegacy.ts",
            code : `export { Utils_ClientErrorCode as C } from "../internalLegacy.ts";`,
        },
        {
            name : "namespace import from internal.ts",
            code : `import * as Internal from "../internal.ts";\nexport const v = Internal;`,
        },
        {
            name : "namespace import from internalBoard.ts",
            code : `import * as Board from "../internalBoard.ts";\nexport const v = Board;`,
        },
        {
            name : "namespace import from internalLegacy.ts",
            code : `import * as Legacy from "../internalLegacy.ts";\nexport const v = Legacy;`,
        },
        {
            name : "direct named import of TextType.ts",
            code : `import { TextType } from "../lang/TextType.ts";\nexport const v = TextType.A0000;`,
        },
        {
            name : "mixed type and value direct import of TextType.ts",
            code : `import { type TextType, TextType as V } from "../lang/TextType.ts";\nexport const v = V.A0000;`,
        },
        {
            name : "direct named import of ServerErrorCode.ts",
            code : `import { ServerErrorCode } from "../utils/ServerErrorCode.ts";\nexport const v = ServerErrorCode.NoError;`,
        },
        {
            name : "direct namespace import of ClientErrorCode.ts",
            code : `import * as C from "../utils/ClientErrorCode.ts";\nexport const v = C.ClientErrorCode.NoError;`,
        },
        {
            name : "direct side-effect import of TextType.ts",
            code : `import "../lang/TextType.ts";`,
        },
        {
            name : "direct extensionless import of TextType",
            code : `import { TextType } from "../lang/TextType";\nexport const v = TextType.A0000;`,
        },
        {
            name : "direct named re-export of TextType.ts",
            code : `export { TextType } from "../lang/TextType.ts";`,
        },
        {
            name : "direct star re-export of ServerErrorCode.ts",
            code : `export * from "../utils/ServerErrorCode.ts";`,
        },
        {
            name : "dynamic import of TextType.ts",
            code : `export const load = () => import("../lang/TextType.ts");`,
        },
        {
            name : "dynamic import of ServerErrorCode.ts",
            code : `export const load = () => import("../utils/ServerErrorCode.ts");`,
        },
        {
            name : "dynamic import of ClientErrorCode.ts",
            code : `export const load = () => import("../utils/ClientErrorCode.ts");`,
        },
    ];

    for (const testCase of forbiddenCases) {
        const result = transformConstantMapReferences(dummyNestedFile, testCase.code, registry);
        assert.ok(
            result.violations.some(v => v.kind === "forbiddenImport"),
            `${testCase.name}: expected a forbiddenImport violation, got ${JSON.stringify(result.violations)}`,
        );
    }

    const allowedCases = [
        {
            name : "import type from TextType.ts",
            code : `import type { TextType } from "../lang/TextType.ts";\nexport type T = TextType;`,
        },
        {
            name : "inline type import from TextType.ts",
            code : `import { type TextType } from "../lang/TextType.ts";\nexport type T = TextType;`,
        },
        {
            name : "aliased inline type import from internal.ts",
            code : `import { type Lang_TextType as LT } from "../internal.ts";\nexport type T = LT.TextType;`,
        },
        {
            name : "type-only namespace import from internal.ts",
            code : `import type * as Internal from "../internal.ts";\nexport type T = Internal.Lang_TextType.TextType;`,
        },
        {
            name : "export type from TextType.ts",
            code : `export type { TextType } from "../lang/TextType.ts";`,
        },
        {
            name : "inline type export from TextType.ts",
            code : `export { type TextType } from "../lang/TextType.ts";`,
        },
        {
            name : "aliased inline type re-export from internal.ts",
            code : `export { type Lang_TextType as LT } from "../internal.ts";`,
        },
        {
            name : "type import query on TextType.ts",
            code : `type M = typeof import("../lang/TextType.ts").TextType;\nexport type { M };`,
        },
    ];

    for (const testCase of allowedCases) {
        const result = transformConstantMapReferences(dummyNestedFile, testCase.code, registry);
        assert.deepEqual(
            result.violations,
            [],
            `${testCase.name}: expected 0 violations, got ${JSON.stringify(result.violations)}`,
        );
    }
});

test("inlineConstantMapsPlugin stubs generated maps on load and transforms/errors properly", () => {
    const plugin = inlineConstantMapsPlugin(srcDir);
    assert.equal(plugin.name, "tw-inline-constant-maps");
    assert.equal(plugin.enforce, "pre");
    assert.equal(plugin.apply, "build");

    assert.equal(typeof plugin.buildStart, "function");
    plugin.buildStart.call({});

    assert.equal(
        plugin.load.call({}, path.join(srcDir, "utils", "ServerErrorCode.ts")),
        "export const ServerErrorCode = Object.freeze({});\n",
    );
    assert.equal(
        plugin.load.call({}, path.join(srcDir, "utils", "ClientErrorCode.ts")),
        "export const ClientErrorCode = Object.freeze({});\n",
    );
    assert.equal(
        plugin.load.call({}, path.join(srcDir, "lang", "TextType.ts")),
        "export const TextType = Object.freeze({});\n",
    );
    assert.equal(plugin.load.call({}, "\0virtual:foo"), null);
    assert.equal(plugin.load.call({}, `${path.join(srcDir, "lang", "CommonText.0.json")}?url&no-inline`), null);
    assert.equal(plugin.load.call({}, path.join(srcDir, "lang", "Utils.ts")), null);

    const sampleValid = `export const x = Utils_ServerErrorCode.ServerErrorCode.NoError;`;
    const errors = [];
    const ctx = {
        error(message) {
            errors.push(message);
            throw new Error(message);
        },
    };

    assert.equal(plugin.transform.call(ctx, sampleValid, `${path.join(srcDir, "foo.ts")}?url&no-inline`), null);
    assert.equal(plugin.transform.call(ctx, sampleValid, path.join(srcDir, "foo.d.ts")), null);
    assert.equal(plugin.transform.call(ctx, sampleValid, path.join(rootDir, "outside.ts")), null);
    assert.equal(plugin.transform.call(ctx, sampleValid, path.join(srcDir, "internal.ts")), null);

    const transformed = plugin.transform.call(ctx, sampleValid, path.join(srcDir, "sample.ts"));
    assert.deepEqual(transformed, { code : "export const x = 0;", map : null });

    assert.throws(
        () => plugin.transform.call(ctx, `export const bad = Lang_TextType.TextType.DOES_NOT_EXIST;`, path.join(srcDir, "bad.ts")),
        /Constant map inlining failed/,
    );
    assert.equal(errors.length, 1);

    assert.throws(
        () => plugin.transform.call(ctx, `import { Lang_TextType as T } from "./internal.ts";\nexport const bad = T;`, path.join(srcDir, "bad-import.ts")),
        /Constant map inlining failed/,
    );
    assert.equal(errors.length, 2);
});

test("Full-repository AST guard: src/**/*.{ts,tsx} has zero forbidden or unknown constant-map references", () => {
    const registry = loadConstantMapsFromSources(srcDir);
    const files = collectTsAndTsxFiles(srcDir);
    const allViolations = [];
    let totalReplacements = 0;

    for (const filePath of files) {
        const sourceText = readFileSync(filePath, "utf8");
        const result = transformConstantMapReferences(filePath, sourceText, registry);
        totalReplacements += result.replacementCount;
        if (result.violations.length > 0) {
            allViolations.push(...result.violations);
        }
    }

    assert.deepEqual(
        allViolations,
        [],
        `Found forbidden constant-map references:\n${allViolations.map(v => `${v.filePath}:${v.line}:${v.column} [${v.kind}] ${v.message} (${v.snippet})`).join("\n")}`,
    );
    assert.ok(totalReplacements > 5000, `Expected >5000 constant-map replacements across src/, got ${totalReplacements}`);
});

test("src/networks/Manager.ts classifyRpcFailure uses only static 3-segment constant-map references", () => {
    const registry = loadConstantMapsFromSources(srcDir);
    const managerPath = path.join(srcDir, "networks", "Manager.ts");
    const result = transformConstantMapReferences(managerPath, readFileSync(managerPath, "utf8"), registry);
    assert.deepEqual(
        result.violations,
        [],
        `Found forbidden constant-map references in src/networks/Manager.ts:\n${result.violations.map(v => `${v.line}:${v.column} [${v.kind}] ${v.message} (${v.snippet})`).join("\n")}`,
    );
    assert.ok(result.replacementCount >= 35, `Expected >=35 constant-map replacements in src/networks/Manager.ts, got ${result.replacementCount}`);
});

test("Production dist assets inline constant maps and ship only split CommonText.{0,1,2}.json", (t) => {
    if (!existsSync(distAssetsDir)) {
        t.skip("dist/assets not built yet");
        return;
    }
    const entries = readdirSync(distAssetsDir);
    const coreFiles = entries.filter(name => /^core-.*\.js$/.test(name));
    if (coreFiles.length === 0) {
        t.skip("dist/assets/core-*.js not built yet");
        return;
    }

    for (const coreFile of coreFiles) {
        const content = readFileSync(path.join(distAssetsDir, coreFile), "utf8");
        for (const forbiddenKey of ["ServerDisconnect0001", "BwWar_BaseInit_00", "A0000:"]) {
            assert.equal(
                content.includes(forbiddenKey),
                false,
                `Expected ${coreFile} not to contain literal constant-map key "${forbiddenKey}"`,
            );
        }
    }

    for (const lang of [0, 1, 2]) {
        const pattern = new RegExp(`^CommonText\\.${lang}-.*\\.json$`);
        assert.equal(
            entries.some(name => pattern.test(name)),
            true,
            `Expected dist/assets to include split CommonText.${lang}-*.json`,
        );
    }
    const monolithicFiles = entries.filter(name => /^CommonText-[^.]+\.json$/.test(name));
    assert.deepEqual(monolithicFiles, [], `Unexpected monolithic CommonText bundle(s): ${monolithicFiles.join(", ")}`);
});

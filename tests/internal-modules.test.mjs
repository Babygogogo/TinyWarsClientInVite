import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { loadBoardInternalModules, loadInternalModules, loadLegacyInternalModules } from "./helpers/load-modules.mjs";

const sourceDirectory = fileURLToPath(new URL("../src/", import.meta.url));
const internalFile = path.join(sourceDirectory, "internal.ts");
const internalBoardFile = path.join(sourceDirectory, "internalBoard.ts");
const internalLegacyFile = path.join(sourceDirectory, "internalLegacy.ts");
const mainFile = path.join(sourceDirectory, "Main.ts");
const protoDirectory = path.join(sourceDirectory, "proto") + path.sep;
const protoDirectoryBare = path.join(sourceDirectory, "proto");
const reactDirectory = path.join(sourceDirectory, "react") + path.sep;
const reactDirectoryBare = path.join(sourceDirectory, "react");
const REACT_CODE_EXTENSIONS = new Set(["", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

function stripQueryAndHash(specifier) {
    const queryIndex = specifier.indexOf("?");
    const hashIndex = specifier.indexOf("#");
    let end = specifier.length;
    if (queryIndex >= 0 && queryIndex < end) {
        end = queryIndex;
    }
    if (hashIndex >= 0 && hashIndex < end) {
        end = hashIndex;
    }
    return specifier.slice(0, end);
}

function filesIn(directory) {
    return readdirSync(directory, { withFileTypes : true }).flatMap(entry => {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            if (filename === protoDirectoryBare || filename === reactDirectoryBare) {
                return [];
            }
            return filesIn(filename);
        }
        return filename.endsWith(".ts") ? [filename] : [];
    });
}

function reactFilesIn(directory) {
    if (!existsSync(directory)) {
        return [];
    }
    return readdirSync(directory, { withFileTypes : true }).flatMap(entry => {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return reactFilesIn(filename);
        }
        if (filename.endsWith(".d.ts")) {
            return [];
        }
        return (filename.endsWith(".ts") || filename.endsWith(".tsx")) ? [filename] : [];
    });
}

function validateReactModuleSource(filePath, sourceText) {
    const scriptKind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
    const violations = [];

    for (const statement of source.statements) {
        if ((!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) {
            continue;
        }
        if (!ts.isStringLiteral(statement.moduleSpecifier)) {
            continue;
        }
        const specifier = statement.moduleSpecifier.text;
        if (!specifier.startsWith(".")) {
            continue;
        }
        const cleanSpecifier = stripQueryAndHash(specifier);
        const resolved = path.resolve(path.dirname(filePath), cleanSpecifier);
        if (resolved === internalBoardFile) {
            violations.push(`${filePath}: forbidden static import/export of internalBoard.ts (${specifier})`);
            continue;
        }
        if (resolved === internalLegacyFile) {
            violations.push(`${filePath}: forbidden static import/export of internalLegacy.ts (${specifier})`);
            continue;
        }
        if (REACT_CODE_EXTENSIONS.has(path.extname(resolved).toLowerCase())) {
            const isAllowed = resolved === internalFile
                || resolved.startsWith(reactDirectory)
                || resolved.startsWith(protoDirectory);
            if (!isAllowed) {
                violations.push(`${filePath}: src/react module may only statically import internal.ts, src/react/**, proto/**, or bare packages (${specifier})`);
            }
        }
    }

    function scan(node) {
        if (
            ts.isCallExpression(node)
            && node.expression.kind === ts.SyntaxKind.ImportKeyword
            && node.arguments.length > 0
            && ts.isStringLiteral(node.arguments[0])
        ) {
            const specifier = node.arguments[0].text;
            if (specifier.startsWith(".")) {
                const resolved = path.resolve(path.dirname(filePath), stripQueryAndHash(specifier));
                const isAllowed = resolved === internalBoardFile
                    || resolved === internalLegacyFile
                    || resolved === internalFile
                    || resolved.startsWith(reactDirectory)
                    || resolved.startsWith(protoDirectory);
                if (!isAllowed) {
                    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
                    violations.push(`${filePath}:${line}: forbidden dynamic import bypassing barrels (${specifier})`);
                }
            }
        }

        if (ts.isIdentifier(node) && node.text.startsWith("Egret_")) {
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            violations.push(`${filePath}:${line}: forbidden Egret_* identifier (${node.text})`);
        }
        ts.forEachChild(node, scan);
    }

    scan(source);
    return violations;
}

function assertNamespaceExportStatement(statement, label) {
    assert.ok(
        ts.isExportDeclaration(statement)
        && !statement.isTypeOnly
        && statement.exportClause
        && ts.isNamespaceExport(statement.exportClause)
        && statement.moduleSpecifier
        && ts.isStringLiteral(statement.moduleSpecifier)
        && statement.moduleSpecifier.text.startsWith("./")
        && statement.moduleSpecifier.text.endsWith(".ts"),
        `${label} must contain only non-type-only export * as namespace from "./....ts" declarations`,
    );
}

function assertReExportFirstStatement(source, expectedSpecifier, label) {
    assert.ok(source.statements.length > 0, `${label} must not be empty`);
    const firstStatement = source.statements[0];
    assert.ok(
        ts.isExportDeclaration(firstStatement)
        && !firstStatement.isTypeOnly
        && !firstStatement.exportClause
        && firstStatement.moduleSpecifier
        && ts.isStringLiteral(firstStatement.moduleSpecifier)
        && firstStatement.moduleSpecifier.text === expectedSpecifier,
        `${label} must start with: export * from "${expectedSpecifier}";`,
    );
}

function parseTriBarrels() {
    const coreSource = ts.createSourceFile(internalFile, readFileSync(internalFile, "utf8"), ts.ScriptTarget.Latest, true);
    const coreFiles = new Set();
    const coreNamespaces = new Set();

    for (const statement of coreSource.statements) {
        assertNamespaceExportStatement(statement, "internal.ts");
        const resolved = path.resolve(sourceDirectory, statement.moduleSpecifier.text);
        const namespaceName = statement.exportClause.name.text;
        assert.equal(coreFiles.has(resolved), false, `Duplicate module export in internal.ts: ${resolved}`);
        assert.equal(coreNamespaces.has(namespaceName), false, `Duplicate namespace export in internal.ts: ${namespaceName}`);
        coreFiles.add(resolved);
        coreNamespaces.add(namespaceName);
    }

    const boardSource = ts.createSourceFile(internalBoardFile, readFileSync(internalBoardFile, "utf8"), ts.ScriptTarget.Latest, true);
    assertReExportFirstStatement(boardSource, "./internal.ts", "internalBoard.ts");
    const boardFiles = new Set();
    const boardNamespaces = new Set();
    for (let i = 1; i < boardSource.statements.length; i++) {
        const statement = boardSource.statements[i];
        assertNamespaceExportStatement(statement, "internalBoard.ts");
        const resolved = path.resolve(sourceDirectory, statement.moduleSpecifier.text);
        const namespaceName = statement.exportClause.name.text;
        assert.equal(boardFiles.has(resolved), false, `Duplicate module export in internalBoard.ts: ${resolved}`);
        assert.equal(boardNamespaces.has(namespaceName), false, `Duplicate namespace export in internalBoard.ts: ${namespaceName}`);
        boardFiles.add(resolved);
        boardNamespaces.add(namespaceName);
    }

    const legacySource = ts.createSourceFile(internalLegacyFile, readFileSync(internalLegacyFile, "utf8"), ts.ScriptTarget.Latest, true);
    assertReExportFirstStatement(legacySource, "./internalBoard.ts", "internalLegacy.ts");
    const legacyFiles = new Set();
    const legacyNamespaces = new Set();
    for (let i = 1; i < legacySource.statements.length; i++) {
        const statement = legacySource.statements[i];
        assertNamespaceExportStatement(statement, "internalLegacy.ts");
        const resolved = path.resolve(sourceDirectory, statement.moduleSpecifier.text);
        const namespaceName = statement.exportClause.name.text;
        assert.equal(legacyFiles.has(resolved), false, `Duplicate module export in internalLegacy.ts: ${resolved}`);
        assert.equal(legacyNamespaces.has(namespaceName), false, `Duplicate namespace export in internalLegacy.ts: ${namespaceName}`);
        legacyFiles.add(resolved);
        legacyNamespaces.add(namespaceName);
    }

    return {
        coreFiles        : coreFiles,
        coreNamespaces   : coreNamespaces,
        boardFiles       : boardFiles,
        boardNamespaces  : boardNamespaces,
        legacyFiles      : legacyFiles,
        legacyNamespaces : legacyNamespaces,
    };
}

function isNonReferencePropertyName(node) {
    const parent = node.parent;
    if (!parent) {
        return false;
    }
    return (ts.isPropertyAccessExpression(parent) && parent.name === node)
        || (ts.isEnumMember(parent) && parent.name === node)
        || (ts.isPropertyAssignment(parent) && parent.name === node)
        || (ts.isPropertyDeclaration(parent) && parent.name === node)
        || (ts.isPropertySignature(parent) && parent.name === node)
        || (ts.isMethodDeclaration(parent) && parent.name === node)
        || (ts.isMethodSignature(parent) && parent.name === node)
        || (ts.isGetAccessorDeclaration(parent) && parent.name === node)
        || (ts.isSetAccessorDeclaration(parent) && parent.name === node)
        || (ts.isQualifiedName(parent) && parent.right === node);
}

test("tri-barrels cleanly partition all implementation modules without overlap or gaps", () => {
    const { coreFiles, coreNamespaces, boardFiles, boardNamespaces, legacyFiles, legacyNamespaces } = parseTriBarrels();

    for (const file of boardFiles) {
        assert.equal(coreFiles.has(file), false, `Module exported in both core and board barrels: ${file}`);
    }
    for (const ns of boardNamespaces) {
        assert.equal(coreNamespaces.has(ns), false, `Namespace exported in both core and board barrels: ${ns}`);
    }
    for (const file of legacyFiles) {
        assert.equal(coreFiles.has(file), false, `Module exported in both core and legacy barrels: ${file}`);
        assert.equal(boardFiles.has(file), false, `Module exported in both board and legacy barrels: ${file}`);
    }
    for (const ns of legacyNamespaces) {
        assert.equal(coreNamespaces.has(ns), false, `Namespace exported in both core and legacy barrels: ${ns}`);
        assert.equal(boardNamespaces.has(ns), false, `Namespace exported in both board and legacy barrels: ${ns}`);
    }

    const expectedFiles = new Set();
    for (const file of filesIn(sourceDirectory)) {
        if (file === internalFile || file === internalBoardFile || file === internalLegacyFile || file === mainFile || file.endsWith(".d.ts")) {
            continue;
        }
        expectedFiles.add(file);
        assert.ok(
            coreFiles.has(file) || boardFiles.has(file) || legacyFiles.has(file),
            `${file} is missing from internal.ts, internalBoard.ts, and internalLegacy.ts`,
        );
    }

    for (const file of coreFiles) {
        assert.equal(file.startsWith(reactDirectory), false, `src/react module must not be registered in internal.ts: ${file}`);
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internal.ts: ${file}`);
    }
    for (const file of boardFiles) {
        assert.equal(file.startsWith(reactDirectory), false, `src/react module must not be registered in internalBoard.ts: ${file}`);
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internalBoard.ts: ${file}`);
    }
    for (const file of legacyFiles) {
        assert.equal(file.startsWith(reactDirectory), false, `src/react module must not be registered in internalLegacy.ts: ${file}`);
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internalLegacy.ts: ${file}`);
    }

    assert.equal(coreNamespaces.has("UiBridges_LegacyRuntime"), true, "UiBridges_LegacyRuntime must be exported from internal.ts");
    assert.equal(boardNamespaces.has("UiBridges_LegacyRuntime"), false, "UiBridges_LegacyRuntime must not be exported from internalBoard.ts");
    assert.equal(legacyNamespaces.has("UiBridges_LegacyRuntime"), false, "UiBridges_LegacyRuntime must not be exported from internalLegacy.ts");
});

test("tri-barrels enforce unidirectional dependencies (Core <- Board <- Legacy) and Main.ts uses two-stage Core-First dynamic barrel imports", () => {
    const { coreFiles, boardFiles, boardNamespaces, legacyFiles, legacyNamespaces } = parseTriBarrels();

    for (const file of coreFiles) {
        const text = readFileSync(file, "utf8");
        assert.doesNotMatch(text, /GhFactory|UiFactory/, file);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        for (const node of source.statements) {
            if ((!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) || !node.moduleSpecifier?.text.startsWith(".")) {
                continue;
            }
            const specifier = node.moduleSpecifier.text;
            if (!specifier.endsWith(".ts") && !specifier.endsWith(".tsx")) {
                continue;
            }
            const dependency = path.resolve(path.dirname(file), specifier);
            if (dependency.startsWith(protoDirectory)) {
                continue;
            }
            assert.equal(dependency, internalFile, `Core implementation dependency in ${file}: ${specifier}`);
        }

        function scanCoreNode(node) {
            if (
                ts.isCallExpression(node)
                && node.expression.kind === ts.SyntaxKind.ImportKeyword
                && node.arguments.length > 0
                && ts.isStringLiteral(node.arguments[0])
            ) {
                const dynSpecifier = node.arguments[0].text;
                if (dynSpecifier.startsWith(".")) {
                    const resolved = path.resolve(path.dirname(file), dynSpecifier);
                    assert.notEqual(
                        resolved,
                        internalBoardFile,
                        `Core module must not dynamically import internalBoard.ts: ${file}`,
                    );
                    assert.notEqual(
                        resolved,
                        internalLegacyFile,
                        `Core module must not dynamically import internalLegacy.ts: ${file}`,
                    );
                }
            }

            if (ts.isIdentifier(node) && !isNonReferencePropertyName(node)) {
                if (boardNamespaces.has(node.text)) {
                    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
                    assert.fail(`Core module references board namespace ${node.text} at ${file}:${line}`);
                }
                if (legacyNamespaces.has(node.text)) {
                    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
                    assert.fail(`Core module references legacy namespace ${node.text} at ${file}:${line}`);
                }
            }
            ts.forEachChild(node, scanCoreNode);
        }

        scanCoreNode(source);
    }

    for (const file of boardFiles) {
        const text = readFileSync(file, "utf8");
        assert.doesNotMatch(text, /GhFactory|UiFactory/, file);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        for (const node of source.statements) {
            if ((!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) || !node.moduleSpecifier?.text.startsWith(".")) {
                continue;
            }
            const specifier = node.moduleSpecifier.text;
            if (!specifier.endsWith(".ts") && !specifier.endsWith(".tsx")) {
                continue;
            }
            const dependency = path.resolve(path.dirname(file), specifier);
            if (dependency.startsWith(protoDirectory)) {
                continue;
            }
            assert.equal(dependency, internalBoardFile, `Board implementation dependency in ${file}: ${specifier}`);
        }

        function scanBoardNode(node) {
            if (
                ts.isCallExpression(node)
                && node.expression.kind === ts.SyntaxKind.ImportKeyword
                && node.arguments.length > 0
                && ts.isStringLiteral(node.arguments[0])
            ) {
                const dynSpecifier = node.arguments[0].text;
                if (dynSpecifier.startsWith(".")) {
                    const resolved = path.resolve(path.dirname(file), dynSpecifier);
                    assert.notEqual(
                        resolved,
                        internalLegacyFile,
                        `Board module must not dynamically import internalLegacy.ts: ${file}`,
                    );
                }
            }

            if (ts.isIdentifier(node) && legacyNamespaces.has(node.text) && !isNonReferencePropertyName(node)) {
                const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
                assert.fail(`Board module references legacy namespace ${node.text} at ${file}:${line}`);
            }
            ts.forEachChild(node, scanBoardNode);
        }

        scanBoardNode(source);
    }

    for (const file of legacyFiles) {
        const text = readFileSync(file, "utf8");
        assert.doesNotMatch(text, /GhFactory|UiFactory/, file);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        for (const node of source.statements) {
            if ((!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) || !node.moduleSpecifier?.text.startsWith(".")) {
                continue;
            }
            const specifier = node.moduleSpecifier.text;
            if (!specifier.endsWith(".ts") && !specifier.endsWith(".tsx")) {
                continue;
            }
            const dependency = path.resolve(path.dirname(file), specifier);
            if (dependency.startsWith(protoDirectory)) {
                continue;
            }
            assert.equal(dependency, internalLegacyFile, `Legacy implementation dependency in ${file}: ${specifier}`);
        }
    }

    const mainSource = ts.createSourceFile(mainFile, readFileSync(mainFile, "utf8"), ts.ScriptTarget.Latest, true);
    for (const statement of mainSource.statements) {
        if ((!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) {
            continue;
        }
        const specifier = statement.moduleSpecifier.text;
        if (!specifier.startsWith(".")) {
            continue;
        }
        const cleanSpecifier = stripQueryAndHash(specifier);
        const resolved = path.resolve(path.dirname(mainFile), cleanSpecifier);
        assert.notEqual(resolved, internalFile, `Main.ts must not statically import internal.ts: ${specifier}`);
        assert.notEqual(resolved, internalBoardFile, `Main.ts must not statically import internalBoard.ts: ${specifier}`);
        assert.notEqual(resolved, internalLegacyFile, `Main.ts must not statically import internalLegacy.ts: ${specifier}`);
        assert.equal(coreFiles.has(resolved), false, `Main.ts must not statically import core module: ${specifier}`);
        assert.equal(boardFiles.has(resolved), false, `Main.ts must not statically import board module: ${specifier}`);
        assert.equal(legacyFiles.has(resolved), false, `Main.ts must not statically import legacy module: ${specifier}`);
        assert.equal(
            REACT_CODE_EXTENSIONS.has(path.extname(resolved).toLowerCase()),
            false,
            `Main.ts must not statically import code module: ${specifier}`,
        );
    }

    const ALLOWED_MAIN_DYNAMIC_IMPORTS = new Set([
        "./internal.ts",
        "./internalBoard.ts",
        "./internalLegacy.ts",
    ]);
    const seenMainDynamicImports = new Set();
    function scanMainNode(node) {
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            assert.ok(
                node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]),
                "Main.ts dynamic import() must use a single string literal barrel specifier",
            );
            const dynSpecifier = node.arguments[0].text;
            assert.ok(
                ALLOWED_MAIN_DYNAMIC_IMPORTS.has(dynSpecifier),
                `Main.ts dynamic import() must target only tri-barrels, got: ${dynSpecifier}`,
            );
            seenMainDynamicImports.add(dynSpecifier);
        }
        ts.forEachChild(node, scanMainNode);
    }
    scanMainNode(mainSource);
    for (const requiredSpecifier of ALLOWED_MAIN_DYNAMIC_IMPORTS) {
        assert.equal(
            seenMainDynamicImports.has(requiredSpecifier),
            true,
            `Main.ts must dynamically import "${requiredSpecifier}"`,
        );
    }

    assert.equal(existsSync(path.join(sourceDirectory, "gameHelpers", "GhFactory.ts")), false);
    assert.equal(existsSync(path.join(sourceDirectory, "ui", "utils", "UiFactory.ts")), false);
});

test("src/react boundary rules exempt files from barrels and enforce Core-only static imports and zero Egret_* references", () => {
    const violations = [];
    for (const file of reactFilesIn(reactDirectoryBare)) {
        violations.push(...validateReactModuleSource(file, readFileSync(file, "utf8")));
    }
    assert.deepEqual(violations, [], `Unexpected src/react boundary violations:\n${violations.join("\n")}`);

    const samplePath = path.join(reactDirectoryBare, "AppShell.tsx");
    const validSample = `
import React from "react";
import { Helpers_AppEnv, type UiBridges_PanelOpenDataMap } from "../internal.ts";
import { Button } from "./components/Button.tsx";
import type { CommonProto } from "../proto/schema/CommonProto.ts";
import icon from "../assets/foo.png";

export async function loadLazy() {
    const { Stages_BoardRuntime } = await import("../internalBoard.ts");
    const { UiBridges_LegacyUiShell } = await import("../internalLegacy.ts");
    const page = await import("./LazyPage.tsx");
    return { Stages_BoardRuntime, UiBridges_LegacyUiShell, page, icon };
}

export function AppShell(props: { data?: UiBridges_PanelOpenDataMap.KnownPanelId; proto?: CommonProto.IUserBriefInfo }) {
    void Helpers_AppEnv.getGameVersion();
    void props;
    return <div className="x"><Button /></div>;
}
`;
    assert.deepEqual(validateReactModuleSource(samplePath, validSample), []);

    const invalidCases = [
        {
            name : "static import from internalBoard.ts",
            code : `import { Stages_BoardRuntime } from "../internalBoard.ts"; void Stages_BoardRuntime;`,
        },
        {
            name : "static type import from internalLegacy.ts",
            code : `import type { GamePanels_Dict } from "../internalLegacy.ts"; export type T = typeof GamePanels_Dict;`,
        },
        {
            name : "static re-export from internalBoard.ts",
            code : `export * from "../internalBoard.ts";`,
        },
        {
            name : "static import bypassing Core barrel",
            code : `import { War } from "../baseWar/model/War.ts"; void War;`,
        },
        {
            name : "dynamic import bypassing Board barrel",
            code : `export const load = () => import("../stages/EgretHost.ts");`,
        },
        {
            name : "destructured Egret_Egret identifier",
            code : `export async function f() { const { Egret_Egret } = await import("../internalBoard.ts"); return Egret_Egret; }`,
        },
        {
            name : "property access board.Egret_Web",
            code : `export async function f() { const board = await import("../internalBoard.ts"); void board.Egret_Web; }`,
        },
    ];

    for (const testCase of invalidCases) {
        const caseViolations = validateReactModuleSource(samplePath, testCase.code);
        assert.ok(
            caseViolations.length > 0,
            `Expected src/react boundary violation for "${testCase.name}", got 0`,
        );
    }
});

test("tile modules expose concrete classes without the removed interfaces", () => {
    const coreEntryPoint = readFileSync(internalFile, "utf8");
    const boardEntryPoint = readFileSync(internalBoardFile, "utf8");
    for (const name of ["Tile", "TileMap"]) {
        assert.equal(existsSync(path.join(sourceDirectory, "tiles", `I${name}.ts`)), false);
        assert.doesNotMatch(coreEntryPoint, new RegExp(`\\bTiles_I${name}\\b`));
        assert.match(coreEntryPoint, new RegExp(`export \\* as Tiles_${name} from "\\./tiles/${name}\\.ts";`));
    }
    for (const name of ["TileMapView", "TileView"]) {
        assert.equal(existsSync(path.join(sourceDirectory, "tiles", `I${name}.ts`)), false);
        assert.doesNotMatch(coreEntryPoint, new RegExp(`\\bTiles_${name}\\b`));
        assert.doesNotMatch(boardEntryPoint, new RegExp(`\\bTiles_I${name}\\b`));
        assert.match(boardEntryPoint, new RegExp(`export \\* as Tiles_${name} from "\\./tiles/${name}\\.ts";`));
    }
});

test("core modules initialize as native ESM without board or legacy UI exports", async () => {
    const load = await loadInternalModules();
    const internal = await load(internalFile);

    assert.ok(internal.SingleFreeWars_War.War.prototype instanceof internal.SinglePlayerWars_War.War);
    assert.ok(internal.ReplayWar_Model_RwWar.RwWar.prototype instanceof internal.ReplayWar_Model_RwWarBase.RwWarBase);
    assert.equal(internal.Helpers_GameFlow, await load(path.join(sourceDirectory, "helpers", "GameFlow.ts")));
    assert.ok("Stages_DomHost" in internal);
    assert.ok("UiBridges_BoardViewFactory" in internal);
    assert.ok("UiBridges_LegacyRuntime" in internal);
    assert.ok("Tiles_TileViewData" in internal);
    assert.ok("Units_UnitViewData" in internal);

    assert.equal(Object.keys(internal).some(k => k.startsWith("Egret_")), false);
    assert.equal("Stages_EgretHost" in internal, false);
    assert.equal("Stages_BoardHost" in internal, false);
    assert.equal("Stages_MapPreviewHost" in internal, false);
    assert.equal("Stages_BoardRuntime" in internal, false);
    assert.equal("ResManager" in internal, false);
    assert.equal("Ui_Components_UiContainer" in internal, false);
    assert.equal("GamePanels_Dict" in internal, false);
    assert.equal("Ui_Components_UiPanel" in internal, false);
    assert.equal("FloatText" in internal, false);
    assert.equal("UiBridges_LegacyUiShell" in internal, false);
});

test("board modules initialize as native ESM with Core + Egret + BoardRuntime and without legacy UI exports", async () => {
    const load = await loadBoardInternalModules();
    const internalBoard = await load(internalBoardFile);
    const UiContainer = internalBoard.Ui_Components_UiContainer.UiContainer;
    const UiLabel = internalBoard.Ui_Components_UiLabel.UiLabel;

    assert.ok(new UiContainer() instanceof internalBoard.Egret_Egret.DisplayObjectContainer);
    assert.ok(new UiLabel() instanceof internalBoard.Ui_Components_UiContainerBase.UiContainerBase);
    assert.ok("Stages_BoardRuntime" in internalBoard);
    assert.ok("Stages_EgretHost" in internalBoard);
    assert.ok("ResManager" in internalBoard);
    assert.equal(internalBoard.Helpers_GameFlow, await load(path.join(sourceDirectory, "helpers", "GameFlow.ts")));

    assert.equal("GamePanels_Dict" in internalBoard, false);
    assert.equal("Ui_Components_UiPanel" in internalBoard, false);
    assert.equal("FloatText" in internalBoard, false);
    assert.equal("UiBridges_LegacyUiShell" in internalBoard, false);
});

test("legacy modules initialize as native ESM with expected inheritance and panel registry", async () => {
    const load = await loadLegacyInternalModules({
        window : {
            URL          : URL,
            Number       : Number,
            GAME_VERSION : "Dor",
        },
    });
    const internalLegacy = await load(internalLegacyFile);
    const UiContainer = internalLegacy.Ui_Components_UiContainer.UiContainer;

    const scroller = new internalLegacy.Ui_Components_UiScroller.UiScroller();
    scroller.initViewport(new UiContainer());
    assert.throws(() => scroller.initViewport(new UiContainer()), /Viewport initialized/);

    const layoutScroller = new internalLegacy.Ui_Components_UiScroller.UiScroller();
    layoutScroller.initViewport(new internalLegacy.Ui_Components_UiLayout.UiLayout());

    assert.ok(
        internalLegacy.Ui_Components_UiPanel.UiPanel.prototype
        instanceof internalLegacy.Ui_Components_UiOpenableComponent.UiOpenableComponent,
    );
    assert.ok(Object.keys(internalLegacy.GamePanels_Dict.getDict()).length > 300);
});

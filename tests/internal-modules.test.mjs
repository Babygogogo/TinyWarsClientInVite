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

function filesIn(directory) {
    return readdirSync(directory, { withFileTypes : true }).flatMap(entry => {
        if (entry.name === "proto") {
            return [];
        }
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            return filesIn(filename);
        }
        return filename.endsWith(".ts") ? [filename] : [];
    });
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
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internal.ts: ${file}`);
    }
    for (const file of boardFiles) {
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internalBoard.ts: ${file}`);
    }
    for (const file of legacyFiles) {
        assert.ok(expectedFiles.has(file), `Stale or unexpected entry in internalLegacy.ts: ${file}`);
    }
});

test("tri-barrels enforce unidirectional dependencies (Core <- Board <- Legacy) and Main.ts dynamically loads internalLegacy.ts", () => {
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
            if (!specifier.endsWith(".ts")) {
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
            if (!specifier.endsWith(".ts")) {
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
            if (!specifier.endsWith(".ts")) {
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
        const resolved = path.resolve(path.dirname(mainFile), specifier);
        assert.notEqual(resolved, internalFile, `Main.ts must not statically import internal.ts: ${specifier}`);
        assert.notEqual(resolved, internalBoardFile, `Main.ts must not statically import internalBoard.ts: ${specifier}`);
        assert.notEqual(resolved, internalLegacyFile, `Main.ts must not statically import internalLegacy.ts: ${specifier}`);
        assert.equal(boardFiles.has(resolved), false, `Main.ts must not statically import board module: ${specifier}`);
        assert.equal(legacyFiles.has(resolved), false, `Main.ts must not statically import legacy module: ${specifier}`);
    }

    let hasDynamicLegacyImport = false;
    function scanMainNode(node) {
        if (
            ts.isCallExpression(node)
            && node.expression.kind === ts.SyntaxKind.ImportKeyword
            && node.arguments.length === 1
            && ts.isStringLiteral(node.arguments[0])
            && node.arguments[0].text === "./internalLegacy.ts"
        ) {
            hasDynamicLegacyImport = true;
        }
        ts.forEachChild(node, scanMainNode);
    }
    scanMainNode(mainSource);
    assert.equal(hasDynamicLegacyImport, true, "Main.ts must dynamically import \"./internalLegacy.ts\"");

    assert.equal(existsSync(path.join(sourceDirectory, "gameHelpers", "GhFactory.ts")), false);
    assert.equal(existsSync(path.join(sourceDirectory, "ui", "utils", "UiFactory.ts")), false);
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

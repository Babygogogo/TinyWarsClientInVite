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

const REQUIRED_MAIN_DYNAMIC_IMPORTS = new Set([
    "./internal.ts",
    "./internalBoard.ts",
    "./internalLegacy.ts",
]);
const OPTIONAL_MAIN_REACT_ENTRY_REGEX = /^\.\/react\/.+\.(?:ts|tsx)$/;

function isAllowedMainDynamicImport(specifier) {
    if (REQUIRED_MAIN_DYNAMIC_IMPORTS.has(specifier)) {
        return true;
    }
    if (
        !OPTIONAL_MAIN_REACT_ENTRY_REGEX.test(specifier)
        || specifier.includes("..")
        || specifier.includes("\\")
        || specifier.endsWith(".d.ts")
    ) {
        return false;
    }
    const ext = path.extname(specifier);
    if (ext !== ".ts" && ext !== ".tsx") {
        return false;
    }
    return path.resolve(sourceDirectory, specifier).startsWith(reactDirectory);
}

function validateMainDynamicImportSpecifier(specifier) {
    if (isAllowedMainDynamicImport(specifier)) {
        return null;
    }
    return `Main.ts dynamic import() must target only tri-barrels or ./react/*.ts(x) entries, got: ${specifier}`;
}

function readStaticStringLiteral(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return node.text;
    }
    return null;
}

function extractViteMapDepsTable(sourceFile) {
    let table = null;
    function scan(node) {
        if (table != null) {
            return;
        }
        if (
            ts.isVariableDeclaration(node)
            && ts.isIdentifier(node.name)
            && node.name.text === "__vite__mapDeps"
            && node.initializer
        ) {
            function scanArray(inner) {
                if (table != null) {
                    return;
                }
                if (ts.isArrayLiteralExpression(inner) && inner.elements.length > 0) {
                    const values = inner.elements.map(readStaticStringLiteral);
                    if (values.every(v => v != null) && values.some(v => v.startsWith("assets/"))) {
                        table = values;
                        return;
                    }
                }
                ts.forEachChild(inner, scanArray);
            }
            scanArray(node.initializer);
        }
        ts.forEachChild(node, scan);
    }
    scan(sourceFile);
    return table ?? [];
}

function findDirectCoreDynamicImport(node) {
    let found = null;
    function scan(inner) {
        if (found != null) {
            return;
        }
        if (
            ts.isCallExpression(inner)
            && inner.expression.kind === ts.SyntaxKind.ImportKeyword
            && inner.arguments.length === 1
        ) {
            const spec = readStaticStringLiteral(inner.arguments[0]);
            if (spec != null && /^\.\/core-.*\.js$/.test(spec)) {
                found = spec;
                return;
            }
        }
        ts.forEachChild(inner, scan);
    }
    scan(node);
    return found;
}

function resolvePreloadDepsArgument(argNode, depTable) {
    if (
        ts.isCallExpression(argNode)
        && ts.isIdentifier(argNode.expression)
        && argNode.expression.text === "__vite__mapDeps"
        && argNode.arguments.length === 1
        && ts.isArrayLiteralExpression(argNode.arguments[0])
    ) {
        return argNode.arguments[0].elements.map(el => {
            assert.equal(ts.isNumericLiteral(el), true, `Expected numeric index in __vite__mapDeps([...]), got: ${el.getText()}`);
            const index = Number(el.text);
            assert.ok(
                Number.isInteger(index) && index >= 0 && index < depTable.length,
                `Out-of-bounds __vite__mapDeps index: ${index} (table length ${depTable.length})`,
            );
            return depTable[index];
        });
    }
    if (ts.isArrayLiteralExpression(argNode)) {
        const values = argNode.elements.map(readStaticStringLiteral);
        if (values.every(v => v != null)) {
            return values;
        }
    }
    return null;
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
    assert.equal(coreNamespaces.has("AppSessions_UnloadGuard"), true, "AppSessions_UnloadGuard must be exported from internal.ts");
    assert.equal(boardNamespaces.has("AppSessions_UnloadGuard"), false, "AppSessions_UnloadGuard must not be exported from internalBoard.ts");
    assert.equal(legacyNamespaces.has("AppSessions_UnloadGuard"), false, "AppSessions_UnloadGuard must not be exported from internalLegacy.ts");
    for (const ns of ["Chat_Utils", "Wars_Utils", "AppSessions_UserSettingsController"]) {
        assert.equal(coreNamespaces.has(ns), true, `${ns} must be exported from internal.ts`);
        assert.equal(boardNamespaces.has(ns), false, `${ns} must not be exported from internalBoard.ts`);
        assert.equal(legacyNamespaces.has(ns), false, `${ns} must not be exported from internalLegacy.ts`);
    }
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

    const seenMainDynamicImports = new Set();
    function scanMainNode(node) {
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            assert.ok(
                node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]),
                "Main.ts dynamic import() must use a single string literal barrel or ./react/*.ts(x) specifier",
            );
            const dynSpecifier = node.arguments[0].text;
            const error = validateMainDynamicImportSpecifier(dynSpecifier);
            assert.equal(error, null, error ?? "");
            seenMainDynamicImports.add(dynSpecifier);
        }
        ts.forEachChild(node, scanMainNode);
    }
    scanMainNode(mainSource);
    for (const requiredSpecifier of REQUIRED_MAIN_DYNAMIC_IMPORTS) {
        assert.equal(
            seenMainDynamicImports.has(requiredSpecifier),
            true,
            `Main.ts must dynamically import "${requiredSpecifier}"`,
        );
    }

    assert.equal(existsSync(path.join(sourceDirectory, "gameHelpers", "GhFactory.ts")), false);
    assert.equal(existsSync(path.join(sourceDirectory, "ui", "utils", "UiFactory.ts")), false);
});

test("Main.ts dynamic import guard allows tri-barrels and ./react/*.ts(x) entries while rejecting traversal and non-entry paths", () => {
    const allowedCases = [
        "./internal.ts",
        "./internalBoard.ts",
        "./internalLegacy.ts",
        "./react/mountApp.tsx",
        "./react/entry/bootstrap.ts",
    ];
    for (const specifier of allowedCases) {
        assert.equal(isAllowedMainDynamicImport(specifier), true, `Expected allowed specifier: ${specifier}`);
        assert.equal(validateMainDynamicImportSpecifier(specifier), null, `Expected null error for: ${specifier}`);
    }

    const rejectedCases = [
        "./react/../internalBoard.ts",
        "./stages/DomHost.ts",
        "./react/a.js",
        "./react/foo.js",
        "../react/mountApp.tsx",
        "./react\\mountApp.tsx",
        "./react/types.d.ts",
        "./react/.ts",
        "./react/mountApp.tsx?url",
        "./internal.ts?raw",
    ];
    for (const specifier of rejectedCases) {
        assert.equal(isAllowedMainDynamicImport(specifier), false, `Expected rejected specifier: ${specifier}`);
        assert.equal(typeof validateMainDynamicImportSpecifier(specifier), "string", `Expected error message for: ${specifier}`);
    }
});

function assertExactSingleOccurrence(html, token, label) {
    const parts = html.split(token);
    assert.equal(
        parts.length,
        2,
        `Expected exactly 1 occurrence of ${label} (${token}), found ${parts.length - 1}`,
    );
}

function assertPhase0e4gIndexCssGuards(html, label) {
    const viewportMetaMatch = html.match(/<meta\b[^>]*\bname="viewport"[^>]*>/i);
    assert.ok(viewportMetaMatch, `Expected <meta name="viewport"> in ${label}`);
    assert.equal(
        viewportMetaMatch[0].includes("viewport-fit=cover"),
        true,
        `Expected ${label} viewport meta to include viewport-fit=cover, got: ${viewportMetaMatch[0]}`,
    );
    assert.equal(
        viewportMetaMatch[0].includes("interactive-widget=resizes-visual"),
        true,
        `Expected ${label} viewport meta to include interactive-widget=resizes-visual, got: ${viewportMetaMatch[0]}`,
    );

    for (const [name, pattern] of [
        ["--tw-safe-top", /--tw-safe-top\s*:\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)/],
        ["--tw-safe-right", /--tw-safe-right\s*:\s*env\(\s*safe-area-inset-right\s*,\s*0px\s*\)/],
        ["--tw-safe-bottom", /--tw-safe-bottom\s*:\s*env\(\s*safe-area-inset-bottom\s*,\s*0px\s*\)/],
        ["--tw-safe-left", /--tw-safe-left\s*:\s*env\(\s*safe-area-inset-left\s*,\s*0px\s*\)/],
        ["--tw-font-sans", /--tw-font-sans\s*:[^;}]*system-ui[^;}]*sans-serif/],
    ]) {
        assert.match(html, pattern, `Expected valid ${name} declaration in ${label}`);
    }

    const inputGuardMatch = html.match(/#TextInputContainer\s*>\s*input\s*,\s*#TextInputContainer\s*>\s*textarea\s*\{([^}]+)\}/);
    assert.ok(inputGuardMatch, `Expected PC #TextInputContainer > input/textarea preflight guard block in ${label}`);
    const inputGuardBody = inputGuardMatch[1];
    for (const [prop, pattern] of [
        ["box-sizing", /box-sizing\s*:\s*content-box/],
        ["padding", /padding\s*:\s*0\b/],
        ["margin", /margin\s*:\s*0\b/],
        ["border", /border\s*:\s*0\b/],
        ["background", /background\s*:\s*(?:transparent|0\s+0)\b/],
        ["outline", /outline\s*:\s*none\b/],
        ["font", /font\s*:\s*inherit\b/],
        ["appearance", /appearance\s*:\s*none\b/],
    ]) {
        assert.match(inputGuardBody, pattern, `Expected ${prop} rule in PC #TextInputContainer preflight guard in ${label}`);
    }
}

test("Source index.html declares interactive-widget=resizes-visual in viewport meta", () => {
    const indexHtmlPath = path.resolve(sourceDirectory, "..", "index.html");
    const html = readFileSync(indexHtmlPath, "utf8");
    assertPhase0e4gIndexCssGuards(html, "source index.html");
    assertExactSingleOccurrence(html, 'window.CLIENT_VERSION = "DEVELOP";', "CLIENT_VERSION marker in source index.html");
    assertExactSingleOccurrence(html, 'window.GAME_VERSION = "Legacy";', "GAME_VERSION marker in source index.html");
    assertExactSingleOccurrence(html, "<title>TinyWars</title>", "title marker in source index.html");
});

test("Production dist index and core preload graph never preload board or legacy chunks", (t) => {
    const distDir = path.resolve(sourceDirectory, "..", "dist");
    const distHtmlFile = path.join(distDir, "index.html");
    const distAssetsDir = path.join(distDir, "assets");
    if (!existsSync(distHtmlFile) || !existsSync(distAssetsDir)) {
        t.skip("dist/ not built yet");
        return;
    }

    const html = readFileSync(distHtmlFile, "utf8");
    const entryMatch = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="\/assets\/(index-[^"]+\.js)"/);
    assert.ok(entryMatch, "Expected entry module script /assets/index-*.js in dist/index.html");
    assert.doesNotMatch(
        html,
        /(?:assets\/)?(?:board|legacy)-[^"'\s]+\.js/,
        "dist/index.html must not preload board or legacy chunks",
    );
    assertPhase0e4gIndexCssGuards(html, "dist/index.html");
    assertExactSingleOccurrence(html, 'window.CLIENT_VERSION = "DEVELOP";', "CLIENT_VERSION marker in dist/index.html");
    assertExactSingleOccurrence(html, 'window.GAME_VERSION = "Legacy";', "GAME_VERSION marker in dist/index.html");
    assertExactSingleOccurrence(html, "<title>TinyWars</title>", "title marker in dist/index.html");
    for (const marker of [
        "interactive-widget=resizes-visual",
        "--tw-z-canvas-overlay:25",
        "--tw-z-legacy-input-overlay:26",
        "--tw-z-legacy-touch-overlay:27",
        "--tw-safe-top",
        "--tw-safe-right",
        "--tw-safe-bottom",
        "--tw-safe-left",
        "--tw-font-sans",
        ".egret-player canvas",
        "#outLoadingLayer a.clickme",
        "#outLoadingLayer button",
        ".tw-mobile-input-field",
    ]) {
        assert.equal(html.includes(marker), true, `Expected dist/index.html to contain "${marker}"`);
    }

    const entryChunkPath = path.join(distAssetsDir, entryMatch[1]);
    const entryCode = readFileSync(entryChunkPath, "utf8");
    assert.equal(entryCode.includes("vite:preloadError"), true, "Expected entry chunk to listen for vite:preloadError");
    assert.equal(entryCode.includes("tw:vite-preload-reload-ts"), true, "Expected entry chunk to include preload reload cooldown key");

    const entrySource = ts.createSourceFile(entryChunkPath, entryCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const depTable = extractViteMapDepsTable(entrySource);
    const corePreloadDeps = [];
    let corePreloadCalls = 0;

    function scanEntry(node) {
        if (ts.isCallExpression(node) && node.arguments.length >= 2) {
            const coreSpec = findDirectCoreDynamicImport(node.arguments[0]);
            if (coreSpec != null) {
                const resolvedDeps = resolvePreloadDepsArgument(node.arguments[1], depTable);
                if (resolvedDeps != null) {
                    ++corePreloadCalls;
                    corePreloadDeps.push(...resolvedDeps);
                }
            }
        }
        ts.forEachChild(node, scanEntry);
    }
    scanEntry(entrySource);

    assert.ok(corePreloadCalls >= 1, `Expected at least 1 core preload call in ${entryMatch[1]}, found ${corePreloadCalls}`);
    const forbiddenCorePreloadDeps = corePreloadDeps.filter(dep => /(?:^|\/)(?:board|legacy)-.*\.js$/.test(dep));
    assert.deepEqual(
        forbiddenCorePreloadDeps,
        [],
        `Core preload branch must not preload board or legacy chunks: ${forbiddenCorePreloadDeps.join(", ")}`,
    );

    const assetEntries = readdirSync(distAssetsDir);
    const coreChunks = assetEntries.filter(name => /^core-.*\.js$/.test(name));
    const boardChunks = assetEntries.filter(name => /^board-.*\.js$/.test(name));
    const legacyChunks = assetEntries.filter(name => /^legacy-.*\.js$/.test(name));
    const allSkinsAssets = assetEntries.filter(name => /^AllSkins-.*\.json$/.test(name));
    assert.ok(coreChunks.length >= 1, "Expected dist/assets/core-*.js");
    assert.ok(boardChunks.length >= 1, "Expected dist/assets/board-*.js");
    assert.ok(legacyChunks.length >= 1, "Expected dist/assets/legacy-*.js");
    assert.equal(allSkinsAssets.length, 1, `Expected exactly 1 dist/assets/AllSkins-*.json, found: ${allSkinsAssets.join(", ")}`);
    const allSkinsAssetName = allSkinsAssets[0];

    for (const chunkName of coreChunks) {
        const chunkPath = path.join(distAssetsDir, chunkName);
        const chunkCode = readFileSync(chunkPath, "utf8");
        assert.equal(
            chunkCode.includes("AllSkins"),
            false,
            `${chunkName} must not contain any AllSkins reference`,
        );
        const chunkSource = ts.createSourceFile(chunkPath, chunkCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
        for (const stmt of chunkSource.statements) {
            if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
                assert.doesNotMatch(
                    stmt.moduleSpecifier.text,
                    /(?:board|legacy)-.*\.js$/,
                    `${chunkName} must not statically import board or legacy chunk: ${stmt.moduleSpecifier.text}`,
                );
            }
        }
    }

    for (const chunkName of boardChunks) {
        const chunkPath = path.join(distAssetsDir, chunkName);
        const chunkCode = readFileSync(chunkPath, "utf8");
        assert.equal(
            chunkCode.includes(allSkinsAssetName),
            false,
            `${chunkName} must not bundle AllSkins asset URL (${allSkinsAssetName})`,
        );
        assert.doesNotMatch(
            chunkCode,
            /AllSkins-[^"'`\s]+\.json/,
            `${chunkName} must not contain hashed AllSkins asset reference`,
        );
        assert.equal(
            chunkCode.includes("../assets/resource/AllSkins.json"),
            false,
            `${chunkName} must not contain Core glob key for AllSkins.json`,
        );
        const chunkSource = ts.createSourceFile(chunkPath, chunkCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
        for (const stmt of chunkSource.statements) {
            if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
                assert.doesNotMatch(
                    stmt.moduleSpecifier.text,
                    /legacy-.*\.js$/,
                    `${chunkName} must not statically import legacy chunk: ${stmt.moduleSpecifier.text}`,
                );
            }
        }
    }

    const legacyRefsAllSkins = legacyChunks.some(chunkName =>
        readFileSync(path.join(distAssetsDir, chunkName), "utf8").includes(allSkinsAssetName),
    );
    assert.equal(
        legacyRefsAllSkins,
        true,
        `Expected at least one dist/assets/legacy-*.js chunk to reference ${allSkinsAssetName}`,
    );
});

test("Production dist JS chunks emit hidden sourcemaps without sourceMappingURL comments", (t) => {
    const distDir = path.resolve(sourceDirectory, "..", "dist");
    const distHtmlFile = path.join(distDir, "index.html");
    const distAssetsDir = path.join(distDir, "assets");
    if (!existsSync(distHtmlFile) || !existsSync(distAssetsDir)) {
        t.skip("dist/ not built yet");
        return;
    }

    const html = readFileSync(distHtmlFile, "utf8");
    assert.doesNotMatch(html, /\.js\.map\b/i, "dist/index.html must not reference .js.map files");

    const assetEntries = readdirSync(distAssetsDir);
    const jsFiles = assetEntries.filter(name => name.endsWith(".js"));
    assert.ok(jsFiles.some(name => /^index-.*\.js$/.test(name)), "Expected dist/assets/index-*.js");
    assert.ok(jsFiles.some(name => /^core-.*\.js$/.test(name)), "Expected dist/assets/core-*.js");
    assert.ok(jsFiles.some(name => /^board-.*\.js$/.test(name)), "Expected dist/assets/board-*.js");
    assert.ok(jsFiles.some(name => /^legacy-.*\.js$/.test(name)), "Expected dist/assets/legacy-*.js");

    for (const jsFile of jsFiles) {
        const jsContent = readFileSync(path.join(distAssetsDir, jsFile), "utf8");
        assert.doesNotMatch(
            jsContent,
            /sourceMappingURL\s*=/i,
            `${jsFile} must not contain a sourceMappingURL comment`,
        );

        if (/^rolldown-runtime-.*\.js$/.test(jsFile)) {
            continue;
        }

        const mapFile = path.join(distAssetsDir, `${jsFile}.map`);
        assert.equal(existsSync(mapFile), true, `Expected hidden sourcemap ${jsFile}.map`);
        const mapData = JSON.parse(readFileSync(mapFile, "utf8"));
        assert.equal(mapData.version, 3, `${jsFile}.map must be sourcemap version 3`);
        assert.ok(Array.isArray(mapData.sources) && mapData.sources.length > 0, `${jsFile}.map must include non-empty sources`);
        assert.ok(typeof mapData.mappings === "string" && mapData.mappings.length > 0, `${jsFile}.map must include non-empty mappings`);
    }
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
    assert.ok("Chat_Utils" in internal);
    assert.ok("Wars_Utils" in internal);
    assert.ok("AppSessions_UserSettingsController" in internal);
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

test("src/egret/Web.ts remains pure engine layer importing only Egret_Egret, Egret_Sys, Egret_Lifecycle from internalBoard.ts", () => {
    const webFile = path.join(sourceDirectory, "egret", "Web.ts");
    const webSource = ts.createSourceFile(webFile, readFileSync(webFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const staticImports = [];
    const reExportsWithSpecifier = [];
    const dynamicImports = [];
    const helpersCompatibilityIdentifiers = [];

    function scan(node) {
        if (ts.isImportDeclaration(node)) {
            const spec = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : String(node.moduleSpecifier.getText(webSource));
            const namedImports = [];
            if (node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
                for (const element of node.importClause.namedBindings.elements) {
                    namedImports.push(element.name.text);
                }
            }
            staticImports.push({
                specifier    : spec,
                namedImports : namedImports,
            });
            return;
        }
        if (ts.isExportDeclaration(node) && node.moduleSpecifier != null) {
            reExportsWithSpecifier.push(node.moduleSpecifier.getText(webSource));
        }
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            dynamicImports.push(node.getText(webSource));
        }
        if (ts.isIdentifier(node) && node.text === "Helpers_Compatibility") {
            helpersCompatibilityIdentifiers.push(webSource.getLineAndCharacterOfPosition(node.getStart(webSource)).line + 1);
        }
        ts.forEachChild(node, scan);
    }

    scan(webSource);
    assert.equal(staticImports.length, 1, `Expected exactly 1 static import in src/egret/Web.ts, found ${staticImports.length}`);
    assert.equal(staticImports[0].specifier, "../internalBoard.ts");
    assert.deepEqual(
        [...staticImports[0].namedImports].sort(),
        ["Egret_Egret", "Egret_Lifecycle", "Egret_Sys"],
    );
    assert.deepEqual(reExportsWithSpecifier, []);
    assert.deepEqual(dynamicImports, []);
    assert.deepEqual(helpersCompatibilityIdentifiers, []);
});

function isImmediatelyInvokedFunctionNode(fnNode) {
    let current = fnNode;
    while (current.parent && ts.isParenthesizedExpression(current.parent)) {
        current = current.parent;
    }
    return Boolean(current.parent && ts.isCallExpression(current.parent) && current.parent.expression === current);
}

function findTopLevelIdentifierReads(sourceFile, targetName) {
    const violations = [];
    let deferredReferenceCount = 0;

    function visit(node, inDeferredFunction) {
        if (
            ts.isImportDeclaration(node)
            || ts.isExportSpecifier(node)
            || ts.isTypeNode(node)
            || ts.isTypeAliasDeclaration(node)
            || ts.isInterfaceDeclaration(node)
        ) {
            return;
        }

        let nextDeferred = inDeferredFunction;
        if (
            ts.isFunctionDeclaration(node)
            || ts.isMethodDeclaration(node)
            || ts.isGetAccessorDeclaration(node)
            || ts.isSetAccessorDeclaration(node)
        ) {
            nextDeferred = true;
        } else if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
            if (!isImmediatelyInvokedFunctionNode(node)) {
                nextDeferred = true;
            }
        }

        if (ts.isIdentifier(node) && node.text === targetName) {
            const parent = node.parent;
            const isPropertyName = (parent != null) && (
                (ts.isPropertyAccessExpression(parent) && parent.name === node)
                || (ts.isPropertyAssignment(parent) && parent.name === node)
            );
            if (!isPropertyName) {
                if (nextDeferred) {
                    ++deferredReferenceCount;
                } else {
                    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
                    violations.push(`${sourceFile.fileName}:${line}: top-level read of ${targetName}`);
                }
            }
        }

        ts.forEachChild(node, child => visit(child, nextDeferred));
    }

    visit(sourceFile, false);
    return {
        violations             : violations,
        deferredReferenceCount : deferredReferenceCount,
    };
}

test("LegacyUiShell.ts never reads Ui_Components_UiTextInput at module top level (TDZ guard) and both remain legacy-only", () => {
    const { coreNamespaces, boardNamespaces, legacyNamespaces } = parseTriBarrels();
    for (const ns of ["UiBridges_LegacyUiShell", "Ui_Components_UiTextInput"]) {
        assert.equal(coreNamespaces.has(ns), false, `${ns} must not be in internal.ts`);
        assert.equal(boardNamespaces.has(ns), false, `${ns} must not be in internalBoard.ts`);
        assert.equal(legacyNamespaces.has(ns), true, `${ns} must be in internalLegacy.ts`);
    }

    const legacySource = ts.createSourceFile(internalLegacyFile, readFileSync(internalLegacyFile, "utf8"), ts.ScriptTarget.Latest, true);
    const orderedLegacyNamespaces = legacySource.statements
        .slice(1)
        .map(statement => statement.exportClause.name.text);
    const shellIndex = orderedLegacyNamespaces.indexOf("UiBridges_LegacyUiShell");
    const textInputIndex = orderedLegacyNamespaces.indexOf("Ui_Components_UiTextInput");
    assert.ok(shellIndex >= 0, "Expected UiBridges_LegacyUiShell in internalLegacy.ts");
    assert.ok(textInputIndex >= 0, "Expected Ui_Components_UiTextInput in internalLegacy.ts");
    assert.ok(
        shellIndex < textInputIndex,
        `Expected UiBridges_LegacyUiShell (${shellIndex}) to precede Ui_Components_UiTextInput (${textInputIndex}) in internalLegacy.ts`,
    );

    const shellFile = path.join(sourceDirectory, "uiBridges", "LegacyUiShell.ts");
    const shellSource = ts.createSourceFile(shellFile, readFileSync(shellFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const realResult = findTopLevelIdentifierReads(shellSource, "Ui_Components_UiTextInput");
    assert.deepEqual(realResult.violations, []);
    assert.ok(
        realResult.deferredReferenceCount >= 1,
        "Expected at least 1 deferred runtime reference to Ui_Components_UiTextInput in LegacyUiShell.ts",
    );

    // Self-test AST helper on synthetic top-level vs deferred snippets
    const parseSample = code => ts.createSourceFile("sample.ts", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const topCall = findTopLevelIdentifierReads(parseSample("Ui_Components_UiTextInput.blurActiveInput();"), "Ui_Components_UiTextInput");
    assert.equal(topCall.violations.length, 1);

    const topAlias = findTopLevelIdentifierReads(parseSample("const x = Ui_Components_UiTextInput; void x;"), "Ui_Components_UiTextInput");
    assert.equal(topAlias.violations.length, 1);

    const topIife = findTopLevelIdentifierReads(parseSample("(() => Ui_Components_UiTextInput.blurActiveInput())();"), "Ui_Components_UiTextInput");
    assert.equal(topIife.violations.length, 1);

    const topFnIife = findTopLevelIdentifierReads(parseSample("(function () { Ui_Components_UiTextInput.blurActiveInput(); })();"), "Ui_Components_UiTextInput");
    assert.equal(topFnIife.violations.length, 1);

    const deferredFn = findTopLevelIdentifierReads(parseSample("function f() { Ui_Components_UiTextInput.blurActiveInput(); }"), "Ui_Components_UiTextInput");
    assert.deepEqual(deferredFn.violations, []);
    assert.equal(deferredFn.deferredReferenceCount, 1);
});

import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { Plugin } from "vite";

export type ConstantMapTarget = Readonly<{
    namespaceName : string;
    objectName    : string;
    relativePath  : string;
}>;

export type ConstantMapEntry = Readonly<{
    target         : ConstantMapTarget;
    absolutePath   : string;
    normalizedPath : string;
    values         : ReadonlyMap<string, number>;
}>;

export type ConstantMapRegistry = Readonly<{
    normalizedSrcDir : string;
    byNamespace      : ReadonlyMap<string, ConstantMapEntry>;
    byPath           : ReadonlyMap<string, ConstantMapEntry>;
    barrelPaths      : ReadonlySet<string>;
    skippedPaths     : ReadonlySet<string>;
}>;

export type ConstantMapViolationKind =
    | "unknownMember"
    | "dynamicAccess"
    | "escapedReference"
    | "forbiddenImport";

export type ConstantMapViolation = Readonly<{
    kind     : ConstantMapViolationKind;
    filePath : string;
    line     : number;
    column   : number;
    message  : string;
    snippet  : string;
}>;

export type TransformResult = Readonly<{
    code             : string;
    changed          : boolean;
    replacementCount : number;
    violations       : readonly ConstantMapViolation[];
}>;

const TARGET_MAPS: readonly ConstantMapTarget[] = Object.freeze([
    Object.freeze({
        namespaceName : "Utils_ServerErrorCode",
        objectName    : "ServerErrorCode",
        relativePath  : "utils/ServerErrorCode.ts",
    }),
    Object.freeze({
        namespaceName : "Utils_ClientErrorCode",
        objectName    : "ClientErrorCode",
        relativePath  : "utils/ClientErrorCode.ts",
    }),
    Object.freeze({
        namespaceName : "Lang_TextType",
        objectName    : "TextType",
        relativePath  : "lang/TextType.ts",
    }),
]);

const BARREL_RELATIVE_PATHS: readonly string[] = Object.freeze([
    "internal.ts",
    "internalBoard.ts",
    "internalLegacy.ts",
]);

const FAST_PREFILTER_REGEX = /\b(?:Utils_ServerErrorCode|Utils_ClientErrorCode|Lang_TextType|ServerErrorCode|ClientErrorCode|TextType)\b|import\s*\*\s*as/;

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

function normalizePath(filePath: string): string {
    return path.resolve(stripQueryAndHash(filePath)).split(path.sep).join("/").toLowerCase();
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
    let current = expr;
    while (
        ts.isAsExpression(current)
        || ts.isSatisfiesExpression(current)
        || ts.isParenthesizedExpression(current)
    ) {
        current = current.expression;
    }
    return current;
}

function getPropertyKeyName(name: ts.PropertyName, sourceFile: ts.SourceFile): string | null {
    if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
        return name.text;
    }
    if (ts.isNoSubstitutionTemplateLiteral(name)) {
        return name.text;
    }
    throw new Error(`Unsupported property key in ${sourceFile.fileName}: ${name.getText(sourceFile)}`);
}

function parseNumericLiteralValue(expr: ts.Expression): number | null {
    const unwrapped = unwrapExpression(expr);
    if (ts.isNumericLiteral(unwrapped)) {
        const value = Number(unwrapped.text);
        return Number.isFinite(value) ? value : null;
    }
    if (ts.isPrefixUnaryExpression(unwrapped)) {
        const operand = unwrapExpression(unwrapped.operand);
        if (!ts.isNumericLiteral(operand)) {
            return null;
        }
        const rawValue = Number(operand.text);
        if (!Number.isFinite(rawValue)) {
            return null;
        }
        if (unwrapped.operator === ts.SyntaxKind.MinusToken) {
            return -rawValue;
        }
        if (unwrapped.operator === ts.SyntaxKind.PlusToken) {
            return rawValue;
        }
    }
    return null;
}

function hasExportModifier(statement: ts.VariableStatement): boolean {
    if (!statement.modifiers) {
        return false;
    }
    return statement.modifiers.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword);
}

function parseConstantMapFile(target: ConstantMapTarget, srcDir: string): ConstantMapEntry {
    const absolutePath = path.resolve(srcDir, target.relativePath);
    const normalizedPath = normalizePath(absolutePath);
    const sourceText = readFileSync(absolutePath, "utf8");
    const sourceFile = ts.createSourceFile(
        absolutePath,
        sourceText,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS,
    );

    let objectLiteral: ts.ObjectLiteralExpression | null = null;
    for (const statement of sourceFile.statements) {
        if (!ts.isVariableStatement(statement) || !hasExportModifier(statement)) {
            continue;
        }
        for (const declaration of statement.declarationList.declarations) {
            if (!ts.isIdentifier(declaration.name) || (declaration.name.text !== target.objectName)) {
                continue;
            }
            if (!declaration.initializer) {
                throw new Error(`Missing initializer for ${target.objectName} in ${absolutePath}`);
            }
            const unwrapped = unwrapExpression(declaration.initializer);
            if (!ts.isObjectLiteralExpression(unwrapped)) {
                throw new Error(`Expected object literal for ${target.objectName} in ${absolutePath}`);
            }
            objectLiteral = unwrapped;
            break;
        }
        if (objectLiteral) {
            break;
        }
    }

    if (!objectLiteral) {
        throw new Error(`Could not find exported const ${target.objectName} in ${absolutePath}`);
    }

    const values = new Map<string, number>();
    for (const property of objectLiteral.properties) {
        if (!ts.isPropertyAssignment(property)) {
            throw new Error(`Unexpected property kind in ${target.objectName} (${absolutePath}): ${property.getText(sourceFile)}`);
        }
        const key = getPropertyKeyName(property.name, sourceFile);
        if (key == null) {
            throw new Error(`Invalid property key in ${target.objectName} (${absolutePath})`);
        }
        if (values.has(key)) {
            throw new Error(`Duplicate key "${key}" in ${target.objectName} (${absolutePath})`);
        }
        const value = parseNumericLiteralValue(property.initializer);
        if ((value == null) || !Number.isFinite(value)) {
            throw new Error(`Non-numeric value for key "${key}" in ${target.objectName} (${absolutePath}): ${property.initializer.getText(sourceFile)}`);
        }
        values.set(key, value);
    }

    if (values.size === 0) {
        throw new Error(`Constant map ${target.objectName} in ${absolutePath} is empty`);
    }

    return Object.freeze({
        target         : target,
        absolutePath   : absolutePath,
        normalizedPath : normalizedPath,
        values         : values,
    });
}

function resolveRelativeCandidates(fromFilePath: string, specifier: string): readonly string[] {
    if (!specifier.startsWith(".")) {
        return [];
    }
    const cleanSpecifier = stripQueryAndHash(specifier);
    const resolved = path.resolve(path.dirname(fromFilePath), cleanSpecifier);
    const normalized = normalizePath(resolved);
    const ext = path.extname(normalized);
    if (ext === "") {
        return [normalized, `${normalized}.ts`];
    }
    if (ext === ".js") {
        return [normalized, `${normalized.slice(0, -3)}.ts`];
    }
    return [normalized];
}

function findTargetMapBySpecifier(
    fromFilePath: string,
    specifier: string,
    registry: ConstantMapRegistry,
): ConstantMapEntry | null {
    for (const candidate of resolveRelativeCandidates(fromFilePath, specifier)) {
        const entry = registry.byPath.get(candidate);
        if (entry != null) {
            return entry;
        }
    }
    return null;
}

function isBarrelSpecifier(
    fromFilePath: string,
    specifier: string,
    registry: ConstantMapRegistry,
): boolean {
    for (const candidate of resolveRelativeCandidates(fromFilePath, specifier)) {
        if (registry.barrelPaths.has(candidate)) {
            return true;
        }
    }
    return false;
}

function isTypeOnlyImportDeclaration(node: ts.ImportDeclaration): boolean {
    const clause = node.importClause;
    if (!clause) {
        return false;
    }
    if (clause.isTypeOnly) {
        return true;
    }
    return (clause.name == null)
        && (clause.namedBindings != null)
        && ts.isNamedImports(clause.namedBindings)
        && (clause.namedBindings.elements.length > 0)
        && clause.namedBindings.elements.every(el => el.isTypeOnly);
}

function isTypeOnlyExportDeclaration(node: ts.ExportDeclaration): boolean {
    if (node.isTypeOnly) {
        return true;
    }
    return (node.exportClause != null)
        && ts.isNamedExports(node.exportClause)
        && (node.exportClause.elements.length > 0)
        && node.exportClause.elements.every(el => el.isTypeOnly);
}

export function loadConstantMapsFromSources(srcDir: string): ConstantMapRegistry {
    const normalizedSrcDir = normalizePath(srcDir);
    const byNamespace = new Map<string, ConstantMapEntry>();
    const byPath = new Map<string, ConstantMapEntry>();
    const barrelPaths = new Set<string>();
    const skippedPaths = new Set<string>();

    for (const barrelRel of BARREL_RELATIVE_PATHS) {
        const normalizedBarrelPath = normalizePath(path.resolve(srcDir, barrelRel));
        barrelPaths.add(normalizedBarrelPath);
        skippedPaths.add(normalizedBarrelPath);
    }

    for (const target of TARGET_MAPS) {
        const entry = parseConstantMapFile(target, srcDir);
        byNamespace.set(target.namespaceName, entry);
        byPath.set(entry.normalizedPath, entry);
        skippedPaths.add(entry.normalizedPath);
    }

    return Object.freeze({
        normalizedSrcDir : normalizedSrcDir,
        byNamespace      : byNamespace,
        byPath           : byPath,
        barrelPaths      : barrelPaths,
        skippedPaths     : skippedPaths,
    });
}

function createViolation(
    kind: ConstantMapViolationKind,
    filePath: string,
    sourceFile: ts.SourceFile,
    node: ts.Node,
    message: string,
): ConstantMapViolation {
    const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const rawSnippet = node.getText(sourceFile).replace(/\s+/g, " ").trim();
    const snippet = rawSnippet.length > 120 ? `${rawSnippet.slice(0, 117)}...` : rawSnippet;
    return Object.freeze({
        kind     : kind,
        filePath : filePath,
        line     : pos.line + 1,
        column   : pos.character + 1,
        message  : message,
        snippet  : snippet,
    });
}

function isNonValueIdentifierPosition(node: ts.Identifier): boolean {
    const parent = node.parent;
    if (!parent) {
        return false;
    }
    if (ts.isPropertyAccessExpression(parent) && (parent.name === node)) {
        return true;
    }
    if (ts.isPropertyAssignment(parent) && (parent.name === node)) {
        return true;
    }
    if (ts.isLabeledStatement(parent) && (parent.label === node)) {
        return true;
    }
    if (ts.isBreakOrContinueStatement(parent) && (parent.label === node)) {
        return true;
    }
    return false;
}

export function transformConstantMapReferences(
    filePath: string,
    sourceText: string,
    registry: ConstantMapRegistry,
): TransformResult {
    if (registry.skippedPaths.has(normalizePath(filePath)) || !FAST_PREFILTER_REGEX.test(sourceText)) {
        return Object.freeze({
            code             : sourceText,
            changed          : false,
            replacementCount : 0,
            violations       : Object.freeze([]),
        });
    }

    const scriptKind = filePath.toLowerCase().endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
    const replacements: Array<{ start: number; end: number; text: string }> = [];
    const violations: ConstantMapViolation[] = [];

    function visit(node: ts.Node): void {
        if (ts.isTypeNode(node)) {
            return;
        }

        if (ts.isImportDeclaration(node)) {
            const specifierText = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : null;
            if (specifierText != null) {
                const directTarget = findTargetMapBySpecifier(filePath, specifierText, registry);
                if (directTarget != null) {
                    if (!isTypeOnlyImportDeclaration(node)) {
                        violations.push(createViolation(
                            "forbiddenImport",
                            filePath,
                            sourceFile,
                            node,
                            `Direct value import of constant map source "${directTarget.target.relativePath}" is forbidden.`,
                        ));
                    }
                    return;
                }
                if (
                    isBarrelSpecifier(filePath, specifierText, registry)
                    && !node.importClause?.isTypeOnly
                    && (node.importClause?.namedBindings != null)
                    && ts.isNamespaceImport(node.importClause.namedBindings)
                ) {
                    violations.push(createViolation(
                        "forbiddenImport",
                        filePath,
                        sourceFile,
                        node,
                        `Namespace import from barrel "${specifierText}" is forbidden because it bypasses constant-map inlining.`,
                    ));
                    return;
                }
            }
            if (
                !node.importClause?.isTypeOnly
                && (node.importClause?.namedBindings != null)
                && ts.isNamedImports(node.importClause.namedBindings)
            ) {
                for (const specifier of node.importClause.namedBindings.elements) {
                    if (!specifier.isTypeOnly && (specifier.propertyName != null) && registry.byNamespace.has(specifier.propertyName.text)) {
                        violations.push(createViolation(
                            "forbiddenImport",
                            filePath,
                            sourceFile,
                            specifier,
                            `Aliased import "${specifier.propertyName.text} as ${specifier.name.text}" is forbidden.`,
                        ));
                    }
                }
            }
            return;
        }

        if (ts.isExportDeclaration(node)) {
            const specifierText = ((node.moduleSpecifier != null) && ts.isStringLiteral(node.moduleSpecifier))
                ? node.moduleSpecifier.text
                : null;
            if (specifierText != null) {
                const directTarget = findTargetMapBySpecifier(filePath, specifierText, registry);
                if (directTarget != null) {
                    if (!isTypeOnlyExportDeclaration(node)) {
                        violations.push(createViolation(
                            "forbiddenImport",
                            filePath,
                            sourceFile,
                            node,
                            `Direct value re-export of constant map source "${directTarget.target.relativePath}" is forbidden.`,
                        ));
                    }
                    return;
                }
                if (
                    isBarrelSpecifier(filePath, specifierText, registry)
                    && !node.isTypeOnly
                    && (node.exportClause != null)
                    && ts.isNamedExports(node.exportClause)
                ) {
                    for (const specifier of node.exportClause.elements) {
                        if (!specifier.isTypeOnly && (specifier.propertyName != null) && registry.byNamespace.has(specifier.propertyName.text)) {
                            violations.push(createViolation(
                                "forbiddenImport",
                                filePath,
                                sourceFile,
                                specifier,
                                `Aliased re-export "${specifier.propertyName.text} as ${specifier.name.text}" from barrel "${specifierText}" is forbidden.`,
                            ));
                        }
                    }
                }
            }
            return;
        }

        if (
            ts.isCallExpression(node)
            && (node.expression.kind === ts.SyntaxKind.ImportKeyword)
            && (node.arguments.length > 0)
            && (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
        ) {
            const directTarget = findTargetMapBySpecifier(filePath, node.arguments[0].text, registry);
            if (directTarget != null) {
                violations.push(createViolation(
                    "forbiddenImport",
                    filePath,
                    sourceFile,
                    node,
                    `Dynamic import of constant map source "${directTarget.target.relativePath}" is forbidden.`,
                ));
                return;
            }
        }

        // Case 1: 3-segment access <Ns>.<Obj>.<Member>
        if (
            ts.isPropertyAccessExpression(node)
            && !node.questionDotToken
            && ts.isPropertyAccessExpression(node.expression)
            && !node.expression.questionDotToken
            && ts.isIdentifier(node.expression.expression)
        ) {
            const nsName = node.expression.expression.text;
            const entry = registry.byNamespace.get(nsName);
            if (entry && (node.expression.name.text === entry.target.objectName)) {
                const memberName = node.name.text;
                const value = entry.values.get(memberName);
                if (value == null) {
                    violations.push(createViolation(
                        "unknownMember",
                        filePath,
                        sourceFile,
                        node,
                        `Unknown constant member "${nsName}.${entry.target.objectName}.${memberName}".`,
                    ));
                    return;
                }
                const needsParens = (value < 0)
                    || (ts.isPropertyAccessExpression(node.parent) && (node.parent.expression === node));
                const replacement = needsParens ? `(${value})` : String(value);
                replacements.push({
                    start : node.getStart(sourceFile),
                    end   : node.getEnd(),
                    text  : replacement,
                });
                return;
            }
        }

        // Case 2: Dynamic element access <Ns>.<Obj>[expr] or <Ns>[expr]
        if (ts.isElementAccessExpression(node)) {
            const expr = node.expression;
            if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
                const entry = registry.byNamespace.get(expr.expression.text);
                if (entry && (expr.name.text === entry.target.objectName)) {
                    violations.push(createViolation(
                        "dynamicAccess",
                        filePath,
                        sourceFile,
                        node,
                        `Dynamic access on constant map "${entry.target.namespaceName}.${entry.target.objectName}" is forbidden.`,
                    ));
                    visit(node.argumentExpression);
                    return;
                }
            } else if (ts.isIdentifier(expr) && registry.byNamespace.has(expr.text)) {
                violations.push(createViolation(
                    "dynamicAccess",
                    filePath,
                    sourceFile,
                    node,
                    `Dynamic access on constant namespace "${expr.text}" is forbidden.`,
                ));
                visit(node.argumentExpression);
                return;
            }
        }

        // Case 3: 2-segment escaped reference <Ns>.<Obj> or <Ns>.<other>
        if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
            const nsName = node.expression.text;
            if (registry.byNamespace.has(nsName)) {
                violations.push(createViolation(
                    "escapedReference",
                    filePath,
                    sourceFile,
                    node,
                    `Escaped constant map reference "${nsName}.${node.name.text}" is forbidden.`,
                ));
                return;
            }
        }

        // Case 4: Bare namespace identifier <Ns>
        if (ts.isIdentifier(node) && registry.byNamespace.has(node.text)) {
            if (!isNonValueIdentifierPosition(node)) {
                violations.push(createViolation(
                    "escapedReference",
                    filePath,
                    sourceFile,
                    node,
                    `Bare constant namespace reference "${node.text}" is forbidden.`,
                ));
            }
            return;
        }

        ts.forEachChild(node, visit);
    }

    visit(sourceFile);

    if (replacements.length === 0) {
        return Object.freeze({
            code             : sourceText,
            changed          : false,
            replacementCount : 0,
            violations       : Object.freeze(violations),
        });
    }

    replacements.sort((a, b) => b.start - a.start);
    let nextCode = sourceText;
    for (const replacement of replacements) {
        nextCode = nextCode.slice(0, replacement.start) + replacement.text + nextCode.slice(replacement.end);
    }

    return Object.freeze({
        code             : nextCode,
        changed          : true,
        replacementCount : replacements.length,
        violations       : Object.freeze(violations),
    });
}

function formatViolations(violations: readonly ConstantMapViolation[]): string {
    return violations
        .map(v => `${v.filePath}:${v.line}:${v.column} [${v.kind}] ${v.message} (${v.snippet})`)
        .join("\n");
}

export function inlineConstantMapsPlugin(srcDir: string): Plugin {
    let registry: ConstantMapRegistry | null = null;

    function getRegistry(): ConstantMapRegistry {
        if (!registry) {
            registry = loadConstantMapsFromSources(srcDir);
        }
        return registry;
    }

    return {
        name       : "tw-inline-constant-maps",
        enforce    : "pre",
        apply      : "build",
        buildStart : function () {
            registry = loadConstantMapsFromSources(srcDir);
        },
        load : function (id: string) {
            if (!id || id.startsWith("\0") || id.includes("?")) {
                return null;
            }
            const entry = getRegistry().byPath.get(normalizePath(id));
            if (!entry) {
                return null;
            }
            return `export const ${entry.target.objectName} = Object.freeze({});\n`;
        },
        transform : function (code: string, id: string) {
            if (!id || id.startsWith("\0") || id.includes("?")) {
                return null;
            }
            const currentRegistry = getRegistry();
            const normalized = normalizePath(id);
            if (!normalized.startsWith(`${currentRegistry.normalizedSrcDir}/`)) {
                return null;
            }
            if ((!normalized.endsWith(".ts") && !normalized.endsWith(".tsx")) || normalized.endsWith(".d.ts")) {
                return null;
            }
            if (currentRegistry.skippedPaths.has(normalized)) {
                return null;
            }
            const result = transformConstantMapReferences(id, code, currentRegistry);
            if (result.violations.length > 0) {
                this.error(`Constant map inlining failed:\n${formatViolations(result.violations)}`);
            }
            if (!result.changed) {
                return null;
            }
            return {
                code : result.code,
                map  : null,
            };
        },
    };
}

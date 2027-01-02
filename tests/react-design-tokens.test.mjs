import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { compile } from "tailwindcss";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const reactDir = path.join(rootDir, "src", "react");
const tokensCssPath = path.join(reactDir, "styles", "tokens.css");
const distAssetsDir = path.join(rootDir, "dist", "assets");

const HEX_COLOR_REGEX = /#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})\b/g;
const FUNC_COLOR_REGEX = /\b(?:rgba?|hsla?)\s*\(/gi;
const BACKDROP_FORBIDDEN_REGEX = /\bbackdrop-(?:blur|filter)\b/gi;
const SMALL_TAILWIND_TEXT_REGEX = /\btext-\[(?:0*(?:[0-9]|10)(?:\.\d+)?px)\]/gi;
const SMALL_CSS_FONT_SIZE_REGEX = /font-size\s*:\s*0*(?:[0-9]|10)(?:\.\d+)?px\b/gi;
const HUD_MICRO_TEXT_ALLOWLIST = new Set([
    path.resolve(reactDir, "features", "warHud", "WarHudBriefCard.tsx"),
]);
const HUD_MICRO_TAILWIND_TEXT_REGEX = /\btext-\[(?:0*[0-8](?:\.\d+)?px)\]/gi;
const HUD_MICRO_CSS_FONT_SIZE_REGEX = /font-size\s*:\s*0*[0-8](?:\.\d+)?px\b/gi;
const LEGACY_FLUORESCENT_HEX_REGEX = /#(?:00FF00|FFFF00|FF0000)\b/gi;

const REQUIRED_TOKENS = [
    "--tw-surface-0",
    "--tw-surface-1",
    "--tw-surface-2",
    "--tw-surface-3",
    "--tw-surface-hud",
    "--tw-surface-scrim",
    "--tw-border-subtle",
    "--tw-border-default",
    "--tw-border-strong",
    "--tw-text-primary",
    "--tw-text-secondary",
    "--tw-text-muted",
    "--tw-accent-primary",
    "--tw-accent-primary-hover",
    "--tw-accent-primary-text",
    "--tw-focus-ring",
    "--tw-accent-gold",
    "--tw-danger",
    "--tw-danger-hover",
    "--tw-danger-text",
    "--tw-status-success",
    "--tw-status-success-border",
    "--tw-status-warning",
    "--tw-status-error",
    "--tw-status-info",
    "--tw-status-online",
    "--tw-status-away",
    "--tw-status-offline",
    "--tw-font-mono",
    "--tw-radius-control",
    "--tw-radius-panel",
    "--tw-duration-instant",
    "--tw-duration-fast",
    "--tw-duration-ceremony",
    "--tw-control-height-sm",
    "--tw-control-height-md",
    "--tw-control-height-lg",
    "--tw-slider-hit-height",
    "--tw-input-font-size",
];

function collectReactSourceFiles(dir) {
    if (!existsSync(dir)) {
        return [];
    }
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return collectReactSourceFiles(fullPath);
        }
        if (fullPath.endsWith(".d.ts")) {
            return [];
        }
        return /\.(?:ts|tsx|css)$/.test(entry.name) ? [fullPath] : [];
    });
}

function stripComments(source, isCss) {
    if (isCss) {
        return source.replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, " "));
    }
    return source
        .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, " "))
        .replace(/(^|[^:\\])\/\/.*$/gm, (_, prefix) => `${prefix}`);
}

function findLineNumber(text, index) {
    let line = 1;
    for (let i = 0; i < index; ++i) {
        if (text.charCodeAt(i) === 10) {
            ++line;
        }
    }
    return line;
}

function scanReactDesignTokenViolations(filePath, rawText) {
    const isCss = filePath.endsWith(".css");
    const isTokensFile = path.resolve(filePath) === path.resolve(tokensCssPath);
    const isHudMicroAllowed = HUD_MICRO_TEXT_ALLOWLIST.has(path.resolve(filePath));
    const text = stripComments(rawText, isCss);
    const violations = [];

    for (const [label, regex, skipForTokens] of [
        ["hardcoded hex color", HEX_COLOR_REGEX, true],
        ["hardcoded rgb/hsl color", FUNC_COLOR_REGEX, true],
        ["forbidden backdrop blur/filter", BACKDROP_FORBIDDEN_REGEX, false],
        [
            isHudMicroAllowed ? "font-size <= 8px (hud micro)" : "font-size <= 10px (tailwind)",
            isHudMicroAllowed ? HUD_MICRO_TAILWIND_TEXT_REGEX : SMALL_TAILWIND_TEXT_REGEX,
            false,
        ],
        [
            isHudMicroAllowed ? "font-size <= 8px (hud micro)" : "font-size <= 10px (css)",
            isHudMicroAllowed ? HUD_MICRO_CSS_FONT_SIZE_REGEX : SMALL_CSS_FONT_SIZE_REGEX,
            false,
        ],
        ["legacy pure RGB fluorescent hex", LEGACY_FLUORESCENT_HEX_REGEX, false],
    ]) {
        if (skipForTokens && isTokensFile) {
            continue;
        }
        regex.lastIndex = 0;
        let match;
        while ((match = regex.exec(text)) !== null) {
            const line = findLineNumber(text, match.index);
            violations.push(`${filePath}:${line}: ${label} (${match[0]})`);
        }
    }

    return violations;
}

function parseBlockTokenMap(cssText, selectorRegex, label) {
    const blockMatch = cssText.match(selectorRegex);
    assert.ok(blockMatch, `Expected ${label} block in tokens.css`);
    const tokens = new Map();
    const declRegex = /(--tw-[a-z0-9-]+)\s*:\s*([^;]+);/gi;
    for (const match of blockMatch[1].matchAll(declRegex)) {
        tokens.set(match[1], match[2].trim());
    }
    return tokens;
}

function parseRgbChannels(hex) {
    const clean = hex.slice(1);
    return [
        Number.parseInt(clean.slice(0, 2), 16),
        Number.parseInt(clean.slice(2, 4), 16),
        Number.parseInt(clean.slice(4, 6), 16),
    ];
}

function srgbToLinear(channel) {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex) {
    const clean = hex.slice(1);
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(hexA, hexB) {
    const lumA = relativeLuminance(hexA);
    const lumB = relativeLuminance(hexB);
    return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

test("scanReactDesignTokenViolations catches hex, rgb/rgba, backdrop-blur, <=10px text, and legacy fluorescent hex", () => {
    const tsFile = path.join(reactDir, "Sample.tsx");
    assert.equal(scanReactDesignTokenViolations(tsFile, `const c = "#123456";`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `const c = "rgba(0, 0, 0, 0.5)";`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<div className="backdrop-blur-md" />`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<div style={{ backdropFilter: "blur(8px)" }} />`).length, 0);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<div className="backdrop-filter" />`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<span className="text-[10px]" />`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<span className="text-[9px]" />`).length, 1);
    assert.equal(scanReactDesignTokenViolations(tsFile, `<span className="text-[11px]" />`).length, 0);
    assert.equal(scanReactDesignTokenViolations(tsFile, `const ok = "bg-surface-1 text-text-primary";`).length, 0);

    const briefCardFile = path.join(reactDir, "features", "warHud", "WarHudBriefCard.tsx");
    assert.equal(scanReactDesignTokenViolations(briefCardFile, `<span className="text-[9px] text-[10px]" />`).length, 0);
    assert.equal(scanReactDesignTokenViolations(briefCardFile, `<span className="text-[8px]" />`).length, 1);
    assert.equal(scanReactDesignTokenViolations(briefCardFile, `const c = "#123456";`).length, 1);

    const cssFile = path.join(reactDir, "styles", "sample.css");
    assert.equal(scanReactDesignTokenViolations(cssFile, `.a { backdrop-filter: blur(6px); }`).length, 1);
    assert.equal(scanReactDesignTokenViolations(cssFile, `.a { font-size: 10px; }`).length, 1);
    assert.equal(scanReactDesignTokenViolations(cssFile, `.a { color: #ff0000; }`).length, 2);
    assert.equal(scanReactDesignTokenViolations(tokensCssPath, `:root { --x: #00FF00; }`).length, 1);
});

test("src/react/**/*.{ts,tsx,css} obeys design token drift guards (no raw colors, no backdrop blur, no <=10px text)", () => {
    const files = collectReactSourceFiles(reactDir);
    assert.ok(files.length > 0, "Expected files under src/react/");

    const violations = [];
    for (const filePath of files) {
        const sourceText = readFileSync(filePath, "utf8");
        violations.push(...scanReactDesignTokenViolations(filePath, sourceText));
        if (filePath.endsWith(".tsx") || filePath.endsWith(".ts")) {
            assert.doesNotMatch(
                sourceText,
                /\bbackdropFilter\b/,
                `${filePath}: forbidden inline backdropFilter property`,
            );
        }
    }

    assert.deepEqual(
        violations,
        [],
        `Found React design token violations:\n${violations.join("\n")}`,
    );
});

test("tokens.css declares all required semantic tokens, high-contrast theme, and WCAG AA contrast ratios", () => {
    assert.equal(existsSync(tokensCssPath), true, "Expected src/react/styles/tokens.css");
    const cssText = readFileSync(tokensCssPath, "utf8");
    const rootTokens = parseBlockTokenMap(cssText, /:root\s*\{([^}]+)\}/, ":root");
    const highContrastTokens = new Map([
        ...rootTokens,
        ...parseBlockTokenMap(cssText, /\[data-theme="high-contrast"\]\s*\{([^}]+)\}/, '[data-theme="high-contrast"]'),
    ]);

    for (const tokenName of REQUIRED_TOKENS) {
        assert.ok(rootTokens.has(tokenName), `Missing required token in :root: ${tokenName}`);
    }

    assert.match(cssText, /\[data-theme="high-contrast"\]/, "Expected [data-theme=\"high-contrast\"] theme override");
    assert.match(cssText, /@media\s*\(\s*pointer\s*:\s*coarse\s*\)/, "Expected coarse pointer density override");
    assert.match(cssText, /--tw-input-font-size\s*:\s*1rem/, "Expected 16px (1rem) input font size for coarse pointer");
    assert.match(cssText, /--tw-slider-hit-height\s*:\s*1\.75rem/, "Expected 28px (1.75rem) slider hit height for coarse pointer");
    assert.match(cssText, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/, "Expected prefers-reduced-motion override");
    assert.match(cssText, /@theme\s+inline\s*\{/, "Expected Tailwind v4 @theme inline block");
    assert.match(
        cssText,
        /--color-status-success-border\s*:\s*var\(--tw-status-success-border\)\s*;/,
        "Expected @theme inline to map --color-status-success-border to var(--tw-status-success-border)",
    );

    const aaPairs = [
        ["text-primary / surface-0", "--tw-text-primary", "--tw-surface-0"],
        ["text-primary / surface-1", "--tw-text-primary", "--tw-surface-1"],
        ["text-primary / surface-2", "--tw-text-primary", "--tw-surface-2"],
        ["text-primary / surface-3", "--tw-text-primary", "--tw-surface-3"],
        ["text-secondary / surface-0", "--tw-text-secondary", "--tw-surface-0"],
        ["text-secondary / surface-1", "--tw-text-secondary", "--tw-surface-1"],
        ["text-secondary / surface-2", "--tw-text-secondary", "--tw-surface-2"],
        ["text-muted / surface-0", "--tw-text-muted", "--tw-surface-0"],
        ["text-muted / surface-1", "--tw-text-muted", "--tw-surface-1"],
        ["accent-primary-text / accent-primary", "--tw-accent-primary-text", "--tw-accent-primary"],
        ["accent-primary-text / accent-primary-hover", "--tw-accent-primary-text", "--tw-accent-primary-hover"],
        ["danger-text / danger", "--tw-danger-text", "--tw-danger"],
        ["danger-text / danger-hover", "--tw-danger-text", "--tw-danger-hover"],
        ["status-online / surface-1", "--tw-status-online", "--tw-surface-1"],
        ["status-away / surface-1", "--tw-status-away", "--tw-surface-1"],
        ["status-success / surface-1", "--tw-status-success", "--tw-surface-1"],
        ["status-warning / surface-1", "--tw-status-warning", "--tw-surface-1"],
        ["status-error / surface-1", "--tw-status-error", "--tw-surface-1"],
        ["accent-gold / surface-1", "--tw-accent-gold", "--tw-surface-1"],
    ];

    for (const [label, fgToken, bgToken] of aaPairs) {
        const fg = rootTokens.get(fgToken);
        const bg = rootTokens.get(bgToken);
        assert.match(fg ?? "", /^#[0-9A-Fa-f]{6}$/, `Expected hex value for ${fgToken}`);
        assert.match(bg ?? "", /^#[0-9A-Fa-f]{6}$/, `Expected hex value for ${bgToken}`);
        const ratio = contrastRatio(fg, bg);
        assert.ok(
            ratio >= 4.5,
            `Token pair ${label} contrast ${ratio.toFixed(2)}:1 < 4.5:1 (${fg} on ${bg})`,
        );
    }

    for (const [label, fgToken, bgToken] of aaPairs) {
        const fg = highContrastTokens.get(fgToken);
        const bg = highContrastTokens.get(bgToken);
        assert.match(fg ?? "", /^#[0-9A-Fa-f]{6}$/, `Expected hex value for high-contrast ${fgToken}`);
        assert.match(bg ?? "", /^#[0-9A-Fa-f]{6}$/, `Expected hex value for high-contrast ${bgToken}`);
        const ratio = contrastRatio(fg, bg);
        assert.ok(
            ratio >= 4.5,
            `High-contrast token pair ${label} contrast ${ratio.toFixed(2)}:1 < 4.5:1 (${fg} on ${bg})`,
        );
    }

    const hcSurface0 = highContrastTokens.get("--tw-surface-0");
    const hcSurface1 = highContrastTokens.get("--tw-surface-1");
    const [r0, g0, b0] = parseRgbChannels(hcSurface0);
    const [r1, g1, b1] = parseRgbChannels(hcSurface1);
    const maxChannelDelta = Math.max(Math.abs(r1 - r0), Math.abs(g1 - g0), Math.abs(b1 - b0));
    const lumDelta = relativeLuminance(hcSurface1) - relativeLuminance(hcSurface0);
    assert.ok(
        maxChannelDelta >= 24 && lumDelta > 0.005,
        `Expected clear high-contrast step between surface-0 (${hcSurface0}) and surface-1 (${hcSurface1}); got maxChannelDelta=${maxChannelDelta}, lumDelta=${lumDelta.toFixed(5)}`,
    );
});

test("Tailwind v4 emits hover:border-l-* accent overrides after shorthand hover:border-* rules", async () => {
    const cssText = readFileSync(tokensCssPath, "utf8");
    const compiled = await compile(cssText, {
        base: rootDir,
        loadStylesheet: async (id, base) => {
            const resolvedPath = id === "tailwindcss"
                ? path.join(rootDir, "node_modules", "tailwindcss", "index.css")
                : path.resolve(base, id);
            return {
                path: resolvedPath,
                base: path.dirname(resolvedPath),
                content: readFileSync(resolvedPath, "utf8"),
            };
        },
    });
    const output = compiled.build([
        "border",
        "border-l-[3px]",
        "border-border-default",
        "border-l-accent-primary",
        "hover:border-border-strong",
        "hover:border-l-accent-primary-hover",
        "border-l-accent-gold",
        "hover:border-accent-gold-border",
        "hover:border-l-accent-gold",
        "border-l-status-success",
        "hover:border-status-success-border",
        "hover:border-l-status-success",
    ]);

    const pairs = [
        [".hover\\:border-border-strong:hover", ".hover\\:border-l-accent-primary-hover:hover"],
        [".hover\\:border-accent-gold-border:hover", ".hover\\:border-l-accent-gold:hover"],
        [".hover\\:border-status-success-border:hover", ".hover\\:border-l-status-success:hover"],
    ];
    for (const [shorthandSelector, leftSelector] of pairs) {
        const shorthandIndex = output.indexOf(shorthandSelector);
        const leftIndex = output.indexOf(leftSelector);
        assert.notEqual(shorthandIndex, -1, `Expected compiled CSS to contain ${shorthandSelector}`);
        assert.notEqual(leftIndex, -1, `Expected compiled CSS to contain ${leftSelector}`);
        assert.ok(
            leftIndex > shorthandIndex,
            `Expected ${leftSelector} (index ${leftIndex}) after ${shorthandSelector} (index ${shorthandIndex}) so border-left-color is preserved on hover`,
        );
    }
});

test("Production dist bundles completely strip the dev-only UI gallery", (t) => {
    if (!existsSync(distAssetsDir)) {
        t.skip("dist/assets not built yet");
        return;
    }

    const entries = readdirSync(distAssetsDir).filter(name => /\.(?:js|css)$/.test(name));
    assert.ok(entries.length > 0, "Expected built JS/CSS assets in dist/assets");

    for (const entry of entries) {
        const content = readFileSync(path.join(distAssetsDir, entry), "utf8");
        assert.equal(
            content.includes("TW_DEV_GALLERY_MARKER"),
            false,
            `Production asset ${entry} must not contain TW_DEV_GALLERY_MARKER`,
        );
        assert.equal(
            content.includes("mountDevGallery"),
            false,
            `Production asset ${entry} must not contain mountDevGallery`,
        );
    }
});

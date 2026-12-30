import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const internalPath = new URL("../src/internal.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function extractCssBlock(html, selectorPattern) {
    const match = html.match(selectorPattern);
    assert.ok(match, `Expected CSS block matching ${selectorPattern}`);
    return match[1];
}

function extractCssVarNumber(rootBlock, varName) {
    const match = rootBlock.match(new RegExp(`${varName}\\s*:\\s*(\\d+)\\s*;`));
    assert.ok(match, `Expected CSS custom property ${varName} in :root`);
    return Number(match[1]);
}

async function loadBridge() {
    const load = await loadInternalModules();
    const internal = await load(internalPath);
    const bridge = internal.UiBridges_CanvasSurfaceBridge;
    assert.ok(bridge, "Expected UiBridges_CanvasSurfaceBridge export on internal.ts");
    bridge.resetForTest();
    return bridge;
}

test("index.html defines fixed 5-layer DOM skeleton with strictly increasing z-index tokens and pointer-events contracts", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

    const rootBlock = extractCssBlock(html, /:root\s*\{([^}]*)\}/);
    const zCanvas = extractCssVarNumber(rootBlock, "--tw-z-canvas");
    const zLegacyInput = extractCssVarNumber(rootBlock, "--tw-z-legacy-input");
    const zLegacyTouch = extractCssVarNumber(rootBlock, "--tw-z-legacy-touch");
    const zUiRoot = extractCssVarNumber(rootBlock, "--tw-z-ui-root");
    const zCanvasOverlay = extractCssVarNumber(rootBlock, "--tw-z-canvas-overlay");
    const zLegacyInputOverlay = extractCssVarNumber(rootBlock, "--tw-z-legacy-input-overlay");
    const zLegacyTouchOverlay = extractCssVarNumber(rootBlock, "--tw-z-legacy-touch-overlay");
    const zModalRoot = extractCssVarNumber(rootBlock, "--tw-z-modal-root");
    const zLoading = extractCssVarNumber(rootBlock, "--tw-z-loading");

    assert.equal(zCanvas, 0);
    assert.equal(zLegacyInput, 10);
    assert.equal(zLegacyTouch, 15);
    assert.equal(zUiRoot, 20);
    assert.equal(zCanvasOverlay, 25);
    assert.equal(zLegacyInputOverlay, 26);
    assert.equal(zLegacyTouchOverlay, 27);
    assert.equal(zModalRoot, 30);
    assert.equal(zLoading, 10000);
    assert.ok(
        zCanvas < zLegacyInput
        && zLegacyInput < zLegacyTouch
        && zLegacyTouch < zUiRoot
        && zUiRoot < zCanvasOverlay
        && zCanvasOverlay < zLegacyInputOverlay
        && zLegacyInputOverlay < zLegacyTouchOverlay
        && zLegacyTouchOverlay < zModalRoot
        && zModalRoot < zLoading,
        "Expected z-index tokens to be strictly monotonically increasing",
    );

    const egretRule = extractCssBlock(html, /\.egret-player\s*\{([^}]*)\}/);
    assert.match(egretRule, /position\s*:\s*fixed\s*;/);
    assert.match(egretRule, /inset\s*:\s*0\s*;/);
    assert.match(egretRule, /z-index\s*:\s*var\(--tw-z-canvas\)\s*;/);
    assert.match(egretRule, /touch-action\s*:\s*none\s*;/);

    const textInputRule = extractCssBlock(html, /#TextInputContainer\s*\{([^}]*)\}/);
    assert.match(textInputRule, /position\s*:\s*fixed\s*;/);
    assert.match(textInputRule, /z-index\s*:\s*var\(--tw-z-legacy-input\)\s*;/);
    assert.match(textInputRule, /pointer-events\s*:\s*none\s*;/);

    const touchLayerRule = extractCssBlock(html, /#TransparentTouchLayer\s*\{([^}]*)\}/);
    assert.match(touchLayerRule, /position\s*:\s*fixed\s*;/);
    assert.match(touchLayerRule, /z-index\s*:\s*var\(--tw-z-legacy-touch\)\s*;/);
    assert.match(touchLayerRule, /pointer-events\s*:\s*none\s*;/);

    const sharedRootsRule = extractCssBlock(html, /#tw-ui-root,\s*#tw-modal-root\s*\{([^}]*)\}/);
    assert.match(sharedRootsRule, /position\s*:\s*fixed\s*;/);
    assert.match(sharedRootsRule, /inset\s*:\s*0\s*;/);
    assert.match(sharedRootsRule, /pointer-events\s*:\s*none\s*;/);
    assert.match(sharedRootsRule, /overflow\s*:\s*hidden\s*;/);

    const uiRootRule = extractCssBlock(html, /\}\s*#tw-ui-root\s*\{([^}]*)\}/);
    assert.match(uiRootRule, /z-index\s*:\s*var\(--tw-z-ui-root\)\s*;/);

    const modalRootRule = extractCssBlock(html, /\}\s*#tw-modal-root\s*\{([^}]*)\}/);
    assert.match(modalRootRule, /z-index\s*:\s*var\(--tw-z-modal-root\)\s*;/);

    const egretCanvasRule = extractCssBlock(html, /\.egret-player canvas\s*\{([^}]*)\}/);
    assert.match(egretCanvasRule, /display\s*:\s*block\s*;/);
    assert.match(egretCanvasRule, /max-width\s*:\s*none\s*;/);
    assert.match(egretCanvasRule, /max-height\s*:\s*none\s*;/);
    assert.match(egretCanvasRule, /box-sizing\s*:\s*content-box\s*;/);

    const loadingLinkRule = extractCssBlock(html, /#outLoadingLayer a\.clickme\s*\{([^}]*)\}/);
    assert.match(loadingLinkRule, /color\s*:\s*burlywood\s*;/);
    assert.match(loadingLinkRule, /text-decoration\s*:\s*underline\s*;/);

    const loadingButtonRule = extractCssBlock(html, /#outLoadingLayer button\s*\{([^}]*)\}/);
    assert.match(loadingButtonRule, /background\s*:\s*#4b6fa8\s*;/);
    assert.match(loadingButtonRule, /border\s*:\s*1px solid #8fb3f0\s*;/);

    const inputAppearanceRule = extractCssBlock(html, /\.tw-mobile-input-field,\s*\.tw-mobile-input-confirm-btn\s*\{([^}]*)\}/);
    assert.match(inputAppearanceRule, /appearance\s*:\s*none\s*;/);
    assert.match(inputAppearanceRule, /-webkit-appearance\s*:\s*none\s*;/);

    const loadingRule = extractCssBlock(html, /#outLoadingLayer\s*\{([^}]*)\}/);
    assert.match(loadingRule, /position\s*:\s*fixed\s*;/);
    assert.match(loadingRule, /inset\s*:\s*0\s*;/);
    assert.match(loadingRule, /z-index\s*:\s*var\(--tw-z-loading\)\s*;/);

    const bodyStart = html.indexOf("<body>");
    assert.ok(bodyStart >= 0, "Expected <body> in index.html");
    const bodyHtml = html.slice(bodyStart);

    const markers = [
        'class="egret-player"',
        'id="TextInputContainer"',
        'id="TransparentTouchLayer"',
        'id="tw-ui-root"',
        'id="tw-modal-root"',
        'id="outLoadingLayer"',
    ];
    const positions = markers.map((marker) => {
        const index = bodyHtml.indexOf(marker);
        assert.ok(index >= 0, `Expected ${marker} inside <body>`);
        return index;
    });
    for (let i = 1; i < positions.length; ++i) {
        assert.ok(
            positions[i - 1] < positions[i],
            `Expected ${markers[i - 1]} to appear before ${markers[i]} in <body>`,
        );
    }
});

test("CanvasSurfaceBridge initializes with a frozen stable snapshot", async () => {
    const bridge = await loadBridge();

    const s0 = bridge.getSnapshot();
    const s0Again = bridge.getSnapshot();
    assert.equal(Object.is(s0, s0Again), true);
    assert.equal(Object.isFrozen(s0), true);
    assert.equal(Object.isFrozen(s0.activeLegacyForegroundPanelIds), true);
    assert.deepEqual(Array.from(s0.activeLegacyForegroundPanelIds), []);
    assert.equal(Object.isFrozen(s0.activeLegacyModalPanelIds), true);
    assert.deepEqual(Array.from(s0.activeLegacyModalPanelIds), []);
    assert.equal(s0.isCanvasActive, false);
    assert.equal(s0.isBoardActive, false);
    assert.equal(s0.isMapPreviewActive, false);
    assert.equal(s0.hasPendingLegacyOverlay, false);
    assert.equal(s0.shouldYieldOpaquePage, false);
    assert.equal(s0.shouldYieldOverlayInput, false);
    assert.equal(s0.shouldElevateCanvas, false);
    assert.equal(s0.legacyTopErrorOrderSeq, 0);
    assert.equal(s0.legacyBlockOrderSeq, 0);
    assert.equal(s0.legacyModalMaxOrderSeq, 0);
    assert.equal(s0.mapPreviewOrderSeq, 0);
    assert.equal(s0.yieldReactOverlaysBelowSeq, 0);
    assert.equal(s0.webglContextState, "ok");
    assert.equal(s0.contextLostCount, 0);
    assert.equal(s0.contextRestoredCount, 0);
    assert.equal(s0.revision, 0);

    bridge.resetForTest();
});

test("shouldYieldOpaquePage ignores isBoardActive alone and tracks map preview and legacy foreground panels", async () => {
    const bridge = await loadBridge();

    const sBoard = bridge.setBoardActive(true);
    assert.equal(sBoard.isBoardActive, true);
    assert.equal(sBoard.shouldYieldOpaquePage, false);

    const sCanvasAndBoard = bridge.setCanvasActive(true);
    assert.equal(sCanvasAndBoard.isCanvasActive, true);
    assert.equal(sCanvasAndBoard.isBoardActive, true);
    assert.equal(sCanvasAndBoard.shouldYieldOpaquePage, false);

    // Map preview triggers yield and clears when disabled.
    const sPreviewOn = bridge.setMapPreviewActive(true);
    assert.equal(sPreviewOn.isMapPreviewActive, true);
    assert.equal(sPreviewOn.shouldYieldOpaquePage, true);
    assert.equal(sPreviewOn.shouldYieldOverlayInput, true);

    const sPreviewOff = bridge.setMapPreviewActive(false);
    assert.equal(sPreviewOff.isMapPreviewActive, false);
    assert.equal(sPreviewOff.shouldYieldOpaquePage, false);
    assert.equal(sPreviewOff.shouldYieldOverlayInput, false);

    // Legacy foreground panels are filtered, deduplicated, sorted, frozen, and isolated from caller mutation.
    const callerInput = ["PanelZ", "", "PanelA", "PanelB", "PanelA"];
    const sPanels = bridge.setActiveLegacyForegroundPanelIds(callerInput);
    callerInput.push("PanelMutated");
    assert.equal(Object.isFrozen(sPanels), true);
    assert.equal(Object.isFrozen(sPanels.activeLegacyForegroundPanelIds), true);
    assert.deepEqual(Array.from(sPanels.activeLegacyForegroundPanelIds), ["PanelA", "PanelB", "PanelZ"]);
    assert.equal(sPanels.shouldYieldOpaquePage, true);
    assert.deepEqual(Array.from(sPanels.activeLegacyModalPanelIds), []);
    assert.equal(sPanels.shouldYieldOverlayInput, false);

    // Combined: disabling only one source keeps shouldYieldOpaquePage === true while modal stays orthogonal.
    const sBoth = bridge.setMapPreviewActive(true);
    assert.equal(sBoth.shouldYieldOpaquePage, true);
    assert.equal(sBoth.shouldYieldOverlayInput, true);
    assert.equal(Object.is(sBoth.activeLegacyForegroundPanelIds, sPanels.activeLegacyForegroundPanelIds), true);

    const sOnlyPreview = bridge.setActiveLegacyForegroundPanelIds([]);
    assert.deepEqual(Array.from(sOnlyPreview.activeLegacyForegroundPanelIds), []);
    assert.equal(sOnlyPreview.shouldYieldOpaquePage, true);
    assert.equal(sOnlyPreview.shouldYieldOverlayInput, true);

    const sNeither = bridge.setMapPreviewActive(false);
    assert.equal(sNeither.shouldYieldOpaquePage, false);
    assert.equal(sNeither.shouldYieldOverlayInput, false);
    assert.equal(sNeither.isBoardActive, true);
    assert.equal(sNeither.isCanvasActive, true);

    // Modal-only update drives shouldYieldOverlayInput without affecting shouldYieldOpaquePage.
    const sModalOnly = bridge.setActiveLegacyModalPanelIds(["ModalB", "", "ModalA", "ModalB"]);
    assert.equal(Object.isFrozen(sModalOnly.activeLegacyModalPanelIds), true);
    assert.deepEqual(Array.from(sModalOnly.activeLegacyModalPanelIds), ["ModalA", "ModalB"]);
    assert.equal(sModalOnly.shouldYieldOverlayInput, true);
    assert.deepEqual(Array.from(sModalOnly.activeLegacyForegroundPanelIds), []);
    assert.equal(sModalOnly.shouldYieldOpaquePage, false);

    // Atomic dual update bumps revision once and preserves unchanged array references.
    const revBeforeAtomic = sModalOnly.revision;
    const sAtomic = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["MpwTopPanel"],
        modalPanelIds      : ["ModalA", "ModalB"],
    });
    assert.equal(sAtomic.revision, revBeforeAtomic + 1);
    assert.deepEqual(Array.from(sAtomic.activeLegacyForegroundPanelIds), ["MpwTopPanel"]);
    assert.equal(Object.is(sAtomic.activeLegacyModalPanelIds, sModalOnly.activeLegacyModalPanelIds), true);
    assert.equal(sAtomic.shouldYieldOpaquePage, true);
    assert.equal(sAtomic.shouldYieldOverlayInput, true);

    const sAtomicNoop = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["MpwTopPanel", ""],
        modalPanelIds      : ["ModalB", "ModalA"],
    });
    assert.equal(Object.is(sAtomicNoop, sAtomic), true);

    bridge.resetForTest();
});

test("CanvasSurfaceBridge suppresses no-op updates, preserves array references, supports subscribe/unsubscribe and resetForTest", async () => {
    const bridge = await loadBridge();
    const received = [];
    const unsubscribe = bridge.subscribe((snapshot) => {
        received.push(snapshot);
    });

    // No-op initial setters.
    const initial = bridge.getSnapshot();
    assert.equal(Object.is(bridge.setCanvasActive(false), initial), true);
    assert.equal(Object.is(bridge.setBoardActive(false), initial), true);
    assert.equal(Object.is(bridge.setMapPreviewActive(false), initial), true);
    assert.equal(Object.is(bridge.setActiveLegacyForegroundPanelIds(["", ""]), initial), true);
    assert.equal(received.length, 0);
    assert.equal(bridge.getSnapshot().revision, 0);

    // First panel update notifies synchronously.
    const s1 = bridge.setActiveLegacyForegroundPanelIds(["PanelB", "PanelA"]);
    assert.equal(received.length, 1);
    assert.equal(Object.is(received[0], s1), true);
    assert.equal(s1.revision, 1);

    // Semantically equivalent list reuses snapshot & array reference with zero notifications.
    const s1Same = bridge.setActiveLegacyForegroundPanelIds(["", "PanelA", "PanelB", "PanelA"]);
    assert.equal(Object.is(s1Same, s1), true);
    assert.equal(Object.is(s1Same.activeLegacyForegroundPanelIds, s1.activeLegacyForegroundPanelIds), true);
    assert.equal(s1Same.revision, 1);
    assert.equal(received.length, 1);

    // Unrelated flag toggle preserves activeLegacyForegroundPanelIds reference.
    const s2 = bridge.setCanvasActive(true);
    assert.equal(s2.revision, 2);
    assert.equal(received.length, 2);
    assert.equal(Object.is(s2.activeLegacyForegroundPanelIds, s1.activeLegacyForegroundPanelIds), true);

    // Repeated boolean setter is a no-op.
    assert.equal(Object.is(bridge.setCanvasActive(true), s2), true);
    assert.equal(received.length, 2);

    // Unsubscribe is idempotent and stops notifications.
    unsubscribe();
    unsubscribe();
    const s3 = bridge.setBoardActive(true);
    assert.equal(s3.revision, 3);
    assert.equal(received.length, 2);

    // resetForTest restores initial snapshot and clears subscribers.
    let notifiedAfterReset = false;
    bridge.subscribe(() => {
        notifiedAfterReset = true;
    });
    bridge.resetForTest();
    const resetSnap = bridge.getSnapshot();
    assert.equal(resetSnap.revision, 0);
    assert.equal(resetSnap.isCanvasActive, false);
    assert.equal(resetSnap.isBoardActive, false);
    assert.equal(resetSnap.isMapPreviewActive, false);
    assert.equal(resetSnap.shouldYieldOpaquePage, false);
    assert.equal(resetSnap.shouldYieldOverlayInput, false);
    assert.equal(resetSnap.webglContextState, "ok");
    assert.equal(resetSnap.contextLostCount, 0);
    assert.equal(resetSnap.contextRestoredCount, 0);
    assert.deepEqual(Array.from(resetSnap.activeLegacyForegroundPanelIds), []);
    assert.deepEqual(Array.from(resetSnap.activeLegacyModalPanelIds), []);
    bridge.setCanvasActive(true);
    assert.equal(notifiedAfterReset, false);

    bridge.resetForTest();
});

test("CanvasSurfaceBridge tracks WebGL context lifecycle transitions idempotently and preserves unchanged references", async () => {
    const bridge = await loadBridge();
    const received = [];
    const unsubscribe = bridge.subscribe((snapshot) => {
        received.push(snapshot);
    });

    const sBase = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["PanelA"],
        modalPanelIds      : ["ModalB"],
    });
    const revBase = sBase.revision;
    received.length = 0;

    // Restored while already ok is a no-op.
    assert.equal(Object.is(bridge.reportWebGlContextRestored(), sBase), true);
    assert.equal(bridge.getSnapshot().revision, revBase);
    assert.equal(received.length, 0);

    // Cycle 1: ok -> lost (duplicate lost is a no-op).
    const sLost1 = bridge.reportWebGlContextLost();
    assert.equal(sLost1.webglContextState, "lost");
    assert.equal(sLost1.contextLostCount, 1);
    assert.equal(sLost1.contextRestoredCount, 0);
    assert.equal(sLost1.revision, revBase + 1);
    assert.equal(Object.is(sLost1.activeLegacyForegroundPanelIds, sBase.activeLegacyForegroundPanelIds), true);
    assert.equal(Object.is(sLost1.activeLegacyModalPanelIds, sBase.activeLegacyModalPanelIds), true);
    assert.equal(Object.is(bridge.reportWebGlContextLost(), sLost1), true);
    assert.equal(bridge.getSnapshot().revision, sLost1.revision);
    assert.equal(received.length, 1);

    // Existing setters preserve WebGL context state and counts.
    const sCanvasDuringLost = bridge.setCanvasActive(true);
    assert.equal(sCanvasDuringLost.isCanvasActive, true);
    assert.equal(sCanvasDuringLost.webglContextState, "lost");
    assert.equal(sCanvasDuringLost.contextLostCount, 1);
    assert.equal(sCanvasDuringLost.contextRestoredCount, 0);

    const sBoardDuringLost = bridge.setBoardActive(true);
    assert.equal(sBoardDuringLost.isBoardActive, true);
    assert.equal(sBoardDuringLost.webglContextState, "lost");

    const sPreviewDuringLost = bridge.setMapPreviewActive(true);
    assert.equal(sPreviewDuringLost.isMapPreviewActive, true);
    assert.equal(sPreviewDuringLost.webglContextState, "lost");

    const sFgDuringLost = bridge.setActiveLegacyForegroundPanelIds(["PanelC"]);
    assert.equal(sFgDuringLost.webglContextState, "lost");
    const sModalDuringLost = bridge.setActiveLegacyModalPanelIds(["ModalD"]);
    assert.equal(sModalDuringLost.webglContextState, "lost");
    const sBothDuringLost = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["PanelE"],
        modalPanelIds      : ["ModalF"],
    });
    assert.equal(sBothDuringLost.webglContextState, "lost");
    assert.equal(sBothDuringLost.contextLostCount, 1);
    assert.equal(sBothDuringLost.contextRestoredCount, 0);

    // lost -> ok (duplicate restored is a no-op).
    const sRestored1 = bridge.reportWebGlContextRestored();
    assert.equal(sRestored1.webglContextState, "ok");
    assert.equal(sRestored1.contextLostCount, 1);
    assert.equal(sRestored1.contextRestoredCount, 1);
    assert.equal(Object.is(sRestored1.activeLegacyForegroundPanelIds, sBothDuringLost.activeLegacyForegroundPanelIds), true);
    assert.equal(Object.is(sRestored1.activeLegacyModalPanelIds, sBothDuringLost.activeLegacyModalPanelIds), true);
    const countBeforeRestoredNoop = received.length;
    assert.equal(Object.is(bridge.reportWebGlContextRestored(), sRestored1), true);
    assert.equal(bridge.getSnapshot().revision, sRestored1.revision);
    assert.equal(received.length, countBeforeRestoredNoop);

    // Cycle 2: ok -> lost -> unrecoverable (lost/unrecoverable duplicates are no-ops) -> late restored -> ok.
    const sLost2 = bridge.reportWebGlContextLost();
    assert.equal(sLost2.webglContextState, "lost");
    assert.equal(sLost2.contextLostCount, 2);
    assert.equal(sLost2.contextRestoredCount, 1);

    const sUnrec = bridge.reportWebGlContextUnrecoverable();
    assert.equal(sUnrec.webglContextState, "unrecoverable");
    assert.equal(sUnrec.contextLostCount, 2);
    assert.equal(sUnrec.contextRestoredCount, 1);
    const countBeforeUnrecNoop = received.length;
    assert.equal(Object.is(bridge.reportWebGlContextUnrecoverable(), sUnrec), true);
    assert.equal(Object.is(bridge.reportWebGlContextLost(), sUnrec), true);
    assert.equal(bridge.getSnapshot().revision, sUnrec.revision);
    assert.equal(received.length, countBeforeUnrecNoop);

    const sRestored2 = bridge.reportWebGlContextRestored();
    assert.equal(sRestored2.webglContextState, "ok");
    assert.equal(sRestored2.contextLostCount, 2);
    assert.equal(sRestored2.contextRestoredCount, 2);

    // Direct ok -> unrecoverable -> ok transition leaves contextLostCount unchanged and increments contextRestoredCount.
    const sDirectUnrec = bridge.reportWebGlContextUnrecoverable();
    assert.equal(sDirectUnrec.webglContextState, "unrecoverable");
    assert.equal(sDirectUnrec.contextLostCount, 2);
    assert.equal(sDirectUnrec.contextRestoredCount, 2);
    const sDirectRecovered = bridge.reportWebGlContextRestored();
    assert.equal(sDirectRecovered.webglContextState, "ok");
    assert.equal(sDirectRecovered.contextLostCount, 2);
    assert.equal(sDirectRecovered.contextRestoredCount, 3);

    unsubscribe();
    bridge.resetForTest();
    const sReset = bridge.getSnapshot();
    assert.equal(sReset.webglContextState, "ok");
    assert.equal(sReset.contextLostCount, 0);
    assert.equal(sReset.contextRestoredCount, 0);
    assert.equal(sReset.revision, 0);
});

test("CanvasSurfaceBridge manages unified modal orderSeq, setActiveLegacyPanelState, normalization, and legacy setter compatibility", async () => {
    const bridge = await loadBridge();
    const received = [];
    const unsubscribe = bridge.subscribe((snapshot) => {
        received.push(snapshot);
    });

    // allocateModalOrderSeq() is strictly increasing and resets to 1 after resetForTest().
    assert.equal(bridge.allocateModalOrderSeq(), 1);
    assert.equal(bridge.allocateModalOrderSeq(), 2);
    assert.equal(bridge.allocateModalOrderSeq(), 3);
    bridge.resetForTest();
    assert.equal(bridge.allocateModalOrderSeq(), 1);

    const unsub2 = bridge.subscribe((snapshot) => {
        received.push(snapshot);
    });
    received.length = 0;

    // setMapPreviewActive allocates mapPreviewOrderSeq and updates yieldReactOverlaysBelowSeq; disabling clears to 0.
    const sPreviewOn = bridge.setMapPreviewActive(true);
    assert.equal(sPreviewOn.mapPreviewOrderSeq, 2);
    assert.equal(sPreviewOn.yieldReactOverlaysBelowSeq, 2);

    const sLost = bridge.reportWebGlContextLost();
    assert.equal(sLost.webglContextState, "lost");

    // setActiveLegacyPanelState writes all fields atomically, preserves mapPreviewOrderSeq & WebGL state, and computes max.
    const sState = bridge.setActiveLegacyPanelState({
        foregroundPanelIds : ["HudTop", "ModalA", ""],
        modalPanelIds      : ["ModalA", "CommonErrorPanel"],
        topErrorOrderSeq   : 10,
        blockOrderSeq      : 6,
        modalMaxOrderSeq   : 4,
    });
    assert.deepEqual(Array.from(sState.activeLegacyForegroundPanelIds), ["HudTop", "ModalA"]);
    assert.deepEqual(Array.from(sState.activeLegacyModalPanelIds), ["CommonErrorPanel", "ModalA"]);
    assert.equal(sState.legacyTopErrorOrderSeq, 10);
    assert.equal(sState.legacyBlockOrderSeq, 6);
    assert.equal(sState.legacyModalMaxOrderSeq, 4);
    assert.equal(sState.mapPreviewOrderSeq, 2);
    assert.equal(sState.yieldReactOverlaysBelowSeq, 10);
    assert.equal(sState.webglContextState, "lost");
    assert.equal(sState.contextLostCount, 1);

    // Semantically equivalent setActiveLegacyPanelState is a strict no-op.
    const revBeforeNoop = sState.revision;
    const countBeforeNoop = received.length;
    const sStateNoop = bridge.setActiveLegacyPanelState({
        foregroundPanelIds : ["ModalA", "HudTop", ""],
        modalPanelIds      : ["CommonErrorPanel", "ModalA", "CommonErrorPanel"],
        topErrorOrderSeq   : 10.9,
        blockOrderSeq      : 6.1,
        modalMaxOrderSeq   : 4.9,
    });
    assert.equal(Object.is(sStateNoop, sState), true);
    assert.equal(sStateNoop.revision, revBeforeNoop);
    assert.equal(received.length, countBeforeNoop);

    // Normalization clamps invalid values to 0 and floors positive finite values.
    const sNorm = bridge.setActiveLegacyPanelState({
        foregroundPanelIds : ["HudTop"],
        modalPanelIds      : ["ModalA"],
        topErrorOrderSeq   : -5,
        blockOrderSeq      : Number.NaN,
        modalMaxOrderSeq   : Number.POSITIVE_INFINITY,
    });
    assert.equal(sNorm.legacyTopErrorOrderSeq, 0);
    assert.equal(sNorm.legacyBlockOrderSeq, 0);
    assert.equal(sNorm.legacyModalMaxOrderSeq, 0);
    assert.equal(sNorm.yieldReactOverlaysBelowSeq, 2);

    const sFloor = bridge.setActiveLegacyPanelState({
        foregroundPanelIds : ["HudTop"],
        modalPanelIds      : ["ModalA"],
        topErrorOrderSeq   : 0,
        blockOrderSeq      : 0,
        modalMaxOrderSeq   : 7.8,
    });
    assert.equal(sFloor.legacyModalMaxOrderSeq, 7);
    assert.equal(sFloor.yieldReactOverlaysBelowSeq, 7);

    // Disabling MapPreview clears mapPreviewOrderSeq while preserving legacy modal orderSeq.
    const sPreviewOff = bridge.setMapPreviewActive(false);
    assert.equal(sPreviewOff.mapPreviewOrderSeq, 0);
    assert.equal(sPreviewOff.yieldReactOverlaysBelowSeq, 7);

    // setActiveLegacyForegroundPanelIds never alters modal orderSeq or yieldReactOverlaysBelowSeq.
    const sFg = bridge.setActiveLegacyForegroundPanelIds(["HudOnly"]);
    assert.equal(sFg.legacyTopErrorOrderSeq, 0);
    assert.equal(sFg.legacyBlockOrderSeq, 0);
    assert.equal(sFg.legacyModalMaxOrderSeq, 7);
    assert.equal(sFg.yieldReactOverlaysBelowSeq, 7);

    // Legacy setter compatibility: setActiveLegacyModalPanelIds.
    const sClear = bridge.setActiveLegacyModalPanelIds([]);
    assert.equal(sClear.legacyModalMaxOrderSeq, 0);
    assert.equal(sClear.yieldReactOverlaysBelowSeq, 0);

    const sAddA = bridge.setActiveLegacyModalPanelIds(["A"]);
    const seqA = sAddA.legacyModalMaxOrderSeq;
    assert.ok(seqA > 0);
    assert.equal(sAddA.yieldReactOverlaysBelowSeq, seqA);

    const sAddAB = bridge.setActiveLegacyModalPanelIds(["A", "B"]);
    const seqAB = sAddAB.legacyModalMaxOrderSeq;
    assert.ok(seqAB > seqA);
    assert.equal(sAddAB.yieldReactOverlaysBelowSeq, seqAB);

    const sDropB = bridge.setActiveLegacyModalPanelIds(["A"]);
    assert.equal(sDropB.legacyModalMaxOrderSeq, seqAB);
    assert.equal(sDropB.yieldReactOverlaysBelowSeq, seqAB);

    const sEmptyModal = bridge.setActiveLegacyModalPanelIds([]);
    assert.equal(sEmptyModal.legacyModalMaxOrderSeq, 0);
    assert.equal(sEmptyModal.yieldReactOverlaysBelowSeq, 0);

    // Legacy setter compatibility: setActiveLegacyPanelIds.
    const sPair1 = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["Fg1"],
        modalPanelIds      : ["M1"],
    });
    const seqM1 = sPair1.legacyModalMaxOrderSeq;
    assert.ok(seqM1 > 0);

    const sPairFgOnly = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["Fg1", "Fg2"],
        modalPanelIds      : ["M1"],
    });
    assert.equal(sPairFgOnly.legacyModalMaxOrderSeq, seqM1);

    const sPairAddM2 = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["Fg1", "Fg2"],
        modalPanelIds      : ["M1", "M2"],
    });
    assert.ok(sPairAddM2.legacyModalMaxOrderSeq > seqM1);

    const sPairClearModal = bridge.setActiveLegacyPanelIds({
        foregroundPanelIds : ["Fg1", "Fg2"],
        modalPanelIds      : [],
    });
    assert.equal(sPairClearModal.legacyModalMaxOrderSeq, 0);
    assert.equal(sPairClearModal.yieldReactOverlaysBelowSeq, 0);

    unsubscribe();
    unsub2();
    bridge.resetForTest();
});

test("CanvasSurfaceBridge computes shouldElevateCanvas across all 6 conditions, preserves omitted pending flag, and resets cleanly", async () => {
    const bridge = await loadBridge();
    const received = [];
    const unsubscribe = bridge.subscribe((snapshot) => {
        received.push(snapshot);
    });

    try {
        const s0 = bridge.getSnapshot();
        assert.equal(s0.hasPendingLegacyOverlay, false);
        assert.equal(s0.shouldElevateCanvas, false);
        assert.equal(Object.is(bridge.setPendingLegacyOverlay(false), s0), true);
        assert.equal(received.length, 0);

        // 1. hasPendingLegacyOverlay alone elevates and suppresses duplicate true.
        const sPending = bridge.setPendingLegacyOverlay(true);
        assert.equal(sPending.hasPendingLegacyOverlay, true);
        assert.equal(sPending.shouldElevateCanvas, true);
        assert.equal(Object.is(bridge.setPendingLegacyOverlay(true), sPending), true);
        assert.equal(received.length, 1);

        // Unrelated setters preserve hasPendingLegacyOverlay and shouldElevateCanvas.
        const sCanvas = bridge.setCanvasActive(true);
        assert.equal(sCanvas.hasPendingLegacyOverlay, true);
        assert.equal(sCanvas.shouldElevateCanvas, true);

        // setActiveLegacyPanelState omitting hasPendingLegacyOverlay preserves true (backward compatibility).
        const sStateOmitted = bridge.setActiveLegacyPanelState({
            foregroundPanelIds : [],
            modalPanelIds      : [],
            topErrorOrderSeq   : 0,
            blockOrderSeq      : 0,
            modalMaxOrderSeq   : 0,
        });
        assert.equal(sStateOmitted.hasPendingLegacyOverlay, true);
        assert.equal(sStateOmitted.shouldElevateCanvas, true);

        // setActiveLegacyPanelState with explicit hasPendingLegacyOverlay: false clears it atomically.
        const sStateCleared = bridge.setActiveLegacyPanelState({
            foregroundPanelIds      : [],
            modalPanelIds           : [],
            topErrorOrderSeq        : 0,
            blockOrderSeq           : 0,
            modalMaxOrderSeq        : 0,
            hasPendingLegacyOverlay : false,
        });
        assert.equal(sStateCleared.hasPendingLegacyOverlay, false);
        assert.equal(sStateCleared.shouldElevateCanvas, false);

        // No-op when explicit hasPendingLegacyOverlay matches current state.
        assert.equal(Object.is(bridge.setActiveLegacyPanelState({
            foregroundPanelIds      : [],
            modalPanelIds           : [],
            hasPendingLegacyOverlay : false,
        }), sStateCleared), true);

        // 2. isMapPreviewActive alone.
        assert.equal(bridge.setMapPreviewActive(true).shouldElevateCanvas, true);
        assert.equal(bridge.setMapPreviewActive(false).shouldElevateCanvas, false);

        // 3. activeLegacyForegroundPanelIds alone.
        assert.equal(bridge.setActiveLegacyForegroundPanelIds(["PanelFg"]).shouldElevateCanvas, true);
        assert.equal(bridge.setActiveLegacyForegroundPanelIds([]).shouldElevateCanvas, false);

        // 4. activeLegacyModalPanelIds alone.
        assert.equal(bridge.setActiveLegacyModalPanelIds(["PanelModal"]).shouldElevateCanvas, true);
        assert.equal(bridge.setActiveLegacyModalPanelIds([]).shouldElevateCanvas, false);

        // 5. legacyTopErrorOrderSeq alone.
        assert.equal(bridge.setActiveLegacyPanelState({
            foregroundPanelIds : [],
            modalPanelIds      : [],
            topErrorOrderSeq   : 5,
        }).shouldElevateCanvas, true);
        assert.equal(bridge.setActiveLegacyPanelState({
            foregroundPanelIds : [],
            modalPanelIds      : [],
            topErrorOrderSeq   : 0,
        }).shouldElevateCanvas, false);

        // 6. legacyBlockOrderSeq alone.
        assert.equal(bridge.setActiveLegacyPanelState({
            foregroundPanelIds : [],
            modalPanelIds      : [],
            blockOrderSeq      : 8,
        }).shouldElevateCanvas, true);

        // Atomic handoff: pending true -> running foreground panel + pending false keeps shouldElevateCanvas continuously true.
        bridge.setActiveLegacyPanelState({
            foregroundPanelIds      : [],
            modalPanelIds           : [],
            blockOrderSeq           : 0,
            hasPendingLegacyOverlay : true,
        });
        const sHandoff = bridge.setActiveLegacyPanelState({
            foregroundPanelIds      : ["BwTileDetailPanel"],
            modalPanelIds           : ["BwTileDetailPanel"],
            modalMaxOrderSeq        : 9,
            hasPendingLegacyOverlay : false,
        });
        assert.equal(sHandoff.hasPendingLegacyOverlay, false);
        assert.equal(sHandoff.shouldElevateCanvas, true);

        // resetForTest restores both flags to false.
        bridge.resetForTest();
        assert.equal(bridge.getSnapshot().hasPendingLegacyOverlay, false);
        assert.equal(bridge.getSnapshot().shouldElevateCanvas, false);
    } finally {
        unsubscribe();
        bridge.resetForTest();
    }
});

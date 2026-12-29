import assert from "node:assert/strict";
import { test } from "node:test";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const internalPath = new URL("../src/internal.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

async function loadBlockEnv() {
    const load = await loadInternalModules();
    const internal = await load(internalPath);
    const blockStore = internal.AppSessions_BlockStore;
    const surface = internal.UiBridges_CanvasSurfaceBridge;
    const nav = internal.AppSessions_NavigationStore;

    assert.ok(blockStore, "Expected AppSessions_BlockStore export on internal.ts");
    blockStore.resetForTest();
    surface.resetForTest();
    nav.resetForTest();

    return {
        blockStore : blockStore,
        surface    : surface,
        nav        : nav,
        cleanup    : () => {
            blockStore.resetForTest();
            surface.resetForTest();
            nav.resetForTest();
        },
    };
}

test("BlockStore initializes with a frozen stable empty snapshot", async () => {
    const env = await loadBlockEnv();
    try {
        const s0 = env.blockStore.getSnapshot();
        const s0Again = env.blockStore.getSnapshot();
        assert.equal(Object.is(s0, s0Again), true);
        assert.equal(Object.isFrozen(s0), true);
        assert.equal(Object.isFrozen(s0.entries), true);
        assert.equal(s0.entries.length, 0);
        assert.equal(s0.activeEntry, null);
        assert.equal(s0.isBlocked, false);
        assert.equal(s0.revision, 0);
        assert.equal(env.blockStore.hasActiveBlock(), false);
        assert.equal(env.blockStore.getActiveEntry(), null);
    } finally {
        env.cleanup();
    }
});

test("BlockStore manages token refcount stacking, LIFO activeEntry, out-of-order release, idempotent release, and orderSeq allocation", async () => {
    const env = await loadBlockEnv();
    const received = [];
    const unsubscribe = env.blockStore.subscribe((snapshot) => {
        received.push(snapshot);
    });

    try {
        const releaseA = env.blockStore.acquireBlock({ title : "A", content : "CA" });
        const entryA = env.blockStore.getActiveEntry();
        const releaseB = env.blockStore.acquireBlock({ title : "B", content : "CB" });
        const entryB = env.blockStore.getActiveEntry();
        const releaseC = env.blockStore.acquireBlock({ title : "C", content : "CC" });
        const entryC = env.blockStore.getActiveEntry();

        assert.equal(entryA.token, 1);
        assert.equal(entryB.token, 2);
        assert.equal(entryC.token, 3);
        assert.ok(entryA.orderSeq > 0);
        assert.ok(entryB.orderSeq > entryA.orderSeq);
        assert.ok(entryC.orderSeq > entryB.orderSeq);
        assert.equal(env.surface.allocateModalOrderSeq(), entryC.orderSeq + 1);

        const sFull = env.blockStore.getSnapshot();
        assert.equal(Object.isFrozen(sFull), true);
        assert.equal(Object.isFrozen(sFull.entries), true);
        for (const entry of sFull.entries) {
            assert.equal(Object.isFrozen(entry), true);
        }
        assert.equal(sFull.activeEntry, entryC);
        assert.equal(sFull.isBlocked, true);
        assert.equal(env.blockStore.hasActiveBlock(), true);
        assert.deepEqual(Array.from(sFull.entries, e => e.title), ["A", "B", "C"]);

        // Release middle entry B -> C stays active.
        releaseB();
        const sAfterB = env.blockStore.getSnapshot();
        assert.equal(sAfterB.activeEntry, entryC);
        assert.deepEqual(Array.from(sAfterB.entries, e => e.title), ["A", "C"]);

        // Release top entry C -> LIFO fallback to A.
        releaseC();
        const sAfterC = env.blockStore.getSnapshot();
        assert.equal(sAfterC.activeEntry, entryA);
        assert.equal(sAfterC.isBlocked, true);
        assert.deepEqual(Array.from(sAfterC.entries, e => e.title), ["A"]);

        // Repeating releaseC and releaseB are strict no-ops.
        const revBeforeNoop = sAfterC.revision;
        const notifyCountBeforeNoop = received.length;
        releaseC();
        releaseB();
        assert.equal(Object.is(env.blockStore.getSnapshot(), sAfterC), true);
        assert.equal(env.blockStore.getSnapshot().revision, revBeforeNoop);
        assert.equal(received.length, notifyCountBeforeNoop);

        // Release final entry A -> unblocked.
        releaseA();
        const sEmpty = env.blockStore.getSnapshot();
        assert.equal(sEmpty.isBlocked, false);
        assert.equal(sEmpty.activeEntry, null);
        assert.equal(sEmpty.entries.length, 0);
        assert.equal(env.blockStore.hasActiveBlock(), false);
        assert.equal(env.blockStore.getActiveEntry(), null);
    } finally {
        unsubscribe();
        env.cleanup();
    }
});

test("BlockStore deduplicates keys in-place, moves to top, invalidates stale token, supports releaseBlockByKey, and normalizes empty keys", async () => {
    const env = await loadBlockEnv();
    const received = [];
    const unsubscribe = env.blockStore.subscribe((snapshot) => {
        received.push(snapshot);
    });

    try {
        const release1 = env.blockStore.acquireBlock({
            key     : "k1",
            title   : "T1",
            content : "C1",
        });
        const firstK1 = env.blockStore.getActiveEntry();

        const releaseU = env.blockStore.acquireBlock({
            title   : "U",
            content : "CU",
        });
        const entryU = env.blockStore.getActiveEntry();

        const release2 = env.blockStore.acquireBlock({
            key                  : "k1",
            title                : "T1-new",
            content              : "C1-new",
            preserveOnLoginReset : true,
        });
        const updatedK1 = env.blockStore.getActiveEntry();
        const sUpdated = env.blockStore.getSnapshot();

        assert.equal(sUpdated.entries.length, 2);
        assert.deepEqual(Array.from(sUpdated.entries, e => e.title), ["U", "T1-new"]);
        assert.equal(updatedK1.key, "k1");
        assert.equal(updatedK1.title, "T1-new");
        assert.equal(updatedK1.content, "C1-new");
        assert.equal(updatedK1.preserveOnLoginReset, true);
        assert.ok(updatedK1.token > firstK1.token);
        assert.ok(updatedK1.orderSeq > entryU.orderSeq);

        // Stale release1 must be a no-op and leave updated k1 active.
        const revBeforeStale = sUpdated.revision;
        const countBeforeStale = received.length;
        release1();
        assert.equal(Object.is(env.blockStore.getSnapshot(), sUpdated), true);
        assert.equal(env.blockStore.getSnapshot().revision, revBeforeStale);
        assert.equal(received.length, countBeforeStale);

        // Empty or unknown key release returns false without notifying.
        assert.equal(env.blockStore.releaseBlockByKey(""), false);
        assert.equal(env.blockStore.releaseBlockByKey("non-existent"), false);
        assert.equal(Object.is(env.blockStore.getSnapshot(), sUpdated), true);
        assert.equal(received.length, countBeforeStale);

        // releaseBlockByKey removes k1 and falls back to U; subsequent release2 is a no-op.
        assert.equal(env.blockStore.releaseBlockByKey("k1"), true);
        const sAfterKeyRelease = env.blockStore.getSnapshot();
        assert.equal(sAfterKeyRelease.activeEntry, entryU);
        assert.deepEqual(Array.from(sAfterKeyRelease.entries, e => e.title), ["U"]);

        const countBeforeRelease2 = received.length;
        release2();
        assert.equal(Object.is(env.blockStore.getSnapshot(), sAfterKeyRelease), true);
        assert.equal(received.length, countBeforeRelease2);

        releaseU();
        assert.equal(env.blockStore.hasActiveBlock(), false);

        // Empty string, null, and undefined keys all normalize to null and do not deduplicate.
        const rEmpty = env.blockStore.acquireBlock({ key : "", title : "E1", content : "CE1" });
        const rNull = env.blockStore.acquireBlock({ key : null, title : "E2", content : "CE2" });
        const rUndef = env.blockStore.acquireBlock({ key : undefined, title : "E3", content : "CE3" });
        const sNullKeys = env.blockStore.getSnapshot();
        assert.equal(sNullKeys.entries.length, 3);
        assert.deepEqual(Array.from(sNullKeys.entries, e => e.key), [null, null, null]);
        rEmpty();
        rNull();
        rUndef();
        assert.equal(env.blockStore.hasActiveBlock(), false);
    } finally {
        unsubscribe();
        env.cleanup();
    }
});

test("BlockStore.withBlock releases cleanly for sync return, async resolve, sync throw, async reject, and nesting", async () => {
    const env = await loadBlockEnv();
    try {
        // Sync return.
        const syncVal = await env.blockStore.withBlock(
            { title : "Sync", content : "Work" },
            () => {
                assert.equal(env.blockStore.getActiveEntry().title, "Sync");
                return 42;
            },
        );
        assert.equal(syncVal, 42);
        assert.equal(env.blockStore.hasActiveBlock(), false);

        // Async resolve keeps block active while pending.
        let resolveTask = null;
        const asyncPromise = env.blockStore.withBlock(
            { title : "Async", content : "Pending" },
            () => new Promise((resolve) => {
                resolveTask = resolve;
            }),
        );
        assert.equal(env.blockStore.getActiveEntry().title, "Async");
        resolveTask("done");
        assert.equal(await asyncPromise, "done");
        assert.equal(env.blockStore.hasActiveBlock(), false);

        // Sync throw releases block.
        const syncErr = new Error("sync failure");
        await assert.rejects(
            () => env.blockStore.withBlock({ title : "SyncErr", content : "Boom" }, () => {
                assert.equal(env.blockStore.getActiveEntry().title, "SyncErr");
                throw syncErr;
            }),
            err => err === syncErr,
        );
        assert.equal(env.blockStore.hasActiveBlock(), false);

        // Async reject releases block.
        const asyncErr = new Error("async failure");
        await assert.rejects(
            () => env.blockStore.withBlock({ title : "AsyncErr", content : "Boom" }, async () => {
                assert.equal(env.blockStore.getActiveEntry().title, "AsyncErr");
                throw asyncErr;
            }),
            err => err === asyncErr,
        );
        assert.equal(env.blockStore.hasActiveBlock(), false);

        // Nested withBlock: inner throw releases inner while outer stays active until outer finishes.
        const nestedResult = await env.blockStore.withBlock({ title : "Outer", content : "O" }, async () => {
            assert.equal(env.blockStore.getActiveEntry().title, "Outer");
            await assert.rejects(
                () => env.blockStore.withBlock({ title : "Inner", content : "I" }, async () => {
                    assert.equal(env.blockStore.getActiveEntry().title, "Inner");
                    assert.equal(env.blockStore.getSnapshot().entries.length, 2);
                    throw new Error("inner boom");
                }),
                /inner boom/,
            );
            assert.equal(env.blockStore.hasActiveBlock(), true);
            assert.equal(env.blockStore.getSnapshot().entries.length, 1);
            assert.equal(env.blockStore.getActiveEntry().title, "Outer");
            return "outer-ok";
        });
        assert.equal(nestedResult, "outer-ok");
        assert.equal(env.blockStore.hasActiveBlock(), false);
    } finally {
        env.cleanup();
    }
});

test("BlockStore handles clearOnLoginReset, NavigationStore Login reset integration, and resetForTest epoch isolation", async () => {
    const env = await loadBlockEnv();
    const received = [];
    const unsubscribe = env.blockStore.subscribe((snapshot) => {
        received.push(snapshot);
    });

    try {
        // Mix normal and preserveOnLoginReset entries.
        env.blockStore.acquireBlock({ title : "N1", content : "CN1" });
        env.blockStore.acquireBlock({ title : "P1", content : "CP1", preserveOnLoginReset : true });
        env.blockStore.acquireBlock({ title : "N2", content : "CN2", preserveOnLoginReset : false });
        env.blockStore.acquireBlock({ title : "P2", content : "CP2", preserveOnLoginReset : true });

        assert.equal(env.blockStore.clearOnLoginReset(), 2);
        const sAfterClear = env.blockStore.getSnapshot();
        assert.equal(Object.isFrozen(sAfterClear), true);
        assert.equal(Object.isFrozen(sAfterClear.entries), true);
        assert.deepEqual(Array.from(sAfterClear.entries, e => e.title), ["P1", "P2"]);
        assert.equal(sAfterClear.activeEntry.title, "P2");

        // Second clearOnLoginReset when only preserved entries remain is a strict no-op.
        const revBeforeNoop = sAfterClear.revision;
        const countBeforeNoop = received.length;
        assert.equal(env.blockStore.clearOnLoginReset(), 0);
        assert.equal(Object.is(env.blockStore.getSnapshot(), sAfterClear), true);
        assert.equal(env.blockStore.getSnapshot().revision, revBeforeNoop);
        assert.equal(received.length, countBeforeNoop);

        // Pitfall #4: already on Login with empty overlayStack and active normal block,
        // non-forced resetRoute({ type: "Login" }, { isLoginReset: true }) must still clear normal block and bump NavigationStore revision.
        env.blockStore.resetForTest();
        env.nav.resetRoute({ type : "Login" }, { force : true });
        assert.equal(env.nav.getOverlayStack().length, 0);
        env.blockStore.acquireBlock({ title : "Preserved", content : "Keep", preserveOnLoginReset : true });
        env.blockStore.acquireBlock({ title : "Normal", content : "Drop" });
        const navRevBefore = env.nav.getSnapshot().revision;

        const navAfter = env.nav.resetRoute({ type : "Login" }, { isLoginReset : true });
        assert.equal(navAfter.revision, navRevBefore + 1);
        assert.deepEqual(Array.from(env.blockStore.getSnapshot().entries, e => e.title), ["Preserved"]);

        // resetForTest resets revision, clears subscribers, resets _nextToken, and invalidates pre-reset release closures.
        let afterResetNotified = false;
        let hasReset = false;
        env.blockStore.subscribe(() => {
            if (hasReset) {
                afterResetNotified = true;
            }
        });
        const releaseBeforeReset = env.blockStore.acquireBlock({ title : "Old", content : "OldC" });
        const epochBefore = env.blockStore.getResetEpoch();

        hasReset = true;
        env.blockStore.resetForTest();
        assert.equal(env.blockStore.getResetEpoch(), epochBefore + 1);
        const sReset = env.blockStore.getSnapshot();
        assert.equal(sReset.revision, 0);
        assert.equal(sReset.entries.length, 0);
        assert.equal(sReset.activeEntry, null);
        assert.equal(sReset.isBlocked, false);

        const releaseNew = env.blockStore.acquireBlock({ title : "New", content : "NewC" });
        assert.equal(afterResetNotified, false);
        assert.equal(env.blockStore.getActiveEntry().token, 1);

        // Stale closure captured before resetForTest must NOT release the newly acquired token 1.
        releaseBeforeReset();
        assert.equal(env.blockStore.hasActiveBlock(), true);
        assert.equal(env.blockStore.getActiveEntry().title, "New");

        releaseNew();
        assert.equal(env.blockStore.hasActiveBlock(), false);
    } finally {
        unsubscribe();
        env.cleanup();
    }
});

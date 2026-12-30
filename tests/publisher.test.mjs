import assert from "node:assert/strict";
import { mkdtempSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const rootDir = fileURLToPath(new URL("../", import.meta.url));
const publisher = require("../utils/publisher/index.js");

test("publisher exports pure helpers without side effects or eager PublishConfig dependency", () => {
    assert.equal(typeof publisher.replaceRequired, "function");
    assert.equal(typeof publisher.patchIndexHtml, "function");
    assert.equal(typeof publisher.copyDistToRelease, "function");
    assert.equal(typeof publisher.getVersion, "function");
    assert.equal(typeof publisher.main, "function");
});

test("replaceRequired enforces exact single match for RegExp and string and preserves dollar signs", () => {
    assert.equal(
        publisher.replaceRequired("a=1; b=2;", /a=\d+;/, "a=99;", "a"),
        "a=99; b=2;",
    );
    assert.equal(
        publisher.replaceRequired("<title>TinyWars</title>", "<title>TinyWars</title>", "<title>TW $& Test</title>", "title"),
        "<title>TW $& Test</title>",
    );
    assert.equal(
        publisher.replaceRequired("<title>TinyWars</title>", /<title>TinyWars<\/title>/g, "<title>TW $1 $&</title>", "title"),
        "<title>TW $1 $&</title>",
    );

    assert.throws(
        () => publisher.replaceRequired("no match here", /CLIENT_VERSION/, "x", "CLIENT_VERSION"),
        /CLIENT_VERSION.*expected exactly 1 match, found 0/,
    );
    assert.throws(
        () => publisher.replaceRequired("x=1; x=2;", /x=\d+;/g, "x=3;", "dup"),
        /dup.*expected exactly 1 match, found 2/,
    );
    assert.throws(
        () => publisher.replaceRequired("dup dup", "dup", "one", "strDup"),
        /strDup.*expected exactly 1 match, found 2/,
    );
    assert.throws(
        () => publisher.replaceRequired("none", "missing", "one", "strMissing"),
        /strMissing.*expected exactly 1 match, found 0/,
    );
    assert.throws(
        () => publisher.replaceRequired(12345, /1/, "2", "nonStringContent"),
        TypeError,
    );
    assert.throws(
        () => publisher.replaceRequired("abc", "", "x", "emptyPattern"),
        /empty/,
    );
    assert.throws(
        () => publisher.replaceRequired("abc", 123, "x", "invalidPattern"),
        TypeError,
    );
});

test("patchIndexHtml replaces real index.html and synthetic HTML cleanly and rejects missing or duplicate tokens", () => {
    const realHtml = readFileSync(path.join(rootDir, "index.html"), "utf8");
    const patchedReal = publisher.patchIndexHtml(realHtml, {
        clientVersion : "26.1230.1930",
        gameVersion   : "TestVer",
        gameName      : "TinyWars Test",
    });
    assert.match(patchedReal, /window\.CLIENT_VERSION = "26\.1230\.1930";/);
    assert.match(patchedReal, /window\.GAME_VERSION = "TestVer";/);
    assert.match(patchedReal, /<title>TinyWars Test<\/title>/);

    const syntheticHtml = [
        "<html><head><title>TinyWars</title></head>",
        "<body><script>",
        'window.CLIENT_VERSION = "DEVELOP";',
        'window.GAME_VERSION = "Legacy";',
        "</script></body></html>",
    ].join("\n");
    const patchedSynthetic = publisher.patchIndexHtml(syntheticHtml, {
        clientVersion : "26.0105.0709",
        gameVersion   : "Prod",
        gameName      : "TW Prod",
    });
    assert.equal(patchedSynthetic.includes('window.CLIENT_VERSION = "26.0105.0709";'), true);
    assert.equal(patchedSynthetic.includes('window.GAME_VERSION = "Prod";'), true);
    assert.equal(patchedSynthetic.includes("<title>TW Prod</title>"), true);

    const options = {
        clientVersion : "1",
        gameVersion   : "2",
        gameName      : "3",
    };
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml.replace('window.CLIENT_VERSION = "DEVELOP";', ""), options),
        /CLIENT_VERSION/,
    );
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml + '\nwindow.CLIENT_VERSION = "DUP";', options),
        /CLIENT_VERSION/,
    );
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml.replace('window.GAME_VERSION = "Legacy";', ""), options),
        /GAME_VERSION/,
    );
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml + '\nwindow.GAME_VERSION = "DUP";', options),
        /GAME_VERSION/,
    );
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml.replace("<title>TinyWars</title>", ""), options),
        /title/,
    );
    assert.throws(
        () => publisher.patchIndexHtml(syntheticHtml + "<title>TinyWars</title>", options),
        /title/,
    );
});

test("copyDistToRelease handles missing target dir without ENOENT and replaces stale files completely", () => {
    const tempBase = mkdtempSync(path.join(os.tmpdir(), "tw-publisher-test-"));
    try {
        const distPath = path.join(tempBase, "dist");
        const releasePath = path.join(tempBase, "release", "nested");
        mkdirSync(path.join(distPath, "assets"), { recursive : true });
        writeFileSync(path.join(distPath, "index.html"), "<html>ok</html>", "utf8");
        writeFileSync(path.join(distPath, "assets", "app.js"), "console.log(1);", "utf8");

        // Target directory does not exist yet: must not throw ENOENT (force: true).
        publisher.copyDistToRelease(distPath, releasePath);
        assert.equal(readFileSync(path.join(releasePath, "index.html"), "utf8"), "<html>ok</html>");
        assert.equal(readFileSync(path.join(releasePath, "assets", "app.js"), "utf8"), "console.log(1);");

        // Stale file in releasePath must be removed on subsequent publish.
        const staleFile = path.join(releasePath, "stale.txt");
        writeFileSync(staleFile, "old", "utf8");
        writeFileSync(path.join(distPath, "assets", "app.js"), "console.log(2);", "utf8");
        publisher.copyDistToRelease(distPath, releasePath);
        assert.equal(existsSync(staleFile), false);
        assert.equal(readFileSync(path.join(releasePath, "assets", "app.js"), "utf8"), "console.log(2);");
    } finally {
        rmSync(tempBase, { recursive : true, force : true });
    }

    // Verify exact call order and options via mock fsImpl.
    const fsCalls = [];
    const mockFs = {
        rmSync(target, opts) {
            fsCalls.push(["rmSync", target, opts]);
        },
        mkdirSync(target, opts) {
            fsCalls.push(["mkdirSync", target, opts]);
        },
        cpSync(src, target, opts) {
            fsCalls.push(["cpSync", src, target, opts]);
        },
    };
    publisher.copyDistToRelease("dist/", "release/out", mockFs);
    assert.deepEqual(fsCalls, [
        ["rmSync", "release/out", { recursive : true, force : true }],
        ["mkdirSync", "release/out", { recursive : true }],
        ["cpSync", "dist/", "release/out", { recursive : true }],
    ]);
});

test("getVersion formats YY.MMDD.HHMM with zero-padding for single and double digits", () => {
    assert.equal(publisher.getVersion(new Date(2026, 0, 5, 7, 9)), "26.0105.0709");
    assert.equal(publisher.getVersion(new Date(2026, 11, 30, 19, 45)), "26.1230.1945");
});

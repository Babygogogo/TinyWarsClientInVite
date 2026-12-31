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
    assert.equal(typeof publisher.isSourceMapPath, "function");
    assert.equal(typeof publisher.getSourceMapArchiveDir, "function");
    assert.equal(typeof publisher.copyDistToRelease, "function");
    assert.equal(typeof publisher.archiveSourceMaps, "function");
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

test("copyDistToRelease handles missing target dir without ENOENT, excludes sourcemaps, and replaces stale files completely", () => {
    const tempBase = mkdtempSync(path.join(os.tmpdir(), "tw-publisher-test-"));
    try {
        const distPath = path.join(tempBase, "dist");
        const releasePath = path.join(tempBase, "release", "nested");
        mkdirSync(path.join(distPath, "assets", "nested"), { recursive : true });
        writeFileSync(path.join(distPath, "index.html"), "<html>ok</html>", "utf8");
        writeFileSync(path.join(distPath, "root.js.map"), "{}", "utf8");
        writeFileSync(path.join(distPath, "assets", "app.js"), "console.log(1);", "utf8");
        writeFileSync(path.join(distPath, "assets", "app.js.map"), "{}", "utf8");
        writeFileSync(path.join(distPath, "assets", "nested", "UPPER.JS.MAP"), "{}", "utf8");

        // Target directory does not exist yet: must not throw ENOENT (force: true).
        publisher.copyDistToRelease(distPath, releasePath);
        assert.equal(readFileSync(path.join(releasePath, "index.html"), "utf8"), "<html>ok</html>");
        assert.equal(readFileSync(path.join(releasePath, "assets", "app.js"), "utf8"), "console.log(1);");
        assert.equal(existsSync(path.join(releasePath, "root.js.map")), false);
        assert.equal(existsSync(path.join(releasePath, "assets", "app.js.map")), false);
        assert.equal(existsSync(path.join(releasePath, "assets", "nested", "UPPER.JS.MAP")), false);

        // Stale file in releasePath must be removed on subsequent publish.
        const staleFile = path.join(releasePath, "stale.txt");
        writeFileSync(staleFile, "old", "utf8");
        writeFileSync(path.join(distPath, "assets", "app.js"), "console.log(2);", "utf8");
        publisher.copyDistToRelease(distPath, releasePath);
        assert.equal(existsSync(staleFile), false);
        assert.equal(readFileSync(path.join(releasePath, "assets", "app.js"), "utf8"), "console.log(2);");
        assert.equal(existsSync(path.join(releasePath, "assets", "app.js.map")), false);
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
    assert.equal(fsCalls.length, 3);
    assert.deepEqual(fsCalls[0], ["rmSync", "release/out", { recursive : true, force : true }]);
    assert.deepEqual(fsCalls[1], ["mkdirSync", "release/out", { recursive : true }]);
    assert.equal(fsCalls[2][0], "cpSync");
    assert.equal(fsCalls[2][1], "dist/");
    assert.equal(fsCalls[2][2], "release/out");
    assert.equal(fsCalls[2][3].recursive, true);
    assert.equal(typeof fsCalls[2][3].filter, "function");
    assert.equal(fsCalls[2][3].filter("dist/"), true);
    assert.equal(fsCalls[2][3].filter("dist/assets/app.js"), true);
    assert.equal(fsCalls[2][3].filter("dist/assets/app.js.map"), false);
    assert.equal(fsCalls[2][3].filter("dist/assets/APP.JS.MAP"), false);
});

test("isSourceMapPath detects .map files case-insensitively and rejects non-maps", () => {
    assert.equal(publisher.isSourceMapPath("app.js.map"), true);
    assert.equal(publisher.isSourceMapPath("assets/APP.JS.MAP"), true);
    assert.equal(publisher.isSourceMapPath("assets/nested/chunk.Map"), true);
    assert.equal(publisher.isSourceMapPath("app.js"), false);
    assert.equal(publisher.isSourceMapPath("app.js.map.json"), false);
    assert.equal(publisher.isSourceMapPath("app.js.map.bak"), false);
    assert.equal(publisher.isSourceMapPath(""), false);
    assert.equal(publisher.isSourceMapPath(null), false);
    assert.equal(publisher.isSourceMapPath(undefined), false);
    assert.equal(publisher.isSourceMapPath(123), false);
});

test("getSourceMapArchiveDir normalizes trailing separators and validates arguments", () => {
    const base = publisher.getSourceMapArchiveDir("release/out", "26.1230.1945");
    assert.equal(publisher.getSourceMapArchiveDir("release/out/", "26.1230.1945"), base);
    assert.equal(publisher.getSourceMapArchiveDir("release/out\\", "26.1230.1945"), base);

    const normalizedRelease = path.resolve("release/out");
    assert.equal(
        base,
        path.join(path.dirname(normalizedRelease), "out.sourcemaps", "26.1230.1945"),
    );

    const fsRoot = path.parse(process.cwd()).root;
    for (const badReleasePath of ["", "   ", null, undefined, 123, fsRoot]) {
        assert.throws(() => publisher.getSourceMapArchiveDir(badReleasePath, "26.1230.1945"), Error);
    }
    for (const badVersion of ["", "   ", " 26.1230.1945", "26.1230.1945 ", "../x", "a/b", "a\\b", ".", "..", null, undefined, 123]) {
        assert.throws(() => publisher.getSourceMapArchiveDir("release/out", badVersion), Error);
    }
});

test("archiveSourceMaps skips empty dist, preserves nested structure, and removes stale maps", () => {
    const tempBase = mkdtempSync(path.join(os.tmpdir(), "tw-publisher-archive-"));
    try {
        const emptyDist = path.join(tempBase, "empty-dist");
        const emptyArchive = path.join(tempBase, "out.sourcemaps", "empty");
        mkdirSync(path.join(emptyDist, "assets"), { recursive : true });
        writeFileSync(path.join(emptyDist, "index.html"), "<html></html>", "utf8");
        writeFileSync(path.join(emptyDist, "assets", "core.js"), "console.log(0);", "utf8");
        assert.equal(publisher.archiveSourceMaps(emptyDist, emptyArchive), 0);
        assert.equal(existsSync(emptyArchive), false);

        const distPath = path.join(tempBase, "dist");
        const archiveDir = path.join(tempBase, "out.sourcemaps", "26.1230.2359");
        mkdirSync(path.join(distPath, "assets", "sub"), { recursive : true });
        writeFileSync(path.join(distPath, "index.html"), "<html></html>", "utf8");
        writeFileSync(path.join(distPath, "root.js.map"), "root-map", "utf8");
        writeFileSync(path.join(distPath, "assets", "core-abc.js"), "core-js", "utf8");
        writeFileSync(path.join(distPath, "assets", "core-abc.js.map"), "core-map", "utf8");
        writeFileSync(path.join(distPath, "assets", "sub", "DEEP.JS.MAP"), "deep-map", "utf8");

        assert.equal(publisher.archiveSourceMaps(distPath, archiveDir), 3);
        assert.equal(readFileSync(path.join(archiveDir, "root.js.map"), "utf8"), "root-map");
        assert.equal(readFileSync(path.join(archiveDir, "assets", "core-abc.js.map"), "utf8"), "core-map");
        assert.equal(readFileSync(path.join(archiveDir, "assets", "sub", "DEEP.JS.MAP"), "utf8"), "deep-map");
        assert.equal(existsSync(path.join(archiveDir, "index.html")), false);
        assert.equal(existsSync(path.join(archiveDir, "assets", "core-abc.js")), false);

        // Stale map files in archiveDir must be removed on re-archiving the same clientVersion.
        const staleMap = path.join(archiveDir, "assets", "stale.js.map");
        writeFileSync(staleMap, "stale", "utf8");
        writeFileSync(path.join(distPath, "assets", "core-abc.js.map"), "core-map-v2", "utf8");
        assert.equal(publisher.archiveSourceMaps(distPath, archiveDir), 3);
        assert.equal(existsSync(staleMap), false);
        assert.equal(readFileSync(path.join(archiveDir, "assets", "core-abc.js.map"), "utf8"), "core-map-v2");
    } finally {
        rmSync(tempBase, { recursive : true, force : true });
    }
});

test("getVersion formats YY.MMDD.HHMM with zero-padding for single and double digits", () => {
    assert.equal(publisher.getVersion(new Date(2026, 0, 5, 7, 9)), "26.0105.0709");
    assert.equal(publisher.getVersion(new Date(2026, 11, 30, 19, 45)), "26.1230.1945");
});

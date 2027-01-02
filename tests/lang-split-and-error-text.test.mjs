import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { loadConstantMapsFromSources } from "../utils/vite/inlineConstantMaps.ts";
import { loadCommonTextSplit } from "./helpers/load-common-text.mjs";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(rootDir, "src");

const COMMON_TEXT_KEY_REGEX = /^(0|[1-9]\d*)$/;
const PRINTF_LITERAL_REGEX = /^[^\x25]+/;
const PRINTF_ESCAPED_PERCENT_REGEX = /^\x25{2}/;
const PRINTF_PLACEHOLDER_REGEX = /^\x25(?:(\d+)\$)?(\+)?(0|'[^$])?(-)?(\d+)?(?:\.(\d+))?([b-fiosuxX])/;

function parseFormatPlaceholders(template) {
    const placeholders = [];
    let rest = template;
    while (rest.length > 0) {
        const literalMatch = PRINTF_LITERAL_REGEX.exec(rest);
        if (literalMatch) {
            rest = rest.substring(literalMatch[0].length);
            continue;
        }
        const escapedMatch = PRINTF_ESCAPED_PERCENT_REGEX.exec(rest);
        if (escapedMatch) {
            rest = rest.substring(escapedMatch[0].length);
            continue;
        }
        const placeholderMatch = PRINTF_PLACEHOLDER_REGEX.exec(rest);
        if (placeholderMatch) {
            placeholders.push(placeholderMatch[0]);
            rest = rest.substring(placeholderMatch[0].length);
            continue;
        }
        throw new Error(`Invalid printf sequence near: ${JSON.stringify(rest.slice(0, 32))}`);
    }
    return placeholders;
}

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function flushMicrotasks(count = 20) {
    let p = Promise.resolve();
    for (let i = 0; i < count; ++i) {
        p = p.then(() => undefined);
    }
    return p;
}

function createMemoryStorage() {
    const map = new Map();
    return {
        map,
        storage : {
            getItem    : key => (map.has(key) ? map.get(key) : null),
            setItem    : (key, value) => { map.set(key, String(value)); },
            removeItem : key => { map.delete(key); },
        },
    };
}

function parseLocaleFromUrl(url) {
    const match = /CommonText\.([012])\.json/.exec(String(url));
    return match ? Number(match[1]) : null;
}

test("Split CommonText.{0,1,2}.json artifacts exist without monolithic CommonText.json and pass F* placeholder validation", () => {
    assert.equal(existsSync(path.join(srcDir, "lang", "CommonText.json")), false, "Old monolithic CommonText.json must be deleted");

    const registry = loadConstantMapsFromSources(srcDir);
    const textTypeMap = registry.byNamespace.get("Lang_TextType").values;
    const validTextTypeIds = new Set(textTypeMap.values());
    const fStart = textTypeMap.get("F0000");
    const rStart = textTypeMap.get("R0000");
    assert.ok(fStart < rStart);

    const splits = loadCommonTextSplit();
    assert.equal(splits.length, 3);

    const keyLists = splits.map(dict => {
        assert.ok(dict != null && typeof dict === "object" && !Array.isArray(dict));
        const keys = Object.keys(dict);
        assert.equal(keys.length, 3004);
        for (const key of keys) {
            assert.match(key, COMMON_TEXT_KEY_REGEX);
            assert.equal(validTextTypeIds.has(Number(key)), true, `Unknown TextType id ${key}`);
            assert.equal(typeof dict[key], "string");
            assert.ok(dict[key].length > 0, `Empty string for key ${key}`);
        }
        return keys.sort((a, b) => Number(a) - Number(b));
    });

    assert.deepEqual(keyLists[1], keyLists[0]);
    assert.deepEqual(keyLists[2], keyLists[0]);

    let formatCount = 0;
    for (const key of keyLists[0]) {
        const id = Number(key);
        if (id >= fStart && id < rStart) {
            ++formatCount;
            const counts = splits.map(dict => parseFormatPlaceholders(dict[key]).length);
            assert.equal(counts[1], counts[0], `Placeholder count mismatch for ${key}: zh=${counts[0]} en=${counts[1]}`);
            assert.equal(counts[2], counts[0], `Placeholder count mismatch for ${key}: zh=${counts[0]} es=${counts[2]}`);
        }
    }
    assert.equal(formatCount, 296);
});

test("Lang_CommonText enforces single-flight loading, payload validation, retry, and resetForTest stale discard", async () => {
    const firstFetch = createDeferred();
    let mode = "deferred";
    const fetchCounts = { 0 : 0, 1 : 0, 2 : 0 };

    const load = await loadInternalModules({
        fetch : async url => {
            const lang = parseLocaleFromUrl(url);
            assert.notEqual(lang, null, `Unexpected URL: ${url}`);
            fetchCounts[lang] += 1;

            if (mode === "deferred") {
                return firstFetch.promise;
            }
            if (mode === "http500") {
                return { ok : false, status : 500, json : async () => ({}) };
            }
            if (mode === "array") {
                return { ok : true, status : 200, json : async () => ["bad"] };
            }
            if (mode === "empty") {
                return { ok : true, status : 200, json : async () => ({}) };
            }
            if (mode === "badKey") {
                return { ok : true, status : 200, json : async () => ({ abc : "oops" }) };
            }
            if (mode === "nonString") {
                return { ok : true, status : 200, json : async () => ({ 0 : 123 }) };
            }
            return { ok : true, status : 200, json : async () => ({ 0 : `text-${lang}` }) };
        },
    });

    const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
    const langStore = await load(path.join(srcDir, "appSessions", "LangStore.ts"));
    const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));

    // Concurrent calls share one in-flight request.
    const p1 = commonText.ensureLanguageLoaded(langConstants.LanguageType.English);
    const p2 = commonText.ensureLanguageLoaded(langConstants.LanguageType.English);
    assert.equal(fetchCounts[1], 1);
    firstFetch.resolve({ ok : true, status : 200, json : async () => ({ 0 : "Hello" }) });
    await Promise.all([p1, p2]);
    assert.equal(commonText.isLanguageLoaded(langConstants.LanguageType.English), true);
    assert.equal(commonText.CommonText[0][1], "Hello");
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [1]);

    // Invalid payloads reject, clear in-flight promise, leave state clean, and allow subsequent retry.
    const failureModes = [
        ["http500", /HTTP 500/],
        ["array", /expected a text dictionary/],
        ["empty", /empty text dictionary/],
        ["badKey", /Invalid CommonText\.0 entry: abc/],
        ["nonString", /Invalid CommonText\.0 entry: 0/],
    ];
    for (const [nextMode, pattern] of failureModes) {
        mode = nextMode;
        await assert.rejects(() => commonText.ensureLanguageLoaded(langConstants.LanguageType.Chinese), pattern);
        assert.equal(commonText.isLanguageLoaded(langConstants.LanguageType.Chinese), false);
        assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [1]);
    }

    mode = "ok";
    await commonText.ensureLanguageLoaded(langConstants.LanguageType.Chinese);
    assert.equal(commonText.isLanguageLoaded(langConstants.LanguageType.Chinese), true);
    assert.equal(commonText.CommonText[0][0], "text-0");
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0, 1]);

    // resetForTest() discards late in-flight writebacks.
    commonText.resetForTest();
    langStore.reset();
    const staleDeferred = createDeferred();
    const load2 = await loadInternalModules({
        fetch : async url => {
            const lang = parseLocaleFromUrl(url);
            if (lang === 2) {
                return staleDeferred.promise;
            }
            return { ok : true, status : 200, json : async () => ({ 0 : "ok" }) };
        },
    });
    const commonText2 = await load2(path.join(srcDir, "lang", "CommonText.ts"));
    const langStore2 = await load2(path.join(srcDir, "appSessions", "LangStore.ts"));
    const langConst2 = await load2(path.join(srcDir, "lang", "Constants.ts"));

    const stalePromise = commonText2.ensureLanguageLoaded(langConst2.LanguageType.Spanish);
    commonText2.resetForTest();
    langStore2.reset();
    staleDeferred.resolve({ ok : true, status : 200, json : async () => ({ 0 : "stale-es" }) });
    await stalePromise;
    assert.equal(commonText2.isLanguageLoaded(langConst2.LanguageType.Spanish), false);
    assert.equal(commonText2.CommonText[0], undefined);
    assert.deepEqual(Array.from(langStore2.getSnapshot().loadedLanguages), []);
});

test("Lang_CommonText.init() awaits only primary locale, prefetches secondary in background, and warns silently on prefetch failure", async () => {
    // Success path: deferred secondary language.
    {
        const secondaryDeferred = createDeferred();
        const requestedLangs = [];
        const load = await loadInternalModules({
            fetch : async url => {
                const lang = parseLocaleFromUrl(url);
                requestedLangs.push(lang);
                if (lang === 0) {
                    return { ok : true, status : 200, json : async () => ({ 0 : "中文" }) };
                }
                if (lang === 1) {
                    await secondaryDeferred.promise;
                    return { ok : true, status : 200, json : async () => ({ 0 : "English" }) };
                }
                throw new Error(`Unexpected third locale fetch: ${lang}`);
            },
        });
        const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
        const langStore = await load(path.join(srcDir, "appSessions", "LangStore.ts"));
        const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));
        const dispatcher = await load(path.join(srcDir, "notifications", "Dispatcher.ts"));

        let languageChangedCount = 0;
        const onChange = () => { ++languageChangedCount; };
        dispatcher.addEventListener("LanguageChanged", onChange);
        try {
            await commonText.init(langConstants.LanguageType.Chinese);
            assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0]);
            assert.equal(languageChangedCount, 0);
            assert.equal(requestedLangs.includes(2), false);

            secondaryDeferred.resolve();
            await flushMicrotasks();
            assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0, 1]);
            assert.equal(languageChangedCount, 1);
            assert.equal(requestedLangs.includes(2), false);
        } finally {
            dispatcher.removeEventListener("LanguageChanged", onChange);
        }
    }

    // Failure path: prefetch rejection warns via Logger.warn and never shows toast or unhandled rejection.
    {
        const warnCalls = [];
        const unhandledRejections = [];
        const onUnhandled = reason => { unhandledRejections.push(reason); };
        process.on("unhandledRejection", onUnhandled);
        const mockConsole = {
            ...console,
            warn : (...args) => { warnCalls.push(args); },
        };
        const load = await loadInternalModules({
            console : mockConsole,
            window  : { URL, Number, CLIENT_VERSION : "DEVELOP", console : mockConsole },
            fetch   : async url => {
                const lang = parseLocaleFromUrl(url);
                if (lang === 0) {
                    return { ok : true, status : 200, json : async () => ({ 0 : "中文" }) };
                }
                return { ok : false, status : 503, json : async () => ({}) };
            },
        });
        const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
        const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));
        const uiBridge = await load(path.join(srcDir, "uiBridges", "AppUiBridge.ts"));
        const toasts = [];
        const unpatch = uiBridge.patchHandler({ showToast : msg => { toasts.push(msg); } });
        try {
            await commonText.init(langConstants.LanguageType.Chinese);
            await flushMicrotasks();
            assert.equal(toasts.length, 0);
            assert.equal(unhandledRejections.length, 0);
            assert.ok(warnCalls.length >= 1, "Expected Logger.warn to be called on background prefetch failure");
            assert.match(String(warnCalls[0][0]), /Failed to prefetch CommonText for language 1/);
        } finally {
            unpatch();
            process.removeListener("unhandledRejection", onUnhandled);
        }
    }
});

test("getLanguageTypeName falls back to native names and getText falls back across loaded locales", async () => {
    const load = await loadInternalModules();
    const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
    const langUtils = await load(path.join(srcDir, "lang", "Utils.ts"));
    const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));
    const textTypeMod = await load(path.join(srcDir, "lang", "TextType.ts"));
    const clientErrMod = await load(path.join(srcDir, "utils", "ClientErrorCode.ts"));

    commonText.resetForTest();
    langUtils.resetForTest();

    assert.equal(langUtils.getLanguageTypeName(langConstants.LanguageType.Chinese), "中文");
    assert.equal(langUtils.getLanguageTypeName(langConstants.LanguageType.English), "English");
    assert.equal(langUtils.getLanguageTypeName(langConstants.LanguageType.Spanish), "Español");
    assert.equal(langUtils.getLanguageTypeName(999), null);

    const a0000 = textTypeMod.TextType.A0000;
    // Only Chinese loaded -> request English falls back to Chinese.
    commonText.CommonText[a0000] = ["中文A0000"];
    langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese);
    assert.equal(langUtils.getText(a0000, langConstants.LanguageType.English), "中文A0000");

    // Only English loaded -> Chinese active, request Spanish falls back to English.
    commonText.CommonText[a0000] = [undefined, "EnglishA0000"];
    langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese);
    assert.equal(langUtils.getText(a0000, langConstants.LanguageType.Spanish), "EnglishA0000");

    // Only Spanish loaded -> request Chinese falls back to Spanish via .find().
    commonText.CommonText[a0000] = [undefined, undefined, "EspañolA0000"];
    langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese);
    assert.equal(langUtils.getText(a0000, langConstants.LanguageType.Chinese), "EspañolA0000");

    // Missing in all loaded locales -> throws Lang_GetText_00.
    delete commonText.CommonText[a0000];
    assert.throws(
        () => langUtils.getText(a0000, langConstants.LanguageType.Chinese),
        err => err?.errorCode === clientErrMod.ClientErrorCode.Lang_GetText_00,
    );
});

test("changeLanguageType handles validation, same-lang, loaded-lang, async commit, latest-wins race, and failure rollback", async () => {
    const { map, storage } = createMemoryStorage();
    let spanishBehavior = "deferred";
    let spanishDeferred = createDeferred();

    const load = await loadInternalModules({
        window       : { URL, Number, GAME_VERSION : "Test", localStorage : storage },
        localStorage : undefined,
        fetch        : async url => {
            const lang = parseLocaleFromUrl(url);
            if (lang === 0) {
                return { ok : true, status : 200, json : async () => ({ [a0014] : "网络错误" }) };
            }
            if (lang === 1) {
                return { ok : true, status : 200, json : async () => ({ [a0014] : "Network error" }) };
            }
            if (lang === 2) {
                if (spanishBehavior === "deferred") {
                    return spanishDeferred.promise;
                }
                if (spanishBehavior === "fail") {
                    return { ok : false, status : 500, json : async () => ({}) };
                }
                return { ok : true, status : 200, json : async () => ({ [a0014] : "Error de red" }) };
            }
            return { ok : false, status : 404, json : async () => ({}) };
        },
    });

    const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
    const langUtils = await load(path.join(srcDir, "lang", "Utils.ts"));
    const langStore = await load(path.join(srcDir, "appSessions", "LangStore.ts"));
    const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));
    const localStorageMod = await load(path.join(srcDir, "localData", "Storage.ts"));
    const dispatcher = await load(path.join(srcDir, "notifications", "Dispatcher.ts"));
    const uiBridge = await load(path.join(srcDir, "uiBridges", "AppUiBridge.ts"));
    const textTypeMod = await load(path.join(srcDir, "lang", "TextType.ts"));
    const a0014 = textTypeMod.TextType.A0014;

    const dispatches = [];
    const onLangChanged = () => { dispatches.push(langUtils.getCurrentLanguageType()); };
    dispatcher.addEventListener("LanguageChanged", onLangChanged);
    const toasts = [];
    const unpatch = uiBridge.patchHandler({ showToast : msg => { toasts.push(msg); } });

    try {
        await commonText.ensureLanguageLoaded(langConstants.LanguageType.Chinese);
        await commonText.ensureLanguageLoaded(langConstants.LanguageType.English);
        langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese);
        localStorageMod.setLanguageType(langConstants.LanguageType.Chinese);

        // Invalid language type.
        assert.equal(await langUtils.changeLanguageType(99), false);
        assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Chinese);
        assert.equal(dispatches.length, 0);

        // Same language clears loadingLanguageType and short-circuits.
        langStore.setLoadingLanguageType(langConstants.LanguageType.Spanish);
        const storageBefore = map.get("TinyWarsStorage_Test_LanguageType");
        assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.Chinese), true);
        assert.equal(langStore.getSnapshot().loadingLanguageType, null);
        assert.equal(map.get("TinyWarsStorage_Test_LanguageType"), storageBefore);
        assert.equal(dispatches.length, 0);

        // Already-loaded language commits synchronously.
        assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.English), true);
        assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.English);
        assert.equal(localStorageMod.getLanguageType(), langConstants.LanguageType.English);
        assert.deepEqual(dispatches, [langConstants.LanguageType.English]);

        // Unloaded Spanish failure rolls back cleanly and shows toast in active language.
        langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese);
        localStorageMod.setLanguageType(langConstants.LanguageType.Chinese);
        dispatches.length = 0;
        toasts.length = 0;
        spanishBehavior = "fail";
        assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.Spanish), false);
        assert.equal(langStore.getSnapshot().loadingLanguageType, null);
        assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Chinese);
        assert.equal(localStorageMod.getLanguageType(), langConstants.LanguageType.Chinese);
        assert.equal(dispatches.length, 0);
        assert.deepEqual(toasts, ["网络错误"]);

        // Latest-wins race (stale rejection must not toast or clobber).
        toasts.length = 0;
        dispatches.length = 0;
        spanishBehavior = "deferred";
        spanishDeferred = createDeferred();
        const staleRejectPromise = langUtils.changeLanguageType(langConstants.LanguageType.Spanish);
        assert.equal(langStore.getSnapshot().loadingLanguageType, langConstants.LanguageType.Spanish);
        assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.English), true);
        assert.equal(langStore.getSnapshot().loadingLanguageType, null);
        spanishDeferred.resolve({ ok : false, status : 500, json : async () => ({}) });
        assert.equal(await staleRejectPromise, false);
        assert.equal(toasts.length, 0);
        assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.English);
        assert.equal(localStorageMod.getLanguageType(), langConstants.LanguageType.English);
        assert.deepEqual(dispatches, [langConstants.LanguageType.English]);

        // Latest-wins race (stale resolve keeps pack cached without overriding active language).
        dispatches.length = 0;
        spanishDeferred = createDeferred();
        const staleResolvePromise = langUtils.changeLanguageType(langConstants.LanguageType.Spanish);
        assert.equal(langStore.getSnapshot().loadingLanguageType, langConstants.LanguageType.Spanish);
        assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.Chinese), true);
        assert.equal(langStore.getSnapshot().loadingLanguageType, null);
        spanishDeferred.resolve({ ok : true, status : 200, json : async () => ({ [a0014] : "Error de red" }) });
        assert.equal(await staleResolvePromise, false);
        assert.equal(commonText.isLanguageLoaded(langConstants.LanguageType.Spanish), true);
        assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Chinese);
        assert.equal(localStorageMod.getLanguageType(), langConstants.LanguageType.Chinese);
        assert.deepEqual(dispatches, [langConstants.LanguageType.Chinese]);

        // Unloaded Spanish success (fresh module instance).
        const { storage : storage2 } = createMemoryStorage();
        const loadOk = await loadInternalModules({
            window       : { URL, Number, GAME_VERSION : "Test", localStorage : storage2 },
            localStorage : undefined,
            fetch        : async url => {
                const lang = parseLocaleFromUrl(url);
                if (lang === 2) {
                    return spanishDeferredOk.promise;
                }
                return { ok : true, status : 200, json : async () => ({ [a0014] : `err-${lang}` }) };
            },
        });
        const spanishDeferredOk = createDeferred();
        const langUtilsOk = await loadOk(path.join(srcDir, "lang", "Utils.ts"));
        const langStoreOk = await loadOk(path.join(srcDir, "appSessions", "LangStore.ts"));
        const langConstOk = await loadOk(path.join(srcDir, "lang", "Constants.ts"));
        const commonTextOk = await loadOk(path.join(srcDir, "lang", "CommonText.ts"));
        const storageOk = await loadOk(path.join(srcDir, "localData", "Storage.ts"));
        const dispOk = await loadOk(path.join(srcDir, "notifications", "Dispatcher.ts"));

        await commonTextOk.ensureLanguageLoaded(langConstOk.LanguageType.Chinese);
        await commonTextOk.ensureLanguageLoaded(langConstOk.LanguageType.English);
        langUtilsOk.setCurrentLanguageType(langConstOk.LanguageType.Chinese);
        storageOk.setLanguageType(langConstOk.LanguageType.Chinese);

        const dispatchesOk = [];
        const onChangeOk = () => { dispatchesOk.push(langUtilsOk.getCurrentLanguageType()); };
        dispOk.addEventListener("LanguageChanged", onChangeOk);
        try {
            const pEs = langUtilsOk.changeLanguageType(langConstOk.LanguageType.Spanish);
            assert.equal(langStoreOk.getSnapshot().loadingLanguageType, langConstOk.LanguageType.Spanish);
            assert.equal(langUtilsOk.getCurrentLanguageType(), langConstOk.LanguageType.Chinese);
            assert.equal(storageOk.getLanguageType(), langConstOk.LanguageType.Chinese);
            spanishDeferredOk.resolve({ ok : true, status : 200, json : async () => ({ [a0014] : "Error de red" }) });
            assert.equal(await pEs, true);
            assert.equal(langStoreOk.getSnapshot().loadingLanguageType, null);
            assert.equal(langUtilsOk.getCurrentLanguageType(), langConstOk.LanguageType.Spanish);
            assert.equal(storageOk.getLanguageType(), langConstOk.LanguageType.Spanish);
            assert.deepEqual(Array.from(langStoreOk.getSnapshot().loadedLanguages), [0, 1, 2]);
            assert.deepEqual(dispatchesOk, [langConstOk.LanguageType.Spanish]);
        } finally {
            dispOk.removeEventListener("LanguageChanged", onChangeOk);
        }
    } finally {
        unpatch();
        dispatcher.removeEventListener("LanguageChanged", onLangChanged);
    }
});

test("AppSessions_LangStore keeps loadedLanguages frozen and sorted ascending and deduplicates no-op updates", async () => {
    const load = await loadInternalModules();
    const langStore = await load(path.join(srcDir, "appSessions", "LangStore.ts"));
    langStore.reset();

    let notifications = 0;
    const unsub = langStore.subscribe(() => { ++notifications; });

    const s0 = langStore.getSnapshot();
    const s1 = langStore.markLanguageLoaded(2);
    assert.deepEqual(Array.from(s1.loadedLanguages), [2]);
    assert.equal(Object.isFrozen(s1.loadedLanguages), true);
    assert.equal(langStore.markLanguageLoaded(2), s1);

    const s2 = langStore.markLanguageLoaded(0);
    assert.deepEqual(Array.from(s2.loadedLanguages), [0, 2]);
    const s3 = langStore.markLanguageLoaded(1);
    assert.deepEqual(Array.from(s3.loadedLanguages), [0, 1, 2]);
    assert.equal(Object.isFrozen(s3.loadedLanguages), true);
    assert.equal(langStore.markLanguageLoaded(1), s3);

    const s4 = langStore.setLoadingLanguageType(2);
    assert.equal(langStore.setLoadingLanguageType(2), s4);
    assert.equal(notifications, 4);

    unsub();
    let afterReset = 0;
    langStore.subscribe(() => { ++afterReset; });
    assert.equal(langStore.reset(), s0);
    langStore.markLanguageLoaded(0);
    assert.equal(afterReset, 0);
    langStore.reset();
});

test("ErrorText has 196 unique trilingual entries, fixes guest_ mismatches, adds Common_RequestTooFrequent_0001, and enforces fallback chain", async () => {
    const registry = loadConstantMapsFromSources(srcDir);
    const errorTextPath = path.join(srcDir, "lang", "ErrorText.ts");
    const errorTextSource = readFileSync(errorTextPath, "utf8");
    const sf = ts.createSourceFile(errorTextPath, errorTextSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const seenKeys = new Map();
    let astEntryCount = 0;

    function visit(node) {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "ErrorText" && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
            for (const prop of node.initializer.properties) {
                assert.equal(ts.isPropertyAssignment(prop), true);
                assert.equal(ts.isComputedPropertyName(prop.name), true);
                const expr = prop.name.expression;
                assert.equal(ts.isPropertyAccessExpression(expr), true);
                assert.equal(ts.isPropertyAccessExpression(expr.expression), true);
                assert.equal(ts.isIdentifier(expr.expression.expression), true);
                const ns = expr.expression.expression.text;
                const member = expr.name.text;
                const value = registry.byNamespace.get(ns).values.get(member);
                assert.equal(Number.isInteger(value), true, `Unresolved key ${ns}.${member}`);
                assert.equal(seenKeys.has(value), false, `Duplicate ErrorText numeric key ${value}: ${seenKeys.get(value)} and ${member}`);
                seenKeys.set(value, member);
                ++astEntryCount;
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(sf);
    assert.equal(astEntryCount, 196);

    const load = await loadInternalModules();
    const errorTextMod = await load(errorTextPath);
    const langUtils = await load(path.join(srcDir, "lang", "Utils.ts"));
    const langConstants = await load(path.join(srcDir, "lang", "Constants.ts"));
    const commonText = await load(path.join(srcDir, "lang", "CommonText.ts"));
    const textTypeMod = await load(path.join(srcDir, "lang", "TextType.ts"));
    const serverErr = (await load(path.join(srcDir, "utils", "ServerErrorCode.ts"))).ServerErrorCode;

    const ErrorText = errorTextMod.ErrorText;
    assert.equal(Object.keys(ErrorText).length, 196);
    assert.deepEqual(Array.from(ErrorText[serverErr.NoError]), ["", "", ""]);

    for (const [key, entry] of Object.entries(ErrorText)) {
        assert.equal(Array.isArray(entry), true, `Key ${key} must be array`);
        assert.equal(entry.length, 3, `Key ${key} must have 3 locales`);
        if (Number(key) === serverErr.NoError) {
            continue;
        }
        for (let lang = 0; lang < 3; ++lang) {
            assert.equal(typeof entry[lang], "string", `Key ${key} lang ${lang} must be string`);
            assert.ok(entry[lang].trim().length > 0, `Key ${key} lang ${lang} must be non-empty`);
        }
    }

    const reg0001 = ErrorText[serverErr.ExeUserRegister_ExeWithSocket_0001];
    const reg0004 = ErrorText[serverErr.ExeUserRegister_ExeWithSocket_0004];
    const reg0006 = ErrorText[serverErr.ExeUserRegister_ExeWithSocket_0006];
    assert.match(reg0001[0], /账号.*guest_/);
    assert.match(reg0001[1], /account.*guest_/i);
    assert.match(reg0001[2], /cuenta.*guest_/i);
    assert.match(reg0004[0], /昵称.*guest_/);
    assert.match(reg0004[1], /nickname.*guest_/i);
    assert.match(reg0004[2], /apodo.*guest_/i);
    assert.notDeepEqual(reg0001, reg0006);
    assert.notDeepEqual(reg0004, reg0006);

    const tooFreq = ErrorText[serverErr.Common_RequestTooFrequent_0001];
    assert.ok(tooFreq);
    assert.ok(tooFreq.every(s => s.trim().length > 0));

    // Seed B0452 ("Error") and A0153 ("Unknown error") for getErrorText checks.
    commonText.CommonText[textTypeMod.TextType.B0452] = ["错误", "Error", "ErrorEs"];
    commonText.CommonText[textTypeMod.TextType.A0153] = ["未知错误", "Unknown error", "Error desconocido"];

    for (const lang of [langConstants.LanguageType.Chinese, langConstants.LanguageType.English, langConstants.LanguageType.Spanish]) {
        langUtils.setCurrentLanguageType(lang);
        assert.equal(langUtils.getErrorText(serverErr.NoError), "");
        const guestPriv = langUtils.getErrorText(serverErr.UserGuestPrivilege_0000);
        assert.equal(guestPriv, ErrorText[serverErr.UserGuestPrivilege_0000][lang]);
        assert.equal(guestPriv.includes(`${serverErr.UserGuestPrivilege_0000}:`), false);
    }

    langUtils.setCurrentLanguageType(langConstants.LanguageType.Spanish);
    assert.equal(
        langUtils.getErrorText(serverErr.Common_RequestTooFrequent_0001),
        `ErrorEs ${serverErr.Common_RequestTooFrequent_0001}: ${tooFreq[2]}`,
    );

    // Verify es -> en -> zh -> A0153 fallback order.
    const synthEn = 99999991;
    const synthZh = 99999992;
    const synthEmpty = 99999993;
    const synthMissing = 99999999;
    ErrorText[synthEn] = ["中文备选", "English fallback", ""];
    ErrorText[synthZh] = ["仅中文备选", "", ""];
    ErrorText[synthEmpty] = ["", "", ""];
    try {
        assert.equal(langUtils.getErrorText(synthEn), `ErrorEs ${synthEn}: English fallback`);
        assert.equal(langUtils.getErrorText(synthZh), `ErrorEs ${synthZh}: 仅中文备选`);
        assert.equal(langUtils.getErrorText(synthEmpty), `ErrorEs ${synthEmpty}: Error desconocido`);
        assert.equal(langUtils.getErrorText(synthMissing), `ErrorEs ${synthMissing}: Error desconocido`);
    } finally {
        delete ErrorText[synthEn];
        delete ErrorText[synthZh];
        delete ErrorText[synthEmpty];
    }
});

test("Helpers_Text.format supports all printf specifiers and safely degrades with Logger.warn on invalid inputs", async () => {
    const warnings = [];
    const mockConsole = {
        ...console,
        warn: (...args) => warnings.push(args),
    };
    const load = await loadInternalModules({
        console: mockConsole,
        window: { URL, Number, CLIENT_VERSION: "DEVELOP", console: mockConsole },
    });
    const helpersText = await load(path.join(srcDir, "helpers", "Text.ts"));
    const { format } = helpersText;

    assert.equal(format(), "");
    assert.equal(format(undefined), "");
    assert.equal(format("plain text"), "plain text");
    assert.equal(format("100%%"), "100%");
    assert.equal(format("%s-%d-%i", "hi", 3.9, -4.7), "hi-3--4");
    assert.equal(format("%.2f|%e|%.2e", 3.14159, 100, 1234.5), "3.14|1e+2|1.23e+3");
    assert.equal(format("%b|%c|%o|%u|%x|%X", 10, 65, 8, -7, 255, 255), "1010|A|10|7|ff|FF");
    assert.equal(format("%2$s-%1$d", 42, "ans"), "ans-42");
    assert.equal(format("%5d|%05d|%'_5s|%-5s|%.3s", 7, 7, "ab", "ab", "abcdef"), "    7|00007|___ab|ab   |abc");
    assert.equal(format(null), "");
    assert.equal(format(undefined), "");
    assert.equal(format("%+d|%+f|%+e|%+d", 5, 1.5, 10, -3), "+5|+1.5|+1e+1|-3");
    assert.equal(warnings.length, 0);

    for (const [label, args, expected, warnPattern] of [
        ["too few arguments", ["val=%s"], "val=%s", /too few arguments/],
        ["expecting number", ["num=%d", "abc"], "num=%d", /expecting number/],
        ["invalid format specifier", ["bad=%q", 1], "bad=%q", /invalid format sequence/],
        ["mixed lone percent", ["50% done %s", "ok"], "50% done ok", /invalid format sequence/],
        ["trailing lone percent", ["rate=100%"], "rate=100%", /invalid format sequence/],
        ["single percent", ["%"], "%", /invalid format sequence/],
        ["precision out of range for f", ["%.101f", 3.14], "%.101f", /precision out of range/],
        ["precision out of range for e mixed", ["%.101e and %s", 3.14, "ok"], "%.101e and ok", /precision out of range/],
        ["negative-looking precision degrades safely", ["%.-1f %s", "ok"], "%.-1f ok", /invalid format sequence/],
        ["undefined slot preserves literal and continues", ["a=%s, b=%s", undefined, "y"], "a=%s, b=y", /too few arguments/],
    ]) {
        warnings.length = 0;
        const actual = format(...args);
        assert.equal(actual, expected, `${label} output mismatch`);
        assert.ok(warnings.length >= 1, `${label} should emit Logger.warn`);
        assert.match(String(warnings[0][0]), warnPattern, `${label} warning message mismatch`);
    }
});

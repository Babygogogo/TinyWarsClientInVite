import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { loadInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(root, "src");

test("Wars_Utils aligns war name, password, comment, and SPM save slot comment validation with server GhWarMisc/GcWar", async () => {
    const load = await loadInternalModules();
    const warsUtils = await load(path.join(srcDir, "wars", "Utils.ts"));

    // War name: trimmed, non-empty, max 20.
    assert.equal(warsUtils.normalizeWarName("  Room Alpha  "), "Room Alpha");
    assert.equal(warsUtils.checkIsValidWarName(""), false);
    assert.equal(warsUtils.checkIsValidWarName("   "), false);
    assert.equal(warsUtils.checkIsValidWarName(" Alpha"), false);
    assert.equal(warsUtils.checkIsValidWarName("Alpha "), false);
    assert.equal(warsUtils.checkIsValidWarName("A".repeat(20)), true);
    assert.equal(warsUtils.checkIsValidWarName("A".repeat(21)), false);

    // War password: trimmed, non-empty, max 4; numeric helper checks 1..4 ASCII digits.
    assert.equal(warsUtils.normalizeWarPassword("  1234  "), "1234");
    assert.equal(warsUtils.checkIsValidWarPassword(""), false);
    assert.equal(warsUtils.checkIsValidWarPassword(" 12"), false);
    assert.equal(warsUtils.checkIsValidWarPassword("12 "), false);
    assert.equal(warsUtils.checkIsValidWarPassword("ab12"), true);
    assert.equal(warsUtils.checkIsValidWarPassword("1".repeat(4)), true);
    assert.equal(warsUtils.checkIsValidWarPassword("1".repeat(5)), false);

    assert.equal(warsUtils.checkIsNumericWarPassword(""), false);
    assert.equal(warsUtils.checkIsNumericWarPassword("7"), true);
    assert.equal(warsUtils.checkIsNumericWarPassword("1234"), true);
    assert.equal(warsUtils.checkIsNumericWarPassword("12345"), false);
    assert.equal(warsUtils.checkIsNumericWarPassword("12a4"), false);
    assert.equal(warsUtils.checkIsNumericWarPassword(" 123"), false);

    // War comment: trimmed, non-empty, max 50.
    assert.equal(warsUtils.normalizeWarComment("  gg hf  "), "gg hf");
    assert.equal(warsUtils.checkIsValidWarComment(""), false);
    assert.equal(warsUtils.checkIsValidWarComment("  hi"), false);
    assert.equal(warsUtils.checkIsValidWarComment("hi  "), false);
    assert.equal(warsUtils.checkIsValidWarComment("C".repeat(50)), true);
    assert.equal(warsUtils.checkIsValidWarComment("C".repeat(51)), false);

    // SPM save slot comment: allow empty, max 15.
    assert.equal(warsUtils.normalizeSpmSaveSlotComment("  turn 3  "), "turn 3");
    assert.equal(warsUtils.checkIsValidSpmSaveSlotComment(""), true);
    assert.equal(warsUtils.checkIsValidSpmSaveSlotComment("S".repeat(15)), true);
    assert.equal(warsUtils.checkIsValidSpmSaveSlotComment("S".repeat(16)), false);
});

test("Chat_Utils normalizes trim and CRLF/LF newlines and enforces empty / MaxMessageLength=200 boundaries", async () => {
    const load = await loadInternalModules();
    const chatUtils = await load(path.join(srcDir, "chat", "Utils.ts"));

    assert.equal(chatUtils.normalizeMessageContent("  hello\r\nworld\n!  "), "hello world !");
    assert.deepEqual({ ...chatUtils.validateMessageContent("   \r\n\t  ") }, {
        ok         : false,
        normalized : "",
        reason     : "empty",
    });
    assert.equal(chatUtils.checkIsValidMessageContent("   "), false);

    const exact200 = `  ${"a".repeat(99)}\r\n${"b".repeat(100)}  `;
    const okResult = chatUtils.validateMessageContent(exact200);
    assert.equal(okResult.ok, true);
    assert.equal(okResult.normalized.length, 200);
    assert.equal(okResult.normalized, `${"a".repeat(99)} ${"b".repeat(100)}`);
    assert.equal(chatUtils.checkIsValidMessageContent(exact200), true);

    const over201 = "x".repeat(201);
    assert.deepEqual({ ...chatUtils.validateMessageContent(over201) }, {
        ok         : false,
        normalized : over201,
        reason     : "tooLong",
    });
    assert.equal(chatUtils.checkIsValidMessageContent(over201), false);
});

test("AST guard: CommonWarBasicSettingsPage and ChatPanel delegate normalization/validation to Wars_Utils and Chat_Utils", () => {
    const parseTs = (relPath) => {
        const fullPath = path.join(srcDir, relPath);
        return ts.createSourceFile(fullPath, readFileSync(fullPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    };
    const collectCalls = (rootNode, objectName) => {
        const members = new Set();
        function scan(node) {
            if (
                ts.isCallExpression(node)
                && ts.isPropertyAccessExpression(node.expression)
                && ts.isIdentifier(node.expression.expression)
                && node.expression.expression.text === objectName
            ) {
                members.add(node.expression.name.text);
            }
            ts.forEachChild(node, scan);
        }
        scan(rootNode);
        return members;
    };

    const warSettingsSource = parseTs(path.join("common", "view", "CommonWarBasicSettingsPage.ts"));
    const warsUtilsCalls = collectCalls(warSettingsSource, "Wars_Utils");
    for (const fnName of [
        "normalizeWarName",
        "normalizeWarPassword",
        "normalizeWarComment",
        "normalizeSpmSaveSlotComment",
    ]) {
        assert.equal(warsUtilsCalls.has(fnName), true, `CommonWarBasicSettingsPage.ts must call Wars_Utils.${fnName}`);
    }

    const chatPanelSource = parseTs(path.join("chat", "view", "ChatPanel.ts"));
    let sendMethod = null;
    function findSendMethod(node) {
        if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "_onTouchedBtnSend") {
            sendMethod = node;
            return;
        }
        ts.forEachChild(node, findSendMethod);
    }
    findSendMethod(chatPanelSource);
    assert.ok(sendMethod && sendMethod.body, "Expected _onTouchedBtnSend in src/chat/view/ChatPanel.ts");

    const chatUtilsCalls = collectCalls(sendMethod.body, "Chat_Utils");
    assert.equal(chatUtilsCalls.has("validateMessageContent"), true, "_onTouchedBtnSend must call Chat_Utils.validateMessageContent");

    let passedNormalized = false;
    function findSendCall(node) {
        if (
            ts.isCallExpression(node)
            && ts.isPropertyAccessExpression(node.expression)
            && ts.isIdentifier(node.expression.expression)
            && node.expression.expression.text === "Chat_Gateway"
            && node.expression.name.text === "reqChatAddMessage"
            && node.arguments.length >= 1
        ) {
            const firstArg = node.arguments[0];
            if (ts.isPropertyAccessExpression(firstArg) && firstArg.name.text === "normalized") {
                passedNormalized = true;
            }
        }
        ts.forEachChild(node, findSendCall);
    }
    findSendCall(sendMethod.body);
    assert.equal(passedNormalized, true, "_onTouchedBtnSend must pass validation.normalized to Chat_Gateway.reqChatAddMessage");
});

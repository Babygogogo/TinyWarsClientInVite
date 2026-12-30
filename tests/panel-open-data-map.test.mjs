import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { loadInternalModules, loadLegacyInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const internalFile = path.join(root, "src", "internal.ts");
const internalLegacyFile = path.join(root, "src", "internalLegacy.ts");
const panelOpenDataMapFile = path.join(root, "src", "uiBridges", "PanelOpenDataMap.ts");

function extractKnownPanelIdsFromAst() {
    const sourceText = readFileSync(panelOpenDataMapFile, "utf8");
    const sourceFile = ts.createSourceFile(panelOpenDataMapFile, sourceText, ts.ScriptTarget.Latest, true);
    const panelIds = [];

    for (const statement of sourceFile.statements) {
        if (ts.isInterfaceDeclaration(statement) && statement.name.text === "KnownPanelOpenDataMap") {
            for (const member of statement.members) {
                assert.ok(
                    ts.isPropertySignature(member) && ts.isIdentifier(member.name),
                    `Expected identifier property signature in KnownPanelOpenDataMap, got: ${member.getText(sourceFile)}`,
                );
                panelIds.push(member.name.text);
            }
        }
    }

    return panelIds;
}

function createVirtualProgram(virtualFileName, virtualSource) {
    const config = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
    assert.equal(config.error, undefined);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
    const normalizedVirtual = path.resolve(virtualFileName);
    const compilerHost = ts.createCompilerHost(parsed.options);
    const origGetSourceFile = compilerHost.getSourceFile.bind(compilerHost);
    const origFileExists = compilerHost.fileExists.bind(compilerHost);
    const origReadFile = compilerHost.readFile.bind(compilerHost);

    compilerHost.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) => {
        if (path.resolve(fileName) === normalizedVirtual) {
            return ts.createSourceFile(normalizedVirtual, virtualSource, languageVersion, true);
        }
        return origGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile);
    };
    compilerHost.fileExists = fileName => path.resolve(fileName) === normalizedVirtual || origFileExists(fileName);
    compilerHost.readFile = fileName => path.resolve(fileName) === normalizedVirtual ? virtualSource : origReadFile(fileName);

    const program = ts.createProgram([...parsed.fileNames, normalizedVirtual], parsed.options, compilerHost);
    const virtualSourceFile = program.getSourceFile(normalizedVirtual);
    assert.ok(virtualSourceFile, "Expected virtual source file to be loaded into TS program");
    const diagnostics = ts.getPreEmitDiagnostics(program, virtualSourceFile);
    return diagnostics.map(diag => {
        const line = diag.file && diag.start != null
            ? diag.file.getLineAndCharacterOfPosition(diag.start).line + 1
            : 0;
        return {
            line    : line,
            code    : diag.code,
            message : ts.flattenDiagnosticMessageText(diag.messageText, " "),
        };
    });
}

test("KnownPanelOpenDataMap declares 134 unique panel IDs, is exported from Core, and aligns with GamePanels_Dict", async () => {
    const panelIds = extractKnownPanelIdsFromAst();
    assert.equal(panelIds.length, 134, `Expected 134 panels in KnownPanelOpenDataMap, got ${panelIds.length}`);
    assert.equal(new Set(panelIds).size, 134, "Expected all 134 panel IDs in KnownPanelOpenDataMap to be unique");

    const loadCore = await loadInternalModules();
    const internal = await loadCore(internalFile);
    assert.ok("UiBridges_PanelOpenDataMap" in internal, "Expected UiBridges_PanelOpenDataMap in Core barrel");

    const loadLegacy = await loadLegacyInternalModules({
        window : {
            URL          : URL,
            Number       : Number,
            GAME_VERSION : "Dor",
        },
    });
    const internalLegacy = await loadLegacy(internalLegacyFile);
    const dict = internalLegacy.GamePanels_Dict.getDict();

    for (const panelId of panelIds) {
        assert.ok(panelId in dict, `Known panel ID missing from GamePanels_Dict: ${panelId}`);
        assert.equal(dict[panelId].panelId, panelId, `Expected dict.${panelId}.panelId to match key`);
    }
});

test("PanelOverrideRegistry overloads accept valid known/unlisted/dynamic calls and reject mismatched types", () => {
    const virtualFile = path.join(root, "src", "__phase3_type_check_positive__.ts");
    const positiveDiagnostics = createVirtualProgram(virtualFile, `
import {
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_BwTypes,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Tiles_Tile,
    type Units_Unit,
} from "./internal.ts";

UiBridges_PanelOverrideRegistry.registerOverride("CommonAlertPanel", {
    open(data, ctx) {
        const title: string = data.getTitle();
        const content: string = data.getContent();
        ctx.notifyClosed();
        void title;
        void content;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("CommonErrorPanel", {
    open(data) {
        const content: string = data.content;
        data.callback?.();
        void content;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("BwBeginTurnPanel", {
    open(data) {
        const nickname: string = data.nickname;
        data.callbackOnFinish();
        void nickname;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("BwUnitActionsPanel", {
    open(data) {
        const war: BaseWar_Model_War.War = data.war;
        const dest: AuxiliaryTypes_GridIndex.GridIndex = data.destination;
        const actions: BaseWar_Model_BwTypes.DataForUnitAction[] = data.actionList;
        void war;
        void dest;
        void actions;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("RlwRunSummaryPanel", {
    open(data) {
        if (data != null) {
            const eligible: boolean | null | undefined = data.isLeaderboardEligible;
            void eligible;
        }
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("LobbyPanel", {
    open() {},
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("McrMainMenuPanel", {
    open() {},
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("MpwJoinRoomListPanel", {
    open(data) {
        const roomType: number = data.preferredRoomType;
        const filter = data.filter;
        void roomType;
        void filter;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("McrRoomInfoPanel", {
    open(data) {
        const roomId: number = data.roomId;
        void roomId;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("McrCreateMapListPanel", {
    open(data) {
        const usePrev: boolean = data.usePreviousFilter;
        const usePrevPage: boolean = data.usePreviousPageIndex;
        void usePrev;
        void usePrevPage;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("McrCreateSettingsPanel", {
    open(data) {
        const creator = data.roomCreator;
        void creator;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("ScrCreateSettingsPanel", {
    open(data) {
        const creator = data.warCreator;
        void creator;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("AtrPreviewMapListPanel", {
    open(data) {
        const tourneyId: number = data.tourneyId;
        void tourneyId;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("WwMakeRequestWarsPanel", {
    open(data) {
        const filter = data.filter;
        void filter;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("CampaignCreateMapsPanel", {
    open(data) {
        const campaignId: number = data.campaignId;
        void campaignId;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("RlwCampPanel", {
    open() {},
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("UserSettingsPanel", {
    open() {},
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("UserWarHistoryPanel", {
    open(data) {
        const userId: number = data.userId;
        const historyType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType = data.historyType;
        void userId;
        void historyType;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("CommonDamageCalculatorPanel", {
    open(data) {
        const war: BaseWar_Model_War.War | null = data.war;
        const needRevise: boolean = data.needReviseWeaponType;
        if (data.data != null) {
            const gameConfig: GameConfigs_GameConfig.GameConfig = data.data.gameConfig;
            const weatherType: number = data.data.weatherType;
            void gameConfig;
            void weatherType;
        }
        void war;
        void needRevise;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("CommonGameChartPanel", {
    open(data) {
        const raw: Record<never, never> = data;
        void raw;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("BwTileDetailPanel", {
    open(data) {
        const tile: Tiles_Tile.Tile = data.tile;
        data.callbackForAddUnit?.();
        void tile;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("BwUnitListPanel", {
    open(data) {
        const war: BaseWar_Model_War.War = data.war;
        const moveCb: (unit: Units_Unit.Unit) => void = data.callbackForMoveCursor;
        const selectCb: (unit: Units_Unit.Unit) => void = data.callbackForSelectUnit;
        void war;
        void moveCb;
        void selectCb;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride("SoundsSettingsPanel", {
    open() {},
    close() {},
});

declare const sampleTile: Tiles_Tile.Tile;
void UiBridges_LegacyRuntime.openLegacyPanel("LobbyPanel");
void UiBridges_LegacyRuntime.openLegacyPanel("UserSettingsPanel");
void UiBridges_LegacyRuntime.openLegacyPanel("RlwRunSummaryPanel");
void UiBridges_LegacyRuntime.openLegacyPanel("RlwRunSummaryPanel", { isLeaderboardEligible : true });
void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel", {});
void UiBridges_LegacyRuntime.openLegacyPanel("UserPanel", { userId : 123 });
void UiBridges_LegacyRuntime.openLegacyPanel("BwTileDetailPanel", { tile : sampleTile, callbackForAddUnit : null });
void UiBridges_LegacyRuntime.openLegacyPanel("CommonDamageCalculatorPanel", { war : null, data : null, needReviseWeaponType : false });

UiBridges_PanelOverrideRegistry.registerOverride("UnlistedFuturePanel", {
    open(data: { custom : number }) {
        const value: number = data.custom;
        void value;
    },
    close() {},
});

UiBridges_PanelOverrideRegistry.registerOverride<{ custom : number }>("UnlistedFuturePanel", {
    open(data) {
        const value: number = data.custom;
        void value;
    },
    close() {},
});

declare const dynamicPanelId: string;
UiBridges_PanelOverrideRegistry.registerOverride(dynamicPanelId, {
    open(data) {
        const raw: unknown = data;
        void raw;
    },
    close() {},
});

void UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel");
void UiBridges_PanelOverrideRegistry.hasOverride("ArbitraryCustomPanel");
void UiBridges_PanelOverrideRegistry.getOverride("LobbyPanel");
void UiBridges_PanelOverrideRegistry.getOverride("ArbitraryCustomPanel");
void UiBridges_PanelOverrideRegistry.unregisterOverride("UserPanel");
void UiBridges_PanelOverrideRegistry.unregisterOverride("ArbitraryCustomPanel");
`);
    assert.deepEqual(positiveDiagnostics, [], `Expected 0 diagnostics for valid calls, got:\n${JSON.stringify(positiveDiagnostics, null, 2)}`);

    const dictAlignmentFile = path.join(root, "src", "__phase3_type_check_dict_alignment__.ts");
    const dictAlignmentDiagnostics = createVirtualProgram(dictAlignmentFile, `
import type { GamePanels_Dict, GamePanels_Types, UiBridges_PanelOpenDataMap } from "./internalLegacy.ts";
type PanelDict = ReturnType<typeof GamePanels_Dict.getDict>;
type ExtractOpenData<P> = P extends GamePanels_Types.PanelConfig<infer T> ? T : never;
type CheckMapToDict = {
    [K in UiBridges_PanelOpenDataMap.KnownPanelId] :
        UiBridges_PanelOpenDataMap.PanelOpenData<K> extends ExtractOpenData<PanelDict[K]> ? true : never;
};
type CheckDictToMap = {
    [K in UiBridges_PanelOpenDataMap.KnownPanelId] :
        ExtractOpenData<PanelDict[K]> extends UiBridges_PanelOpenDataMap.PanelOpenData<K> ? true : never;
};
type AssertAllTrue<T extends Record<string, true>> = T;
export type _VerifyMapToDict = AssertAllTrue<CheckMapToDict>;
export type _VerifyDictToMap = AssertAllTrue<CheckDictToMap>;
`);
    assert.deepEqual(
        dictAlignmentDiagnostics,
        [],
        `Expected 0 diagnostics for bidirectional KnownPanelOpenDataMap <-> GamePanels_Dict alignment, got:\n${JSON.stringify(dictAlignmentDiagnostics, null, 2)}`,
    );

    const negativeCases = [
        {
            name : "wrong openData type on CommonAlertPanel",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
UiBridges_PanelOverrideRegistry.registerOverride("CommonAlertPanel", {
    open(data: number) {
        void data;
    },
    close() {},
});
`,
        },
        {
            name : "non-void openData on LobbyPanel",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
UiBridges_PanelOverrideRegistry.registerOverride("LobbyPanel", {
    open(data: { unexpected : boolean }) {
        void data;
    },
    close() {},
});
`,
        },
        {
            name : "nonexistent property on inferred UserPanel openData",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
UiBridges_PanelOverrideRegistry.registerOverride("UserPanel", {
    open(data) {
        void data.nonExistentField;
    },
    close() {},
});
`,
        },
        {
            name : "mismatched PanelOverrideHandler variable passed to BwBeginTurnPanel",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
const wrongHandler: UiBridges_PanelOverrideRegistry.PanelOverrideHandler<{ wrong : true }> = {
    open() {},
    close() {},
};
UiBridges_PanelOverrideRegistry.registerOverride("BwBeginTurnPanel", wrongHandler);
`,
        },
        {
            name : "wrong roomId type on McrRoomInfoPanel",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
UiBridges_PanelOverrideRegistry.registerOverride("McrRoomInfoPanel", {
    open(data: { roomId : string }) {
        void data;
    },
    close() {},
});
`,
        },
        {
            name : "wrong creator property on ScrCreateSettingsPanel",
            code : `
import { UiBridges_PanelOverrideRegistry } from "./internal.ts";
UiBridges_PanelOverrideRegistry.registerOverride("ScrCreateSettingsPanel", {
    open(data) {
        void data.roomCreator;
    },
    close() {},
});
`,
        },
        {
            name : "missing required openData on openLegacyPanel(UserPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("UserPanel");
`,
        },
        {
            name : "wrong openData on openLegacyPanel(CommonDamageCalculatorPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("CommonDamageCalculatorPanel", { war : null, data : null, needReviseWeaponType : "nope" });
`,
        },
        {
            name : "invalid argument on openLegacyPanel(UserSettingsPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("UserSettingsPanel", { unexpected : true });
`,
        },
        {
            name : "missing argument on openLegacyPanel(CommonGameChartPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel");
`,
        },
        {
            name : "null argument on openLegacyPanel(CommonGameChartPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel", null);
`,
        },
        {
            name : "undefined argument on openLegacyPanel(CommonGameChartPanel)",
            code : `
import { UiBridges_LegacyRuntime } from "./internal.ts";
void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel", undefined);
`,
        },
    ];

    for (const testCase of negativeCases) {
        const negDiagnostics = createVirtualProgram(
            path.join(root, "src", "__phase3_type_check_negative__.ts"),
            testCase.code,
        );
        assert.ok(
            negDiagnostics.length > 0,
            `Expected TypeScript error for negative case "${testCase.name}", but got 0 diagnostics`,
        );
    }
});

test("Core-only PanelOverrideRegistry supports runtime registration for known and unlisted panels", async () => {
    const loadCore = await loadInternalModules();
    const internal = await loadCore(internalFile);
    const registry = internal.UiBridges_PanelOverrideRegistry;

    registry.resetForTest();
    try {
        const alertHandler = { open : () => {}, close : () => {} };
        const lobbyHandler = { open : () => {}, close : () => {} };
        const actionsHandler = { open : () => {}, close : () => {} };
        const unlistedHandler = { open : () => {}, close : () => {} };
        const replacementHandler = { open : () => {}, close : () => {} };

        const unregAlert = registry.registerOverride("CommonAlertPanel", alertHandler);
        const unregLobby = registry.registerOverride("LobbyPanel", lobbyHandler);
        const unregActions = registry.registerOverride("BwUnitActionsPanel", actionsHandler);
        const unregUnlisted = registry.registerOverride("UnlistedFuturePanel", unlistedHandler);

        assert.equal(registry.hasOverride("CommonAlertPanel"), true);
        assert.equal(registry.getOverride("CommonAlertPanel"), alertHandler);
        assert.equal(registry.hasOverride("LobbyPanel"), true);
        assert.equal(registry.getOverride("LobbyPanel"), lobbyHandler);
        assert.equal(registry.hasOverride("BwUnitActionsPanel"), true);
        assert.equal(registry.getOverride("BwUnitActionsPanel"), actionsHandler);
        assert.equal(registry.hasOverride("UnlistedFuturePanel"), true);
        assert.equal(registry.getOverride("UnlistedFuturePanel"), unlistedHandler);

        assert.throws(
            () => registry.registerOverride("CommonAlertPanel", replacementHandler),
            /duplicate override for panelId: CommonAlertPanel/,
        );

        unregAlert();
        const unregAlert2 = registry.registerOverride("CommonAlertPanel", replacementHandler);
        unregAlert();
        assert.equal(registry.getOverride("CommonAlertPanel"), replacementHandler);

        assert.equal(registry.unregisterOverride("LobbyPanel"), true);
        assert.equal(registry.hasOverride("LobbyPanel"), false);
        assert.equal(registry.unregisterOverride("LobbyPanel"), false);

        unregAlert2();
        unregLobby();
        unregActions();
        unregUnlisted();

        assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), []);
    } finally {
        registry.resetForTest();
    }
});

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AuxiliaryTypes_AuxiliaryTypes,
    Common_Model_CommonModel,
    Cos_Constants,
    CoSkills_Constants,
    ForceSkins_Constants,
    GameConfigs_Provider,
    GameVersions_Utils,
    Graphics_Constants,
    type GameConfigs_GameConfig,
    Helpers_GameFlow,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Leaderboard_Model_LeaderboardModel,
    NormalMap_Model_NormalMapModel,
    Notifications_Dispatcher,
    ReplayWar_Model_RwModel,
    Tiles_Constants_Common,
    Tiles_Constants_MapWeapon,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Units_Constants,
    Users_Model,
    Users_Proxy,
    VisualAssets_SpriteManifest,
    WarTypes_Constants,
} from "../../src/internal.ts";
import { CoSkillDescCfg } from "../../src/proto/schema/CommonProto/Config/CoSkillDescCfg.ts";
import { S as CoStatisticsResponse } from "../../src/proto/schema/CommonProto/NetMessage/MsgCommonGetCoStatistics/S.ts";
import { S as OnlineUserIdsResponse } from "../../src/proto/schema/CommonProto/NetMessage/MsgUserGetOnlineUserIdArray/S.ts";
import { S as UsersByNicknameResponse } from "../../src/proto/schema/CommonProto/NetMessage/MsgUserGetUsersByNickname/S.ts";
import { S as SetRelationResponse } from "../../src/proto/schema/CommonProto/NetMessage/MsgUserSetRelation/S.ts";
import { UserBriefInfo } from "../../src/proto/schema/CommonProto/User/UserBriefInfo.ts";
import { UserPublicInfo } from "../../src/proto/schema/CommonProto/User/UserPublicInfo.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../src/react/bridge/ReactPanelRegistry.ts";
import {
    CoEyeFrame,
    CoEyeThumbnail,
    PROFILE_SLICE_ID,
    ProfileSliceOverlayHost,
    TileLayersSprite,
    UnitSprite,
    installProfileSlice,
    resetCoStatisticsFilterForTest,
    resetProfileSliceStoreForTest,
} from "../../src/react/features/profile/index.ts";
import {
    SETTINGS_SLICE_ID,
    SettingsSliceOverlayHost,
    installSettingsSlice,
    resetSettingsSliceStoreForTest,
} from "../../src/react/features/settings/index.ts";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0031, "Search User"],
        [Lang_TextType.TextType.B0044, "Full"],
        [Lang_TextType.TextType.B0060, "Score"],
        [Lang_TextType.TextType.B0088, "Loading"],
        [Lang_TextType.TextType.B0120, "All"],
        [Lang_TextType.TextType.B0132, "Filter"],
        [Lang_TextType.TextType.B0140, "CO Info"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0145, "Choose CO"],
        [Lang_TextType.TextType.B0151, "Online Users"],
        [Lang_TextType.TextType.B0153, "Mode"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0164, "Board Cost"],
        [Lang_TextType.TextType.B0165, "Zone Radius"],
        [Lang_TextType.TextType.B0166, "Zone Expansion"],
        [Lang_TextType.TextType.B0167, "Energy Cost"],
        [Lang_TextType.TextType.B0175, "Nickname"],
        [Lang_TextType.TextType.B0194, "Registered"],
        [Lang_TextType.TextType.B0195, "Last Login"],
        [Lang_TextType.TextType.B0196, "Online Time"],
        [Lang_TextType.TextType.B0197, "Login Count"],
        [Lang_TextType.TextType.B0201, "History"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0224, "User Info"],
        [Lang_TextType.TextType.B0225, "Map"],
        [Lang_TextType.TextType.B0236, "Online Players"],
        [Lang_TextType.TextType.B0252, "Games"],
        [Lang_TextType.TextType.B0278, "No Data"],
        [Lang_TextType.TextType.B0327, "Server Status"],
        [Lang_TextType.TextType.B0334, "Damage"],
        [Lang_TextType.TextType.B0340, "Move"],
        [Lang_TextType.TextType.B0341, "Cost"],
        [Lang_TextType.TextType.B0351, "Move Cost"],
        [Lang_TextType.TextType.B0352, "Defense"],
        [Lang_TextType.TextType.B0359, "Global Bonus"],
        [Lang_TextType.TextType.B0371, "Diver"],
        [Lang_TextType.TextType.B0383, "Chat"],
        [Lang_TextType.TextType.B0391, "Reset"],
        [Lang_TextType.TextType.B0404, "MRW Leaderboard"],
        [Lang_TextType.TextType.B0415, "Rank STD"],
        [Lang_TextType.TextType.B0416, "Rank FOG"],
        [Lang_TextType.TextType.B0423, "Basic"],
        [Lang_TextType.TextType.B0425, "COs"],
        [Lang_TextType.TextType.B0435, "Unranked"],
        [Lang_TextType.TextType.B0436, "Leaderboards"],
        [Lang_TextType.TextType.B0438, "Fog"],
        [Lang_TextType.TextType.B0457, "Change Log"],
        [Lang_TextType.TextType.B0460, "GM Privilege"],
        [Lang_TextType.TextType.B0520, "Switch"],
        [Lang_TextType.TextType.B0548, "STD Stats"],
        [Lang_TextType.TextType.B0549, "FOG Stats"],
        [Lang_TextType.TextType.B0550, "Win"],
        [Lang_TextType.TextType.B0551, "Lose"],
        [Lang_TextType.TextType.B0552, "Draw"],
        [Lang_TextType.TextType.B0553, "Rate"],
        [Lang_TextType.TextType.B0557, "Free"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0576, "Passive"],
        [Lang_TextType.TextType.B0577, "Power"],
        [Lang_TextType.TextType.B0578, "Super Power"],
        [Lang_TextType.TextType.B0599, "Type"],
        [Lang_TextType.TextType.B0602, "Refresh"],
        [Lang_TextType.TextType.B0606, "Ban"],
        [Lang_TextType.TextType.B0610, "Ranked"],
        [Lang_TextType.TextType.B0611, "Min Turn"],
        [Lang_TextType.TextType.B0614, "SPM"],
        [Lang_TextType.TextType.B0621, "Max Turn"],
        [Lang_TextType.TextType.B0640, "ID"],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0677, "Offline"],
        [Lang_TextType.TextType.B0687, "Min Score"],
        [Lang_TextType.TextType.B0692, "Primary"],
        [Lang_TextType.TextType.B0693, "Secondary"],
        [Lang_TextType.TextType.B0694, "Attack"],
        [Lang_TextType.TextType.B0695, "Defend"],
        [Lang_TextType.TextType.B0696, "Range"],
        [Lang_TextType.TextType.B0697, "Direct"],
        [Lang_TextType.TextType.B0698, "Cargo"],
        [Lang_TextType.TextType.B0710, "Replay"],
        [Lang_TextType.TextType.B0776, "Any"],
        [Lang_TextType.TextType.B0819, "SPM Score"],
        [Lang_TextType.TextType.B0839, "Art"],
        [Lang_TextType.TextType.B0840, "Data"],
        [Lang_TextType.TextType.B0863, "Max Score"],
        [Lang_TextType.TextType.B0876, "Stats"],
        [Lang_TextType.TextType.B0877, "Total"],
        [Lang_TextType.TextType.B0899, "Terrain"],
        [Lang_TextType.TextType.B0900, "Game Chart"],
        [Lang_TextType.TextType.B0906, "My War Room"],
        [Lang_TextType.TextType.B0912, "Unranked History"],
        [Lang_TextType.TextType.B0917, "Last Active"],
        [Lang_TextType.TextType.B0941, "Include Mirror"],
        [Lang_TextType.TextType.B0948, "Show Deprecated"],
        [Lang_TextType.TextType.B0978, "Tutorial"],
        [Lang_TextType.TextType.B0997, "Following"],
        [Lang_TextType.TextType.B0998, "Not Following"],
        [Lang_TextType.TextType.B0999, "Follow"],
        [Lang_TextType.TextType.B1000, "Block"],
        [Lang_TextType.TextType.B1001, "Relations"],
        [Lang_TextType.TextType.B1011, "Versus"],
        [Lang_TextType.TextType.B1012, "Unranked"],
        [Lang_TextType.TextType.B1022, "Auto Tourney"],
        [Lang_TextType.TextType.B1029, "Previous"],
        [Lang_TextType.TextType.B1030, "Next"],
        [Lang_TextType.TextType.B1074, "Pick"],
        [Lang_TextType.TextType.B1075, "Ranked"],
        [Lang_TextType.TextType.B1076, "CO Statistics"],
        [Lang_TextType.TextType.B1130, "Visible"],
        [Lang_TextType.TextType.B1215, "Description"],
        [Lang_TextType.TextType.B1249, "Click twice to confirm"],
        [Lang_TextType.TextType.B1267, "DoR Bar"],
        [Lang_TextType.TextType.B1268, "CO Type"],
        [Lang_TextType.TextType.B1269, "DoR"],
        [Lang_TextType.TextType.B1270, "Trilogy"],
        [Lang_TextType.TextType.B1271, "Tri Bar"],
        [Lang_TextType.TextType.B1272, "Max Energy"],
        [Lang_TextType.TextType.B1273, "Skill Type"],
        [Lang_TextType.TextType.B1279, "System"],
        [Lang_TextType.TextType.B1328, "STD"],
        [Lang_TextType.TextType.B1329, "FOG"],
        [Lang_TextType.TextType.B1474, "Energy"],
        [Lang_TextType.TextType.A0040, "Loading..."],
        [Lang_TextType.TextType.A0052, "Capture help"],
        [Lang_TextType.TextType.A0086, "Income help"],
        [Lang_TextType.TextType.A0088, "Defense help"],
        [Lang_TextType.TextType.A0275, "Copy failed"],
        [Lang_TextType.TextType.A0312, "Filter help"],
        [Lang_TextType.TextType.A0375, "Follow help"],
        [Lang_TextType.TextType.A0376, "Block help"],
        [Lang_TextType.TextType.A0377, "Relation updated"],
        [Lang_TextType.TextType.A0813, "Board cost help"],
        [Lang_TextType.TextType.A0814, "Zone radius help"],
        [Lang_TextType.TextType.A0815, "Zone expansion help"],
        [Lang_TextType.TextType.A0816, "Max energy help"],
        [Lang_TextType.TextType.A0817, "Energy type help"],
        [Lang_TextType.TextType.A0818, "Tri energy bar help"],
        [Lang_TextType.TextType.A0819, "Skill type help"],
        [Lang_TextType.TextType.A0834, "Search Range"],
        [Lang_TextType.TextType.A0839, "Nickname copied"],
        [Lang_TextType.TextType.A0874, "DoR energy bar help"],
        [Lang_TextType.TextType.A0903, "CO stats help"],
        [Lang_TextType.TextType.A0953, "View replays for this CO?"],
        [Lang_TextType.TextType.F0009, "User: {0}"],
        [Lang_TextType.TextType.F0117, "DoR gain {0} {1}"],
        [Lang_TextType.TextType.F0134, "Tri gain {0} {1}"],
        [Lang_TextType.TextType.F0146, "Please input {0}"],
        [Lang_TextType.TextType.R0004, "CO help"],
        [Lang_TextType.TextType.Units, "Units"],
        [Lang_TextType.TextType.Hp, "HP"],
        [Lang_TextType.TextType.Fuel, "Fuel"],
        [Lang_TextType.TextType.ProductionMaterial, "Production Material"],
        [Lang_TextType.TextType.RepairableUnits, "Repairable Units"],
        [Lang_TextType.TextType.VisionRange, "Vision"],
        [Lang_TextType.TextType.Income, "Income"],
        [Lang_TextType.TextType.CapturePoint, "Capture"],
        [Lang_TextType.TextType.EndTime, "End Time"],
        [Lang_TextType.TextType.Yes, "Yes"],
        [Lang_TextType.TextType.No, "No"],
        [Lang_TextType.TextType.UserOnlineStateAway, "Away"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function seedAuthUser(options?: { userId?: number; isAdmin?: boolean; following?: number[]; blocking?: number[] }): void {
    AppSessions_AuthUserStore.applyProjection({
        auth: {
            isLoggedIn: true,
            userId: options?.userId ?? 1000001,
            account: "self",
            isSilentAccount: false,
        },
        profile: {
            nickname: "SelfUser",
            avatarId: 1,
            emailAddress: null,
            unverifiedEmailAddress: null,
            emailVerificationEndTimestamp: null,
            showMedalIdArray: [],
            discordInfo: null,
        },
        privileges: {
            isAdmin: options?.isAdmin ?? false,
            isMapCommittee: false,
            isChangeLogEditor: false,
            isChatManager: false,
            isAutoTourneyCommittee: false,
            isCampaignManager: false,
            isRogueLikeManager: false,
        },
        relations: {
            followingUserIdArray: options?.following ?? [],
            blockingUserIdArray: options?.blocking ?? [],
            favoriteReplayIdArray: [],
        },
        settings: {
            textureVersion: 0,
            isSetPathMode: false,
            isShowGridBorder: false,
            isAutoScrollMap: false,
            isUnitFlickeringOnFullEnergy: true,
            isReplayResultVisible: true,
            canAcceptNotFollowingMessages: false,
            unitMoveAniSpeedMultiplierPct: 100,
            isScreenVibrationEnabled: true,
            lobbyBgmCode: 10000,
            mapEditorBgmCode: 10100,
            mapEditorAutoSaveTime: null,
            opacitySettings: null,
        },
    });
}

function createFakeGameConfig(): GameConfigs_GameConfig.GameConfig {
    const textById: Record<number, string> = {
        1: "Infantry",
        2: "Plain",
        3: "Meteor",
        4: "Foot",
        5: "InfantryMove",
    };
    const dorCo = {
        getCoId: () => 101,
        getCoCategoryId: () => 1,
        getImage: () => 1,
        getName: () => "DorHero",
        getDisplayCategoryId: () => Cos_Constants.DisplayCategoryArray[0],
        getForce: () => Cos_Constants.ForceArray[0],
        getBoardCostPercentage: () => 40,
        getZoneRadius: () => 2,
        getZoneExpansionEnergyList: () => [20, 40],
        getCoEnergyRequirementParams: () => [100, 10],
        getArtDesigner: () => "ArtistA",
        getDataDesigner: () => "DesignerA",
        getPassiveSkillIds: () => [1],
        getPowerSkillIds: () => [2],
        getSuperPowerSkillIds: () => [],
        getPowerEnergy: () => 100,
        getSuperPowerEnergy: () => null,
        getIsEnabledForMrwAndAtw: () => true,
        getMaxEnergy: () => 100,
        getEnergyBarCode: () => 0,
    };
    const triCo = {
        getCoId: () => 201,
        getCoCategoryId: () => 2,
        getImage: () => 2,
        getName: () => "TriHero",
        getDisplayCategoryId: () => Cos_Constants.DisplayCategoryArray[0],
        getForce: () => Cos_Constants.ForceArray[0],
        getBoardCostPercentage: () => 50,
        getZoneRadius: () => 1,
        getZoneExpansionEnergyList: () => [30],
        getCoEnergyRequirementParams: () => [3, 6],
        getArtDesigner: () => "ArtistB",
        getDataDesigner: () => "DesignerB",
        getPassiveSkillIds: () => [3],
        getPowerSkillIds: () => [4],
        getSuperPowerSkillIds: () => [5],
        getPowerEnergy: () => 3,
        getSuperPowerEnergy: () => 6,
        getIsEnabledForMrwAndAtw: () => false,
        getMaxEnergy: () => 6,
        getEnergyBarCode: () => 1,
    };
    const coMap = new Map<number, typeof dorCo>([[101, dorCo], [201, triCo]]);

    const unitCfg1 = {
        getNameTextId: () => 1,
        getMaxHp: () => 100,
        getProductionCost: () => 1000,
        getEnergyPerNormalizedHp: () => 10,
        getFuelConsumptionPerTurn: () => 0,
        getMoveRange: () => 3,
        getMoveTypeId: () => 1,
        getMaxFuel: () => 99,
        getMinAttackRange: () => 1,
        getMaxAttackRange: () => 1,
        getCanAttackAfterMove: () => true,
        getVisionRange: () => 2,
        getPrimaryWeaponMaxAmmo: () => null,
        getMaxBuildMaterial: () => null,
        getMaxProduceMaterial: () => null,
        getProduceUnitTypeId: () => null,
        getFlareMaxAmmo: () => null,
        getDiveCfg: () => null,
        getMaxLoadUnitsCount: () => null,
        getLoadUnitCategoryId: () => null,
        getArmorTypeId: () => 1,
    };

    const plainTileCfg = {
        getNameTextId: () => 2,
        getTileTypeId: () => 1,
        getToTileBaseTypeId: () => 1,
        getToTileObjectTypeId: () => -1,
        getDefenseUnitCategoryId: () => 1,
        getDefenseAmount: () => 1,
        getIncomePerTurn: () => 0,
        getVisionRange: () => 0,
        getIsVisionEnabledForAllPlayers: () => false,
        getMaxCapturePoint: () => null,
        getHideUnitCategoryId: () => null,
        getIsDefeatedOnCapture: () => false,
        getProduceUnitCategoryId: () => 0,
        getGlobalAttackBonus: () => 0,
        getGlobalDefenseBonus: () => 0,
        getRepairUnitCategoryId: () => Units_Constants.CategoryId.None,
        getRepairAmount: () => null,
        getBlockEnemyUnitCategoryId: () => null,
        getCoBoardUnitCategoryId: () => null,
        getMaxHp: () => null,
        getMaxBuildPoint: () => null,
        getMapWeaponTypeId: () => Tiles_Constants_MapWeapon.TypeId.None,
        getArmorTypeId: () => 1,
    };

    const hpTileCfg = {
        ...plainTileCfg,
        getNameTextId: () => 3,
        getTileTypeId: () => 2,
        getMaxHp: () => 100,
    };

    const coSkillDescMap = new Map<number, CoSkillDescCfg>([
        [101, CoSkillDescCfg.fromJson({
            coId: 101,
            d2d0: ["被动中文"],
            d2d1: ["Passive EN"],
            d2d2: ["Pasiva ES"],
            p0: ["主动中文"],
            p1: ["Power EN"],
            p2: ["Poder ES"],
            sp0: ["超必杀中文"],
            sp1: ["Super Power EN"],
            sp2: ["Superpoder ES"],
            d2dExtra0: [],
            d2dExtra1: [],
            d2dExtra2: [],
            pExtra0: ["额外主动1", "额外主动2"],
            pExtra1: ["Extra power detail 1", "Extra power detail 2"],
            pExtra2: ["Detalle extra 1", "Detalle extra 2"],
            spExtra0: ["   "],
            spExtra1: ["   "],
            spExtra2: ["   "],
        })],
        [201, CoSkillDescCfg.fromJson({
            coId: 201,
            d2d0: ["无"],
            d2d1: ["None."],
            d2d2: ["Nada."],
            p0: ["无"],
            p1: ["None."],
            p2: ["Nada."],
            sp0: ["无"],
            sp1: ["None."],
            sp2: ["Nada."],
            d2dExtra0: [],
            d2dExtra1: [],
            d2dExtra2: [],
            pExtra0: [],
            pExtra1: [],
            pExtra2: [],
            spExtra0: [],
            spExtra1: [],
            spExtra2: [],
        })],
    ]);

    return {
        getCoBasicCfg: (id: number) => coMap.get(id) ?? null,
        getCoSkillDescCfg: (id: number) => coSkillDescMap.get(id) ?? null,
        getCoCategoryCfg: (catId: number) => ({ getName: () => (catId === 1 ? "DorHero" : "TriHero") }),
        getCoEnergyType: (id: number) => (
            id === 101 ? Cos_Constants.EnergyTypeId.Dor : Cos_Constants.EnergyTypeId.Trilogy
        ),
        getCoSkillArray: (_id: number, skillType: CoSkills_Constants.SkillTypeId) => (
            skillType === CoSkills_Constants.SkillTypeId.SuperPower ? [] : [skillType + 1]
        ),
        getDorEnergyGainRateForAttacker: () => 1,
        getDorEnergyGainRateForDefender: () => 0,
        getTrilogyEnergyGainRateForAttacker: () => 100,
        getTrilogyEnergyGainRateForDefender: () => 100,
        getAllEnabledCoArray: () => [dorCo, triCo],
        getEnabledCoIdByCategoryId: (catId: number) => (catId === 1 ? 101 : 201),
        getCoIdByCategoryId: (catId: number) => (catId === 1 ? 101 : 201),
        getAllUnitTypeArray: () => [1],
        getUnitTemplateCfg: () => unitCfg1,
        getUnitCategoryCfg: () => ({ getNameTextId: () => 4 }),
        getMoveTypeCfg: () => ({ getNameTextId: () => 5 }),
        getTextArray: (id: number) => [textById[id] ?? "Name"],
        getDamageChartCfgs: () => ({
            1: {
                [Units_Constants.WeaponTypeId.Primary]: { getDamage: () => 55 },
                [Units_Constants.WeaponTypeId.Secondary]: { getDamage: () => 20 },
            },
        }),
        getTileTypeArrayForDamageChart: () => [2],
        getTileTypeArrayForTileChart: () => [1, 2],
        getTileTemplateCfg: (tileType: number) => (tileType === 2 ? hpTileCfg : plainTileCfg),
        getMoveCostCfg: () => ({ 1: { getCost: () => 1 } }),
        getSystemCfg: () => ({}),
        getConfigVersion: () => "test-v1",
        getCoImageName: () => "co01",
    } as unknown as GameConfigs_GameConfig.GameConfig;
}

afterEach(() => {
    resetProfileSliceStoreForTest();
    resetSettingsSliceStoreForTest();
    resetCoStatisticsFilterForTest();
    AppSessions_AuthUserStore.reset();
    vi.restoreAllMocks();
});

describe("profile Part 2 (1C-2)", () => {
    it("renders UserPanel with profile details, copy nickname, switch user, and patches showUserInfo", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001, isAdmin: true });
        vi.spyOn(Timer_TimerModel, "getServerTimestamp").mockReturnValue(1700000000);
        const pubInfo = UserPublicInfo.fromJson({
            userId: 1000002,
            nickname: "AcePlayer",
            avatarId: 2,
            registerTime: 1600000000,
            lastLoginTime: 1699999000,
            loginCount: 42,
            onlineTime: 3600,
            showMedalIdArray: [],
            userMrwRankInfoArray: [],
            userMpwStatisticsArray: [
                { warType: WarTypes_Constants.WarTypeId.MrwStd, playersCountIndex: 2, wins: 3, loses: 1, draws: 0 },
            ],
        });
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "aborted" });
        vi.spyOn(Users_Model, "getUserPublicInfo").mockResolvedValue(pubInfo);
        vi.spyOn(Users_Model, "getUserOnlineState").mockResolvedValue({
            isOnline: true,
            lastActivityTimestamp: 1699999990,
        });
        vi.spyOn(Users_Model, "getUserMrwRankScoreInfo").mockResolvedValue(null);
        vi.spyOn(Leaderboard_Model_LeaderboardModel, "getMrwRankIndex").mockResolvedValue(3);
        vi.spyOn(Leaderboard_Model_LeaderboardModel, "getSpmOverallRankInfo").mockResolvedValue(null);

        const writeTextSpy = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, "clipboard", {
            value: { writeText: writeTextSpy },
            configurable: true,
        });

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);
            act(() => {
                UiBridges_AppUiBridge.showUserInfo(1000002);
            });

            const dialog = await screen.findByRole("dialog");
            expect(dialog).toHaveAttribute("data-panel-id", "UserPanel");
            await waitFor(() => {
                expect(within(dialog).getByText("AcePlayer")).toBeInTheDocument();
            });
            expect(within(dialog).getByText("Online")).toBeInTheDocument();
            expect(within(dialog).getByText("42")).toBeInTheDocument();
            expect(within(dialog).getByRole("button", { name: "GM Privilege" })).toBeInTheDocument();

            fireEvent.click(dialog.querySelector("[data-user-copy-nickname='true']") as HTMLElement);
            await waitFor(() => {
                expect(writeTextSpy).toHaveBeenCalledWith("AcePlayer");
            });

            // Switch user opens CommonSearchSingleUserPanel
            fireEvent.click(within(dialog).getByRole("button", { name: "Switch" }));
            await waitFor(() => {
                expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonSearchSingleUserPanel");
            });
        } finally {
            uninstall();
        }
    });

    it("renders UserMpwStatisticsPanel, UserWarHistoryPanel replay launch, and UserSetRelationPanel", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001, following: [], blocking: [] });
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "aborted" });
        vi.spyOn(Users_Model, "getUserNickname").mockResolvedValue("Rival");
        vi.spyOn(Users_Model, "getUserMpwStatisticsData").mockResolvedValue(null);

        const pubWithHistory = UserPublicInfo.fromJson({
            userId: 1000002,
            nickname: "Rival",
            showMedalIdArray: [],
            userMrwRankInfoArray: [],
            userMpwStatisticsArray: [],
            userWarHistory: {
                mpwRankedStdHistoryArray: [{
                    normalMapId: 5,
                    endTimestamp: 1700000000,
                    newScore: 1234,
                    deltaScore: 18,
                    replayId: 901,
                }],
                mpwRankedFowHistoryArray: [],
                mpwUnrankedHistoryArray: [],
            },
        });
        vi.spyOn(Users_Model, "getUserPublicInfo").mockResolvedValue(pubWithHistory);
        vi.spyOn(NormalMap_Model_NormalMapModel, "getMapNameInCurrentLanguage").mockResolvedValue("Alpha Island");
        const replayDataSpy = vi.spyOn(ReplayWar_Model_RwModel, "getReplayData").mockResolvedValue({} as never);
        const gotoReplaySpy = vi.spyOn(Helpers_GameFlow, "gotoReplayWar").mockResolvedValue(undefined);
        vi.spyOn(UiBridges_AppUiBridge, "withBlock").mockImplementation(async (_opts, fn) => fn());
        const showToastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToastLang").mockImplementation(() => {});
        const setRelSpy = vi.spyOn(Users_Proxy, "reqUserSetRelation").mockImplementation(async (targetUserId, isFollowing, isBlocking) => {
            Notifications_Dispatcher.dispatch("MsgUserSetRelation", {
                msg: SetRelationResponse.fromJson({ targetUserId, isFollowing, isBlocking }),
            });
            return { ok: true, data: SetRelationResponse.fromJson({ targetUserId, isFollowing, isBlocking }) };
        });

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);

            // MPW stats
            await act(async () => openPanelOrLegacy("UserMpwStatisticsPanel", { userId: 1000002 }));
            await waitFor(() => {
                expect(document.querySelector("[data-mpw-stats-table='std']")).not.toBeNull();
                expect(document.querySelector("[data-mpw-stats-table='fog']")).not.toBeNull();
            });
            fireEvent.click(within(screen.getByRole("dialog").querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));

            // War history + replay launch
            await act(async () => openPanelOrLegacy("UserWarHistoryPanel", {
                userId: 1000002,
                historyType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,
            }));
            await waitFor(() => {
                expect(screen.getByText("Alpha Island")).toBeInTheDocument();
            });
            fireEvent.click(document.querySelector("[data-replay-btn='901']") as HTMLElement);
            await waitFor(() => {
                expect(replayDataSpy).toHaveBeenCalledWith(901);
                expect(gotoReplaySpy).toHaveBeenCalledTimes(1);
            });

            // Relations
            await act(async () => openPanelOrLegacyUnsafe("UserSetRelationPanel", { userId: 1000002 }));
            const relDialog = await screen.findByRole("dialog");
            expect(relDialog).toHaveAttribute("data-panel-id", "UserSetRelationPanel");
            fireEvent.click(within(relDialog).getByRole("switch", { name: "Follow" }));
            fireEvent.click(within(relDialog).getByRole("button", { name: "Confirm" }));
            await waitFor(() => {
                expect(setRelSpy).toHaveBeenCalledWith(1000002, true, false);
                expect(showToastSpy).toHaveBeenCalledWith(Lang_TextType.TextType.A0377);
            });
        } finally {
            uninstall();
        }
    });

    it("handles UserOnlineUsersPanel and CommonSearchSingleUserPanel empty/non-empty semantics", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001, following: [1000010] });
        vi.spyOn(Users_Model, "getFollowingUserIdArray").mockReturnValue([1000010]);
        vi.spyOn(Users_Model, "getUserNickname").mockImplementation(async uid => `Nick${uid}`);
        vi.spyOn(Users_Model, "getUserBriefInfo").mockImplementation(async uid => UserBriefInfo.fromJson({
            userId: uid,
            nickname: `Online${uid}`,
            avatarId: 1,
            showMedalIdArray: [],
        }));
        vi.spyOn(Users_Proxy, "reqUserGetOnlineUserIdArray").mockImplementation(async () => {
            Notifications_Dispatcher.dispatch("MsgUserGetOnlineUserIdArray", {
                msg: OnlineUserIdsResponse.fromJson({ totalCount: 1, userIdArray: [1000010] }),
            });
            return { ok: true, data: OnlineUserIdsResponse.fromJson({ totalCount: 1, userIdArray: [1000010] }) };
        });
        const showToastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToast").mockImplementation(() => {});
        const searchSpy = vi.spyOn(Users_Proxy, "reqUserGetUsersByNickname").mockImplementation(async () => {
            Notifications_Dispatcher.dispatch("MsgUserGetUsersByNickname", {
                msg: UsersByNicknameResponse.fromJson({ userIdArray: [1000020] }),
            });
            return { ok: true, data: UsersByNicknameResponse.fromJson({ userIdArray: [1000020] }) };
        });
        const onPick = vi.fn();

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("UserOnlineUsersPanel"));
            await waitFor(() => {
                expect(screen.getByText("Online1000010")).toBeInTheDocument();
            });
            fireEvent.click(within(screen.getByRole("dialog").querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));

            await act(async () => openPanelOrLegacyUnsafe("CommonSearchSingleUserPanel", {
                getTitleText: null,
                callbackOnConfirm: onPick,
            }));
            const dialog = await screen.findByRole("dialog");
            await waitFor(() => {
                expect(within(dialog).getByText("Nick1000010")).toBeInTheDocument();
            });

            // Empty query on "All" warns instead of querying server
            fireEvent.click(dialog.querySelector("[data-search-range='all']") as HTMLElement);
            expect(searchSpy).not.toHaveBeenCalled();
            expect(showToastSpy).toHaveBeenCalledTimes(1);

            // Non-empty query searches server and confirms on selection
            fireEvent.change(within(dialog).getByPlaceholderText("Nickname"), { target: { value: "Hero" } });
            fireEvent.click(dialog.querySelector("[data-search-range='all']") as HTMLElement);
            await waitFor(() => {
                expect(searchSpy).toHaveBeenCalledWith("Hero", null);
                expect(within(dialog).getByText("Nick1000020")).toBeInTheDocument();
            });
            fireEvent.click(within(dialog).getByText("Nick1000020"));
            fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
            expect(onPick).toHaveBeenCalledWith(1000020);
        } finally {
            uninstall();
        }
    });

    it("renders CoInfoView (DoR & Trilogy), CommonShowCoIdPanel, CommonChooseSingleCoCategoryIdPanel, and patches showCoInfo", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(() => {});
        const gotoReplaySpy = vi.spyOn(Helpers_GameFlow, "gotoRwReplayListPanel").mockImplementation(() => undefined);
        const onChoose = vi.fn();

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);
            act(() => {
                UiBridges_AppUiBridge.showCoInfo({ coId: 101, gameConfig });
            });
            const infoDialog = await screen.findByRole("dialog");
            expect(infoDialog).toHaveAttribute("data-panel-id", "CommonCoInfoPanel");
            expect(within(infoDialog).getByText("DorHero")).toBeInTheDocument();
            expect(infoDialog.querySelector("[data-co-stat='dorBoardCost']")).not.toBeNull();
            const infoHeader = infoDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const infoReplayBtn = infoHeader.querySelector("[data-co-replay-btn='true']") as HTMLElement;
            expect(infoReplayBtn).not.toBeNull();
            expect(infoReplayBtn).toHaveClass("h-8");
            expect(infoDialog.querySelector("[data-co-info-view='true'] [data-co-replay-btn='true']")).toBeNull();
            fireEvent.click(infoReplayBtn);
            expect(showConfirmSpy).toHaveBeenCalledTimes(1);
            act(() => {
                showConfirmSpy.mock.calls[0]![0].callback?.();
            });
            expect(gotoReplaySpy).toHaveBeenCalledTimes(1);
            expect(gotoReplaySpy.mock.calls[0]![0].filter?.coCategoryId).toBe(1);
            await waitFor(() => {
                expect(screen.queryByRole("dialog")).toBeNull();
            });

            // Browse Trilogy CO
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [201],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));
            const browseDialog = await screen.findByRole("dialog");
            expect(browseDialog).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");
            expect(browseDialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();
            const browseHeader = browseDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const browseReplayBtn = browseHeader.querySelector("[data-co-replay-btn='true']") as HTMLElement;
            expect(browseReplayBtn).not.toBeNull();
            expect(browseReplayBtn).toHaveClass("h-8");
            expect(browseDialog.querySelector("[data-co-info-view='true'] [data-co-replay-btn='true']")).toBeNull();
            fireEvent.click(within(browseDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));

            // Choose category
            await act(async () => openPanelOrLegacyUnsafe("CommonChooseSingleCoCategoryIdPanel", {
                currentCoCategoryId: 1,
                availableCoCategoryIdArray: [1, 2],
                gameConfig,
                isBan: true,
                callbackOnConfirm: onChoose,
            }));
            const chooseDialog = await screen.findByRole("dialog");
            fireEvent.click(chooseDialog.querySelector("[data-co-browser-item='2']") as HTMLElement);
            fireEvent.click(within(chooseDialog).getByRole("button", { name: "Confirm" }));
            expect(onChoose).toHaveBeenCalledWith(2);
        } finally {
            uninstall();
        }
    });

    it("uses pinned CO bust/name Select dropdown and header Replay button in mobile portrait CoBrowserModal", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const modalRoot = document.getElementById("tw-modal-root")!;
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(() => {});
        const gotoReplaySpy = vi.spyOn(Helpers_GameFlow, "gotoRwReplayListPanel").mockImplementation(() => undefined);
        const onChoose = vi.fn();

        const uninstall = installProfileSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            const { unmount: unmountPortrait } = render(<ProfileSliceOverlayHost />);

            // browse mode with empty currentCoIdArray (matching GameChartMenuModal)
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const browseDialog = await screen.findByRole("dialog");
            expect(browseDialog).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");
            expect(browseDialog.querySelector("[data-co-browser-list='true']")).toBeNull();
            expect(within(browseDialog).queryByRole("button", { name: "COs" })).toBeNull();
            expect(within(browseDialog).queryByRole("button", { name: "CO Info" })).toBeNull();
            expect(browseDialog.querySelector("h3")).toBeNull();
            expect(browseDialog.querySelector("[data-co-stat='dorBoardCost']")).not.toBeNull();

            const selectWrap = browseDialog.querySelector("[data-co-browser-select='true']") as HTMLElement;
            expect(selectWrap).not.toBeNull();
            expect(selectWrap).toHaveClass("shrink-0");

            const trigger = within(selectWrap).getByRole("combobox", { name: "Choose CO" });
            const bustTrigger = selectWrap.querySelector("[data-co-bust-trigger='true']") as HTMLElement;
            expect(bustTrigger).not.toBeNull();
            expect(bustTrigger).toHaveAttribute("data-bust-size", "64");
            expect(bustTrigger.querySelector("[data-sprite-key]")).not.toBeNull();
            expect(trigger.contains(bustTrigger)).toBe(false);
            expect(trigger).toHaveTextContent("DorHero");
            expect(trigger).toHaveTextContent("#101");
            expect(trigger).toHaveTextContent("DoR");

            fireEvent.mouseDown(trigger, { button: 0 });
            const backdrop = await waitFor(() => {
                const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(backdrop).toHaveClass("bg-surface-scrim/60");

            const listbox = screen.getByRole("listbox", { name: "Choose CO" });
            const options = within(listbox).getAllByRole("option");
            expect(options).toHaveLength(2);
            expect(options[0]).toHaveTextContent("DorHero");
            expect(options[0]).toHaveTextContent("ID 101");
            expect(options[1]).toHaveTextContent("TriHero");
            expect(options[1]).toHaveTextContent("ID 201");

            fireEvent.pointerDown(options[1], { pointerType: "touch", button: 0 });
            fireEvent.click(options[1], { button: 0 });

            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(trigger).toHaveTextContent("TriHero");
            expect(trigger).toHaveTextContent("#201");
            expect(trigger).toHaveTextContent("Trilogy");
            expect(browseDialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();

            // Re-open dropdown and press apkBack -> closes only popup
            fireEvent.mouseDown(trigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");

            // Header Replay action opens confirmation and navigates with coCategoryId=2
            const browseHeader = browseDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const replayBtn = browseHeader.querySelector("[data-co-replay-btn='true']") as HTMLElement;
            expect(replayBtn).not.toBeNull();
            expect(replayBtn).toHaveClass("h-8");
            expect(browseDialog.querySelector("[data-co-info-view='true'] [data-co-replay-btn='true']")).toBeNull();
            fireEvent.click(replayBtn);
            expect(showConfirmSpy).toHaveBeenCalledTimes(1);
            const confirmOpts = showConfirmSpy.mock.calls[0]![0];
            act(() => {
                confirmOpts.callback?.();
            });
            expect(gotoReplaySpy).toHaveBeenCalledTimes(1);
            expect(gotoReplaySpy.mock.calls[0]![0].filter?.coCategoryId).toBe(2);

            await waitFor(() => {
                expect(screen.queryByRole("dialog")).toBeNull();
            });

            // chooseCategory mode in mobile portrait
            await act(async () => openPanelOrLegacyUnsafe("CommonChooseSingleCoCategoryIdPanel", {
                currentCoCategoryId: 1,
                availableCoCategoryIdArray: [1, 2],
                gameConfig,
                isBan: false,
                callbackOnConfirm: onChoose,
            }));

            const chooseDialog = await screen.findByRole("dialog");
            expect(chooseDialog).toHaveAttribute("data-panel-id", "CommonChooseSingleCoCategoryIdPanel");
            expect(chooseDialog.querySelector("[data-co-browser-list='true']")).toBeNull();
            expect(within(chooseDialog).queryByRole("button", { name: "COs" })).toBeNull();
            expect(within(chooseDialog).queryByRole("button", { name: "CO Info" })).toBeNull();

            const chooseTrigger = within(chooseDialog.querySelector("[data-co-browser-select='true']") as HTMLElement)
                .getByRole("combobox", { name: "Choose CO" });
            fireEvent.mouseDown(chooseTrigger, { button: 0 });
            const chooseListbox = await screen.findByRole("listbox", { name: "Choose CO" });
            const chooseOptions = within(chooseListbox).getAllByRole("option");
            fireEvent.pointerDown(chooseOptions[1], { pointerType: "touch", button: 0 });
            fireEvent.click(chooseOptions[1], { button: 0 });

            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(onChoose).not.toHaveBeenCalled();
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonChooseSingleCoCategoryIdPanel");
            expect(chooseDialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();

            fireEvent.click(within(chooseDialog).getByRole("button", { name: "Confirm" }));
            expect(onChoose).toHaveBeenCalledTimes(1);
            expect(onChoose).toHaveBeenCalledWith(2);
            unmountPortrait();

            // Mobile landscape keeps side list pane, omits dropdown, and shows compact header Replay button
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const landscapeDialog = await screen.findByRole("dialog");
            expect(landscapeDialog).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");
            expect(landscapeDialog.querySelector("[data-co-browser-list='true']")).not.toBeNull();
            expect(landscapeDialog.querySelector("[data-co-browser-select='true']")).toBeNull();
            const landscapeHeader = landscapeDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const landscapeReplayBtn = landscapeHeader.querySelector("[data-co-replay-btn='true']") as HTMLElement;
            expect(landscapeReplayBtn).not.toBeNull();
            expect(landscapeReplayBtn).toHaveClass("h-7");
            expect(landscapeDialog.querySelector("[data-co-info-view='true'] [data-co-replay-btn='true']")).toBeNull();
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("supports stepper navigation, keyboard shortcuts, auto-scroll, and edge cases in CoBrowserModal", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
        const scrollIntoViewSpy = vi.fn();
        Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
            value: scrollIntoViewSpy,
            configurable: true,
            writable: true,
        });
        const onChoose = vi.fn();

        const uninstall = installProfileSlice();
        try {
            // Desktop browse mode
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { unmount: unmountDesktop } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const dialog = await screen.findByRole("dialog");
            expect(dialog).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");
            const footer = dialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const prevBtn = within(footer).getByRole("button", { name: "Previous" });
            const nextBtn = within(footer).getByRole("button", { name: "Next" });
            expect(prevBtn).toBeDisabled();
            expect(nextBtn).not.toBeDisabled();
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");

            // Switch to Power tab and step Next -> preserves active tab and scrolls active card into view
            fireEvent.click(dialog.querySelector("[data-co-info-tab='power']") as HTMLElement);
            expect(dialog.querySelector("[data-co-info-tab='power']")).toHaveAttribute("aria-selected", "true");
            scrollIntoViewSpy.mockClear();
            fireEvent.click(nextBtn);
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(prevBtn).not.toBeDisabled();
            expect(nextBtn).toBeDisabled();
            expect(dialog.querySelector("[data-co-info-view='true']")).toHaveAttribute("data-co-id", "201");
            expect(dialog.querySelector("[data-co-info-tab='power']")).toHaveAttribute("aria-selected", "true");
            expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
            expect((scrollIntoViewSpy.mock.contexts.at(-1) as HTMLElement | undefined)?.getAttribute("data-co-browser-item")).toBe("201");

            // Switch back to basic tab to verify TriHero stat row
            fireEvent.click(dialog.querySelector("[data-co-info-tab='basic']") as HTMLElement);
            expect(dialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();

            // Modifier keys are ignored
            fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
            fireEvent.keyDown(window, { key: "ArrowLeft", ctrlKey: true });
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");

            // Plain ArrowLeft steps back to DorHero
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            expect(dialog.querySelector("[data-co-stat='dorBoardCost']")).not.toBeNull();

            // Focused search input blocks ArrowRight
            const searchInput = within(dialog.querySelector("[data-co-browser-list='true']") as HTMLElement).getByPlaceholderText("Filter");
            fireEvent.keyDown(searchInput, { key: "ArrowRight" });
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");

            // Synthetic CommonHelpPanel on top of overlay stack blocks ArrowRight
            const helpOverlayId = AppSessions_NavigationStore.pushOverlay({
                panelId: "CommonHelpPanel",
                source: "react",
                blocking: true,
                dismissibleByEscape: true,
                scope: "route",
                layer: 30,
            });
            try {
                fireEvent.keyDown(window, { key: "ArrowRight" });
                expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            } finally {
                AppSessions_NavigationStore.closeOverlay(helpOverlayId, "close");
            }

            // Plain ArrowRight steps forward to TriHero
            fireEvent.keyDown(window, { key: "ArrowRight" });
            expect(footer.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(dialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();
            fireEvent.click(within(footer).getByRole("button", { name: "Close" }));
            unmountDesktop();

            // Desktop chooseCategory mode: stepping previews without confirming
            const { unmount: unmountChoose } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonChooseSingleCoCategoryIdPanel", {
                currentCoCategoryId: 1,
                availableCoCategoryIdArray: [1, 2],
                gameConfig,
                isBan: false,
                callbackOnConfirm: onChoose,
            }));
            const chooseDialog = await screen.findByRole("dialog");
            const chooseFooter = chooseDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(chooseFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            fireEvent.click(within(chooseFooter).getByRole("button", { name: "Next" }));
            expect(chooseFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(chooseDialog.querySelector("[data-co-stat='triEnergyBar']")).not.toBeNull();
            expect(onChoose).not.toHaveBeenCalled();
            fireEvent.click(within(chooseFooter).getByRole("button", { name: "Confirm" }));
            expect(onChoose).toHaveBeenCalledTimes(1);
            expect(onChoose).toHaveBeenCalledWith(2);
            unmountChoose();

            // Mobile portrait browse mode: Next updates Select trigger; open popup blocks ArrowLeft
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            const modalRoot = document.getElementById("tw-modal-root")!;
            const { unmount: unmountPortrait } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));
            const portraitDialog = await screen.findByRole("dialog");
            const portraitFooter = portraitDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const portraitTrigger = within(portraitDialog.querySelector("[data-co-browser-select='true']") as HTMLElement)
                .getByRole("combobox", { name: "Choose CO" });
            fireEvent.click(within(portraitFooter).getByRole("button", { name: "Next" }));
            expect(portraitFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(portraitTrigger).toHaveTextContent("TriHero");

            fireEvent.mouseDown(portraitTrigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            expect(portraitFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            fireEvent.click(within(portraitFooter).getByRole("button", { name: "Close" }));
            unmountPortrait();

            // Single-CO edge case: 1 / 1 with both buttons disabled
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { unmount: unmountSingle } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101],
                isBan: false,
                getTitleText: null,
            }));
            const singleDialog = await screen.findByRole("dialog");
            const singleFooter = singleDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(singleFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 1");
            expect(within(singleFooter).getByRole("button", { name: "Previous" })).toBeDisabled();
            expect(within(singleFooter).getByRole("button", { name: "Next" })).toBeDisabled();
            fireEvent.click(within(singleFooter).getByRole("button", { name: "Close" }));
            unmountSingle();

            // Empty-list edge case: 0 / 0 with both buttons disabled
            const { unmount: unmountEmpty } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [],
                isBan: false,
                getTitleText: null,
            }));
            const emptyDialog = await screen.findByRole("dialog");
            const emptyFooter = emptyDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(emptyFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("0 / 0");
            expect(within(emptyFooter).getByRole("button", { name: "Previous" })).toBeDisabled();
            expect(within(emptyFooter).getByRole("button", { name: "Next" })).toBeDisabled();
            unmountEmpty();
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
            if (origScrollIntoView === undefined) {
                Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
            } else {
                Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
                    value: origScrollIntoView,
                    configurable: true,
                    writable: true,
                });
            }
        }
    });

    it("shrinks CO bust thumbnails and opens enlarged CoBustPreviewModal across CoInfoModal and CoBrowserModal", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const modalRoot = document.getElementById("tw-modal-root")!;

        const uninstall = installProfileSlice();
        try {
            // 1. Desktop (1440x900) CoInfoModal
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { unmount: unmountInfo } = render(<ProfileSliceOverlayHost />);
            act(() => {
                UiBridges_AppUiBridge.showCoInfo({ coId: 101, gameConfig });
            });

            const infoDialog = await screen.findByRole("dialog");
            expect(infoDialog).toHaveAttribute("data-panel-id", "CommonCoInfoPanel");
            const infoBustTrigger = infoDialog.querySelector("[data-co-bust-trigger='true']") as HTMLElement;
            expect(infoBustTrigger).not.toBeNull();
            expect(infoBustTrigger).toHaveAttribute("data-bust-size", "80");
            expect(infoBustTrigger).toHaveClass("h-20", "w-20");

            fireEvent.click(infoBustTrigger);
            const infoPreviewDialog = await waitFor(() => {
                const el = modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(infoPreviewDialog.parentElement).toHaveClass("z-[34]");
            const infoPreviewHeader = infoPreviewDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            expect(infoPreviewHeader).toHaveTextContent("DorHero");
            expect(infoPreviewHeader).toHaveTextContent("#101");
            expect(infoPreviewDialog.querySelector("[data-tw-overlay-footer='true']")).toBeNull();
            const infoPreviewSprite = infoPreviewDialog.querySelector("[data-co-bust-preview-frame='true'] [data-sprite-key='coBust0001']") as HTMLElement;
            expect(infoPreviewSprite).not.toBeNull();
            expect(infoPreviewSprite.style.width).toBe("360px");
            expect(infoPreviewSprite.style.height).toBe("450px");

            // Clean scrim click closes only preview modal
            const infoPreviewScrim = infoPreviewDialog.parentElement?.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
            expect(infoPreviewScrim).not.toBeNull();
            fireEvent.pointerDown(infoPreviewScrim, { button: 0 });
            fireEvent.mouseDown(infoPreviewScrim, { button: 0 });
            fireEvent.pointerUp(infoPreviewScrim, { button: 0 });
            fireEvent.mouseUp(infoPreviewScrim, { button: 0 });
            fireEvent.click(infoPreviewScrim, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']")).toBeNull();
            });
            expect(modalRoot.querySelector("[data-panel-id='CommonCoInfoPanel']")).not.toBeNull();
            fireEvent.click(within(infoDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            unmountInfo();

            // 2. Desktop (1440x900) CoBrowserModal
            const { unmount: unmountDesktopBrowser } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const desktopBrowserDialog = await screen.findByRole("dialog");
            expect(desktopBrowserDialog).toHaveAttribute("data-panel-id", "CommonShowCoIdPanel");
            const desktopBustTrigger = desktopBrowserDialog.querySelector("[data-co-bust-trigger='true']") as HTMLElement;
            expect(desktopBustTrigger).toHaveAttribute("data-bust-size", "80");
            expect(desktopBustTrigger).toHaveClass("h-20", "w-20");

            fireEvent.click(desktopBustTrigger);
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']")).not.toBeNull();
            });
            // While preview is open, ArrowRight does NOT step COs
            fireEvent.keyDown(window, { key: "ArrowRight" });
            expect(desktopBrowserDialog.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            // apkBack closes only preview modal
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']")).toBeNull();
            });
            expect(modalRoot.querySelector("[data-panel-id='CommonShowCoIdPanel']")).not.toBeNull();
            fireEvent.click(within(desktopBrowserDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            unmountDesktopBrowser();

            // 3. Mobile portrait (375x812) CoBrowserModal: separated bust zoom & dropdown trigger
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            const { unmount: unmountPortrait } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const portraitDialog = await screen.findByRole("dialog");
            const selectWrap = portraitDialog.querySelector("[data-co-browser-select='true']") as HTMLElement;
            const portraitBustTrigger = selectWrap.querySelector("[data-co-bust-trigger='true']") as HTMLElement;
            const portraitCombo = within(selectWrap).getByRole("combobox", { name: "Choose CO" });
            expect(portraitBustTrigger).toHaveAttribute("data-bust-size", "64");
            expect(portraitBustTrigger).toHaveClass("h-16", "w-16");
            expect(portraitCombo.contains(portraitBustTrigger)).toBe(false);

            // Clicking bust opens preview without opening Select dropdown
            fireEvent.click(portraitBustTrigger);
            const portraitPreviewDialog = await waitFor(() => {
                const el = modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            fireEvent.click(within(portraitPreviewDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']")).toBeNull();
            });
            expect(modalRoot.querySelector("[data-panel-id='CommonShowCoIdPanel']")).not.toBeNull();

            // Clicking combobox opens Select dropdown without opening bust preview
            fireEvent.mouseDown(portraitCombo, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            expect(modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']")).toBeNull();
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            fireEvent.click(within(portraitDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            unmountPortrait();

            // 4. Mobile short landscape (844x390) CoBrowserModal
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonShowCoIdPanel", {
                gameConfig,
                currentCoIdArray: [],
                availableCoIdArray: [101, 201],
                isBan: false,
                showCoId: true,
                getTitleText: null,
            }));

            const landscapeDialog = await screen.findByRole("dialog");
            const landscapeBustTrigger = landscapeDialog.querySelector("[data-co-bust-trigger='true']") as HTMLElement;
            expect(landscapeBustTrigger).toHaveAttribute("data-bust-size", "64");
            expect(landscapeBustTrigger).toHaveClass("h-16", "w-16");

            fireEvent.click(landscapeBustTrigger);
            const landscapePreviewDialog = await waitFor(() => {
                const el = modalRoot.querySelector("[data-panel-id='CommonCoBustPreviewPanel']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(landscapePreviewDialog).toHaveAttribute("data-tw-modal-compact", "true");
            const landscapePreviewSprite = landscapePreviewDialog.querySelector("[data-co-bust-preview-frame='true'] [data-sprite-key='coBust0001']") as HTMLElement;
            expect(landscapePreviewSprite.style.height).toBe("270px");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("returns null from Lang_Utils.getCoSkillDescArray for empty/blank repeated fields and gates CoInfoView extra description button", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const prevLang = Lang_Utils.getCurrentLanguageType();
        Lang_Utils.setCurrentLanguageType(Lang_Constants.LanguageType.English);

        try {
            // Empty / whitespace-only repeated fields return null across ZH/EN/ES
            for (const lang of [
                Lang_Constants.LanguageType.Chinese,
                Lang_Constants.LanguageType.English,
                Lang_Constants.LanguageType.Spanish,
            ]) {
                expect(Lang_Utils.getCoSkillDescArray({
                    coId: 101,
                    skillType: CoSkills_Constants.SkillTypeId.Passive,
                    gameConfig,
                    languageType: lang,
                    isExtra: true,
                })).toBeNull();
                expect(Lang_Utils.getCoSkillDescArray({
                    coId: 101,
                    skillType: CoSkills_Constants.SkillTypeId.SuperPower,
                    gameConfig,
                    languageType: lang,
                    isExtra: true,
                })).toBeNull();
                expect(Lang_Utils.getCoSkillDescArray({
                    coId: 201,
                    skillType: CoSkills_Constants.SkillTypeId.Power,
                    gameConfig,
                    languageType: lang,
                    isExtra: true,
                })).toBeNull();
            }

            expect(Lang_Utils.getCoSkillDescArray({
                coId: 101,
                skillType: CoSkills_Constants.SkillTypeId.Power,
                gameConfig,
                languageType: Lang_Constants.LanguageType.Chinese,
                isExtra: true,
            })).toEqual(["额外主动1", "额外主动2"]);
            expect(Lang_Utils.getCoSkillDescArray({
                coId: 101,
                skillType: CoSkills_Constants.SkillTypeId.Power,
                gameConfig,
                languageType: Lang_Constants.LanguageType.English,
                isExtra: true,
            })).toEqual(["Extra power detail 1", "Extra power detail 2"]);
            expect(Lang_Utils.getCoSkillDescArray({
                coId: 101,
                skillType: CoSkills_Constants.SkillTypeId.Power,
                gameConfig,
                languageType: Lang_Constants.LanguageType.Spanish,
                isExtra: true,
            })).toEqual(["Detalle extra 1", "Detalle extra 2"]);

            const showHelpSpy = vi.spyOn(UiBridges_AppUiBridge, "showHelp").mockImplementation(() => {});
            const uninstall = installProfileSlice();
            try {
                render(<ProfileSliceOverlayHost />);
                act(() => {
                    UiBridges_AppUiBridge.showCoInfo({ coId: 101, gameConfig });
                });
                const infoDialog = await screen.findByRole("dialog");

                // Passive tab: empty d2dExtra -> button hidden
                fireEvent.click(infoDialog.querySelector("[data-co-info-tab='passive']") as HTMLElement);
                expect(within(infoDialog).getByText("- Passive EN")).toBeInTheDocument();
                expect(infoDialog.querySelector("[data-co-extra-skill-desc-btn='true']")).toBeNull();

                // Power tab: non-empty pExtra -> button visible and opens Help with formatted lines
                fireEvent.click(infoDialog.querySelector("[data-co-info-tab='power']") as HTMLElement);
                expect(within(infoDialog).getByText("- Power EN")).toBeInTheDocument();
                const extraBtn = infoDialog.querySelector("[data-co-extra-skill-desc-btn='true']") as HTMLElement;
                expect(extraBtn).not.toBeNull();
                fireEvent.click(extraBtn);
                expect(showHelpSpy).toHaveBeenCalledTimes(1);
                const helpOpts = showHelpSpy.mock.calls[0]![0];
                expect(helpOpts.getTitle?.()).toBe("Description");
                expect(helpOpts.getContent()).toBe("- Extra power detail 1\n- Extra power detail 2");

                // Super Power tab: whitespace-only spExtra -> button hidden again
                fireEvent.click(infoDialog.querySelector("[data-co-info-tab='superPower']") as HTMLElement);
                expect(within(infoDialog).getByText("- Super Power EN")).toBeInTheDocument();
                expect(infoDialog.querySelector("[data-co-extra-skill-desc-btn='true']")).toBeNull();

                // Changing language to Spanish before calling getContent returns Spanish lines
                fireEvent.click(infoDialog.querySelector("[data-co-info-tab='power']") as HTMLElement);
                Lang_Utils.setCurrentLanguageType(Lang_Constants.LanguageType.Spanish);
                fireEvent.click(infoDialog.querySelector("[data-co-extra-skill-desc-btn='true']") as HTMLElement);
                expect(showHelpSpy).toHaveBeenCalledTimes(2);
                expect(showHelpSpy.mock.calls[1]![0].getContent()).toBe("- Detalle extra 1\n- Detalle extra 2");
            } finally {
                uninstall();
            }
        } finally {
            Lang_Utils.setCurrentLanguageType(prevLang);
        }
    });

    it("renders GameChartMenuModal (with legacy fallback), DamageChartModal, TileChartModal, and CoStatisticsModal inline filters", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        vi.spyOn(GameConfigs_Provider, "getLatestGameConfig").mockResolvedValue(gameConfig);
        vi.spyOn(GameConfigs_Provider, "getGameConfig").mockResolvedValue(gameConfig);
        vi.spyOn(NormalMap_Model_NormalMapModel, "getMapNameInCurrentLanguage").mockResolvedValue("Test Map");
        vi.spyOn(Common_Model_CommonModel, "getCoStatistics").mockResolvedValue(
            CoStatisticsResponse.fromJson({
                configVersion: "test-v1",
                gameDataArray: [
                    {
                        warType: WarTypes_Constants.WarTypeId.MrwStd,
                        normalMapId: 1,
                        turnIndex: 10,
                        winnerPlayerIndex: 1,
                        rankScoreArray: [1200, 1250],
                        pickedCoIdArray: [101, 201],
                        bannedCoIdArray: [],
                    },
                ],
            }),
        );

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonGameChartPanel"));
            const menuDialog = await screen.findByRole("dialog");
            expect(menuDialog).toHaveAttribute("data-panel-id", "CommonGameChartPanel");

            // Legacy leaderboard fallback
            fireEvent.click(menuDialog.querySelector("[data-game-chart-btn='lb-mrw']") as HTMLElement);
            await waitFor(() => {
                expect(legacyOpenSpy).toHaveBeenCalledWith("LbMrwListPanel", undefined);
            });

            // Damage chart -> moveCost tab -> switch to Tile chart
            fireEvent.click(menuDialog.querySelector("[data-game-chart-btn='units']") as HTMLElement);
            await waitFor(() => {
                expect(document.querySelector("[data-damage-table='true']")).not.toBeNull();
            });
            fireEvent.click(document.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement);
            expect(document.querySelector("[data-move-cost-table='true']")).not.toBeNull();

            const dmgDialog = screen.getAllByRole("dialog").find(el => el.getAttribute("data-panel-id") === "CommonDamageChartPanel")!;
            fireEvent.click(within(dmgDialog).getByRole("button", { name: "Terrain" }));
            await waitFor(() => {
                expect(document.querySelector("[data-tile-move-cost='true']")).not.toBeNull();
            });
            fireEvent.click(document.querySelector("[data-tile-type-item='2']") as HTMLElement);
            expect(document.querySelector("[data-tile-defense-damage='true']")).not.toBeNull();

            // CO statistics inline filters + deprecated switch
            await act(async () => openPanelOrLegacy("CommonCoStatisticsPanel", {
                filter: undefined,
                usePreviousFilter: false,
            }));
            await waitFor(() => {
                expect(document.querySelector("[data-co-stats-row='101']")).not.toBeNull();
                expect(document.querySelector("[data-co-stats-row='201']")).toBeNull();
            });
            fireEvent.click(document.querySelector("[data-co-stats-filter-toggle='true']") as HTMLElement);
            const filterSection = await waitFor(() => {
                const el = document.querySelector("[data-co-stats-inline-filters='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            fireEvent.click(within(filterSection).getByRole("switch", { name: "Show Deprecated" }));
            await waitFor(() => {
                expect(document.querySelector("[data-co-stats-row='201']")).not.toBeNull();
            });
        } finally {
            uninstall();
        }
    });

    it("uses pinned single-column Select dropdowns in mobile portrait DamageChartModal and TileChartModal", async () => {
        seedCommonText();
        const baseConfig = createFakeGameConfig();
        const textById: Record<number, string> = {
            1: "Infantry",
            2: "Plain",
            3: "Meteor",
            4: "Foot",
            5: "InfantryMove",
            6: "Tank",
        };
        const unitCfg1 = baseConfig.getUnitTemplateCfg(1);
        const unitCfg2 = {
            ...unitCfg1,
            getNameTextId: () => 6,
            getProductionCost: () => 7000,
        };
        const gameConfig = {
            ...baseConfig,
            getAllUnitTypeArray: () => [1, 2],
            getUnitTemplateCfg: (unitType: number) => (unitType === 2 ? unitCfg2 : unitCfg1),
            getTextArray: (id: number) => [textById[id] ?? "Name"],
        } as unknown as GameConfigs_GameConfig.GameConfig;

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const modalRoot = document.getElementById("tw-modal-root")!;
        const uninstall = installProfileSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig }));

            const dmgDialog = await screen.findByRole("dialog");
            expect(dmgDialog).toHaveAttribute("data-panel-id", "CommonDamageChartPanel");
            expect(dmgDialog.querySelector("[data-damage-chart-unit-list='true']")).toBeNull();
            expect(dmgDialog.querySelector("select")).toBeNull();
            expect(dmgDialog.querySelector("h3")).toBeNull();

            const unitSelectWrap = dmgDialog.querySelector("[data-damage-chart-unit-select='true']") as HTMLElement;
            expect(unitSelectWrap).not.toBeNull();
            expect(unitSelectWrap).toHaveClass("shrink-0");

            const unitTrigger = within(unitSelectWrap).getByRole("combobox", { name: "Units" });
            expect(unitTrigger).toHaveTextContent("Infantry");
            expect(dmgDialog.querySelector("[data-unit-stat='cost']")).toHaveTextContent("1000");

            fireEvent.mouseDown(unitTrigger, { button: 0 });
            const unitBackdrop = await waitFor(() => {
                const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(unitBackdrop).toHaveClass("bg-surface-scrim/60");

            const unitListbox = screen.getByRole("listbox", { name: "Units" });
            const unitOptions = within(unitListbox).getAllByRole("option");
            expect(unitOptions).toHaveLength(2);
            expect(unitOptions[0]).toHaveTextContent("Infantry");
            expect(unitOptions[0]).toHaveTextContent("#1");
            expect(unitOptions[1]).toHaveTextContent("Tank");
            expect(unitOptions[1]).toHaveTextContent("#2");

            fireEvent.pointerDown(unitOptions[1], { pointerType: "touch", button: 0 });
            fireEvent.click(unitOptions[1], { button: 0 });

            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(unitTrigger).toHaveTextContent("Tank");
            expect(dmgDialog.querySelector("[data-unit-stat='cost']")).toHaveTextContent("7000");

            // Re-open unit dropdown and press apkBack -> closes only popup
            fireEvent.mouseDown(unitTrigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonDamageChartPanel");

            // Switch to TileChartModal
            fireEvent.click(within(dmgDialog).getByRole("button", { name: "Terrain" }));
            const tileDialog = await waitFor(() => {
                const el = screen.getByRole("dialog");
                expect(el).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
                return el;
            });
            expect(tileDialog.querySelector("[data-tile-chart-list='true']")).toBeNull();
            expect(tileDialog.querySelector("select")).toBeNull();
            expect(tileDialog.querySelector("h3")).toBeNull();
            expect(tileDialog.querySelector("[data-tile-move-cost='true']")).not.toBeNull();

            const tileSelectWrap = tileDialog.querySelector("[data-tile-chart-select='true']") as HTMLElement;
            expect(tileSelectWrap).not.toBeNull();
            expect(tileSelectWrap).toHaveClass("shrink-0");

            const tileTrigger = within(tileSelectWrap).getByRole("combobox", { name: "Terrain" });
            expect(tileTrigger).toHaveTextContent("Plain");

            fireEvent.mouseDown(tileTrigger, { button: 0 });
            const tileBackdrop = await waitFor(() => {
                const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(tileBackdrop).toHaveClass("bg-surface-scrim/60");

            const tileListbox = screen.getByRole("listbox", { name: "Terrain" });
            const tileOptions = within(tileListbox).getAllByRole("option");
            expect(tileOptions).toHaveLength(2);
            expect(tileOptions[0]).toHaveTextContent("Plain");
            expect(tileOptions[0]).toHaveTextContent("#1");
            expect(tileOptions[1]).toHaveTextContent("Meteor");
            expect(tileOptions[1]).toHaveTextContent("#2");

            fireEvent.pointerDown(tileOptions[1], { pointerType: "touch", button: 0 });
            fireEvent.click(tileOptions[1], { button: 0 });

            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(tileTrigger).toHaveTextContent("Meteor");
            expect(tileDialog.querySelector("[data-tile-defense-damage='true']")).not.toBeNull();

            // Re-open tile dropdown and press apkBack -> closes only popup
            fireEvent.mouseDown(tileTrigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("prevents damage and move-cost tables from shrinking in mobile landscape DamageChartModal", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const uninstall = installProfileSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });

            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig }));

            const dmgDialog = await screen.findByRole("dialog");
            expect(dmgDialog).toHaveAttribute("data-panel-id", "CommonDamageChartPanel");
            expect(dmgDialog).toHaveAttribute("data-tw-modal-compact", "true");
            expect(dmgDialog.querySelector("[data-damage-chart-unit-list='true']")).not.toBeNull();
            expect(dmgDialog.querySelector("[data-damage-chart-unit-select='true']")).toBeNull();

            const tablist = dmgDialog.querySelector("[role='tablist']") as HTMLElement;
            expect(tablist).not.toBeNull();
            expect(tablist).toHaveClass("shrink-0", "border-b");

            const damageTab = dmgDialog.querySelector("[data-damage-chart-tab='damage']") as HTMLElement;
            const moveCostTab = dmgDialog.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement;
            expect(damageTab).toHaveClass("border-b-2", "data-[active]:border-accent-gold");
            expect(moveCostTab).toHaveClass("border-b-2", "data-[active]:border-accent-gold");
            expect(damageTab).toHaveAttribute("aria-selected", "true");
            expect(damageTab).toHaveAttribute("data-active");
            expect(moveCostTab).toHaveAttribute("aria-selected", "false");
            expect(moveCostTab).not.toHaveAttribute("data-active");

            const damageTable = dmgDialog.querySelector("[data-damage-table='true']") as HTMLElement;
            expect(damageTable).not.toBeNull();
            expect(damageTable).toHaveClass("shrink-0", "overflow-x-auto");
            const damagePanel = damageTable.parentElement as HTMLElement;
            expect(damagePanel).toHaveAttribute("role", "tabpanel");
            expect(damagePanel).toHaveClass("shrink-0");
            const tabsRoot = damagePanel.parentElement as HTMLElement;
            expect(tabsRoot).toHaveClass("shrink-0");
            expect(tabsRoot.parentElement).toHaveClass("flex-col", "overflow-y-auto");

            fireEvent.click(moveCostTab);
            const moveCostTable = dmgDialog.querySelector("[data-move-cost-table='true']") as HTMLElement;
            expect(moveCostTable).not.toBeNull();
            expect(moveCostTable).toHaveClass("shrink-0");
            const moveCostPanel = moveCostTable.parentElement as HTMLElement;
            expect(moveCostPanel).toHaveAttribute("role", "tabpanel");
            expect(moveCostPanel).toHaveClass("shrink-0");
            expect(damageTab).toHaveAttribute("aria-selected", "false");
            expect(damageTab).not.toHaveAttribute("data-active");
            expect(moveCostTab).toHaveAttribute("aria-selected", "true");
            expect(moveCostTab).toHaveAttribute("data-active");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("renders all DamageChartModal and TileChartModal stat cards as uniform 2-row inline cards", async () => {
        seedCommonText();
        const baseConfig = createFakeGameConfig();
        const richUnitCfg = {
            ...baseConfig.getUnitTemplateCfg(1),
            getMoveRange: () => 3,
            getFuelConsumptionPerTurn: () => 5,
            getMinAttackRange: () => 1,
            getMaxAttackRange: () => 1,
            getCanAttackAfterMove: () => true,
            getMaxProduceMaterial: () => 4,
            getProduceUnitTypeId: () => 1,
            getMaxLoadUnitsCount: () => 2,
            getLoadUnitCategoryId: () => 1,
        };
        const richTileCfg = {
            ...baseConfig.getTileTemplateCfg(1),
            getDefenseUnitCategoryId: () => 1,
            getDefenseAmount: () => 20,
            getVisionRange: () => 5,
            getIsVisionEnabledForAllPlayers: () => true,
            getRepairUnitCategoryId: () => 1,
            getRepairAmount: () => 2,
        };
        const gameConfig = {
            ...baseConfig,
            getUnitTemplateCfg: () => richUnitCfg,
            getTileTemplateCfg: () => richTileCfg,
            getTileTypeArrayForTileChart: () => [1],
        } as unknown as GameConfigs_GameConfig.GameConfig;

        const showHelpSpy = vi.spyOn(UiBridges_AppUiBridge, "showHelp").mockImplementation(() => {});
        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig }));

            const dmgDialog = await screen.findByRole("dialog");
            expect(dmgDialog).toHaveAttribute("data-panel-id", "CommonDamageChartPanel");

            const unitCards = Array.from(dmgDialog.querySelectorAll("[data-unit-stat]"));
            expect(unitCards.length).toBeGreaterThan(0);
            for (const card of unitCards) {
                expect(card.children).toHaveLength(2);
                expect(card.children[0]).toHaveAttribute("data-stat-card-row", "label");
                expect(card.children[1]).toHaveAttribute("data-stat-card-row", "value");
            }

            const assertUnitCard = (id: string, expectedValue: string, expectedExtra: string, extraIsMono: boolean): void => {
                const valueRow = dmgDialog.querySelector(`[data-unit-stat='${id}'] [data-stat-card-row='value']`) as HTMLElement;
                expect(valueRow).not.toBeNull();
                const valueEl = valueRow.querySelector("[data-stat-card-value='true']") as HTMLElement;
                const extraEl = valueRow.querySelector("[data-stat-card-extra='true']") as HTMLElement;
                expect(valueEl).toHaveTextContent(expectedValue);
                expect(extraEl).toHaveTextContent(expectedExtra);
                if (extraIsMono) {
                    expect(extraEl).toHaveClass("font-mono");
                } else {
                    expect(extraEl).not.toHaveClass("font-mono");
                }
            };

            assertUnitCard("movement", "3", "InfantryMove", false);
            assertUnitCard("fuel", "99 / 99", "-5", true);
            assertUnitCard("range", "1 - 1", "Direct", false);
            assertUnitCard("produceMaterial", "4 / 4", "Infantry", false);
            assertUnitCard("loadUnit", "0 / 2", "Foot", false);

            // Switch to TileChartModal
            fireEvent.click(within(dmgDialog).getByRole("button", { name: "Terrain" }));
            const tileDialog = await waitFor(() => {
                const el = screen.getByRole("dialog");
                expect(el).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
                return el;
            });

            const tileCards = Array.from(tileDialog.querySelectorAll("[data-tile-stat]"));
            expect(tileCards.length).toBeGreaterThan(0);
            for (const card of tileCards) {
                expect(card.children).toHaveLength(2);
                expect(card.children[0]).toHaveAttribute("data-stat-card-row", "label");
                expect(card.children[1]).toHaveAttribute("data-stat-card-row", "value");
            }

            // defenseBonus: numeric-first (+20 Foot)
            const defRow = tileDialog.querySelector("[data-tile-stat='defenseBonus'] [data-stat-card-row='value']") as HTMLElement;
            const defValue = defRow.querySelector("[data-stat-card-value='true']") as HTMLElement;
            const defExtra = defRow.querySelector("[data-stat-card-extra='true']") as HTMLElement;
            expect(defValue).toHaveTextContent("+20");
            expect(defValue).toHaveClass("font-mono");
            expect(defExtra).toHaveTextContent("Foot");
            expect(defExtra).not.toHaveClass("font-mono");

            // repairUnitCategory: category-first (Foot +20)
            const repRow = tileDialog.querySelector("[data-tile-stat='repairUnitCategory'] [data-stat-card-row='value']") as HTMLElement;
            const repValue = repRow.querySelector("[data-stat-card-value='true']") as HTMLElement;
            const repExtra = repRow.querySelector("[data-stat-card-extra='true']") as HTMLElement;
            expect(repValue).toHaveTextContent("Foot");
            expect(repValue).not.toHaveClass("font-mono");
            expect(repExtra).toHaveTextContent("+20");
            expect(repExtra).toHaveClass("font-mono");

            // vision: 5 Visible on same value row
            const visRow = tileDialog.querySelector("[data-tile-stat='vision'] [data-stat-card-row='value']") as HTMLElement;
            expect(visRow.querySelector("[data-stat-card-value='true']")).toHaveTextContent("5");
            expect(visRow.querySelector("[data-stat-card-extra='true']")).toHaveTextContent("Visible");

            // Help button on defenseBonus still invokes showHelp
            const defCard = tileDialog.querySelector("[data-tile-stat='defenseBonus']") as HTMLElement;
            fireEvent.click(within(defCard).getByRole("button", { name: "Help Defense" }));
            expect(showHelpSpy).toHaveBeenCalledTimes(1);
        } finally {
            uninstall();
        }
    });

    it("supports Plan A header switch, stepper navigation, keyboard shortcuts, and empty/single edge cases for DamageChartModal and TileChartModal", async () => {
        seedCommonText();
        const baseConfig = createFakeGameConfig();
        const textById: Record<number, string> = {
            1: "Infantry",
            2: "Plain",
            3: "Meteor",
            4: "Foot",
            5: "InfantryMove",
            6: "Tank",
        };
        const unitCfg1 = baseConfig.getUnitTemplateCfg(1);
        const unitCfg2 = {
            ...unitCfg1,
            getNameTextId: () => 6,
            getProductionCost: () => 7000,
        };
        const twoItemConfig = {
            ...baseConfig,
            getAllUnitTypeArray: () => [1, 2],
            getUnitTemplateCfg: (unitType: number) => (unitType === 2 ? unitCfg2 : unitCfg1),
            getTileTypeArrayForTileChart: () => [1, 2],
            getTextArray: (id: number) => [textById[id] ?? "Name"],
        } as unknown as GameConfigs_GameConfig.GameConfig;

        const singleItemConfig = {
            ...baseConfig,
            getAllUnitTypeArray: () => [1],
            getTileTypeArrayForTileChart: () => [1],
        } as unknown as GameConfigs_GameConfig.GameConfig;

        const emptyItemConfig = {
            ...baseConfig,
            getAllUnitTypeArray: () => [],
            getTileTypeArrayForTileChart: () => [],
        } as unknown as GameConfigs_GameConfig.GameConfig;

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
        const scrollIntoViewSpy = vi.fn();
        Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
            value: scrollIntoViewSpy,
            configurable: true,
            writable: true,
        });

        const uninstall = installProfileSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

            const { unmount } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig: twoItemConfig }));

            const dmgDialog = await screen.findByRole("dialog");
            expect(dmgDialog).toHaveAttribute("data-panel-id", "CommonDamageChartPanel");

            const dmgHeader = dmgDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const dmgFooter = dmgDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;

            // Plan A placement: switch button in header right before Close, stepper in footer
            const dmgSwitchBtn = dmgHeader.querySelector("[data-chart-switch-btn='tile']") as HTMLElement;
            const dmgCloseBtn = within(dmgHeader).getByRole("button", { name: "Close" });
            expect(dmgSwitchBtn).not.toBeNull();
            expect(dmgSwitchBtn).toHaveClass("h-8");
            expect(dmgSwitchBtn).toHaveTextContent("Terrain");
            expect(dmgSwitchBtn.nextElementSibling).toBe(dmgCloseBtn);
            expect(within(dmgFooter).queryByRole("button", { name: "Terrain" })).not.toBeInTheDocument();

            const dmgPrevBtn = within(dmgFooter).getByRole("button", { name: "Previous" });
            const dmgNextBtn = within(dmgFooter).getByRole("button", { name: "Next" });
            expect(dmgPrevBtn).toBeDisabled();
            expect(dmgNextBtn).not.toBeDisabled();
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");

            // Keep activeTable="moveCost" across stepping
            fireEvent.click(dmgDialog.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement);
            expect(dmgDialog.querySelector("[data-move-cost-table='true']")).not.toBeNull();

            scrollIntoViewSpy.mockClear();
            fireEvent.click(dmgNextBtn);
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(dmgPrevBtn).not.toBeDisabled();
            expect(dmgNextBtn).toBeDisabled();
            expect(dmgDialog.querySelector("[data-unit-stat='cost']")).toHaveTextContent("7000");
            expect(dmgDialog.querySelector("[data-move-cost-table='true']")).not.toBeNull();
            expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
            expect((scrollIntoViewSpy.mock.contexts.at(-1) as HTMLElement | undefined)?.getAttribute("data-unit-type-item")).toBe("2");

            // Modifier keys are ignored
            fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
            fireEvent.keyDown(window, { key: "ArrowLeft", ctrlKey: true });
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");

            // Keyboard ArrowLeft / ArrowRight step cleanly
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            expect(dmgDialog.querySelector("[data-unit-stat='cost']")).toHaveTextContent("1000");

            // Focused combobox or tablist blocks shortcut
            const fakeCombo = document.createElement("button");
            fakeCombo.setAttribute("role", "combobox");
            dmgDialog.appendChild(fakeCombo);
            fireEvent.keyDown(fakeCombo, { key: "ArrowRight" });
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            fakeCombo.remove();

            const moveCostTab = dmgDialog.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement;
            fireEvent.keyDown(moveCostTab, { key: "ArrowRight" });
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");

            fireEvent.keyDown(window, { key: "ArrowRight" });
            expect(dmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");

            // Switch to TileChartModal via header button
            fireEvent.click(dmgSwitchBtn);
            const tileDialog = await waitFor(() => {
                const el = screen.getByRole("dialog");
                expect(el).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
                return el;
            });
            const tileHeader = tileDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const tileFooter = tileDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;

            const tileSwitchBtn = tileHeader.querySelector("[data-chart-switch-btn='unit']") as HTMLElement;
            const tileCloseBtn = within(tileHeader).getByRole("button", { name: "Close" });
            expect(tileSwitchBtn).not.toBeNull();
            expect(tileSwitchBtn).toHaveClass("h-8");
            expect(tileSwitchBtn).toHaveTextContent("Units");
            expect(tileSwitchBtn.nextElementSibling).toBe(tileCloseBtn);
            expect(within(tileFooter).queryByRole("button", { name: "Units" })).not.toBeInTheDocument();

            const tilePrevBtn = within(tileFooter).getByRole("button", { name: "Previous" });
            const tileNextBtn = within(tileFooter).getByRole("button", { name: "Next" });
            expect(tilePrevBtn).toBeDisabled();
            expect(tileNextBtn).not.toBeDisabled();
            expect(tileFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            expect(tileDialog.querySelector("[data-tile-move-cost='true']")).not.toBeNull();

            // Synthetic CommonHelpPanel on top of overlay stack blocks ArrowRight
            const helpOverlayId = AppSessions_NavigationStore.pushOverlay({
                panelId: "CommonHelpPanel",
                source: "react",
                blocking: true,
                dismissibleByEscape: true,
                scope: "route",
                layer: 30,
            });
            try {
                fireEvent.keyDown(window, { key: "ArrowRight" });
                expect(tileFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            } finally {
                AppSessions_NavigationStore.closeOverlay(helpOverlayId, "close");
            }

            // Step to tile #2 via Next button (moves from move-cost to defense-damage)
            scrollIntoViewSpy.mockClear();
            fireEvent.click(tileNextBtn);
            expect(tileFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("2 / 2");
            expect(tilePrevBtn).not.toBeDisabled();
            expect(tileNextBtn).toBeDisabled();
            expect(tileDialog.querySelector("[data-tile-defense-damage='true']")).not.toBeNull();
            expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
            expect((scrollIntoViewSpy.mock.contexts.at(-1) as HTMLElement | undefined)?.getAttribute("data-tile-type-item")).toBe("2");

            // Step back via ArrowLeft
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            expect(tileFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            expect(tileDialog.querySelector("[data-tile-move-cost='true']")).not.toBeNull();
            unmount();

            // Short landscape (844x390) uses compact h-7 header switch button
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            const { unmount: unmountShort } = render(<ProfileSliceOverlayHost />);
            const shortTileDialog = screen.getByRole("dialog");
            const shortSwitchBtn = shortTileDialog.querySelector("[data-chart-switch-btn='unit']") as HTMLElement;
            expect(shortSwitchBtn).toHaveClass("h-7");
            fireEvent.click(within(shortTileDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            unmountShort();

            // Mobile portrait: open Select popup blocks ArrowRight shortcut
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            const modalRoot = document.getElementById("tw-modal-root")!;
            const { unmount: unmountPortrait } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig: twoItemConfig }));
            const portraitDmgDialog = await screen.findByRole("dialog");
            const unitTrigger = within(portraitDmgDialog.querySelector("[data-damage-chart-unit-select='true']") as HTMLElement)
                .getByRole("combobox", { name: "Units" });
            fireEvent.mouseDown(unitTrigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            fireEvent.keyDown(window, { key: "ArrowRight" });
            expect(portraitDmgDialog.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 2");
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            fireEvent.click(within(portraitDmgDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement).getByRole("button", { name: "Close" }));
            unmountPortrait();

            // Single-item edge case: 1 / 1 with both buttons disabled
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { unmount: unmountSingle } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig: singleItemConfig }));
            const singleDmgDialog = await screen.findByRole("dialog");
            const singleDmgFooter = singleDmgDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(singleDmgFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("1 / 1");
            expect(within(singleDmgFooter).getByRole("button", { name: "Previous" })).toBeDisabled();
            expect(within(singleDmgFooter).getByRole("button", { name: "Next" })).toBeDisabled();
            fireEvent.click(within(singleDmgFooter).getByRole("button", { name: "Close" }));
            unmountSingle();

            // Empty-list edge case: 0 / 0 with both buttons disabled
            const { unmount: unmountEmpty } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonTileChartPanel", { gameConfig: emptyItemConfig }));
            const emptyTileDialog = await screen.findByRole("dialog");
            const emptyTileFooter = emptyTileDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(emptyTileFooter.querySelector("[data-stepper-counter='true']")).toHaveTextContent("0 / 0");
            expect(within(emptyTileFooter).getByRole("button", { name: "Previous" })).toBeDisabled();
            expect(within(emptyTileFooter).getByRole("button", { name: "Next" })).toBeDisabled();
            unmountEmpty();
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
            if (origScrollIntoView === undefined) {
                Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
            } else {
                Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
                    value: origScrollIntoView,
                    configurable: true,
                    writable: true,
                });
            }
        }
    });

    it("supports hot rollback for profile and settings slices independently", async () => {
        seedCommonText();
        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const uninstallProfile = installProfileSlice();
        const uninstallSettings = installSettingsSlice();
        try {
            render(
                <>
                    <SettingsSliceOverlayHost />
                    <ProfileSliceOverlayHost />
                </>,
            );
            await act(async () => openPanelOrLegacy("UserSettingsPanel"));
            await act(async () => openPanelOrLegacy("CommonGameChartPanel"));
            expect(screen.getAllByRole("dialog")).toHaveLength(2);

            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices([PROFILE_SLICE_ID]);
            });
            expect(screen.getAllByRole("dialog")).toHaveLength(1);
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "UserSettingsPanel");

            await act(async () => openPanelOrLegacy("CommonGameChartPanel"));
            expect(legacyOpenSpy).toHaveBeenCalledWith("CommonGameChartPanel", undefined);

            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices([PROFILE_SLICE_ID, SETTINGS_SLICE_ID]);
            });
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        } finally {
            uninstallSettings();
            uninstallProfile();
        }
    });

    it("frames UnitSprite as 1.5x bottom-centered texture inside size×size overflow-visible box for res01 and res02", async () => {
        const res01Key = "unit_res01_ver00_type08_state00_act00_skin01_frame00";
        const res02Key = "unit_res02_ver01_type01_state00_act00_skin01_frame00";

        let resolveRes01Sheet!: () => void;
        const res01SheetGate = new Promise<void>(resolve => {
            resolveRes01Sheet = resolve;
        });

        VisualAssets_SpriteManifest.setAssetTransport({
            resolveAssetUrl: vpath => `/mock/${vpath}`,
            fetchJson: async <T,>(url: string): Promise<T | null> => {
                if (url.endsWith("default.res.json")) {
                    return {
                        resources: [
                            {
                                name: "unit_res01_ver00_json",
                                type: "sheet",
                                url: "assets/unit_res01_ver00.json",
                                subkeys: res01Key,
                            },
                            {
                                name: "unit_res02_ver01_json",
                                type: "sheet",
                                url: "assets/unit_res02_ver01.json",
                                subkeys: res02Key,
                            },
                        ],
                    } as T;
                }
                if (url.endsWith("unit_res01_ver00.json")) {
                    await res01SheetGate;
                    return {
                        file: "unit_res01_ver00.png",
                        meta: { sheetsize: "512x512" },
                        frames: {
                            [res01Key]: {
                                x: 0,
                                y: 0,
                                w: 24,
                                h: 26,
                                offX: 6,
                                offY: 10,
                                sourceW: 36,
                                sourceH: 36,
                            },
                        },
                    } as T;
                }
                if (url.endsWith("unit_res02_ver01.json")) {
                    return {
                        file: "unit_res02_ver01.png",
                        meta: { sheetsize: "512x512" },
                        frames: {
                            [res02Key]: {
                                x: 0,
                                y: 0,
                                w: 48,
                                h: 48,
                                offX: 12,
                                offY: 24,
                                sourceW: 72,
                                sourceH: 72,
                            },
                        },
                    } as T;
                }
                return null;
            },
        });

        try {
            vi.spyOn(GameVersions_Utils, "getCurrentGameEssentialConfig").mockReturnValue({
                textureResolutionTypeId: Graphics_Constants.TextureResolutionId.Dor,
            } as ReturnType<typeof GameVersions_Utils.getCurrentGameEssentialConfig>);
            vi.spyOn(Users_Model, "getSelfSettingsTextureVersion").mockReturnValue(Graphics_Constants.TextureVersionId.V0);

            const { container, unmount } = render(
                <div>
                    <UnitSprite unitTypeId={8} size={32} alt="Anti-Air" />
                    <UnitSprite unitTypeId={8} size={20} />
                </div>,
            );

            // Loading state checks (res01, type08)
            const wrappers = container.querySelectorAll("[data-unit-sprite-type='8']");
            expect(wrappers).toHaveLength(2);
            const labeled = wrappers[0] as HTMLElement;
            const decorative = wrappers[1] as HTMLElement;

            expect(labeled).toHaveAttribute("role", "img");
            expect(labeled).toHaveAttribute("aria-label", "Anti-Air");
            expect(labeled).not.toHaveAttribute("aria-hidden");
            expect(labeled).toHaveAttribute("data-unit-sprite-size", "32");
            expect(labeled.style.width).toBe("32px");
            expect(labeled.style.height).toBe("32px");
            expect(labeled).toHaveClass("overflow-visible");

            expect(decorative).not.toHaveAttribute("role");
            expect(decorative).not.toHaveAttribute("aria-label");
            expect(decorative).toHaveAttribute("aria-hidden", "true");
            expect(decorative).toHaveAttribute("data-unit-sprite-size", "20");
            expect(decorative.style.width).toBe("20px");
            expect(decorative.style.height).toBe("20px");

            const loadingInner = labeled.querySelector(`[data-sprite-key='${res01Key}']`) as HTMLElement;
            expect(loadingInner).toHaveAttribute("data-sprite-state", "loading");
            expect(loadingInner.style.position).toBe("absolute");
            expect(loadingInner.style.width).toBe("48px");
            expect(loadingInner.style.height).toBe("48px");
            expect(loadingInner.style.left).toBe("-8px");
            expect(["0", "0px"]).toContain(loadingInner.style.bottom);
            expect(loadingInner).toHaveClass("pointer-events-none", "border-0", "bg-transparent");
            expect(loadingInner).not.toHaveClass("bg-surface-2");

            // Loaded sheetFrame state checks (res01, type08 with 2px top overflow: offY=10, h=26, sourceH=36)
            act(() => {
                resolveRes01Sheet();
            });
            await waitFor(() => {
                expect(labeled.querySelector(`[data-sprite-key='${res01Key}']`)).toHaveAttribute("data-sprite-state", "loaded");
            });

            const loadedRes01 = labeled.querySelector(`[data-sprite-key='${res01Key}']`) as HTMLElement;
            expect(loadedRes01).toHaveAttribute("data-sprite-kind", "sheetFrame");
            expect(loadedRes01).toHaveAttribute("data-pixelated", "true");
            expect(loadedRes01.style.position).toBe("absolute");
            expect(loadedRes01.style.width).toBe("48px");
            expect(loadedRes01.style.height).toBe("48px");
            expect(loadedRes01.style.left).toBe("-8px");
            expect(["0", "0px"]).toContain(loadedRes01.style.bottom);
            expect(loadedRes01).toHaveClass("pointer-events-none");

            const loadedRes01Small = decorative.querySelector(`[data-sprite-key='${res01Key}']`) as HTMLElement;
            expect(loadedRes01Small.style.position).toBe("absolute");
            expect(loadedRes01Small.style.width).toBe("30px");
            expect(loadedRes01Small.style.height).toBe("30px");
            expect(loadedRes01Small.style.left).toBe("-5px");
            expect(["0", "0px"]).toContain(loadedRes01Small.style.bottom);
            unmount();

            // Loaded sheetFrame state checks (res02: 72x72 texture for 48x48 standard box)
            vi.spyOn(GameVersions_Utils, "getCurrentGameEssentialConfig").mockReturnValue({
                textureResolutionTypeId: Graphics_Constants.TextureResolutionId.Trilogy,
            } as ReturnType<typeof GameVersions_Utils.getCurrentGameEssentialConfig>);
            vi.spyOn(Users_Model, "getSelfSettingsTextureVersion").mockReturnValue(Graphics_Constants.TextureVersionId.V1);

            const { container: res02Container } = render(
                <UnitSprite unitTypeId={1} size={24} alt="Mech" />,
            );
            const res02Wrapper = res02Container.querySelector("[data-unit-sprite-type='1']") as HTMLElement;
            expect(res02Wrapper).toHaveAttribute("data-unit-sprite-size", "24");
            expect(res02Wrapper.style.width).toBe("24px");
            expect(res02Wrapper.style.height).toBe("24px");
            expect(res02Wrapper).toHaveClass("overflow-visible");

            await waitFor(() => {
                expect(res02Wrapper.querySelector(`[data-sprite-key='${res02Key}']`)).toHaveAttribute("data-sprite-state", "loaded");
            });
            const loadedRes02 = res02Wrapper.querySelector(`[data-sprite-key='${res02Key}']`) as HTMLElement;
            expect(loadedRes02).toHaveAttribute("data-sprite-kind", "sheetFrame");
            expect(loadedRes02).toHaveAttribute("data-pixelated", "true");
            expect(loadedRes02.style.position).toBe("absolute");
            expect(loadedRes02.style.width).toBe("36px");
            expect(loadedRes02.style.height).toBe("36px");
            expect(loadedRes02.style.left).toBe("-6px");
            expect(["0", "0px"]).toContain(loadedRes02.style.bottom);
            expect(loadedRes02).toHaveClass("pointer-events-none");
        } finally {
            VisualAssets_SpriteManifest.resetForTest();
        }
    });

    it("frames TileLayersSprite as 1x1 base and 1x2 bottom-aligned object inside size×size overflow-visible box for res01 and res02", async () => {
        const res01BaseKey = "tileBase_res01_ver00_theme00_type01_state00_shape00_skin00_frame00";
        const res01ObjKey = "tileObject_res01_ver00_theme00_type07_state00_shape00_skin00_frame00";
        const res02BaseKey = "tileBase_res02_ver01_theme00_type01_state00_shape00_skin00_frame00";
        const res02ObjKey = "tileObject_res02_ver01_theme00_type15_state00_shape00_skin01_frame00";

        let resolveRes01Sheets!: () => void;
        const res01SheetGate = new Promise<void>(resolve => {
            resolveRes01Sheets = resolve;
        });

        VisualAssets_SpriteManifest.setAssetTransport({
            resolveAssetUrl: vpath => `/mock/${vpath}`,
            fetchJson: async <T,>(url: string): Promise<T | null> => {
                if (url.endsWith("default.res.json")) {
                    return {
                        resources: [
                            {
                                name: "tileBase_res01_ver00_json",
                                type: "sheet",
                                url: "assets/tileBase_res01_ver00.json",
                                subkeys: res01BaseKey,
                            },
                            {
                                name: "tileObject_res01_ver00_json",
                                type: "sheet",
                                url: "assets/tileObject_res01_ver00.json",
                                subkeys: res01ObjKey,
                            },
                            {
                                name: "tileBase_res02_ver01_json",
                                type: "sheet",
                                url: "assets/tileBase_res02_ver01.json",
                                subkeys: res02BaseKey,
                            },
                            {
                                name: "tileObject_res02_ver01_json",
                                type: "sheet",
                                url: "assets/tileObject_res02_ver01.json",
                                subkeys: res02ObjKey,
                            },
                        ],
                    } as T;
                }
                if (url.endsWith("tileBase_res01_ver00.json")) {
                    await res01SheetGate;
                    return {
                        file: "tileBase_res01_ver00.png",
                        meta: { sheetsize: "256x256" },
                        frames: {
                            [res01BaseKey]: {
                                x: 0,
                                y: 0,
                                w: 24,
                                h: 24,
                                offX: 0,
                                offY: 0,
                                sourceW: 24,
                                sourceH: 24,
                            },
                        },
                    } as T;
                }
                if (url.endsWith("tileObject_res01_ver00.json")) {
                    await res01SheetGate;
                    return {
                        file: "tileObject_res01_ver00.png",
                        meta: { sheetsize: "256x256" },
                        frames: {
                            [res01ObjKey]: {
                                x: 0,
                                y: 0,
                                w: 22,
                                h: 44,
                                offX: 1,
                                offY: 4,
                                sourceW: 24,
                                sourceH: 48,
                            },
                        },
                    } as T;
                }
                if (url.endsWith("tileBase_res02_ver01.json")) {
                    return {
                        file: "tileBase_res02_ver01.png",
                        meta: { sheetsize: "256x256" },
                        frames: {
                            [res02BaseKey]: {
                                x: 0,
                                y: 0,
                                w: 48,
                                h: 48,
                                offX: 0,
                                offY: 0,
                                sourceW: 48,
                                sourceH: 48,
                            },
                        },
                    } as T;
                }
                if (url.endsWith("tileObject_res02_ver01.json")) {
                    return {
                        file: "tileObject_res02_ver01.png",
                        meta: { sheetsize: "256x256" },
                        frames: {
                            [res02ObjKey]: {
                                x: 0,
                                y: 0,
                                w: 46,
                                h: 70,
                                offX: 2,
                                offY: 24,
                                sourceW: 48,
                                sourceH: 96,
                            },
                        },
                    } as T;
                }
                return null;
            },
        });

        try {
            vi.spyOn(GameVersions_Utils, "getCurrentGameEssentialConfig").mockReturnValue({
                textureResolutionTypeId: Graphics_Constants.TextureResolutionId.Dor,
            } as ReturnType<typeof GameVersions_Utils.getCurrentGameEssentialConfig>);
            vi.spyOn(Users_Model, "getSelfSettingsTextureVersion").mockReturnValue(Graphics_Constants.TextureVersionId.V0);

            const { container, unmount } = render(
                <div>
                    <TileLayersSprite
                        baseTypeId={Tiles_Constants_Common.BaseTypeId.Plain}
                        objectTypeId={7}
                        size={32}
                        alt="Fire"
                        dataTileSpriteType={13}
                    />
                    <TileLayersSprite
                        baseTypeId={Tiles_Constants_Common.BaseTypeId.Plain}
                        objectTypeId={7}
                        size={20}
                    />
                </div>,
            );

            const labeled = container.querySelector("[data-tile-sprite-type='13']") as HTMLElement;
            const decorative = container.querySelectorAll("[data-tile-sprite-size]")[1] as HTMLElement;

            expect(labeled).toHaveAttribute("role", "img");
            expect(labeled).toHaveAttribute("aria-label", "Fire");
            expect(labeled).not.toHaveAttribute("aria-hidden");
            expect(labeled).toHaveAttribute("data-tile-sprite-size", "32");
            expect(labeled.style.width).toBe("32px");
            expect(labeled.style.height).toBe("32px");
            expect(labeled).toHaveClass("overflow-visible");

            expect(decorative).not.toHaveAttribute("role");
            expect(decorative).not.toHaveAttribute("aria-label");
            expect(decorative).toHaveAttribute("aria-hidden", "true");
            expect(decorative).toHaveAttribute("data-tile-sprite-size", "20");
            expect(decorative.style.width).toBe("20px");
            expect(decorative.style.height).toBe("20px");

            // Loading state assertions for both stacked layers (base 1x1 + object 1x2)
            const loadingBase = labeled.querySelector(`[data-sprite-key='${res01BaseKey}']`) as HTMLElement;
            const loadingObj = labeled.querySelector(`[data-sprite-key='${res01ObjKey}']`) as HTMLElement;
            expect(loadingBase).toHaveAttribute("data-sprite-state", "loading");
            expect(loadingObj).toHaveAttribute("data-sprite-state", "loading");
            for (const [el, expectedH] of [[loadingBase, "32px"], [loadingObj, "64px"]] as const) {
                expect(el.style.position).toBe("absolute");
                expect(el.style.width).toBe("32px");
                expect(el.style.height).toBe(expectedH);
                expect(["0", "0px"]).toContain(el.style.left);
                expect(["0", "0px"]).toContain(el.style.bottom);
                expect(el).toHaveClass("pointer-events-none", "border-0", "bg-transparent");
                expect(el).not.toHaveClass("bg-surface-2");
            }

            // Loaded sheetFrame state assertions (res01 ver00 Fire type07)
            act(() => {
                resolveRes01Sheets();
            });
            await waitFor(() => {
                expect(labeled.querySelector(`[data-sprite-key='${res01BaseKey}']`)).toHaveAttribute("data-sprite-state", "loaded");
                expect(labeled.querySelector(`[data-sprite-key='${res01ObjKey}']`)).toHaveAttribute("data-sprite-state", "loaded");
            });

            const loadedBase = labeled.querySelector(`[data-sprite-key='${res01BaseKey}']`) as HTMLElement;
            const loadedObj = labeled.querySelector(`[data-sprite-key='${res01ObjKey}']`) as HTMLElement;
            for (const [el, expectedH] of [[loadedBase, "32px"], [loadedObj, "64px"]] as const) {
                expect(el).toHaveAttribute("data-sprite-kind", "sheetFrame");
                expect(el).toHaveAttribute("data-pixelated", "true");
                expect(el.style.position).toBe("absolute");
                expect(el.style.width).toBe("32px");
                expect(el.style.height).toBe(expectedH);
                expect(["0", "0px"]).toContain(el.style.left);
                expect(["0", "0px"]).toContain(el.style.bottom);
                expect(el).toHaveClass("pointer-events-none", "border-0", "bg-transparent");
            }

            const smallObj = decorative.querySelector(`[data-sprite-key='${res01ObjKey}']`) as HTMLElement;
            expect(smallObj.style.position).toBe("absolute");
            expect(smallObj.style.width).toBe("20px");
            expect(smallObj.style.height).toBe("40px");
            expect(["0", "0px"]).toContain(smallObj.style.left);
            expect(["0", "0px"]).toContain(smallObj.style.bottom);
            unmount();

            // Loaded sheetFrame state assertions (res02: base 48x48 + HQ 48x96)
            vi.spyOn(GameVersions_Utils, "getCurrentGameEssentialConfig").mockReturnValue({
                textureResolutionTypeId: Graphics_Constants.TextureResolutionId.Trilogy,
            } as ReturnType<typeof GameVersions_Utils.getCurrentGameEssentialConfig>);
            vi.spyOn(Users_Model, "getSelfSettingsTextureVersion").mockReturnValue(Graphics_Constants.TextureVersionId.V1);

            const { container: res02Container } = render(
                <TileLayersSprite
                    baseTypeId={Tiles_Constants_Common.BaseTypeId.Plain}
                    objectTypeId={Tiles_Constants_Common.ObjectTypeId.Headquarters}
                    skinId={ForceSkins_Constants.SkinId.First}
                    size={24}
                    alt="HQ P1"
                />,
            );
            const res02Wrapper = res02Container.querySelector("[data-tile-sprite-size='24']") as HTMLElement;
            expect(res02Wrapper.style.width).toBe("24px");
            expect(res02Wrapper.style.height).toBe("24px");
            expect(res02Wrapper).toHaveClass("overflow-visible");

            await waitFor(() => {
                expect(res02Wrapper.querySelector(`[data-sprite-key='${res02BaseKey}']`)).toHaveAttribute("data-sprite-state", "loaded");
                expect(res02Wrapper.querySelector(`[data-sprite-key='${res02ObjKey}']`)).toHaveAttribute("data-sprite-state", "loaded");
            });
            const res02Base = res02Wrapper.querySelector(`[data-sprite-key='${res02BaseKey}']`) as HTMLElement;
            const res02Obj = res02Wrapper.querySelector(`[data-sprite-key='${res02ObjKey}']`) as HTMLElement;
            for (const [el, expectedH] of [[res02Base, "24px"], [res02Obj, "48px"]] as const) {
                expect(el).toHaveAttribute("data-sprite-kind", "sheetFrame");
                expect(el).toHaveAttribute("data-pixelated", "true");
                expect(el.style.position).toBe("absolute");
                expect(el.style.width).toBe("24px");
                expect(el.style.height).toBe(expectedH);
                expect(["0", "0px"]).toContain(el.style.left);
                expect(["0", "0px"]).toContain(el.style.bottom);
                expect(el).toHaveClass("pointer-events-none", "border-0", "bg-transparent");
            }
        } finally {
            VisualAssets_SpriteManifest.resetForTest();
        }
    });

    it("uses aligned 4px-multiple UnitSprite and TileSprite sizes in DamageChartModal and TileChartModal", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const uninstall = installProfileSlice();
        try {
            // Desktop DamageChartModal
            Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
            const { unmount: unmountDesktop } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig }));

            const dmgDialog = await screen.findByRole("dialog");
            const unitList = dmgDialog.querySelector("[data-damage-chart-unit-list='true']") as HTMLElement;
            expect(unitList.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "24");

            const headerHeading = within(dmgDialog).getByRole("heading", { level: 3 });
            const headerPreview = headerHeading.parentElement?.parentElement?.querySelector("[data-unit-sprite-type]") as HTMLElement;
            expect(headerPreview).toHaveAttribute("data-unit-sprite-size", "32");

            const damageTable = dmgDialog.querySelector("[data-damage-table='true']") as HTMLElement;
            expect(damageTable.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "20");
            expect(damageTable.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "20");

            fireEvent.click(dmgDialog.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement);
            const moveCostTable = dmgDialog.querySelector("[data-move-cost-table='true']") as HTMLElement;
            expect(moveCostTable.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "20");

            // Desktop TileChartModal (list + header preview + move-cost card + defense-damage table)
            fireEvent.click(within(dmgDialog).getByRole("button", { name: "Terrain" }));
            const tileDialog = await waitFor(() => {
                const el = screen.getByRole("dialog");
                expect(el).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
                return el;
            });
            const tileList = tileDialog.querySelector("[data-tile-chart-list='true']") as HTMLElement;
            expect(tileList.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "24");

            const tileHeaderHeading = within(tileDialog).getByRole("heading", { level: 3 });
            const tileHeaderPreview = tileHeaderHeading.parentElement?.parentElement?.querySelector("[data-tile-sprite-type]") as HTMLElement;
            expect(tileHeaderPreview).toHaveAttribute("data-tile-sprite-size", "32");
            expect(tileHeaderPreview.parentElement).toHaveClass("size-12", "items-center", "justify-center", "overflow-visible");
            expect(tileHeaderPreview.parentElement).not.toHaveClass("items-end", "h-14", "pb-0.5", "overflow-hidden");

            const tileMoveCost = tileDialog.querySelector("[data-tile-move-cost='true']") as HTMLElement;
            expect(tileMoveCost.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "20");

            fireEvent.click(tileDialog.querySelector("[data-tile-type-item='2']") as HTMLElement);
            const tileDefense = tileDialog.querySelector("[data-tile-defense-damage='true']") as HTMLElement;
            expect(tileDefense.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "20");
            unmountDesktop();
            act(() => {
                resetProfileSliceStoreForTest();
            });

            // Mobile portrait DamageChartModal (Select trigger header + dropdown option)
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonDamageChartPanel", { gameConfig }));

            const mobileDmgDialog = await screen.findByRole("dialog");
            const mobileSelectWrap = mobileDmgDialog.querySelector("[data-damage-chart-unit-select='true']") as HTMLElement;
            const mobileTrigger = within(mobileSelectWrap).getByRole("combobox", { name: "Units" });
            expect(mobileTrigger.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "32");

            fireEvent.mouseDown(mobileTrigger, { button: 0 });
            const mobileListbox = await screen.findByRole("listbox", { name: "Units" });
            const firstOption = within(mobileListbox).getAllByRole("option")[0] as HTMLElement;
            expect(firstOption.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "24");

            // Mobile portrait TileChartModal (Select trigger header + dropdown option)
            fireEvent.click(within(mobileDmgDialog).getByRole("button", { name: "Terrain" }));
            const mobileTileDialog = await waitFor(() => {
                const el = screen.getByRole("dialog");
                expect(el).toHaveAttribute("data-panel-id", "CommonTileChartPanel");
                return el;
            });
            const mobileTileSelectWrap = mobileTileDialog.querySelector("[data-tile-chart-select='true']") as HTMLElement;
            const mobileTileTrigger = within(mobileTileSelectWrap).getByRole("combobox", { name: "Terrain" });
            const mobileTileHeaderPreview = mobileTileTrigger.querySelector("[data-tile-sprite-type]") as HTMLElement;
            expect(mobileTileHeaderPreview).toHaveAttribute("data-tile-sprite-size", "32");
            expect(mobileTileHeaderPreview.parentElement).toHaveClass("size-12", "items-center", "justify-center", "overflow-visible");
            expect(mobileTileHeaderPreview.parentElement).not.toHaveClass("items-end", "h-14", "pb-0.5", "overflow-hidden");
            const mobileTileValueSlot = mobileTileHeaderPreview.parentElement?.parentElement?.parentElement as HTMLElement;
            expect(mobileTileValueSlot).toHaveClass("overflow-visible");
            expect(mobileTileValueSlot).not.toHaveClass("overflow-hidden");

            fireEvent.mouseDown(mobileTileTrigger, { button: 0 });
            const mobileTileListbox = await screen.findByRole("listbox", { name: "Terrain" });
            const firstTileOption = within(mobileTileListbox).getAllByRole("option")[0] as HTMLElement;
            expect(firstTileOption.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "24");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("sizes CoEyeFrame and CoEyeThumbnail uniformly for 90x30 left-aligned eye strips across modals", async () => {
        seedCommonText();
        const gameConfig = createFakeGameConfig();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const uninstall = installProfileSlice();

        VisualAssets_SpriteManifest.setAssetTransport({
            resolveAssetUrl: (virtualPath: string) => `/mock/${virtualPath}`,
            fetchJson: async <T,>(url: string): Promise<T | null> => {
                if (url.endsWith("default.res.json")) {
                    return {
                        resources: [
                            {
                                name: "coHead_json",
                                type: "sheet",
                                url: "assets/texture/co/coHead.json",
                                subkeys: "coEyeNormal0001,coEyeNormal0002",
                            },
                        ],
                    } as T;
                }
                if (url.endsWith("coHead.json")) {
                    return {
                        file: "coHead.webp",
                        meta: { sheetsize: "512x128" },
                        frames: {
                            coEyeNormal0001: { x: 0, y: 0, w: 65, h: 30, sourceW: 65, sourceH: 30 },
                            coEyeNormal0002: { x: 80, y: 0, w: 90, h: 30, sourceW: 90, sourceH: 30 },
                        },
                    } as T;
                }
                return null;
            },
        });

        try {
            const { container, unmount } = render(
                <div>
                    <CoEyeFrame spriteKey="coEyeNormal0001" eyeHeight={30} />
                    <CoEyeFrame spriteKey="coEyeNormal0002" eyeHeight={30} />
                    <CoEyeFrame spriteKey="coEyeNormal0001" eyeHeight={20} />
                    <CoEyeFrame spriteKey="coEyeNormal0002" eyeHeight={20} />
                    <CoEyeThumbnail gameConfig={gameConfig} coId={101} skinId={1} />
                </div>,
            );

            await waitFor(() => {
                const loaded = container.querySelectorAll("[data-sprite-state='loaded']");
                expect(loaded).toHaveLength(5);
            });

            const frames = Array.from(container.querySelectorAll("[data-co-eye-frame='true']")) as HTMLElement[];
            expect(frames).toHaveLength(5);

            // Narrow (65x30) and max-width (90x30) at 1x inside 94x34 left-aligned frames
            expect(frames[0].style.width).toBe("94px");
            expect(frames[0].style.height).toBe("34px");
            expect(frames[0]).toHaveClass("box-border", "justify-start", "p-px", "border");
            const narrow30 = frames[0].querySelector("[data-sprite-key='coEyeNormal0001']") as HTMLElement;
            expect(narrow30.style.width).toBe("65px");
            expect(narrow30.style.height).toBe("30px");

            expect(frames[1].style.width).toBe("94px");
            expect(frames[1].style.height).toBe("34px");
            const wide30 = frames[1].querySelector("[data-sprite-key='coEyeNormal0002']") as HTMLElement;
            expect(wide30.style.width).toBe("90px");
            expect(wide30.style.height).toBe("30px");

            // Scaled down to eyeHeight=20 inside 64x24 frames
            expect(frames[2].style.width).toBe("64px");
            expect(frames[2].style.height).toBe("24px");
            const narrow20 = frames[2].querySelector("[data-sprite-key='coEyeNormal0001']") as HTMLElement;
            expect(Number.parseFloat(narrow20.style.height)).toBeCloseTo(20, 4);
            expect(Number.parseFloat(narrow20.style.width)).toBeLessThanOrEqual(60);

            expect(frames[3].style.width).toBe("64px");
            expect(frames[3].style.height).toBe("24px");
            const wide20 = frames[3].querySelector("[data-sprite-key='coEyeNormal0002']") as HTMLElement;
            expect(Number.parseFloat(wide20.style.height)).toBeCloseTo(20, 4);
            expect(Number.parseFloat(wide20.style.width)).toBeCloseTo(60, 4);

            // CoEyeThumbnail uses pure CSS force-skin backing with no uncompressedTriangle sprite
            const thumb = frames[4];
            expect(thumb).toHaveAttribute("data-co-eye-id", "101");
            expect(thumb).toHaveAttribute("data-skin-id", "1");
            expect(thumb.style.width).toBe("94px");
            expect(thumb.style.height).toBe("34px");
            expect(thumb.style.backgroundColor).toBe("var(--tw-skin-surface-strong)");
            expect(thumb.style.borderColor).toBe("var(--tw-skin-border)");
            expect(thumb.querySelector("[data-sprite-key^='uncompressedTriangle']")).toBeNull();
            unmount();

            // Desktop CoBrowserModal list cards use 70x26 (eyeHeight=22) CoEyeFrame
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacyUnsafe("CommonChooseSingleCoCategoryIdPanel", {
                currentCoCategoryId: 1,
                availableCoCategoryIdArray: [1, 2],
                gameConfig,
                callbackOnConfirm: vi.fn(),
            }));
            const desktopDialog = await screen.findByRole("dialog");
            const desktopEye = desktopDialog.querySelector("[data-co-browser-item='1'] [data-co-eye-frame='true']") as HTMLElement;
            expect(desktopEye).not.toBeNull();
            expect(desktopEye).toHaveAttribute("data-co-eye-height", "22");
            expect(desktopEye.style.width).toBe("70px");
            expect(desktopEye.style.height).toBe("26px");
            act(() => {
                resetProfileSliceStoreForTest();
            });

            // Mobile portrait CoBrowserModal Select options use 70x26 (eyeHeight=22) CoEyeFrame
            act(() => {
                Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
                Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
                window.dispatchEvent(new Event("resize"));
            });
            await act(async () => openPanelOrLegacyUnsafe("CommonChooseSingleCoCategoryIdPanel", {
                currentCoCategoryId: 1,
                availableCoCategoryIdArray: [1, 2],
                gameConfig,
                callbackOnConfirm: vi.fn(),
            }));
            const mobileDialog = await screen.findByRole("dialog");
            const mobileSelectTrigger = within(mobileDialog).getByRole("combobox");
            fireEvent.mouseDown(mobileSelectTrigger, { button: 0 });
            const mobileListbox = await screen.findByRole("listbox");
            const mobileEye = mobileListbox.querySelector("[data-co-browser-option='1'] [data-co-eye-frame='true']") as HTMLElement;
            expect(mobileEye).not.toBeNull();
            expect(mobileEye).toHaveAttribute("data-co-eye-height", "22");
            expect(mobileEye.style.width).toBe("70px");
            expect(mobileEye.style.height).toBe("26px");
        } finally {
            VisualAssets_SpriteManifest.resetForTest();
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
            window.dispatchEvent(new Event("resize"));
        }
    });
});

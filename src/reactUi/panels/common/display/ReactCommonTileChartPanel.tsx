import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, HelpCircle, Map } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_DefaultCustomTileData,
    Tiles_Constants_MapWeapon,
    Units_Constants,
    type Common_View_CommonTileChartPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { TileTemplateCfg } from "../../../../proto/schema/CommonProto/Config/TileTemplateCfg.ts";
import { TileSprite, UnitSprite } from "../../../components/GameSprites.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface TileAttributeRow {
    key        : string;
    title      : string;
    value      : string;
    extra?     : string;
    helpTitle? : Lang_TextType.TextType;
    helpBody?  : Lang_TextType.TextType;
}

function buildTileAttributeRows(
    cfg        : TileTemplateCfg,
    gameConfig : GameConfigs_GameConfig.GameConfig,
): TileAttributeRow[] {
    const rows: TileAttributeRow[] = [];

    if (cfg.getDefenseUnitCategoryId() !== Units_Constants.CategoryId.None) {
        rows.push({
            key       : "defense",
            title     : Lang_Utils.getText(Lang_TextType.TextType.B0352),
            value     : Lang_Utils.getUnitCategoryName(cfg.getDefenseUnitCategoryId(), gameConfig) ?? Lang_Constants.UndefinedError,
            extra     : Helpers_Text.getSignedNumText(cfg.getDefenseAmount()),
            helpTitle : Lang_TextType.TextType.B0352,
            helpBody  : Lang_TextType.TextType.A0088,
        });
    }

    if (cfg.getIncomePerTurn() !== 0) {
        rows.push({
            key       : "income",
            title     : Lang_Utils.getText(Lang_TextType.TextType.Income),
            value     : `${cfg.getIncomePerTurn()}`,
            helpTitle : Lang_TextType.TextType.Income,
            helpBody  : Lang_TextType.TextType.A0086,
        });
    }

    if (cfg.getVisionRange() || cfg.getIsVisionEnabledForAllPlayers() || cfg.getMaxCapturePoint() != null) {
        rows.push({
            key       : "vision",
            title     : Lang_Utils.getText(Lang_TextType.TextType.VisionRange),
            value     : `${cfg.getVisionRange()}`,
            extra     : cfg.getIsVisionEnabledForAllPlayers() ? Lang_Utils.getText(Lang_TextType.TextType.B1130) : undefined,
            helpTitle : Lang_TextType.TextType.VisionRange,
            helpBody  : Lang_TextType.TextType.A0082,
        });
    }

    const hideCat = cfg.getHideUnitCategoryId();
    if (hideCat != null) {
        rows.push({
            key       : "hide",
            title     : Lang_Utils.getText(Lang_TextType.TextType.HidableUnits),
            value     : Lang_Utils.getUnitCategoryName(hideCat, gameConfig) ?? Lang_Constants.UndefinedError,
            helpTitle : Lang_TextType.TextType.HidableUnits,
            helpBody  : Lang_TextType.TextType.A0079,
        });
    }

    if (cfg.getIsDefeatedOnCapture()) {
        rows.push({
            key       : "defeatOnCap",
            title     : Lang_Utils.getText(Lang_TextType.TextType.DefeatIfCaptured),
            value     : Lang_Utils.getText(Lang_TextType.TextType.Yes),
            helpTitle : Lang_TextType.TextType.DefeatIfCaptured,
            helpBody  : Lang_TextType.TextType.A0077,
        });
    }

    const produceCat = cfg.getProduceUnitCategoryId();
    if (produceCat) {
        rows.push({
            key       : "produce",
            title     : Lang_Utils.getText(Lang_TextType.TextType.ProducibleUnits),
            value     : Lang_Utils.getUnitCategoryName(produceCat, gameConfig) ?? Lang_Constants.UndefinedError,
            helpTitle : Lang_TextType.TextType.ProducibleUnits,
            helpBody  : Lang_TextType.TextType.A0074,
        });
    }

    if (cfg.getGlobalAttackBonus() || cfg.getGlobalDefenseBonus()) {
        rows.push({
            key       : "globalBonus",
            title     : Lang_Utils.getText(Lang_TextType.TextType.B0359),
            value     : `${cfg.getGlobalAttackBonus()} / ${cfg.getGlobalDefenseBonus()}`,
            helpTitle : Lang_TextType.TextType.B0359,
            helpBody  : Lang_TextType.TextType.A0068,
        });
    }

    const repairCat = cfg.getRepairUnitCategoryId();
    if (repairCat !== Units_Constants.CategoryId.None) {
        const repairAmt = cfg.getRepairAmount();
        rows.push({
            key       : "repair",
            title     : Lang_Utils.getText(Lang_TextType.TextType.RepairableUnits),
            value     : repairCat == null ? "--" : (Lang_Utils.getUnitCategoryName(repairCat, gameConfig) ?? Lang_Constants.UndefinedError),
            extra     : repairAmt == null ? Lang_Utils.getText(Lang_TextType.TextType.B0044) : Helpers_Text.getSignedNumText(repairAmt * 10),
            helpTitle : Lang_TextType.TextType.RepairableUnits,
            helpBody  : Lang_TextType.TextType.A0065,
        });
    }

    const blockCat = cfg.getBlockEnemyUnitCategoryId();
    if (blockCat != null) {
        rows.push({
            key       : "block",
            title     : Lang_Utils.getText(Lang_TextType.TextType.BlockableEnemyUnits),
            value     : Lang_Utils.getUnitCategoryName(blockCat, gameConfig) ?? Lang_Constants.UndefinedError,
            helpTitle : Lang_TextType.TextType.BlockableEnemyUnits,
            helpBody  : Lang_TextType.TextType.A0012,
        });
    }

    const coBoardCat = cfg.getCoBoardUnitCategoryId();
    if (coBoardCat != null) {
        rows.push({
            key       : "coBoard",
            title     : Lang_Utils.getText(Lang_TextType.TextType.CoBoardableUnit),
            value     : Lang_Utils.getUnitCategoryName(coBoardCat, gameConfig) ?? Lang_Constants.UndefinedError,
            helpTitle : Lang_TextType.TextType.CoBoardableUnit,
            helpBody  : Lang_TextType.TextType.A0011,
        });
    }

    const maxHp = cfg.getMaxHp();
    if (maxHp != null) {
        rows.push({
            key       : "hp",
            title     : Lang_Utils.getText(Lang_TextType.TextType.Hp),
            value     : `${maxHp} / ${maxHp}`,
            helpTitle : Lang_TextType.TextType.Hp,
            helpBody  : Lang_TextType.TextType.A0059,
        });
    }

    const maxCapture = cfg.getMaxCapturePoint();
    if (maxCapture != null) {
        rows.push({
            key       : "capture",
            title     : Lang_Utils.getText(Lang_TextType.TextType.CapturePoint),
            value     : `${maxCapture} / ${maxCapture}`,
            helpTitle : Lang_TextType.TextType.CapturePoint,
            helpBody  : Lang_TextType.TextType.A0052,
        });
    }

    const maxBuild = cfg.getMaxBuildPoint();
    if (maxBuild != null) {
        rows.push({
            key       : "build",
            title     : Lang_Utils.getText(Lang_TextType.TextType.BuildPoint),
            value     : `${maxBuild} / ${maxBuild}`,
            helpTitle : Lang_TextType.TextType.BuildPoint,
            helpBody  : Lang_TextType.TextType.A0051,
        });
    }

    const mwType = cfg.getMapWeaponTypeId();
    const yesNo = (v: boolean): string => Lang_Utils.getText(v ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No);

    if (mwType === Tiles_Constants_MapWeapon.TypeId.Crystal || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal) {
        const cr = Tiles_Constants_DefaultCustomTileData.Crystal;
        rows.push({ key : "crRadius", title : Lang_Utils.getText(Lang_TextType.TextType.EffectiveRadius), value : `${cr.getRadius()}` });
        if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal) {
            rows.push(
                { key : "crPrio", title : Lang_Utils.getText(Lang_TextType.TextType.Priority), value : `${cr.getPriority()}` },
                { key : "crSelf", title : Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value : yesNo(cr.getCanAffectSelf()) },
                { key : "crAlly", title : Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value : yesNo(cr.getCanAffectAlly()) },
                { key : "crEnemy", title : Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value : yesNo(cr.getCanAffectEnemy()) },
                { key : "crFund", title : Lang_Utils.getText(Lang_TextType.TextType.FundOffset), value : `${cr.getOffsetFund()}` },
                { key : "crEnergy", title : Lang_Utils.getText(Lang_TextType.TextType.CoEnergyOffset$), value : `${cr.getOffsetEnergyPercentage()}` },
            );
        }
        rows.push({
            key   : "crHp",
            title : Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value : `${cr.getOffsetHp()}`,
            extra : cr.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
        });
        if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal) {
            rows.push(
                { key : "crFuel", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value : `${cr.getOffsetFuelPercentage()}` },
                { key : "crAmmo", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value : `${cr.getOffsetPrimaryAmmoPercentage()}` },
            );
        }
    }

    const isAnyCannon = mwType === Tiles_Constants_MapWeapon.TypeId.CannonRight
        || mwType === Tiles_Constants_MapWeapon.TypeId.CannonLeft
        || mwType === Tiles_Constants_MapWeapon.TypeId.CannonDown
        || mwType === Tiles_Constants_MapWeapon.TypeId.CannonUp
        || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon;

    if (mwType === Tiles_Constants_MapWeapon.TypeId.CannonUp || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        rows.push({ key : "cnUp", title : Lang_Utils.getText(Lang_TextType.TextType.RangeUp), value : `${Tiles_Constants_DefaultCustomTileData.CannonUp.getRangeForUp()}` });
    }
    if (mwType === Tiles_Constants_MapWeapon.TypeId.CannonRight || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        rows.push({ key : "cnRight", title : Lang_Utils.getText(Lang_TextType.TextType.RangeRight), value : `${Tiles_Constants_DefaultCustomTileData.CannonRight.getRangeForRight()}` });
    }
    if (mwType === Tiles_Constants_MapWeapon.TypeId.CannonDown || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        rows.push({ key : "cnDown", title : Lang_Utils.getText(Lang_TextType.TextType.RangeDown), value : `${Tiles_Constants_DefaultCustomTileData.CannonDown.getRangeForDown()}` });
    }
    if (mwType === Tiles_Constants_MapWeapon.TypeId.CannonLeft || mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        rows.push({ key : "cnLeft", title : Lang_Utils.getText(Lang_TextType.TextType.RangeLeft), value : `${Tiles_Constants_DefaultCustomTileData.CannonLeft.getRangeForLeft()}` });
    }
    if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        const cc = Tiles_Constants_DefaultCustomTileData.CustomCannon;
        rows.push(
            { key : "cnPrio", title : Lang_Utils.getText(Lang_TextType.TextType.Priority), value : `${cc.getPriority()}` },
            { key : "cnTargets", title : Lang_Utils.getText(Lang_TextType.TextType.MaxTargets), value : `${cc.getMaxTargetCount()}` },
            { key : "cnSelf", title : Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value : yesNo(cc.getCanAffectSelf()) },
            { key : "cnAlly", title : Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value : yesNo(cc.getCanAffectAlly()) },
            { key : "cnEnemy", title : Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value : yesNo(cc.getCanAffectEnemy()) },
        );
    }
    if (isAnyCannon) {
        const cc = Tiles_Constants_DefaultCustomTileData.CustomCannon;
        rows.push({
            key   : "cnHp",
            title : Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value : `${cc.getOffsetHp()}`,
            extra : cc.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
        });
    }
    if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
        const cc = Tiles_Constants_DefaultCustomTileData.CustomCannon;
        rows.push(
            { key : "cnFuel", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value : `${cc.getOffsetFuelPercentage()}` },
            { key : "cnAmmo", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value : `${cc.getOffsetPrimaryAmmoPercentage()}` },
        );
    }

    if (mwType === Tiles_Constants_MapWeapon.TypeId.LaserTurret || mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret) {
        const lt = Tiles_Constants_DefaultCustomTileData.CustomLaserTurret;
        rows.push(
            { key : "ltUp", title : Lang_Utils.getText(Lang_TextType.TextType.RangeUp), value : `${lt.getRangeForUp()}` },
            { key : "ltRight", title : Lang_Utils.getText(Lang_TextType.TextType.RangeRight), value : `${lt.getRangeForRight()}` },
            { key : "ltDown", title : Lang_Utils.getText(Lang_TextType.TextType.RangeDown), value : `${lt.getRangeForDown()}` },
            { key : "ltLeft", title : Lang_Utils.getText(Lang_TextType.TextType.RangeLeft), value : `${lt.getRangeForLeft()}` },
        );
        if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret) {
            rows.push(
                { key : "ltPrio", title : Lang_Utils.getText(Lang_TextType.TextType.Priority), value : `${lt.getPriority()}` },
                { key : "ltSelf", title : Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value : yesNo(lt.getCanAffectSelf()) },
                { key : "ltAlly", title : Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value : yesNo(lt.getCanAffectAlly()) },
                { key : "ltEnemy", title : Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value : yesNo(lt.getCanAffectEnemy()) },
            );
        }
        rows.push({
            key   : "ltHp",
            title : Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value : `${lt.getOffsetHp()}`,
            extra : lt.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
        });
        if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret) {
            rows.push(
                { key : "ltFuel", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value : `${lt.getOffsetFuelPercentage()}` },
                { key : "ltAmmo", title : Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value : `${lt.getOffsetPrimaryAmmoPercentage()}` },
            );
        }
    }

    return rows;
}

export function ReactCommonTileChartPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonTileChartPanel.OpenData>;
    openData : Common_View_CommonTileChartPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedTileType, setSelectedTileType] = useState<number | null>(null);
    const tileTypes = useMemo(() => openData?.gameConfig.getTileTypeArrayForTileChart() ?? [], [openData]);

    useEffect(() => {
        if (!openData) {
            setSelectedTileType(null);
            return;
        }
        setSelectedTileType(prev => (prev != null && tileTypes.includes(prev)) ? prev : (tileTypes[0] ?? null));
    }, [openData, tileTypes]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const gameConfig = openData.gameConfig;
    const activeTileType = selectedTileType ?? tileTypes[0];
    const tileCfg = activeTileType != null ? gameConfig.getTileTemplateCfg(activeTileType) : null;
    const attrRows = tileCfg ? buildTileAttributeRows(tileCfg, gameConfig) : [];
    const sortedUnitTypes = [...gameConfig.getAllUnitTypeArray()].sort((a, b) => a - b);
    const allUnitTypes = gameConfig.getAllUnitTypeArray();
    const playerIndex = Players_Constants.PlayerIndex.First;

    const handleSwitchToDamageChart = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonDamageChartPanel, {
            gameConfig,
        });
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0899)}
            icon={<Map className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[26%]"
            onClose={handleClose}
            headerRight={(
                <TwButton variant="secondary" size="sm" onClick={handleSwitchToDamageChart}>
                    <ArrowLeftRight className="mr-1 inline h-3.5 w-3.5" />
                    {Lang_Utils.getText(Lang_TextType.TextType.Units)}
                </TwButton>
            )}
            leftPane={(
                <div className="flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight : "58vh" }}>
                    {tileTypes.map(tileType => {
                        const isSelected = tileType === activeTileType;
                        const cfg = gameConfig.getTileTemplateCfg(tileType);
                        return (
                            <button
                                key={tileType}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedTileType(tileType);
                                }}
                                className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors"
                                style={{
                                    backgroundColor : isSelected ? "rgba(56, 189, 248, 0.16)" : "rgba(15, 23, 42, 0.55)",
                                    borderColor     : isSelected ? "rgba(56, 189, 248, 0.75)" : "rgba(148, 163, 184, 0.2)",
                                }}
                            >
                                <TileSprite
                                    baseTypeId={cfg?.getToTileBaseTypeId() ?? -1}
                                    objectTypeId={cfg?.getToTileObjectTypeId() ?? -1}
                                    skinId={Players_Constants.PlayerIndex.Neutral}
                                    size={26}
                                />
                                <span className="font-mono text-[11px]" style={{ color : "var(--tw-text-secondary)" }}>
                                    {`#${tileType}`}
                                </span>
                                <span className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                    {Lang_Utils.getTileName(tileType, gameConfig) ?? Lang_Constants.UndefinedError}
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {activeTileType != null && tileCfg && (
                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-3 border-b pb-2.5" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                        <TileSprite
                            baseTypeId={tileCfg.getToTileBaseTypeId()}
                            objectTypeId={tileCfg.getToTileObjectTypeId()}
                            skinId={Players_Constants.PlayerIndex.Neutral}
                            size={40}
                        />
                        <div>
                            <div className="text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {Lang_Utils.getTileName(activeTileType, gameConfig) ?? Lang_Constants.UndefinedError}
                            </div>
                            <div className="text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                                {Lang_Utils.getTileName(activeTileType, gameConfig, Lang_Utils.getSecondaryLanguageType()) ?? Lang_Constants.UndefinedError}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {attrRows.map((row, idx) => (
                            <div
                                key={row.key}
                                className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs"
                                style={{
                                    backgroundColor : idx % 2 === 0 ? "rgba(15, 23, 42, 0.55)" : "rgba(15, 23, 42, 0.3)",
                                }}
                            >
                                <span className="flex items-center gap-1" style={{ color : "var(--tw-text-secondary)" }}>
                                    {row.title}
                                    {row.helpBody != null && row.helpTitle != null && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                const helpTitleKey = row.helpTitle!;
                                                const helpBodyKey = row.helpBody!;
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                                    getTitle   : () => Lang_Utils.getText(helpTitleKey),
                                                    getContent : () => Lang_Utils.getText(helpBodyKey),
                                                });
                                            }}
                                            className="rounded p-0.5 hover:bg-slate-700/60"
                                            title="Help"
                                        >
                                            <HelpCircle className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </span>
                                <span className="font-mono font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                    {row.extra ? `${row.value} (${row.extra})` : row.value}
                                </span>
                            </div>
                        ))}
                    </div>

                    {tileCfg.getMaxHp() ? (
                        <div className="max-h-[34vh] overflow-auto rounded-lg border" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                            <table className="w-full border-collapse text-center text-xs">
                                <thead className="sticky top-0" style={{ backgroundColor : "rgba(15, 23, 42, 0.96)", color : "var(--tw-text-secondary)" }}>
                                    <tr className="border-b" style={{ borderColor : "rgba(148, 163, 184, 0.25)" }}>
                                        <th className="px-2 py-1.5 text-left">{Lang_Utils.getText(Lang_TextType.TextType.Units)}</th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0695)} (${Lang_Utils.getText(Lang_TextType.TextType.B0692)})`}
                                        </th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0695)} (${Lang_Utils.getText(Lang_TextType.TextType.B0693)})`}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {allUnitTypes.map((attackerUnitType, idx) => {
                                        const attackCfg = Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(attackerUnitType));
                                        const targetArmor = Helpers_Misc.getExisted(tileCfg.getArmorTypeId());
                                        const priAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Primary].getDamage();
                                        const secAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Secondary].getDamage();
                                        return (
                                            <tr
                                                key={attackerUnitType}
                                                style={{
                                                    backgroundColor : idx % 2 === 1 ? "rgba(15, 23, 42, 0.45)" : "transparent",
                                                    color           : "var(--tw-text-primary)",
                                                }}
                                            >
                                                <td className="flex items-center gap-1.5 px-2 py-1 text-left">
                                                    <UnitSprite unitTypeId={attackerUnitType} skinId={playerIndex} playerIndex={playerIndex} size={22} />
                                                    <span className="truncate">{Lang_Utils.getUnitName(attackerUnitType, gameConfig) ?? Lang_Constants.UndefinedError}</span>
                                                </td>
                                                <td className="px-2 py-1 font-mono">{priAtk == null ? "--" : `${priAtk}`}</td>
                                                <td className="px-2 py-1 font-mono">{secAtk == null ? "--" : `${secAtk}`}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-1.5">
                            <div className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0351)} (${Lang_Utils.getText(Lang_TextType.TextType.B1282)})`}
                            </div>
                            <div className="grid max-h-[32vh] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
                                {sortedUnitTypes.map((unitType, idx) => {
                                    const moveCostCfg = Helpers_Misc.getExisted(gameConfig.getMoveCostCfg(tileCfg.getTileTypeId()));
                                    const moveCost = moveCostCfg[Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(unitType)?.getMoveTypeId())].getCost();
                                    return (
                                        <div
                                            key={unitType}
                                            className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                                            style={{
                                                backgroundColor : idx % 2 === 0 ? "rgba(15, 23, 42, 0.55)" : "rgba(15, 23, 42, 0.3)",
                                                borderColor     : "rgba(148, 163, 184, 0.16)",
                                            }}
                                        >
                                            <div className="flex min-w-0 items-center gap-1.5">
                                                <UnitSprite unitTypeId={unitType} skinId={playerIndex} playerIndex={playerIndex} size={22} />
                                                <span className="truncate" style={{ color : "var(--tw-text-secondary)" }}>
                                                    {Lang_Utils.getUnitName(unitType, gameConfig) ?? Lang_Constants.UndefinedError}
                                                </span>
                                            </div>
                                            <span className="font-mono font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                                {moveCost != null ? `${moveCost}` : "--"}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </TwModalPage>
    );
}

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, Shield } from "lucide-react";
import {
    ForceSkins_Constants,
    ForceSkins_Utils,
    GamePanels_Dict,
    GamePanels_Manager,
    GameVersions_Constants,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_Common,
    Units_Constants,
    type Common_View_CommonDamageChartPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { UnitTemplateCfg } from "../../../../proto/schema/CommonProto/Config/UnitTemplateCfg.ts";
import { TileSprite, UnitSprite } from "../../../components/GameSprites.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface UnitAttributeRow {
    key   : string;
    title : string;
    value : string;
    extra?: string;
}

function buildUnitAttributeRows(
    unit       : UnitTemplateCfg,
    gameConfig : GameConfigs_GameConfig.GameConfig,
): UnitAttributeRow[] {
    const rows: UnitAttributeRow[] = [];

    const maxHp = unit.getMaxHp();
    rows.push({
        key   : "hp",
        title : Lang_Utils.getText(Lang_TextType.TextType.Hp),
        value : `${maxHp} / ${maxHp}`,
    });

    rows.push({
        key   : "cost",
        title : Lang_Utils.getText(Lang_TextType.TextType.B0341),
        value : `${unit.getProductionCost()}`,
    });

    const gameVersion = window.GAME_VERSION;
    if ((gameVersion === GameVersions_Constants.TypeName.Test) || (gameVersion === GameVersions_Constants.TypeName.Trilogy)) {
        const energy = unit.getEnergyPerNormalizedHp();
        rows.push({
            key   : "energy",
            title : Lang_Utils.getText(Lang_TextType.TextType.B1474),
            value : `${energy * gameConfig.getTrilogyEnergyGainRateForAttacker() / 100} / ${energy * gameConfig.getTrilogyEnergyGainRateForDefender() / 100}`,
        });
    }

    rows.push({
        key   : "move",
        title : Lang_Utils.getText(Lang_TextType.TextType.B0340),
        value : `${unit.getMoveRange()}`,
        extra : Lang_Utils.getMoveTypeName(unit.getMoveTypeId(), gameConfig) ?? Lang_Constants.UndefinedError,
    });

    const maxFuel = unit.getMaxFuel();
    const fuelCons = unit.getFuelConsumptionPerTurn();
    rows.push({
        key   : "fuel",
        title : Lang_Utils.getText(Lang_TextType.TextType.Fuel),
        value : `${maxFuel} / ${maxFuel}`,
        extra : fuelCons === 0 ? undefined : (fuelCons < 0 ? `+${-fuelCons}` : `-${fuelCons}`),
    });

    const minRange = unit.getMinAttackRange();
    if (minRange != null) {
        rows.push({
            key   : "range",
            title : Lang_Utils.getText(Lang_TextType.TextType.B0696),
            value : `${minRange} - ${unit.getMaxAttackRange()}`,
            extra : unit.getCanAttackAfterMove() ? Lang_Utils.getText(Lang_TextType.TextType.B0697) : undefined,
        });
    }

    rows.push({
        key   : "vision",
        title : Lang_Utils.getText(Lang_TextType.TextType.VisionRange),
        value : `${unit.getVisionRange()}`,
    });

    const priAmmo = unit.getPrimaryWeaponMaxAmmo();
    if (priAmmo != null) {
        rows.push({
            key   : "ammo",
            title : Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo),
            value : `${priAmmo} / ${priAmmo}`,
        });
    }

    const buildMat = unit.getMaxBuildMaterial();
    if (buildMat != null) {
        rows.push({
            key   : "build",
            title : Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial),
            value : `${buildMat} / ${buildMat}`,
        });
    }

    const prodMat = unit.getMaxProduceMaterial();
    if (prodMat != null) {
        rows.push({
            key   : "produce",
            title : Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial),
            value : `${prodMat} / ${prodMat}`,
            extra : Lang_Utils.getUnitName(Helpers_Misc.getExisted(unit.getProduceUnitTypeId()), gameConfig) ?? Lang_Constants.UndefinedError,
        });
    }

    const flareAmmo = unit.getFlareMaxAmmo();
    if (flareAmmo != null) {
        rows.push({
            key   : "flare",
            title : Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo),
            value : `${flareAmmo} / ${flareAmmo}`,
        });
    }

    if (unit.getDiveCfg() != null) {
        rows.push({
            key   : "dive",
            title : Lang_Utils.getText(Lang_TextType.TextType.B0371),
            value : Lang_Utils.getText(Lang_TextType.TextType.Yes),
        });
    }

    const loadCat = unit.getLoadUnitCategoryId();
    if (loadCat != null) {
        const maxLoad = unit.getMaxLoadUnitsCount();
        rows.push({
            key   : "load",
            title : Lang_Utils.getText(Lang_TextType.TextType.B0698),
            value : maxLoad == null ? "--" : `0 / ${maxLoad}`,
            extra : maxLoad == null ? undefined : (Lang_Utils.getUnitCategoryName(loadCat, gameConfig) ?? Lang_Constants.UndefinedError),
        });
    }

    return rows;
}

export function ReactCommonDamageChartPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonDamageChartPanel.OpenData>;
    openData : Common_View_CommonDamageChartPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedUnitType, setSelectedUnitType] = useState<number | null>(null);
    const [isShowDamage, setIsShowDamage] = useState(true);

    const unitTypes = useMemo(() => openData?.gameConfig.getAllUnitTypeArray() ?? [], [openData]);

    useEffect(() => {
        if (!openData) {
            setSelectedUnitType(null);
            return;
        }
        setSelectedUnitType(prev => (prev != null && unitTypes.includes(prev)) ? prev : (unitTypes[0] ?? null));
    }, [openData, unitTypes]);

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
    const playerIndex = Players_Constants.PlayerIndex.First;
    const skinId = ForceSkins_Utils.getDefaultSkinId(playerIndex);
    const activeUnitType = selectedUnitType ?? unitTypes[0];
    const activeUnitCfg = activeUnitType != null ? gameConfig.getUnitTemplateCfg(activeUnitType) : null;

    const attrRows = activeUnitCfg ? buildUnitAttributeRows(activeUnitCfg, gameConfig) : [];
    const tileChartTypes = gameConfig.getTileTypeArrayForTileChart();
    const attackableTiles = tileChartTypes.filter(t => gameConfig.getTileTemplateCfg(t)?.getMaxHp() != null);

    const handleSwitchToTileChart = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonTileChartPanel, {
            gameConfig,
        });
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.Units)}
            icon={<Shield className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-6xl"
            leftPaneClassName="w-full lg:w-[26%]"
            onClose={handleClose}
            headerRight={(
                <TwButton variant="secondary" size="sm" onClick={handleSwitchToTileChart}>
                    <ArrowLeftRight className="mr-1 inline h-3.5 w-3.5" />
                    {Lang_Utils.getText(Lang_TextType.TextType.B0899)}
                </TwButton>
            )}
            leftPane={(
                <div className="flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight : "58vh" }}>
                    {unitTypes.map(unitType => {
                        const isSelected = unitType === activeUnitType;
                        return (
                            <button
                                key={unitType}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setSelectedUnitType(unitType);
                                }}
                                className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors"
                                style={{
                                    backgroundColor : isSelected ? "rgba(56, 189, 248, 0.16)" : "rgba(15, 23, 42, 0.55)",
                                    borderColor     : isSelected ? "rgba(56, 189, 248, 0.75)" : "rgba(148, 163, 184, 0.2)",
                                }}
                            >
                                <UnitSprite unitTypeId={unitType} skinId={skinId} playerIndex={playerIndex} size={26} />
                                <span className="font-mono text-[11px]" style={{ color : "var(--tw-text-secondary)" }}>
                                    {`#${unitType}`}
                                </span>
                                <span className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                    {Lang_Utils.getUnitName(unitType, gameConfig) ?? Lang_Constants.UndefinedError}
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
            {activeUnitType != null && (
                <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                        <div className="flex items-center gap-3">
                            <UnitSprite unitTypeId={activeUnitType} skinId={skinId} playerIndex={playerIndex} size={40} />
                            <div>
                                <div className="text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                    {Lang_Utils.getUnitName(activeUnitType, gameConfig) ?? Lang_Constants.UndefinedError}
                                </div>
                                <div className="text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                                    {Lang_Utils.getUnitName(activeUnitType, gameConfig, Lang_Utils.getSecondaryLanguageType()) ?? Lang_Constants.UndefinedError}
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <TwButton
                                variant={isShowDamage ? "primary" : "secondary"}
                                size="sm"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setIsShowDamage(true);
                                }}
                            >
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0694)} / ${Lang_Utils.getText(Lang_TextType.TextType.B0695)}`}
                            </TwButton>
                            <TwButton
                                variant={!isShowDamage ? "primary" : "secondary"}
                                size="sm"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    setIsShowDamage(false);
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0351)}
                            </TwButton>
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
                                <span style={{ color : "var(--tw-text-secondary)" }}>{row.title}</span>
                                <span className="font-mono font-medium" style={{ color : "var(--tw-text-primary)" }}>
                                    {row.extra ? `${row.value} (${row.extra})` : row.value}
                                </span>
                            </div>
                        ))}
                    </div>

                    {isShowDamage ? (
                        <div className="max-h-[34vh] overflow-auto rounded-lg border" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                            <table className="w-full border-collapse text-center text-xs">
                                <thead className="sticky top-0" style={{ backgroundColor : "rgba(15, 23, 42, 0.96)", color : "var(--tw-text-secondary)" }}>
                                    <tr className="border-b" style={{ borderColor : "rgba(148, 163, 184, 0.25)" }}>
                                        <th className="px-2 py-1.5 text-left">{Lang_Utils.getText(Lang_TextType.TextType.Units)}</th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0694)} (${Lang_Utils.getText(Lang_TextType.TextType.B0692)})`}
                                        </th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0694)} (${Lang_Utils.getText(Lang_TextType.TextType.B0693)})`}
                                        </th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0695)} (${Lang_Utils.getText(Lang_TextType.TextType.B0692)})`}
                                        </th>
                                        <th className="px-2 py-1.5">
                                            {`${Lang_Utils.getText(Lang_TextType.TextType.B0695)} (${Lang_Utils.getText(Lang_TextType.TextType.B0693)})`}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {unitTypes.map((targetUnitType, idx) => {
                                        const attackCfg = Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(activeUnitType));
                                        const targetArmor = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(targetUnitType)?.getArmorTypeId());
                                        const priAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Primary].getDamage();
                                        const secAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Secondary].getDamage();

                                        const defendCfg = Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(targetUnitType));
                                        const attackerArmor = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(activeUnitType)?.getArmorTypeId());
                                        const priDef = defendCfg[attackerArmor][Units_Constants.WeaponTypeId.Primary].getDamage();
                                        const secDef = defendCfg[attackerArmor][Units_Constants.WeaponTypeId.Secondary].getDamage();

                                        return (
                                            <tr
                                                key={`u-${targetUnitType}`}
                                                style={{
                                                    backgroundColor : idx % 2 === 1 ? "rgba(15, 23, 42, 0.45)" : "transparent",
                                                    color           : "var(--tw-text-primary)",
                                                }}
                                            >
                                                <td className="flex items-center gap-1.5 px-2 py-1 text-left">
                                                    <UnitSprite unitTypeId={targetUnitType} skinId={skinId} playerIndex={playerIndex} size={22} />
                                                    <span className="truncate">{Lang_Utils.getUnitName(targetUnitType, gameConfig) ?? Lang_Constants.UndefinedError}</span>
                                                </td>
                                                <td className="px-2 py-1 font-mono">{priAtk == null ? "--" : `${priAtk}`}</td>
                                                <td className="px-2 py-1 font-mono">{secAtk == null ? "--" : `${secAtk}`}</td>
                                                <td className="px-2 py-1 font-mono">{priDef == null ? "--" : `${priDef}`}</td>
                                                <td className="px-2 py-1 font-mono">{secDef == null ? "--" : `${secDef}`}</td>
                                            </tr>
                                        );
                                    })}
                                    {attackableTiles.map((targetTileType, idx) => {
                                        const attackCfg = Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(activeUnitType));
                                        const targetCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(targetTileType));
                                        const targetArmor = Helpers_Misc.getExisted(targetCfg.getArmorTypeId());
                                        const priAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Primary].getDamage();
                                        const secAtk = attackCfg[targetArmor][Units_Constants.WeaponTypeId.Secondary].getDamage();

                                        return (
                                            <tr
                                                key={`t-${targetTileType}`}
                                                style={{
                                                    backgroundColor : (unitTypes.length + idx) % 2 === 1 ? "rgba(15, 23, 42, 0.45)" : "transparent",
                                                    color           : "var(--tw-text-primary)",
                                                }}
                                            >
                                                <td className="flex items-center gap-1.5 px-2 py-1 text-left">
                                                    <TileSprite
                                                        baseTypeId={targetCfg.getToTileBaseTypeId()}
                                                        objectTypeId={targetCfg.getToTileObjectTypeId()}
                                                        skinId={ForceSkins_Constants.SkinId.Neutral}
                                                        themeTypeId={Tiles_Constants_Common.ThemeTypeId.Normal}
                                                        size={22}
                                                    />
                                                    <span className="truncate">{Lang_Utils.getTileName(targetTileType, gameConfig) ?? Lang_Constants.UndefinedError}</span>
                                                </td>
                                                <td className="px-2 py-1 font-mono">{priAtk == null ? "--" : `${priAtk}`}</td>
                                                <td className="px-2 py-1 font-mono">{secAtk == null ? "--" : `${secAtk}`}</td>
                                                <td className="px-2 py-1 font-mono">--</td>
                                                <td className="px-2 py-1 font-mono">--</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="grid max-h-[34vh] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
                            {tileChartTypes.map((tileType, idx) => {
                                const moveCostCfg = Helpers_Misc.getExisted(gameConfig.getMoveCostCfg(tileType));
                                const moveCost = moveCostCfg[Helpers_Misc.getExisted(activeUnitCfg?.getMoveTypeId())].getCost();
                                const tileCfg = gameConfig.getTileTemplateCfg(tileType);
                                return (
                                    <div
                                        key={tileType}
                                        className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                                        style={{
                                            backgroundColor : idx % 2 === 0 ? "rgba(15, 23, 42, 0.55)" : "rgba(15, 23, 42, 0.3)",
                                            borderColor     : "rgba(148, 163, 184, 0.16)",
                                        }}
                                    >
                                        <div className="flex min-w-0 items-center gap-1.5">
                                            <TileSprite
                                                baseTypeId={tileCfg?.getToTileBaseTypeId() ?? -1}
                                                objectTypeId={tileCfg?.getToTileObjectTypeId() ?? -1}
                                                skinId={Players_Constants.PlayerIndex.Neutral}
                                                size={22}
                                            />
                                            <span className="truncate" style={{ color : "var(--tw-text-secondary)" }}>
                                                {Lang_Utils.getTileName(tileType, gameConfig) ?? Lang_Constants.UndefinedError}
                                            </span>
                                        </div>
                                        <span className="font-mono font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                            {moveCost != null ? `${moveCost}` : "--"}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </TwModalPage>
    );
}

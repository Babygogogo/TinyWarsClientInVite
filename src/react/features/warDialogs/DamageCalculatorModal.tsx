import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Crosshair, FolderOpen, HelpCircle, Save } from "lucide-react";
import {
    CoSkills_Constants,
    Cos_Constants,
    ForceSkins_Constants,
    ForceSkins_Utils,
    GameConfigs_Provider,
    Helpers_Misc,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    PlayerRules_Constants,
    Tiles_Utils_Common,
    UiBridges_AppUiBridge,
    Units_Constants,
    type AuxiliaryTypes_DamageCalculatorPlayerData,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { closePanelOrLegacy, openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { Spinner } from "../../primitives/EmptyState.tsx";
import { NumberInput } from "../../primitives/Input.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import { Tabs } from "../../primitives/Tabs.tsx";
import { CoEyeThumbnail, TileSprite, UnitSprite } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_NESTED, WarDialogOverlay } from "./WarDialogOverlay.tsx";
import {
    cloneCalculatorData,
    computeDamageCalculatorResult,
    createDefaultCalculatorData,
    createPlayerDataForUnit,
    loadSavedCalculatorState,
    reviseWeaponType,
    saveCalculatorState,
    type DamageCalculatorData,
} from "./damageCalculatorEngine.ts";

const NONE_OPTION_VALUE = -1;

export interface DamageCalculatorModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"CommonDamageCalculatorPanel">;
    readonly onClose: () => void;
}

function _buildInitialSyncData(
    openData: UiBridges_PanelOpenDataMap.PanelOpenData<"CommonDamageCalculatorPanel">,
): DamageCalculatorData | null {
    if (openData.data != null) {
        const cloned = cloneCalculatorData(openData.data);
        return openData.needReviseWeaponType ? reviseWeaponType(cloned) : cloned;
    }
    if (openData.war != null) {
        const gc = openData.war.getGcData();
        const weather = openData.war.getWeatherManager().getCurrentWeatherType() ?? gc.getDefaultWeatherType();
        const created = createDefaultCalculatorData(gc, weather);
        return openData.needReviseWeaponType ? reviseWeaponType(created) : created;
    }
    return null;
}

interface SideEditorProps {
    readonly side: "attacker" | "defender";
    readonly title: string;
    readonly playerIndex: number;
    readonly war: BaseWar_Model_War.War | null;
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly data: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
    readonly onPickFromWar?: () => void;
    readonly onChange: (patch: Partial<AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData>, needReviseWeapon?: boolean) => void;
}

function DamageCalculatorSideEditor({
    side,
    title,
    playerIndex,
    war,
    gameConfig,
    data,
    onPickFromWar,
    onChange,
}: SideEditorProps) {
    const { t, languageType } = useLang();
    void languageType;

    const skinId = war == null
        ? ForceSkins_Utils.getDefaultSkinId(playerIndex)
        : ForceSkins_Utils.getFinalSkinId(war, playerIndex);

    const coOptions = useMemo<SelectOption<number>[]>(() => {
        const enabledCos = gameConfig.getAllEnabledCoArray();
        const hasEmpty = enabledCos.some(v => v.getCoId() === Cos_Constants.CoId.Empty);
        const list = enabledCos.map(co => ({
            value: co.getCoId(),
            label: gameConfig.getCoNameAndTierText(co.getCoId()) ?? String(co.getCoId()),
        }));
        if (!hasEmpty) {
            list.unshift({
                value: Cos_Constants.CoId.Empty,
                label: t(Lang_TextType.TextType.None),
            });
        }
        return list;
    }, [gameConfig, languageType, t]);

    const skillOptions = useMemo<SelectOption<number>[]>(() => {
        const options: SelectOption<number>[] = [
            { value: NONE_OPTION_VALUE, label: t(Lang_TextType.TextType.B0829) },
        ];
        if (data.coId !== Cos_Constants.CoId.Empty) {
            const cfg = gameConfig.getCoBasicCfg(data.coId);
            options.push({
                value: CoSkills_Constants.SkillTypeId.Passive,
                label: Lang_Utils.getCoSkillTypeName(CoSkills_Constants.SkillTypeId.Passive) ?? "Passive",
            });
            if (cfg?.getPowerSkillIds()?.length) {
                options.push({
                    value: CoSkills_Constants.SkillTypeId.Power,
                    label: Lang_Utils.getCoSkillTypeName(CoSkills_Constants.SkillTypeId.Power) ?? "COP",
                });
            }
            if (cfg?.getSuperPowerSkillIds()?.length) {
                options.push({
                    value: CoSkills_Constants.SkillTypeId.SuperPower,
                    label: Lang_Utils.getCoSkillTypeName(CoSkills_Constants.SkillTypeId.SuperPower) ?? "SCOP",
                });
            }
        }
        return options;
    }, [data.coId, gameConfig, languageType, t]);

    const unitOptions = useMemo<SelectOption<number>[]>(() => (
        gameConfig.getAllUnitTypeArray().map(unitType => ({
            value: unitType,
            label: Lang_Utils.getUnitName(unitType, gameConfig) ?? Lang_Constants.UndefinedError,
        }))
    ), [gameConfig, languageType]);

    const tileOptions = useMemo<SelectOption<number>[]>(() => (
        gameConfig.getTileTypeArrayForTileChart().map(tileType => {
            const cfg = gameConfig.getTileTemplateCfg(tileType);
            const stars = cfg != null ? Math.floor(Tiles_Utils_Common.getDefenseAmount(cfg, null) / 10) : 0;
            const name = Lang_Utils.getTileName(tileType, gameConfig) ?? Lang_Constants.UndefinedError;
            return {
                value: tileType,
                label: `${name} (${stars}★)`,
            };
        })
    ), [gameConfig, languageType]);

    const weaponOptions = useMemo<SelectOption<number>[]>(() => {
        const cfg = gameConfig.getUnitTemplateCfg(data.unitType);
        const list: SelectOption<number>[] = [
            { value: NONE_OPTION_VALUE, label: t(Lang_TextType.TextType.None) },
        ];
        if (cfg?.getPrimaryWeaponMaxAmmo() != null) {
            list.push({
                value: Units_Constants.WeaponTypeId.Primary,
                label: t(Lang_TextType.TextType.B0692),
            });
        }
        if (gameConfig.checkHasSecondaryWeapon(data.unitType)) {
            list.push({
                value: Units_Constants.WeaponTypeId.Secondary,
                label: t(Lang_TextType.TextType.B0693),
            });
        }
        return list;
    }, [data.unitType, gameConfig, languageType, t]);

    const maxPromotion = gameConfig.getUnitMaxPromotion();

    return (
        <section
            data-calc-side={side}
            className="flex flex-col gap-2.5 rounded-panel border border-border-default bg-surface-1 p-3"
        >
            <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
                <h3 className={cn(
                    "text-sm font-semibold",
                    side === "attacker" ? "text-status-success" : "text-status-error",
                )}
                >
                    {title}
                </h3>
                {onPickFromWar != null && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-calc-select-unit={side}
                        leftIcon={<Crosshair className="size-3.5" aria-hidden="true" />}
                        onClick={onPickFromWar}
                    >
                        {t(Lang_TextType.TextType.B0258)}
                    </Button>
                )}
            </div>

            {/* CO & Skill */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
                <div className="flex items-center justify-start pb-px">
                    <CoEyeThumbnail gameConfig={gameConfig} coId={data.coId} skinId={skinId} />
                </div>
                <Select<number>
                    label={t(Lang_TextType.TextType.B0425)}
                    value={data.coId}
                    options={coOptions}
                    panelId={`DamageCalcCoSelect-${side}`}
                    onValueChange={newCoId => onChange({
                        coId: newCoId,
                        coSkillType: newCoId === Cos_Constants.CoId.Empty ? null : CoSkills_Constants.SkillTypeId.Passive,
                    })}
                />
                <Select<number>
                    label={t(Lang_TextType.TextType.B0829)}
                    value={data.coId === Cos_Constants.CoId.Empty ? NONE_OPTION_VALUE : (data.coSkillType ?? NONE_OPTION_VALUE)}
                    options={skillOptions}
                    disabled={data.coId === Cos_Constants.CoId.Empty}
                    panelId={`DamageCalcSkillSelect-${side}`}
                    onValueChange={val => onChange({
                        coSkillType: val === NONE_OPTION_VALUE ? null : (val as CoSkills_Constants.SkillTypeId),
                    })}
                />
            </div>

            {/* Unit & Tile */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex items-end gap-2">
                    <UnitSprite unitTypeId={data.unitType} playerIndex={playerIndex} skinId={skinId} size={30} className="mb-1 shrink-0" />
                    <div className="min-w-0 flex-1">
                        <Select<number>
                            label={t(Lang_TextType.TextType.Units)}
                            value={data.unitType}
                            options={unitOptions}
                            panelId={`DamageCalcUnitSelect-${side}`}
                            onValueChange={newUnitType => {
                                if (newUnitType !== data.unitType) {
                                    onChange({
                                        unitType: newUnitType,
                                        hasPrimaryAmmo: Boolean(gameConfig.getUnitTemplateCfg(newUnitType)?.getPrimaryWeaponMaxAmmo()),
                                    }, true);
                                }
                            }}
                        />
                    </div>
                </div>
                <div className="flex items-end gap-2">
                    <TileSprite gameConfig={gameConfig} tileType={data.tileType} skinId={ForceSkins_Constants.SkinId.Neutral} size={30} className="mb-1 shrink-0" />
                    <div className="min-w-0 flex-1">
                        <Select<number>
                            label={t(Lang_TextType.TextType.B0899)}
                            value={data.tileType}
                            options={tileOptions}
                            panelId={`DamageCalcTileSelect-${side}`}
                            onValueChange={newTileType => onChange({ tileType: newTileType })}
                        />
                    </div>
                </div>
            </div>

            {/* Weapon / HP / Promotion */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Select<number>
                    label={t(Lang_TextType.TextType.B0830)}
                    value={data.unitWeaponType ?? NONE_OPTION_VALUE}
                    options={weaponOptions}
                    panelId={`DamageCalcWeaponSelect-${side}`}
                    onValueChange={val => onChange({
                        unitWeaponType: val === NONE_OPTION_VALUE ? null : (val as Units_Constants.WeaponTypeId),
                    })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.Hp)}
                    value={data.unitHp}
                    min={1}
                    max={Units_Constants.Hp.MaxHp}
                    onValueChange={val => onChange({ unitHp: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.Promotion)}
                    value={data.unitPromotion}
                    min={0}
                    max={maxPromotion}
                    onValueChange={val => onChange({ unitPromotion: val })}
                />
            </div>

            {/* Bonuses */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <NumberInput
                    label={t(Lang_TextType.TextType.B0833)}
                    value={data.towersCount}
                    min={0}
                    max={999}
                    onValueChange={val => onChange({ towersCount: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.B0183)}
                    value={data.offenseBonus}
                    min={-10000}
                    max={10000}
                    onValueChange={val => onChange({ offenseBonus: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.DefBonus$)}
                    value={data.defenseBonus}
                    min={PlayerRules_Constants.DefenseModifier.MinLimit}
                    max={PlayerRules_Constants.DefenseModifier.MaxLimit}
                    onValueChange={val => onChange({ defenseBonus: val })}
                />
            </div>

            {/* Luck & Economic */}
            <div className="grid grid-cols-2 gap-2">
                <NumberInput
                    label={t(Lang_TextType.TextType.B0189)}
                    value={data.lowerLuck}
                    min={-10000}
                    max={data.upperLuck}
                    onValueChange={val => onChange({ lowerLuck: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.B0190)}
                    value={data.upperLuck}
                    min={data.lowerLuck}
                    max={10000}
                    onValueChange={val => onChange({ upperLuck: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.Fund)}
                    value={data.fund}
                    min={-10000000}
                    max={10000000}
                    step={1000}
                    onValueChange={val => onChange({ fund: val })}
                />
                <NumberInput
                    label={t(Lang_TextType.TextType.B0834)}
                    value={data.citiesCount}
                    min={0}
                    max={999}
                    onValueChange={val => onChange({ citiesCount: val })}
                />
            </div>

            {/* CO Onboard */}
            <div className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5">
                <span className="text-xs font-medium text-text-secondary">
                    {t(Lang_TextType.TextType.CoOnboard)}
                </span>
                <Switch
                    checked={data.coOnboard}
                    onCheckedChange={checked => onChange({ coOnboard: checked })}
                    aria-label={t(Lang_TextType.TextType.CoOnboard)}
                />
            </div>
        </section>
    );
}

function cn(...classes: Array<string | false | null | undefined>): string {
    return classes.filter(Boolean).join(" ");
}

export function DamageCalculatorModal({ openData, onClose }: DamageCalculatorModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isMobilePortrait = mode === "mobilePortrait";
    const war = openData.war;

    const [calcData, setCalcData] = useState<DamageCalculatorData | null>(() => _buildInitialSyncData(openData));
    const [mobileTab, setMobileTab] = useState<"attacker" | "defender">("attacker");
    void languageType;

    useEffect(() => {
        if (calcData != null) {
            return;
        }
        let cancelled = false;
        void GameConfigs_Provider.getLatestGameConfig().then(gc => {
            if (cancelled) {
                return;
            }
            const created = createDefaultCalculatorData(gc);
            setCalcData(openData.needReviseWeaponType ? reviseWeaponType(created) : created);
        });
        return () => {
            cancelled = true;
        };
    }, [calcData, openData.needReviseWeaponType]);

    const result = useMemo(
        () => (calcData == null ? null : computeDamageCalculatorResult(calcData)),
        [calcData],
    );

    const weatherOptions = useMemo<SelectOption<number>[]>(() => {
        if (calcData == null) {
            return [];
        }
        return calcData.gameConfig.getAllWeatherTypeArray().map(wType => ({
            value: wType,
            label: Lang_Utils.getWeatherName(wType, calcData.gameConfig) ?? Lang_Constants.UndefinedError,
        }));
    }, [calcData, languageType]);

    const updateSide = (
        side: "attacker" | "defender",
        patch: Partial<AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData>,
        needReviseWeapon = false,
    ): void => {
        setCalcData(prev => {
            if (prev == null) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            const target = side === "attacker" ? next.attackerData : next.defenderData;
            Object.assign(target, patch);
            return needReviseWeapon ? reviseWeaponType(next) : next;
        });
    };

    const handlePickFromWar = (side: "attacker" | "defender"): void => {
        if (war == null) {
            return;
        }
        const activeWar = Helpers_Misc.getExisted(war);
        void openPanelOrLegacy("BwUnitListPanel", {
            war: activeWar,
            callbackForMoveCursor: () => {
                // nothing to do
            },
            callbackForSelectUnit: unit => {
                setCalcData(prev => {
                    if (prev == null) {
                        return prev;
                    }
                    const next = cloneCalculatorData(prev);
                    if (side === "attacker") {
                        next.attackerData = createPlayerDataForUnit(unit);
                    } else {
                        next.defenderData = createPlayerDataForUnit(unit);
                    }
                    return reviseWeaponType(next);
                });
                void closePanelOrLegacy("BwUnitListPanel");
            },
        });
    };

    const handleSwap = (): void => {
        setCalcData(prev => {
            if (prev == null) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            [next.attackerData, next.defenderData] = [next.defenderData, next.attackerData];
            return next;
        });
    };

    const handleSave = (): void => {
        if (calcData == null) {
            return;
        }
        saveCalculatorState(calcData);
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0288));
    };

    const handleLoad = (): void => {
        const saved = loadSavedCalculatorState();
        if (saved == null) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0289));
            return;
        }
        setCalcData(saved);
    };

    const attackText = result == null
        ? "--"
        : (result.attackMin == null || result.attackMax == null
            ? t(Lang_TextType.TextType.B0836)
            : `${result.attackMin} ~ ${result.attackMax}`);

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="CommonDamageCalculatorPanel"
            zClassName={WAR_DIALOG_Z_NESTED}
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0828)}
            headerActions={(
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Help"
                    onClick={() => {
                        UiBridges_AppUiBridge.showHelp({
                            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1111),
                            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0033),
                        });
                    }}
                    className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                >
                    <HelpCircle className="size-4" aria-hidden="true" />
                </Button>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-calc-swap-btn="true"
                            leftIcon={<ArrowLeftRight className="size-3.5" aria-hidden="true" />}
                            disabled={calcData == null}
                            onClick={handleSwap}
                        >
                            {t(Lang_TextType.TextType.B0835)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-calc-save-btn="true"
                            leftIcon={<Save className="size-3.5" aria-hidden="true" />}
                            disabled={calcData == null}
                            onClick={handleSave}
                        >
                            {t(Lang_TextType.TextType.B0844)}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-calc-load-btn="true"
                            leftIcon={<FolderOpen className="size-3.5" aria-hidden="true" />}
                            onClick={handleLoad}
                        >
                            {t(Lang_TextType.TextType.B0845)}
                        </Button>
                    </div>
                    <Button type="button" variant="primary" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            )}
        >
            {(calcData == null) || (result == null) ? (
                <div className="flex items-center justify-center py-12">
                    <Spinner />
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {/* Pinned result summary + weather */}
                    <div className="grid grid-cols-1 gap-2 rounded-panel border border-accent-gold-border/60 bg-surface-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_11rem] sm:items-center">
                        <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-medium text-status-success">
                                {`${t(Lang_TextType.TextType.B0039)}:`}
                            </span>
                            <span
                                data-calc-attack-result="true"
                                className="tw-tabular font-mono text-lg font-bold text-text-primary"
                            >
                                {attackText}
                            </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-medium text-status-error">
                                {`${t(Lang_TextType.TextType.B0837)}:`}
                            </span>
                            <div
                                data-calc-counter-result="true"
                                className="flex max-h-20 flex-col gap-0.5 overflow-y-auto font-mono text-xs text-text-primary"
                            >
                                {result.counterSummaries.map(item => {
                                    const pct = Helpers_Text.format("%.2f", item.possibility * 100);
                                    const rangeText = item.range == null
                                        ? t(Lang_TextType.TextType.B0836)
                                        : `${item.range.minDamage} ~ ${item.range.maxDamage}`;
                                    return (
                                        <span key={item.normalizedHp} className="tw-tabular">
                                            {`@${item.normalizedHp}HP (${pct}%): ${rangeText}`}
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                        <Select<number>
                            label={t(Lang_TextType.TextType.Weather)}
                            value={calcData.weatherType}
                            options={weatherOptions}
                            panelId="DamageCalcWeatherSelect"
                            onValueChange={wType => {
                                setCalcData(prev => (prev == null ? prev : {
                                    ...cloneCalculatorData(prev),
                                    weatherType: wType,
                                }));
                            }}
                        />
                    </div>

                    {isMobilePortrait ? (
                        <Tabs
                            value={mobileTab}
                            onValueChange={v => setMobileTab(v === "defender" ? "defender" : "attacker")}
                            items={[
                                {
                                    value: "attacker",
                                    label: t(Lang_TextType.TextType.B0831),
                                    content: (
                                        <DamageCalculatorSideEditor
                                            side="attacker"
                                            title={t(Lang_TextType.TextType.B0831)}
                                            playerIndex={1}
                                            war={war}
                                            gameConfig={calcData.gameConfig}
                                            data={calcData.attackerData}
                                            onPickFromWar={war != null ? () => handlePickFromWar("attacker") : undefined}
                                            onChange={(patch, rev) => updateSide("attacker", patch, rev)}
                                        />
                                    ),
                                },
                                {
                                    value: "defender",
                                    label: t(Lang_TextType.TextType.B0832),
                                    content: (
                                        <DamageCalculatorSideEditor
                                            side="defender"
                                            title={t(Lang_TextType.TextType.B0832)}
                                            playerIndex={2}
                                            war={war}
                                            gameConfig={calcData.gameConfig}
                                            data={calcData.defenderData}
                                            onPickFromWar={war != null ? () => handlePickFromWar("defender") : undefined}
                                            onChange={(patch, rev) => updateSide("defender", patch, rev)}
                                        />
                                    ),
                                },
                            ]}
                        />
                    ) : (
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            <DamageCalculatorSideEditor
                                side="attacker"
                                title={t(Lang_TextType.TextType.B0831)}
                                playerIndex={1}
                                war={war}
                                gameConfig={calcData.gameConfig}
                                data={calcData.attackerData}
                                onPickFromWar={war != null ? () => handlePickFromWar("attacker") : undefined}
                                onChange={(patch, rev) => updateSide("attacker", patch, rev)}
                            />
                            <DamageCalculatorSideEditor
                                side="defender"
                                title={t(Lang_TextType.TextType.B0832)}
                                playerIndex={2}
                                war={war}
                                gameConfig={calcData.gameConfig}
                                data={calcData.defenderData}
                                onPickFromWar={war != null ? () => handlePickFromWar("defender") : undefined}
                                onChange={(patch, rev) => updateSide("defender", patch, rev)}
                            />
                        </div>
                    )}
                </div>
            )}
        </WarDialogOverlay>
    );
}

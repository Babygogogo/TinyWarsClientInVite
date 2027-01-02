import { useEffect, useMemo, useState } from "react";
import { BarChart3, Calculator, Pencil, Trash2 } from "lucide-react";
import {
    ActionPlanners_Constants,
    ActionPlanners_States_Idle,
    ActionPlanners_States_RequestingPlayerDeleteUnit,
    ForceSkins_Constants,
    ForceSkins_Utils,
    Helpers_Collection,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    SinglePlayerWars_War,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Turns_Constants,
    UiBridges_AppUiBridge,
    Units_Constants,
    Users_Model,
    type Notifications_Mapping,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import {
    getOverlayHeaderActionButtonClassName,
    getOverlayHeaderIconButtonClassName,
} from "../../primitives/OverlayChrome.tsx";
import { Tabs } from "../../primitives/Tabs.tsx";
import { cn } from "../../utils/cn.ts";
import { ChartStatCard } from "../profile/ChartStatCard.tsx";
import { LiveUnitSprite, TileSprite, UnitSprite } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_CHILD, WarDialogOverlay } from "./WarDialogOverlay.tsx";
import { createDefaultPlayerData, createPlayerDataForUnit } from "./damageCalculatorEngine.ts";
import {
    buildUnitDamageRows,
    buildUnitInfoRows,
    buildUnitMoveCostRows,
    modifyUnitInfoField,
} from "./unitDetailModel.ts";

export interface UnitDetailModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitDetailPanel">;
    readonly onClose: () => void;
}

export function UnitDetailModal({ openData, onClose }: UnitDetailModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isMobilePortrait = mode === "mobilePortrait";
    const isCompactHeaderActions = isShortLandscape || isMobilePortrait;
    const { unit, canDelete } = openData;
    const war = unit.getWar();
    const gcData = unit.getGcData();

    const [revision, setRevision] = useState(0);
    const [activeTable, setActiveTable] = useState<"damage" | "moveCost">("damage");
    void languageType;
    void revision;

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "BwUnitBuffChanged",
                    callback: (data: Notifications_Mapping.Mapping["BwUnitBuffChanged"]) => {
                        if (data.unit === unit) {
                            setRevision(prev => prev + 1);
                        }
                    },
                },
                {
                    type: "BwUnitCustomNameIdChanged",
                    callback: () => setRevision(prev => prev + 1),
                },
            ],
            null,
        );
    }, [unit]);

    const secondaryLang = Lang_Utils.getSecondaryLanguageType(languageType);
    const customName1 = unit.getCustomName(languageType);
    const customName2 = unit.getCustomName(secondaryLang);
    const primaryName = (customName1 ?? customName2)
        ? (customName1 ?? customName2 ?? Lang_Constants.UndefinedError)
        : (Lang_Utils.getUnitName(unit.getUnitTypeId(), gcData, languageType) ?? Lang_Constants.UndefinedError);
    const secondaryName = (customName1 ?? customName2)
        ? (customName1 ? (customName2 ?? "----") : "----")
        : (Lang_Utils.getUnitName(unit.getUnitTypeId(), gcData, secondaryLang) ?? Lang_Constants.UndefinedError);

    const playerIndex = unit.getPlayerIndex();
    const effectiveSkinId = ForceSkins_Utils.getRawOverridingSkinId(war, playerIndex) ?? unit.getSkinId();

    const infoRows = useMemo(() => buildUnitInfoRows(war, unit), [war, unit, revision, languageType]);
    const damageRows = useMemo(() => buildUnitDamageRows(unit), [unit, revision]);
    const moveCostRows = useMemo(() => buildUnitMoveCostRows(unit), [unit, revision]);

    const handleModifyName = (): void => {
        if (!war.getCanCheat()) {
            return;
        }
        const arr = war.getUnitMap().getUnitCustomNameArray();
        void openPanelOrLegacy("CommonChooseSingleNumberPanel", {
            getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.B1433),
            availableNumberArray: Helpers_Collection.createRange(0, Units_Constants.CustomName.MaxId + 1, 1),
            currentNumber: unit.getCustomNameId(),
            columnsCount: 4,
            showNumber: true,
            getNumberMainText: num => num === 0
                ? `(${Lang_Utils.getText(Lang_TextType.TextType.B0391)})`
                : (Lang_Utils.getLanguageText({ textArray: arr?.find(v => v.getNameId() === num)?.getNameTextArray() ?? [] }) ?? "----"),
            callbackForSettings: () => {
                void openPanelOrLegacyUnsafe("MeUnitCustomNameListPanel", { war });
            },
            callbackOnConfirm: num => {
                unit.setCustomNameId(num === 0 ? null : num);
                setRevision(prev => prev + 1);
            },
        });
    };

    const handleOpenCalculator = (): void => {
        void openPanelOrLegacy("CommonDamageCalculatorPanel", {
            war,
            needReviseWeaponType: true,
            data: {
                gameConfig: gcData,
                weatherType: Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType()),
                attackerData: createPlayerDataForUnit(unit),
                defenderData: createDefaultPlayerData(gcData),
            },
        });
        onClose();
    };

    const handleDeleteUnit = (): void => {
        if (!war.getIsRunning() || war.getIsExecutingAction()) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
            return;
        }
        const unitMap = war.getUnitMap();
        const gridIndex = unit.getGridIndex();
        const actionPlanner = war.getActionPlanner();

        if (war.getCanCheat()) {
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0029),
                showRedConfirm: true,
                callback: () => {
                    if (!war.getIsRunning() || war.getIsExecutingAction()) {
                        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
                        return;
                    }
                    for (const loaded of unitMap.getUnitsLoadedByLoader(unit, true)) {
                        unitMap.deleteUnitLoaded(loaded.getUnitId()).dispose();
                    }
                    if (unit.getLoaderUnitId() == null) {
                        unitMap.deleteUnitOnMap(gridIndex, true)?.dispose();
                    } else {
                        unitMap.deleteUnitLoaded(unit.getUnitId()).dispose();
                    }
                    if (unit.getIsCoOnboard()) {
                        war.getTileMap().getView()?.updateCoZone();
                    }
                    unit.getLoaderUnit()?.flushDataToView();
                    if (actionPlanner) {
                        ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
                    }
                    Notifications_Dispatcher.dispatch("BwUnitChanged", { gridIndex });
                    onClose();
                },
            });
            return;
        }

        if (unit.getActionState() !== Units_Constants.ActionStateId.Idle) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0985);
            return;
        }
        if (unit.getLoaderUnitId() != null) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0986);
            return;
        }
        const playerInTurn = war.getPlayerInTurn();
        if (playerInTurn.getUserId() !== Users_Model.getSelfUserId()) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0987);
            return;
        }
        if (playerIndex !== playerInTurn.getPlayerIndex()) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0988);
            return;
        }
        if (unitMap.countUnitsOnMapForPlayer(playerIndex) <= 1) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0076));
            return;
        }
        if (
            (unitMap.getUnitOnMap(gridIndex) !== unit)
            || (war.getTurnManager().getPhaseCode() !== Turns_Constants.PhaseCode.Main)
            || actionPlanner?.checkIsStateRequesting()
            || (actionPlanner?.getStateId() === ActionPlanners_Constants.StateId.ExecutingAction)
        ) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }
        if (!(war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) && !(war instanceof SinglePlayerWars_War.War)) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        actionPlanner?.cancelCurrentState();
        war.getCursor()?.setGridIndex(gridIndex);
        UiBridges_AppUiBridge.showConfirm({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0081),
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0029),
            showRedConfirm: true,
            callback: () => {
                if (actionPlanner) {
                    ActionPlanners_States_RequestingPlayerDeleteUnit.RequestingPlayerDeleteUnit
                        .getInstance()
                        .doApplyOnChooseAction(actionPlanner);
                }
                onClose();
            },
        });
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwUnitDetailPanel"
            zClassName={WAR_DIALOG_Z_CHILD}
            size="lg"
            mobileVariant="fullscreen"
            className={!isMobilePortrait && !isShortLandscape ? "h-[min(44rem,86dvh)]" : undefined}
            bodyClassName="flex flex-col gap-2.5"
            title={t(Lang_TextType.TextType.B0423)}
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size={isCompactHeaderActions ? "icon" : "sm"}
                        data-unit-detail-chart-btn="true"
                        aria-label={t(Lang_TextType.TextType.B0334)}
                        title={t(Lang_TextType.TextType.B0334)}
                        leftIcon={isCompactHeaderActions ? undefined : <BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={() => {
                            void openPanelOrLegacy("CommonDamageChartPanel", { gameConfig: gcData });
                            onClose();
                        }}
                        className={isCompactHeaderActions
                            ? getOverlayHeaderIconButtonClassName(isShortLandscape)
                            : cn(getOverlayHeaderActionButtonClassName(false), "whitespace-nowrap")}
                    >
                        {isCompactHeaderActions
                            ? <BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />
                            : t(Lang_TextType.TextType.B0334)}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size={isCompactHeaderActions ? "icon" : "sm"}
                        data-unit-detail-calculator-btn="true"
                        aria-label={t(Lang_TextType.TextType.B0828)}
                        title={t(Lang_TextType.TextType.B0828)}
                        leftIcon={isCompactHeaderActions ? undefined : <Calculator className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleOpenCalculator}
                        className={isCompactHeaderActions
                            ? getOverlayHeaderIconButtonClassName(isShortLandscape)
                            : cn(getOverlayHeaderActionButtonClassName(false), "whitespace-nowrap")}
                    >
                        {isCompactHeaderActions
                            ? <Calculator className="size-3.5 shrink-0" aria-hidden="true" />
                            : t(Lang_TextType.TextType.B0828)}
                    </Button>
                </>
            )}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    {canDelete ? (
                        <Button
                            type="button"
                            variant="danger"
                            data-unit-detail-delete-btn="true"
                            leftIcon={<Trash2 className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={handleDeleteUnit}
                        >
                            {t(Lang_TextType.TextType.B0081)}
                        </Button>
                    ) : <span />}
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            )}
        >
            <div
                data-unit-detail-header="true"
                className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-panel border border-border-default bg-surface-1 p-2.5"
            >
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-12 shrink-0 items-center justify-center overflow-visible rounded-control border border-border-subtle bg-surface-0">
                        <LiveUnitSprite unit={unit} war={war} size={32} />
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="truncate text-base font-semibold leading-snug text-text-primary">
                                {primaryName}
                            </h3>
                            <span
                                data-unit-detail-meta="true"
                                className="tw-tabular shrink-0 font-mono text-xs text-accent-gold"
                            >
                                {`P${playerIndex} · x${unit.getGridX()} y${unit.getGridY()}`}
                            </span>
                        </div>
                        {secondaryName && secondaryName !== primaryName && (
                            <p className="truncate text-xs text-text-secondary">{secondaryName}</p>
                        )}
                    </div>
                </div>
                {war.getCanCheat() && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-unit-detail-rename-btn="true"
                        leftIcon={<Pencil className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={handleModifyName}
                        className="shrink-0 whitespace-nowrap"
                    >
                        {t(Lang_TextType.TextType.B1433)}
                    </Button>
                )}
            </div>

            <div
                data-unit-detail-stats="true"
                className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4"
            >
                {infoRows.map(row => (
                    <ChartStatCard
                        key={row.infoType}
                        dataUnitStat={row.statId}
                        label={row.title}
                        value={row.value}
                        extra={row.extra}
                        valueIsNumeric={row.valueIsNumeric}
                        extraIsNumeric={row.extraIsNumeric}
                        helpButtonLabel={`${t(Lang_TextType.TextType.B0143)} ${row.title}`}
                        onHelp={row.helpContent != null
                            ? () => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                UiBridges_AppUiBridge.showHelp({
                                    getTitle: row.helpTitle != null ? (() => row.helpTitle ?? "") : undefined,
                                    getContent: () => row.helpContent ?? "",
                                });
                            }
                            : undefined}
                        editButtonLabel={`Edit ${row.title}`}
                        editButtonProps={{ "data-unit-detail-edit-btn": row.statId }}
                        onEdit={row.canModify
                            ? () => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                modifyUnitInfoField(war, unit, row.infoType, () => setRevision(prev => prev + 1));
                            }
                            : undefined}
                        valueButtonProps={row.isBuffRow ? { "data-unit-detail-buffs-btn": "true" } : undefined}
                        onValueClick={row.isBuffRow
                            ? () => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                void openPanelOrLegacyUnsafe("BwUnitBuffListPanel", {
                                    unit,
                                    canModify: war.getCanCheat(),
                                });
                            }
                            : undefined}
                    />
                ))}
            </div>

            <Tabs
                value={activeTable}
                onValueChange={nextTab => setActiveTable(nextTab === "moveCost" ? "moveCost" : "damage")}
                className="shrink-0 gap-2.5"
                panelClassName="shrink-0"
                items={[
                    {
                        value: "damage",
                        label: t(Lang_TextType.TextType.B0334),
                        tabProps: { "data-damage-chart-tab": "damage" },
                        content: (
                            <div
                                data-damage-table="true"
                                className="shrink-0 overflow-x-auto rounded-panel border border-border-subtle bg-surface-1"
                            >
                                <table className="w-full border-collapse text-xs">
                                    <thead className="bg-surface-2 text-text-secondary">
                                        <tr className="border-b border-border-subtle">
                                            <th className="px-2 py-1.5 text-left font-medium" rowSpan={2}>#</th>
                                            <th className="px-2 py-1.5 text-center font-medium" colSpan={2}>{t(Lang_TextType.TextType.B0694)}</th>
                                            <th className="px-2 py-1.5 text-center font-medium" colSpan={2}>{t(Lang_TextType.TextType.B0695)}</th>
                                        </tr>
                                        <tr className="border-b border-border-subtle text-[11px]">
                                            <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0692)}</th>
                                            <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0693)}</th>
                                            <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0692)}</th>
                                            <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0693)}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {damageRows.map((row, idx) => (
                                            <tr key={row.key} className={idx % 2 === 0 ? "bg-surface-1" : "bg-surface-2/40"}>
                                                <td className="px-2 py-1">
                                                    <div className="flex items-center gap-2">
                                                        {row.targetUnitType != null ? (
                                                            <UnitSprite
                                                                unitTypeId={row.targetUnitType}
                                                                playerIndex={playerIndex}
                                                                skinId={effectiveSkinId}
                                                                size={20}
                                                            />
                                                        ) : row.targetTileType != null ? (
                                                            <TileSprite
                                                                gameConfig={gcData}
                                                                tileType={row.targetTileType}
                                                                skinId={ForceSkins_Constants.SkinId.Neutral}
                                                                size={20}
                                                            />
                                                        ) : null}
                                                        <span className="truncate font-medium text-text-primary">
                                                            {row.targetUnitType != null
                                                                ? (Lang_Utils.getUnitName(row.targetUnitType, gcData, languageType) ?? Lang_Constants.UndefinedError)
                                                                : (Lang_Utils.getTileName(row.targetTileType ?? 0, gcData, languageType) ?? Lang_Constants.UndefinedError)}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="tw-tabular px-2 py-1 text-right font-mono text-text-primary">
                                                    {row.primaryAttack == null ? "--" : row.primaryAttack}
                                                </td>
                                                <td className="tw-tabular px-2 py-1 text-right font-mono text-text-secondary">
                                                    {row.secondaryAttack == null ? "--" : row.secondaryAttack}
                                                </td>
                                                <td className="tw-tabular px-2 py-1 text-right font-mono text-text-primary">
                                                    {row.primaryDefend == null ? "--" : row.primaryDefend}
                                                </td>
                                                <td className="tw-tabular px-2 py-1 text-right font-mono text-text-secondary">
                                                    {row.secondaryDefend == null ? "--" : row.secondaryDefend}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ),
                    },
                    {
                        value: "moveCost",
                        label: t(Lang_TextType.TextType.B0351),
                        tabProps: { "data-damage-chart-tab": "moveCost" },
                        content: (
                            <div
                                data-move-cost-table="true"
                                className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4"
                            >
                                {moveCostRows.map(row => (
                                    <div
                                        key={row.tileType}
                                        className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2 py-1"
                                    >
                                        <div className="flex min-w-0 items-center gap-1.5">
                                            <TileSprite
                                                gameConfig={gcData}
                                                tileType={row.tileType}
                                                skinId={ForceSkins_Constants.SkinId.Neutral}
                                                size={20}
                                            />
                                            <span className="truncate text-xs text-text-primary">
                                                {Lang_Utils.getTileName(row.tileType, gcData, languageType) ?? Lang_Constants.UndefinedError}
                                            </span>
                                        </div>
                                        <span className="tw-tabular shrink-0 font-mono text-xs font-semibold text-accent-gold">
                                            {row.cost == null ? "--" : row.cost}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ),
                    },
                ]}
            />
        </WarDialogOverlay>
    );
}

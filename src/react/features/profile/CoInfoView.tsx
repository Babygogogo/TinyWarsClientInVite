import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import {
    AuxiliaryTypes_ReplayFilter,
    Cos_Constants,
    Cos_Utils,
    CoSkills_Constants,
    type GameConfigs_GameConfig,
    Helpers_GameFlow,
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import { FactionChip } from "../../primitives/FactionChip.tsx";
import { cn } from "../../utils/cn.ts";
import { CoBustPreviewModal, CoBustThumbnailButton } from "./CoBustPreviewModal.tsx";

export type CoInfoTabId = "basic" | "passive" | "power" | "superPower";

export interface CoInfoViewProps {
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly coId: number;
    readonly compact?: boolean;
    readonly hideHeader?: boolean;
    readonly onBustClick?: () => void;
    readonly className?: string;
}

export function confirmAndOpenCoReplays(
    coCategoryId: number | null,
    onNavigateAway?: () => void,
): void {
    if (coCategoryId == null) {
        return;
    }
    UiBridges_AppUiBridge.showConfirm({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0953),
        callback: () => {
            onNavigateAway?.();
            Helpers_GameFlow.gotoRwReplayListPanel({
                usePreviousFilter: false,
                usePreviousPageIndex: false,
                filter: new AuxiliaryTypes_ReplayFilter.ReplayFilter({
                    coCategoryId,
                }),
            });
        },
    });
}

function _getSkillTypeForTab(tab: CoInfoTabId): CoSkills_Constants.SkillTypeId | null {
    switch (tab) {
        case "passive":
            return CoSkills_Constants.SkillTypeId.Passive;
        case "power":
            return CoSkills_Constants.SkillTypeId.Power;
        case "superPower":
            return CoSkills_Constants.SkillTypeId.SuperPower;
        default:
            return null;
    }
}

export function CoInfoView({
    gameConfig,
    coId,
    compact = false,
    hideHeader = false,
    onBustClick,
    className,
}: CoInfoViewProps) {
    const { t, languageType } = useLang();
    const { mode: viewportMode } = useViewportMode();
    const [activeTab, setActiveTab] = useState<CoInfoTabId>("basic");
    const [bustPreviewOpen, setBustPreviewOpen] = useState(false);

    useEffect(() => {
        setBustPreviewOpen(false);
    }, [coId]);

    const bustSize: 64 | 80 = (compact || (viewportMode === "mobilePortrait") || (viewportMode === "mobileLandscapeShort"))
        ? 64
        : 80;

    const coBasicCfg = gameConfig.getCoBasicCfg(coId);
    const coEnergyType = gameConfig.getCoEnergyType(coId);
    const coForceId = coBasicCfg?.getForce() ?? 0;
    const bustKey = Helpers_ImageSource.getCoBust(gameConfig, coId);
    const coName = coBasicCfg?.getName() ?? Lang_Constants.UndefinedError;

    const passiveCount = coBasicCfg?.getPassiveSkillIds()?.length ?? 0;
    const powerCount = coBasicCfg?.getPowerSkillIds()?.length ?? 0;
    const superPowerCount = coBasicCfg?.getSuperPowerSkillIds()?.length ?? 0;

    const tabs: ReadonlyArray<{
        readonly id: CoInfoTabId;
        readonly label: string;
        readonly isDimmed: boolean;
    }> = [
        { id: "basic", label: t(Lang_TextType.TextType.B0423), isDimmed: false },
        { id: "passive", label: t(Lang_TextType.TextType.B0576), isDimmed: passiveCount === 0 },
        { id: "power", label: t(Lang_TextType.TextType.B0577), isDimmed: powerCount === 0 },
        { id: "superPower", label: t(Lang_TextType.TextType.B0578), isDimmed: superPowerCount === 0 },
    ];

    const openHelp = (getContent: () => string, getTitle?: () => string): void => {
        UiBridges_AppUiBridge.showHelp({ getContent, getTitle });
    };

    const energyParams = coBasicCfg?.getCoEnergyRequirementParams() ?? [];
    const boardCostPercentage = coBasicCfg?.getBoardCostPercentage() ?? 0;
    const isDor = coEnergyType === Cos_Constants.EnergyTypeId.Dor;
    const isTrilogy = coEnergyType === Cos_Constants.EnergyTypeId.Trilogy;
    const maxEnergyText = coBasicCfg == null ? "--" : String(Cos_Utils.getCoMaxEnergy(coBasicCfg));
    const energyTypeText = coEnergyType == null
        ? Lang_Constants.UndefinedError
        : (Lang_Utils.getCoEnergyTypeName(coEnergyType) ?? Lang_Constants.UndefinedError);
    const energyBarText = energyParams.length > 0 ? `${energyParams[0]}%, ${energyParams[1]}` : "--";

    const renderStatRow = ({
        id,
        label,
        value,
        valueClassName,
        onHelp,
    }: {
        readonly id: string;
        readonly label: string;
        readonly value: string;
        readonly valueClassName?: string;
        readonly onHelp?: () => void;
    }) => (
        <div
            key={id}
            data-co-stat={id}
            className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5"
        >
            <div className="flex min-w-0 items-center gap-1">
                <span className="truncate text-xs text-text-secondary">{label}</span>
                {onHelp != null && (
                    <button
                        type="button"
                        aria-label={`${t(Lang_TextType.TextType.B0143)} ${label}`}
                        onClick={onHelp}
                        className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control p-0.5 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <HelpCircle className="size-3.5" aria-hidden="true" />
                    </button>
                )}
            </div>
            <span className={cn("tw-tabular shrink-0 font-mono text-xs font-semibold text-text-primary", valueClassName)}>
                {value}
            </span>
        </div>
    );

    const activeSkillType = _getSkillTypeForTab(activeTab);
    const skillIds = activeSkillType != null ? (gameConfig.getCoSkillArray(coId, activeSkillType) ?? []) : [];
    const skillDescArray = activeSkillType != null
        ? (() => {
            try {
                return Lang_Utils.getCoSkillDescArray({
                    coId,
                    skillType: activeSkillType,
                    gameConfig,
                    languageType,
                    isExtra: false,
                });
            } catch {
                return null;
            }
        })()
        : null;
    const extraSkillDescArray = activeSkillType != null
        ? (() => {
            try {
                return Lang_Utils.getCoSkillDescArray({
                    coId,
                    skillType: activeSkillType,
                    gameConfig,
                    languageType,
                    isExtra: true,
                });
            } catch {
                return null;
            }
        })()
        : null;
    const extraSkillDescLines = (extraSkillDescArray ?? []).filter(v => v.trim().length > 0);
    const hasExtraSkillDesc = extraSkillDescLines.length > 0;

    const skillEnergyCost = activeSkillType === CoSkills_Constants.SkillTypeId.Power
        ? coBasicCfg?.getPowerEnergy()
        : activeSkillType === CoSkills_Constants.SkillTypeId.SuperPower
            ? coBasicCfg?.getSuperPowerEnergy()
            : null;

    return (
        <div data-co-info-view="true" data-co-id={coId} className={cn("flex min-h-0 flex-col gap-3", className)}>
            {!hideHeader && (
                <div className="flex flex-wrap items-center gap-3 rounded-panel border border-border-default bg-surface-1 p-2.5">
                    {bustKey != null ? (
                        <CoBustThumbnailButton
                            bustKey={bustKey}
                            coName={coName}
                            size={bustSize}
                            onClick={onBustClick ?? (() => setBustPreviewOpen(true))}
                        />
                    ) : null}
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold leading-snug text-text-primary">{coName}</h3>
                            <span className="tw-tabular font-mono text-xs text-text-muted">{`#${coId}`}</span>
                        </div>
                        {coForceId > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                                <FactionChip coForceId={coForceId} variant="badge" active label={energyTypeText} />
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div
                role="tablist"
                data-co-info-tabs="true"
                className="flex shrink-0 items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-border-subtle pb-1"
            >
                {tabs.map(tab => {
                    const isSelected = tab.id === activeTab;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            data-co-info-tab={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                "inline-flex min-h-[var(--tw-control-height-sm)] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-control border px-2.5 py-1 text-xs font-medium",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isSelected
                                    ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                    : "border-transparent bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                                tab.isDimmed && !isSelected && "opacity-45",
                            )}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {activeTab === "basic" && (
                <div className={cn("grid gap-1.5", compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                    {isDor && (
                        <>
                            {renderStatRow({
                                id: "dorCoType",
                                label: t(Lang_TextType.TextType.B1268),
                                value: energyTypeText,
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0817)),
                            })}
                            {renderStatRow({
                                id: "dorBoardCost",
                                label: t(Lang_TextType.TextType.B0164),
                                value: `${boardCostPercentage}%`,
                                valueClassName: boardCostPercentage === 50
                                    ? "text-text-primary"
                                    : boardCostPercentage > 50
                                        ? "text-status-warning"
                                        : "text-status-success",
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0813)),
                            })}
                            {renderStatRow({
                                id: "dorZoneRadius",
                                label: t(Lang_TextType.TextType.B0165),
                                value: `${coBasicCfg?.getZoneRadius() ?? "--"}`,
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0814)),
                            })}
                            {renderStatRow({
                                id: "dorZoneExpansion",
                                label: t(Lang_TextType.TextType.B0166),
                                value: (coBasicCfg?.getZoneExpansionEnergyList() ?? []).join(" / ") || "--",
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0815)),
                            })}
                            {renderStatRow({
                                id: "dorMaxEnergy",
                                label: t(Lang_TextType.TextType.B1272),
                                value: maxEnergyText,
                                onHelp: () => {
                                    const m1 = gameConfig.getDorEnergyGainRateForAttacker();
                                    const m2 = gameConfig.getDorEnergyGainRateForDefender();
                                    if ((m1 === 1) && (m2 === 0)) {
                                        openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0816));
                                    } else {
                                        openHelp(() => Lang_Utils.getFormattedText(
                                            Lang_TextType.TextType.F0117,
                                            m1 === 1 ? "" : ` * ${m1}`,
                                            m2 === 1 ? "" : ` * ${m2}`,
                                        ));
                                    }
                                },
                            })}
                            {(energyParams.length > 0 && energyParams[1] !== 0) && renderStatRow({
                                id: "dorEnergyBar",
                                label: t(Lang_TextType.TextType.B1267),
                                value: energyBarText,
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0874)),
                            })}
                            {renderStatRow({
                                id: "dorArtDesigner",
                                label: t(Lang_TextType.TextType.B0839),
                                value: coBasicCfg?.getArtDesigner() || "--",
                            })}
                            {renderStatRow({
                                id: "dorDataDesigner",
                                label: t(Lang_TextType.TextType.B0840),
                                value: coBasicCfg?.getDataDesigner() || "--",
                            })}
                        </>
                    )}

                    {isTrilogy && (
                        <>
                            {renderStatRow({
                                id: "triCoType",
                                label: t(Lang_TextType.TextType.B1268),
                                value: energyTypeText,
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0817)),
                            })}
                            {renderStatRow({
                                id: "triEnergyBar",
                                label: t(Lang_TextType.TextType.B1271),
                                value: energyBarText,
                                onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0818)),
                            })}
                            {renderStatRow({
                                id: "triMaxEnergy",
                                label: t(Lang_TextType.TextType.B1272),
                                value: maxEnergyText,
                                onHelp: () => {
                                    const p1 = gameConfig.getTrilogyEnergyGainRateForAttacker();
                                    const p2 = gameConfig.getTrilogyEnergyGainRateForDefender();
                                    openHelp(() => Lang_Utils.getFormattedText(
                                        Lang_TextType.TextType.F0134,
                                        p1 === 100 ? "" : ` * ${p1}%`,
                                        p2 === 100 ? "" : ` * ${p2}%`,
                                    ));
                                },
                            })}
                            {renderStatRow({
                                id: "triArtDesigner",
                                label: t(Lang_TextType.TextType.B0839),
                                value: coBasicCfg?.getArtDesigner() || "--",
                            })}
                            {renderStatRow({
                                id: "triDataDesigner",
                                label: t(Lang_TextType.TextType.B0840),
                                value: coBasicCfg?.getDataDesigner() || "--",
                            })}
                        </>
                    )}
                </div>
            )}

            {activeSkillType != null && (
                <div className="flex flex-col gap-2">
                    <div className={cn("grid gap-1.5", compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
                        {renderStatRow({
                            id: "skillType",
                            label: t(Lang_TextType.TextType.B1273),
                            value: Lang_Utils.getCoSkillTypeName(activeSkillType) ?? Lang_Constants.UndefinedError,
                            onHelp: () => openHelp(() => Lang_Utils.getText(Lang_TextType.TextType.A0819)),
                        })}
                        {(skillIds.length > 0 && skillEnergyCost != null) && renderStatRow({
                            id: "energyCost",
                            label: t(Lang_TextType.TextType.B0167),
                            value: `${skillEnergyCost}`,
                            valueClassName: "text-accent-gold",
                        })}
                    </div>

                    <div className="rounded-control border border-border-subtle bg-surface-1 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-text-secondary">
                                {t(Lang_TextType.TextType.B1215)}
                            </span>
                            {hasExtraSkillDesc && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    data-co-extra-skill-desc-btn="true"
                                    leftIcon={<HelpCircle className="size-3.5" aria-hidden="true" />}
                                    onClick={() => openHelp(
                                        () => {
                                            const currentExtra = activeSkillType != null
                                                ? Lang_Utils.getCoSkillDescArray({
                                                    coId,
                                                    skillType: activeSkillType,
                                                    gameConfig,
                                                    languageType: Lang_Utils.getCurrentLanguageType(),
                                                    isExtra: true,
                                                })
                                                : null;
                                            const lines = (currentExtra != null && currentExtra.length > 0)
                                                ? currentExtra
                                                : extraSkillDescLines;
                                            return lines.map(v => `- ${v}`).join("\n");
                                        },
                                        () => Lang_Utils.getText(Lang_TextType.TextType.B1215),
                                    )}
                                >
                                    {t(Lang_TextType.TextType.B0143)}
                                </Button>
                            )}
                        </div>
                        <ul className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-text-primary">
                            {(skillDescArray != null && skillDescArray.length > 0) ? (
                                skillDescArray.map((desc, idx) => (
                                    <li key={idx} className="whitespace-pre-wrap break-words">
                                        {`- ${desc}`}
                                    </li>
                                ))
                            ) : (
                                <li className="text-text-muted">{`- ${Lang_Constants.UndefinedError}`}</li>
                            )}
                        </ul>
                    </div>
                </div>
            )}
            {onBustClick == null && (
                <CoBustPreviewModal
                    open={bustPreviewOpen}
                    bustKey={bustKey}
                    coId={coId}
                    coName={coName}
                    onClose={() => setBustPreviewOpen(false)}
                />
            )}
        </div>
    );
}

import { useMemo, useState } from "react";
import { ArrowLeftRight, ChevronLeft, ChevronRight, HelpCircle } from "lucide-react";
import {
    ForceSkins_Utils,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Units_Constants,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import type { BwUnitStatisticsOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Button } from "../../primitives/Button.tsx";
import {
    getOverlayHeaderActionButtonClassName,
    getOverlayHeaderIconButtonClassName,
} from "../../primitives/OverlayChrome.tsx";
import { cn } from "../../utils/cn.ts";
import { UnitSprite } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_SUB_STATS, WarDialogOverlay } from "./WarDialogOverlay.tsx";

function _formatStatNum(num: number, showKilo: boolean): string {
    if (!showKilo) {
        return String(num);
    }
    const val = num / 1000;
    return val % 1 === 0 ? String(val) : Helpers_Text.format("%.1f", val);
}

export interface UnitStatisticsModalProps {
    readonly openData: BwUnitStatisticsOpenData;
    readonly onClose: () => void;
}

export function UnitStatisticsModal({ openData, onClose }: UnitStatisticsModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const { war, infoArray } = openData;
    const playersCount = war.getPlayersCountUnneutral();

    const [playerIndex, setPlayerIndex] = useState(1);
    const [showHp, setShowHp] = useState(true);

    const skinId = war.getPlayer(playerIndex).getUnitAndTileSkinId();
    const overridingSkinId = ForceSkins_Utils.getRawOverridingSkinId(war, playerIndex);
    const effectiveSkinId = overridingSkinId ?? skinId;
    const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(effectiveSkinId);

    const rows = useMemo(() => {
        void languageType;
        const gcData = war.getGcData();
        return gcData.getAllUnitTypeArray().map(unitType => {
            let unitGain = 0;
            let unitLoss = 0;
            let hpGain = 0;
            let hpLoss = 0;
            for (const info of infoArray) {
                if (((info.getPlayerIndex() ?? 0) === playerIndex) && ((info.getUnitType() ?? 0) === unitType)) {
                    hpGain += info.getNormalizedHpGain() ?? 0;
                    hpLoss += info.getNormalizedHpLoss() ?? 0;
                    unitGain += info.getUnitGain() ?? 0;
                    unitLoss += info.getUnitLoss() ?? 0;
                }
            }
            if (!showHp) {
                const cost = gcData.getUnitTemplateCfg(unitType)?.getProductionCost() ?? 0;
                hpGain = hpGain * cost / Units_Constants.Hp.MaxNormalizedHp;
                hpLoss = hpLoss * cost / Units_Constants.Hp.MaxNormalizedHp;
            }
            return {
                unitType,
                name: Lang_Utils.getUnitName(unitType, gcData) ?? Lang_Constants.UndefinedError,
                unitGain,
                unitLoss,
                unitRemain: unitGain - unitLoss,
                valueGain: hpGain,
                valueLoss: hpLoss,
                valueRemain: hpGain - hpLoss,
            };
        });
    }, [war, infoArray, playerIndex, showHp, languageType]);

    const handlePrev = (): void => {
        setPlayerIndex(prev => (prev - 1 <= 0 ? playersCount : prev - 1));
    };
    const handleNext = (): void => {
        setPlayerIndex(prev => (prev + 1 > playersCount ? 1 : prev + 1));
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwUnitStatisticsPanel"
            zClassName={WAR_DIALOG_Z_SUB_STATS}
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B1148)}
            bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-unit-stat-mode-switch="true"
                        leftIcon={<ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />}
                        onClick={() => setShowHp(prev => !prev)}
                        className={cn(getOverlayHeaderActionButtonClassName(isShortLandscape), "whitespace-nowrap")}
                    >
                        {t(Lang_TextType.TextType.B0520)}
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Help"
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0477),
                            });
                        }}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-unit-stat-prev="true"
                            leftIcon={<ChevronLeft className="size-3.5" aria-hidden="true" />}
                            onClick={handlePrev}
                        >
                            {t(Lang_TextType.TextType.B1029)}
                        </Button>
                        <span
                            style={{ ...skinVars, borderColor: "var(--tw-skin-border)" }}
                            className="rounded-control border-l-[3px] border bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold text-text-primary"
                        >
                            {`P${playerIndex}`}
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-unit-stat-next="true"
                            rightIcon={<ChevronRight className="size-3.5" aria-hidden="true" />}
                            onClick={handleNext}
                        >
                            {t(Lang_TextType.TextType.B1030)}
                        </Button>
                    </div>
                    <Button type="button" variant="primary" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            )}
        >
            <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-surface-2">
                        <tr className="border-b border-border-default text-text-secondary">
                            <th className="sticky left-0 z-20 min-w-[9rem] bg-surface-2 px-3 py-2 font-semibold">
                                {t(Lang_TextType.TextType.Units)}
                            </th>
                            <th className="px-2 py-2 text-right font-semibold">{t(Lang_TextType.TextType.B1151)}</th>
                            <th className="px-2 py-2 text-right font-semibold">{t(Lang_TextType.TextType.B1152)}</th>
                            <th className="px-2 py-2 text-right font-semibold">{t(Lang_TextType.TextType.B1154)}</th>
                            <th className="px-2 py-2 text-right font-semibold">
                                {showHp ? t(Lang_TextType.TextType.B1149) : t(Lang_TextType.TextType.B1171)}
                            </th>
                            <th className="px-2 py-2 text-right font-semibold">
                                {showHp ? t(Lang_TextType.TextType.B1150) : t(Lang_TextType.TextType.B1172)}
                            </th>
                            <th className="px-2 py-2 text-right font-semibold text-accent-gold">
                                {showHp ? t(Lang_TextType.TextType.B1153) : t(Lang_TextType.TextType.B1173)}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, rowIdx) => (
                            <tr
                                key={row.unitType}
                                className={cn(
                                    "border-b border-border-subtle",
                                    rowIdx % 2 === 1 ? "bg-surface-1/50" : "bg-transparent",
                                )}
                            >
                                <td
                                    className={cn(
                                        "sticky left-0 z-[5] px-3 py-1.5",
                                        rowIdx % 2 === 1 ? "bg-surface-1" : "bg-surface-3",
                                    )}
                                >
                                    <div className="flex items-center gap-2">
                                        <UnitSprite
                                            unitTypeId={row.unitType}
                                            playerIndex={playerIndex}
                                            skinId={effectiveSkinId}
                                            size={24}
                                        />
                                        <span className="min-w-0 truncate text-text-primary">{row.name}</span>
                                    </div>
                                </td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono text-text-primary">{row.unitGain}</td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono text-text-secondary">{row.unitLoss}</td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono text-text-primary">{row.unitRemain}</td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono text-status-success">
                                    {_formatStatNum(row.valueGain, !showHp)}
                                </td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono text-status-error">
                                    {_formatStatNum(row.valueLoss, !showHp)}
                                </td>
                                <td className="tw-tabular px-2 py-1.5 text-right font-mono font-semibold text-accent-gold">
                                    {_formatStatNum(row.valueRemain, !showHp)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </WarDialogOverlay>
    );
}

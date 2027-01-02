import { useEffect, useState } from "react";
import {
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    SinglePlayerWars_War,
    type UiBridges_PanelOpenDataMap,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { WAR_DIALOG_Z_CHILD, WarDialogOverlay } from "./WarDialogOverlay.tsx";

export interface WarExtraInfoModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwWarExtraInfoPanel">;
    readonly onClose: () => void;
}

export function WarExtraInfoModal({ openData, onClose }: WarExtraInfoModalProps) {
    const { t, languageType } = useLang();
    const war = openData.war;
    const normalMapId = war.getNormalMapId();

    const [mapBrief, setMapBrief] = useState<{ name: string; designer: string } | null>(null);

    useEffect(() => {
        if (normalMapId == null) {
            setMapBrief(null);
            return;
        }
        let cancelled = false;
        void NormalMap_Model_NormalMapModel.getBriefData(normalMapId).then(info => {
            if (cancelled) {
                return;
            }
            const rawName = Lang_Utils.getLanguageText({
                textArray: info?.getMapNameArray(),
                languageType,
            }) ?? Lang_Constants.UndefinedError;
            setMapBrief({
                name: `#${normalMapId} ${rawName}`,
                designer: info?.getDesignerName() ?? Lang_Constants.UndefinedError,
            });
        }).catch(() => {
            if (!cancelled) {
                setMapBrief({
                    name: `#${normalMapId}`,
                    designer: "--",
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [normalMapId, languageType]);

    const commonSettings = war.getCommonSettingManager();
    const turnsText = `${war.getTurnManager().getTurnIndex()} / ${commonSettings.getTurnsLimit()}`;
    const opsText = `${war.getExecutedOperationManager().getExecutedOperationsCount()} / ${commonSettings.getWarOperationsLimit()}`;
    const scorePreview = war instanceof SinglePlayerWars_War.War ? war.calculateTotalScore() : null;

    const rows: Array<{ readonly key: string; readonly label: string; readonly value: string; readonly accent?: boolean }> = [
        {
            key: "mapName",
            label: t(Lang_TextType.TextType.B0225),
            value: normalMapId == null ? "--" : (mapBrief?.name ?? `#${normalMapId}`),
        },
        {
            key: "designer",
            label: t(Lang_TextType.TextType.B0163),
            value: normalMapId == null ? "--" : (mapBrief?.designer ?? "--"),
        },
        {
            key: "turns",
            label: t(Lang_TextType.TextType.Turns),
            value: turnsText,
        },
        {
            key: "ops",
            label: t(Lang_TextType.TextType.B1292),
            value: opsText,
        },
    ];
    if (scorePreview != null) {
        rows.push({
            key: "score",
            label: t(Lang_TextType.TextType.B1450),
            value: String(scorePreview),
            accent: true,
        });
    }

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwWarExtraInfoPanel"
            zClassName={WAR_DIALOG_Z_CHILD}
            size="md"
            title={t(Lang_TextType.TextType.B0223)}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-2">
                {rows.map(row => (
                    <div
                        key={row.key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
                    >
                        <span className="text-xs font-medium text-text-secondary">{row.label}</span>
                        <span
                            data-war-extra-value={row.key}
                            className={`tw-tabular font-mono text-sm font-semibold ${row.accent ? "text-accent-gold" : "text-text-primary"}`}
                        >
                            {row.value}
                        </span>
                    </div>
                ))}
            </div>
        </WarDialogOverlay>
    );
}

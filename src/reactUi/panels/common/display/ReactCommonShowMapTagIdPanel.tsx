import { useEffect, useState, type ReactNode } from "react";
import { Check, Tag } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MapTags_Utils,
    NormalMap_Model_NormalMapModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonShowMapTagIdPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface MapTagRow {
    id         : number;
    name       : string;
    isSelected : boolean;
}

export function ReactCommonShowMapTagIdPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowMapTagIdPanel.OpenData>;
    openData : Common_View_CommonShowMapTagIdPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [rows, setRows] = useState<MapTagRow[]>([]);

    useEffect(() => {
        if (!openData) {
            setRows([]);
            return;
        }
        let cancelled = false;
        const selectedSet = new Set(MapTags_Utils.getDecodedMapTagIdList(openData.currentGroupedMapTagId));
        void NormalMap_Model_NormalMapModel.getMapTag().then(mapTag => {
            if (cancelled) {
                return;
            }
            const list = (mapTag?.getMapTagDataArray() ?? [])
                .filter(v => v.getIsEnabled())
                .sort((a, b) => a.getMapTagId() - b.getMapTagId())
                .map(v => {
                    const id = v.getMapTagId();
                    return {
                        id         : id,
                        name       : Lang_Utils.getLanguageText({ textArray : v.getNameArray() }) ?? Lang_Constants.UndefinedError,
                        isSelected : selectedSet.has(id),
                    };
                });
            setRows(list);
        });
        return () => {
            cancelled = true;
        };
    }, [openData, langTick]);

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

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0445)}
            icon={<Tag className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {rows.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="tw-scrollbar tw-touch-scroll max-h-[54vh] space-y-1.5 overflow-y-auto pr-1">
                    {rows.map(row => (
                        <div
                            key={row.id}
                            className="tw-chamfer-control"
                            style={{ background : row.isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                        >
                            <div
                                className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3.5 py-2"
                                style={{ backgroundColor : row.isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)" }}
                            >
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                        #{row.id}
                                    </span>
                                    <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                        {row.name}
                                    </span>
                                </div>
                                {row.isSelected && (
                                    <Check className="h-4 w-4 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </TwModalFrame>
    );
}

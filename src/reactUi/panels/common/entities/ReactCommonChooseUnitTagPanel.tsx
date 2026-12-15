import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Tags } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Units_Constants,
    type Common_View_CommonChooseUnitTagPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { TwBadge } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseUnitTagPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseUnitTagPanel.OpenData>;
    openData : Common_View_CommonChooseUnitTagPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(
        () => new Set(openData?.currentTagIdList ?? []),
    );

    useEffect(() => {
        setSelectedSet(new Set(openData?.currentTagIdList ?? []));
    }, [openData]);

    const useCountMap = useMemo(() => {
        const counts = new Map<number, number>();
        if (!openData) {
            return counts;
        }
        for (const unit of openData.war.getUnitMap().getAllUnits()) {
            for (const tagId of unit.getTagIdArray(true)) {
                counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
            }
        }
        return counts;
    }, [openData]);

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

    const allTagIds     = Units_Constants.AllTagIdArray;
    const isAllSelected = allTagIds.length > 0 && selectedSet.size >= allTagIds.length;

    return (
        <GenericSelectModal
            isOpen={true}
            mode="multi"
            title={Lang_Utils.getText(Lang_TextType.TextType.Tags)}
            tips={Lang_Utils.getText(Lang_TextType.TextType.A0983)}
            icon={<Tags className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={allTagIds}
            getKey={id => id}
            isSelected={id => selectedSet.has(id)}
            columnsClass="grid-cols-3 sm:grid-cols-5"
            maxWidthClass="max-w-2xl"
            showSelectAll={true}
            isAllSelected={isAllSelected}
            onToggleAll={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(isAllSelected ? new Set() : new Set(allTagIds));
            }}
            cancelText={Lang_Utils.getText(Lang_TextType.TextType.B0154)}
            onClose={handleClose}
            onConfirm={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                openData.callback(allTagIds.filter(id => selectedSet.has(id)));
                GamePanels_Manager.closePanel(config);
            }}
            onItemClick={tagId => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(prev => {
                    const next = new Set(prev);
                    if (next.has(tagId)) {
                        next.delete(tagId);
                    } else {
                        next.add(tagId);
                    }
                    return next;
                });
            }}
            renderItem={tagId => {
                const useCount = useCountMap.get(tagId) ?? 0;
                return (
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                            #{tagId}
                        </span>
                        {useCount > 0 && <TwBadge tone="info">{useCount}</TwBadge>}
                    </div>
                );
            }}
        />
    );
}

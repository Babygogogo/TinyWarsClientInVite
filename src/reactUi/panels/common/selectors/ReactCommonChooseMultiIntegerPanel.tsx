import { useEffect, useState, type ReactNode } from "react";
import { CheckSquare } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiIntegerPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseMultiIntegerPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiIntegerPanel.OpenData>;
    openData : Common_View_CommonChooseMultiIntegerPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(
        () => new Set(openData?.currentIntegerArray ?? []),
    );

    useEffect(() => {
        setSelectedSet(new Set(openData?.currentIntegerArray ?? []));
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

    const available = openData.availableIntegerArray;
    const isAllSelected = available.length > 0 && available.every(v => selectedSet.has(v));

    const handleToggleAll = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (isAllSelected) {
            setSelectedSet(new Set());
        } else {
            setSelectedSet(new Set(available));
        }
    };

    const handleConfirm = (): void => {
        const result = available.filter(v => selectedSet.has(v)).sort((a, b) => a - b);
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        GamePanels_Manager.closePanel(config);
        openData.callbackOnConfirm(result);
    };

    return (
        <GenericSelectModal
            isOpen={true}
            mode="multi"
            title={openData.getTitleText() ?? Lang_Constants.UndefinedError}
            icon={<CheckSquare className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={available}
            getKey={v => v}
            isSelected={v => selectedSet.has(v)}
            columnsClass="grid-cols-3 sm:grid-cols-6"
            maxWidthClass="max-w-2xl"
            showSelectAll={true}
            isAllSelected={isAllSelected}
            onToggleAll={handleToggleAll}
            selectedText={`${Lang_Utils.getText(Lang_TextType.TextType.B1274)}: ${selectedSet.size} / ${available.length}`}
            onClose={handleClose}
            onConfirm={handleConfirm}
            onItemClick={val => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(prev => {
                    const next = new Set(prev);
                    if (next.has(val)) {
                        next.delete(val);
                    } else {
                        next.add(val);
                    }
                    return next;
                });
            }}
            renderItem={val => (
                <div className="text-center font-mono text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                    {val}
                </div>
            )}
        />
    );
}

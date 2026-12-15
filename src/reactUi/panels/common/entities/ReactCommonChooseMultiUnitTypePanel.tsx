import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Shield } from "lucide-react";
import {
    ForceSkins_Utils,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiUnitTypePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { UnitSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseMultiUnitTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiUnitTypePanel.OpenData>;
    openData : Common_View_CommonChooseMultiUnitTypePanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(
        () => new Set(openData?.currentUnitTypeArray ?? []),
    );

    useEffect(() => {
        setSelectedSet(new Set(openData?.currentUnitTypeArray ?? []));
    }, [openData]);

    const sortedUnitTypes = useMemo(
        () => (openData?.availableUnitTypeArray ?? []).concat().sort((a, b) => a - b),
        [openData],
    );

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

    const defaultSkinId = ForceSkins_Utils.getDefaultSkinId(Players_Constants.PlayerIndex.First);
    const isAllSelected = sortedUnitTypes.length > 0 && sortedUnitTypes.every(id => selectedSet.has(id));

    return (
        <GenericSelectModal
            isOpen={true}
            mode="multi"
            title={openData.getTitleText?.() ?? Lang_Utils.getFormattedText(Lang_TextType.TextType.F0092, Lang_Utils.getText(Lang_TextType.TextType.B0525))}
            icon={<Shield className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={sortedUnitTypes}
            getKey={id => id}
            isSelected={id => selectedSet.has(id)}
            columnsClass="grid-cols-2 sm:grid-cols-4"
            maxWidthClass="max-w-4xl"
            showSelectAll={true}
            isAllSelected={isAllSelected}
            onToggleAll={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(isAllSelected ? new Set() : new Set(sortedUnitTypes));
            }}
            selectedText={`${Lang_Utils.getText(Lang_TextType.TextType.B1274)}: ${selectedSet.size} / ${openData.availableUnitTypeArray.length}`}
            onHelp={openData.getHelpText ? () => {
                const text = openData.getHelpText?.();
                if (text) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => text,
                    });
                }
            } : undefined}
            onClose={handleClose}
            onConfirm={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                openData.callbackOnConfirm([...selectedSet].sort((a, b) => a - b));
                GamePanels_Manager.closePanel(config);
            }}
            onItemClick={unitType => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(prev => {
                    const next = new Set(prev);
                    if (next.has(unitType)) {
                        next.delete(unitType);
                    } else {
                        next.add(unitType);
                    }
                    return next;
                });
            }}
            renderItem={unitType => (
                <div className="flex items-center gap-2.5">
                    <UnitSprite
                        unitTypeId={unitType}
                        skinId={defaultSkinId}
                        playerIndex={Players_Constants.PlayerIndex.First}
                        size={28}
                    />
                    <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                            #{unitType}
                        </div>
                        <div className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {Lang_Utils.getUnitName(unitType, openData.gameConfig) ?? Lang_Constants.UndefinedError}
                        </div>
                    </div>
                </div>
            )}
        />
    );
}

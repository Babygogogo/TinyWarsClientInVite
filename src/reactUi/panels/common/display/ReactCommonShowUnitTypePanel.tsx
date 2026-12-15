import type { ReactNode } from "react";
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
    type Common_View_CommonShowUnitTypePanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { UnitSprite } from "../../../components/GameSprites.tsx";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowUnitTypePanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowUnitTypePanel.OpenData>;
    openData : Common_View_CommonShowUnitTypePanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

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

    const sortedUnitTypes = openData.availableUnitTypeArray.concat().sort((a, b) => a - b);
    const currentSet      = new Set(openData.currentUnitTypeArray);
    const skinId          = ForceSkins_Utils.getDefaultSkinId(Players_Constants.PlayerIndex.First);

    return (
        <GenericSelectModal
            isOpen={true}
            mode="single-instant"
            title={Lang_Utils.getText(Lang_TextType.TextType.B0525)}
            icon={<Shield className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={sortedUnitTypes}
            getKey={id => id}
            isSelected={id => currentSet.has(id)}
            columnsClass="grid-cols-2 sm:grid-cols-4"
            maxWidthClass="max-w-4xl"
            cancelText={Lang_Utils.getText(Lang_TextType.TextType.B0154)}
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
            onItemClick={() => {
                // Read-only viewer
            }}
            renderItem={unitType => (
                <div className="flex items-center gap-2.5">
                    <UnitSprite
                        unitTypeId={unitType}
                        skinId={skinId}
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

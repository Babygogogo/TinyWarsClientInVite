import { useEffect, useState, type ReactNode } from "react";
import { UserCheck } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSetRelationPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame, TwSwitch } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserSetRelationPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserSetRelationPanel.OpenData>;
    openData : Users_Views_UserSetRelationPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const userId                    = openData?.userId;
    const [isFollow, setIsFollow]   = useState(() => Users_Model.checkIsFollowingUser(userId));
    const [isBlock, setIsBlock]     = useState(() => Users_Model.checkIsBlockingUser(userId));

    useEffect(() => {
        setIsFollow(Users_Model.checkIsFollowingUser(userId));
        setIsBlock(Users_Model.checkIsBlockingUser(userId));
    }, [userId]);

    useNotify("MsgUserSetRelation", e => {
        const data = Helpers_Misc.getExisted(e.data).msg;
        if (data.getTargetUserId() === userId) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0377));
            GamePanels_Manager.closePanel(config);
        }
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (userId == null) {
        return null;
    }

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        if ((isFollow === Users_Model.checkIsFollowingUser(userId)) && (isBlock === Users_Model.checkIsBlockingUser(userId))) {
            GamePanels_Manager.closePanel(config);
        } else {
            Users_Proxy.reqUserSetRelation(userId, isFollow, isBlock);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1001)}
            icon={<UserCheck className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton variant="primary" onClick={handleConfirm}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <div className="space-y-3">
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0999)}
                    checked={isFollow}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setIsFollow(next);
                    }}
                    onHelp={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0999),
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0375),
                        });
                    }}
                />
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B1000)}
                    checked={isBlock}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setIsBlock(next);
                    }}
                    onHelp={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B1000),
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0376),
                        });
                    }}
                />
            </div>
        </TwModalFrame>
    );
}

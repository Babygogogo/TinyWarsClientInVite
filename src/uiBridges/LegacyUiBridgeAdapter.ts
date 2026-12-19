import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    UiBridges_AppUiBridge,
    UiBridges_WarUiBridge,
} from "../internal.ts";

export function install(): void {
    UiBridges_AppUiBridge.setHandler({
        showToast                 : text => FloatText.show(text),
        showToastLang             : textType => FloatText.showLang(textType),
        showAlert                 : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, options),
        showConfirm               : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, options),
        showError                 : content => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonErrorPanel, { content : content }),
        openBlock                 : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, options),
        closeBlock                : () => GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel),
        chooseSingleNumber        : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, options),
        chooseCoAndColor          : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseCoAndColorPanel, options),
        chooseSingleMapEditorSlot : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, options),
        isChatPanelOpen           : () => GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().ChatPanel) != null,
        openRlwPostBattleConfirm  : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel, void 0),
        openRlwTalentReward       : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel, void 0),
        openRlwRunSummary         : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwRunSummaryPanel, options),
    });

    UiBridges_WarUiBridge.setHandler({
        showBeginTurn : options => new Promise<void>(resolve => {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBeginTurnPanel, {
                gameConfig        : options.gameConfig,
                playerIndex       : options.playerIndex,
                teamIndex         : options.teamIndex,
                nickname          : options.nickname,
                coId              : options.coId,
                unitAndTileSkinId : options.unitAndTileSkinId,
                callbackOnFinish  : () => resolve(),
            });
        }),
        showCaptureProgress : options => new Promise<void>(resolve => {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwCaptureProgressPanel, {
                maxValue         : options.maxValue,
                currentValue     : options.currentValue,
                newValue         : options.newValue,
                callbackOnFinish : () => resolve(),
            });
        }),
        showBigDialogue : options => new Promise<void>(resolve => {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBigDialoguePanel, {
                war             : options.war,
                actionData      : options.actionData,
                callbackOnClose : () => resolve(),
            });
        }),
        showSmallDialogue : options => new Promise<void>(resolve => {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwSmallDialoguePanel, {
                war             : options.war,
                actionData      : options.actionData,
                callbackOnClose : () => resolve(),
            });
        }),
    });
}

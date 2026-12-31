import {
    GamePanels_Dict,
    GamePanels_Manager,
    UiBridges_AppUiBridge,
    UiBridges_LegacyFloatText,
    UiBridges_WarUiBridge,
} from "../internalLegacy.ts";

export function install(): void {
    UiBridges_AppUiBridge.setBaseHandler({
        showToast                 : text => UiBridges_LegacyFloatText.show(text),
        showToastLang             : textType => UiBridges_LegacyFloatText.showLang(textType),
        showAlert                 : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, options),
        showConfirm               : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, options),
        showError                 : (content, onClose) => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonErrorPanel, { content : content, callback : onClose }),
        openBlock                 : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, options),
        closeBlock                : () => GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel),
        showHelp                  : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, options),
        inputText                 : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, options),
        inputInteger              : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, options),
        inputNullableInteger      : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, options),
        inputShortLangText        : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputShortLangTextPanel, options),
        inputLanguageText         : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputLanguageTextPanel, options),
        inputDuration             : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputDurationPanel, options),
        chooseSingleNumber        : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, options),
        chooseMultiNumber         : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMultiNumberPanel, options),
        chooseMultiInteger        : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMultiIntegerPanel, options),
        chooseCoAndColor          : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseCoAndColorPanel, options),
        chooseSingleMapEditorSlot : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, options),
        chooseSingleSkinId        : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleSkinIdPanel, options),
        chooseSingleCoId          : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, options),
        chooseMultiUnitType       : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMultiUnitTypePanel, options),
        chooseSingleNormalMapId   : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNormalMapIdPanel, options),
        chooseSingleSpmSaveSlot   : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleSpmSaveSlotPanel, options),
        showMap                   : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonShowMapPanel, options),
        showCoInfo                : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, options),
        showUserInfo              : userId => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : userId }),
        isChatPanelOpen           : () => GamePanels_Manager.checkIsPanelOpen(GamePanels_Dict.getDict().ChatPanel),
        openRlwPostBattleConfirm  : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel, void 0),
        openRlwTalentReward       : () => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel, void 0),
        openRlwRunSummary         : options => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwRunSummaryPanel, options),
    });

    UiBridges_WarUiBridge.setBaseHandler({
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

export function uninstallForTest(): void {
    UiBridges_AppUiBridge.clearBaseHandler();
    UiBridges_WarUiBridge.clearBaseHandler();
}

import {
    Players_Constants,
    ValueAndComparators_Constants,
    CoSkills_Constants,
    MultiplierAndOffsets_Utils,
    Graphics_Constants,
    Notifications_Dispatcher,
    WarEvents_Constants,
    Lang_Utils,
    WarEvents_Actions_Utils_Common,
    GamePanels_Dict,
    ValueAndComparators_Utils,
    GamePanels_Manager,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Lang_Constants, Lang_TextType,
    Ui_Components_UiPanel,
    type MapEditor_Models_MeWar,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internalLegacy.ts";
import { MultiplierAndOffset } from "../../proto/schema/CommonProto/Structure/MultiplierAndOffset.ts";
import { ValueAndComparator } from "../../proto/schema/CommonProto/Structure/ValueAndComparator.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";
import type { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import type { WeaSetPlayerStateSimple } from "../../proto/schema/CommonProto/WarEvent/WeaSetPlayerStateSimple.ts";

export interface OpenData {
    war         : MapEditor_Models_MeWar.MeWar;
    fullData    : WarEventFullData;
    action      : WarEventAction;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                                    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnType!                                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                                 : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupDesc!                                : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelDesc!                                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelError!                               : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _sclContent!                               : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiContainer.IUiContainer>;

    private readonly _groupModifyConPlayerFilter!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConPlayerFilter!                       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConPlayerFilter!                     : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyConUnitFilter!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConUnitFilter!                         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConUnitFilter!                       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyConUnitComparator!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConUnitComparator!                     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConUnitComparator!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyConTileFilter!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConTileFilter!                         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConTileFilter!                       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyConTileComparator!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConTileComparator!                     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConTileComparator!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActFund!                       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActFund!                               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActFund!                             : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoId!                       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoId!                               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoId!                             : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoEnergy!                   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoEnergy!                           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoEnergy!                         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActAliveState!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActAliveState!                         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActAliveState!                       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActIsSkipTurn!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActIsSkipTurn!                         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActIsSkipTurn!                       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoUsingSkillType!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoUsingSkillType!                   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoUsingSkillType!                 : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActActivateCoSkillType!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActActivateCoSkillType!                : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActActivateCoSkillType!              : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoMaxBoardCountOffset!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoMaxBoardCountOffset!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoMaxBoardCountOffset!            : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoBoardCostPercentageOffset!: Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoBoardCostPercentageOffset!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoBoardCostPercentageOffset!      : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCopOverridingBaseEnergy!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCopOverridingBaseEnergy!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCopOverridingBaseEnergy!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActScopOverridingBaseEnergy!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActScopOverridingBaseEnergy!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActScopOverridingBaseEnergy!         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupModifyActCoZoneRadiusOffset!         : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActCoZoneRadiusOffset!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActCoZoneRadiusOffset!               : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnType,                                       callback : this._onTouchedBtnType },
            { ui : this._btnClose,                                      callback : this.closePanel },

            { ui : this._groupModifyConPlayerFilter,                    callback : this._onTouchedGroupModifyConPlayerFilter },
            { ui : this._btnConPlayerFilter,                            callback : this._onTouchedBtnConPlayerFilter },

            { ui : this._groupModifyConUnitFilter,                      callback : this._onTouchedGroupModifyConUnitFilter },
            { ui : this._btnConUnitFilter,                              callback : this._onTouchedBtnConUnitFilter },

            { ui : this._groupModifyConUnitComparator,                  callback : this._onTouchedGroupModifyConUnitComparator },
            { ui : this._btnConUnitComparator,                          callback : this._onTouchedBtnConUnitComparator },

            { ui : this._groupModifyConTileFilter,                      callback : this._onTouchedGroupModifyConTileFilter },
            { ui : this._btnConTileFilter,                              callback : this._onTouchedBtnConTileFilter },

            { ui : this._groupModifyConTileComparator,                  callback : this._onTouchedGroupModifyConTileComparator },
            { ui : this._btnConTileComparator,                          callback : this._onTouchedBtnConTileComparator },

            { ui : this._groupModifyActFund,                            callback : this._onTouchedGroupModifyActFund },
            { ui : this._btnActFund,                                    callback : this._onTouchedBtnActFund },

            { ui : this._groupModifyActCoId,                            callback : this._onTouchedGroupModifyActCoId },
            { ui : this._btnActCoId,                                    callback : this._onTouchedBtnActCoId },

            { ui : this._groupModifyActCoEnergy,                        callback : this._onTouchedGroupModifyActCoEnergy },
            { ui : this._btnActCoEnergy,                                callback : this._onTouchedBtnActCoEnergy },

            { ui : this._groupModifyActAliveState,                      callback : this._onTouchedGroupModifyActAliveState },
            { ui : this._btnActAliveState,                              callback : this._onTouchedBtnActAliveState },

            { ui : this._groupModifyActIsSkipTurn,                      callback : this._onTouchedGroupModifyActIsSkipTurn },
            { ui : this._btnActIsSkipTurn,                              callback : this._onTouchedBtnActIsSkipTurn },

            { ui : this._groupModifyActCoUsingSkillType,                callback : this._onTouchedGroupModifyActCoUsingSkillType },
            { ui : this._btnActCoUsingSkillType,                        callback : this._onTouchedBtnActCoUsingSkillType },

            { ui : this._groupModifyActActivateCoSkillType,             callback : this._onTouchedGroupModifyActActivateCoSkillType },
            { ui : this._btnActActivateCoSkillType,                     callback : this._onTouchedBtnActActivateCoSkillType },

            { ui : this._groupModifyActCoMaxBoardCountOffset,           callback : this._onTouchedGroupModifyActCoMaxBoardCountOffset },
            { ui : this._btnActCoMaxBoardCountOffset,                   callback : this._onTouchedBtnActCoMaxBoardCountOffset },

            { ui : this._groupModifyActCoBoardCostPercentageOffset,     callback : this._onTouchedGroupModifyActCoBoardCostPercentageOffset },
            { ui : this._btnActCoBoardCostPercentageOffset,             callback : this._onTouchedBtnActCoBoardCostPercentageOffset },

            { ui : this._groupModifyActCopOverridingBaseEnergy,         callback : this._onTouchedGroupModifyActCopOverridingBaseEnergy },
            { ui : this._btnActCopOverridingBaseEnergy,                 callback : this._onTouchedBtnActCopOverridingBaseEnergy },

            { ui : this._groupModifyActScopOverridingBaseEnergy,        callback : this._onTouchedGroupModifyActScopOverridingBaseEnergy },
            { ui : this._btnActScopOverridingBaseEnergy,                callback : this._onTouchedBtnActScopOverridingBaseEnergy },

            { ui : this._groupModifyActCoZoneRadiusOffset,              callback : this._onTouchedGroupModifyActCoZoneRadiusOffset },
            { ui : this._btnActCoZoneRadiusOffset,                      callback : this._onTouchedBtnActCoZoneRadiusOffset },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                 callback : this._onNotifyLanguageChanged },
            { type : "WarEventFullDataChanged",         callback : this._onNotifyWarEventFullDataChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();

        this._sclContent.scrollTop();
    }

    ////////////////////////////////////////////////////////////////////////////////
    // Event callbacks.
    ////////////////////////////////////////////////////////////////////////////////
    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyWarEventFullDataChanged(): void {
        this._updateView();
    }

    private _onTouchedBtnType(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeActionTypeListPanel, {
            war      : openData.war,
            fullData : openData.fullData,
            action   : openData.action,
        });
    }

    private _onTouchedBtnConPlayerFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1007),
        });
    }
    private _onTouchedGroupModifyConPlayerFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WePlayerFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            currentFilter         : action.getConPlayerFilter(),
            callback              : filter => {
                action.setConPlayerFilter(filter);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConUnitFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1008),
        });
    }
    private _onTouchedGroupModifyConUnitFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeUnitFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            mapSize               : war.getTileMap().getMapSize(),
            currentFilter         : action.getConUnitFilter(),
            callback              : filter => {
                action.setConUnitFilter(filter);

                if ((filter != null) && (!action.getConUnitComparator())) {
                    action.setConUnitComparator(ValueAndComparator.fromJson({
                        comparator : ValueAndComparators_Constants.ComparatorId.EqualTo,
                        value      : 0,
                    }));
                }

                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConUnitComparator(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1009),
        });
    }
    private _onTouchedGroupModifyConUnitComparator(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        const oldCon = action.getConUnitComparator();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.Comparator),
            availableNumberArray : ValueAndComparators_Constants.AllComparatorIdArray,
            currentNumber        : oldCon?.getComparator(),
            getNumberMainText    : num => Lang_Utils.getComparatorName(num) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : sign => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0160),
                    currentValue : oldCon?.getValue() ?? 0,
                    minValue     : 0,
                    maxValue     : 10,
                    callback     : unitsCount => {
                        if (unitsCount == null) {
                            action.setConUnitComparator(null);
                            action.setConUnitFilter(null);
                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        } else {
                            if (oldCon) {
                                oldCon.setValue(unitsCount);
                                oldCon.setComparator(sign);
                            } else {
                                action.setConUnitComparator(ValueAndComparator.fromJson({
                                    value      : unitsCount,
                                    comparator : sign,
                                }));
                            }

                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        }
                    },
                });
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConTileFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1010),
        });
    }
    private _onTouchedGroupModifyConTileFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeTileFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            mapSize               : war.getTileMap().getMapSize(),
            currentFilter         : action.getConTileFilter(),
            callback              : filter => {
                action.setConTileFilter(filter);

                if ((filter != null) && (!action.getConTileComparator())) {
                    action.setConTileComparator(ValueAndComparator.fromJson({
                        comparator : ValueAndComparators_Constants.ComparatorId.EqualTo,
                        value      : 0,
                    }));
                }

                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConTileComparator(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1011),
        });
    }
    private _onTouchedGroupModifyConTileComparator(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        const oldCon = action.getConTileComparator();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.Comparator),
            availableNumberArray : ValueAndComparators_Constants.AllComparatorIdArray,
            currentNumber        : oldCon?.getComparator(),
            getNumberMainText    : num => Lang_Utils.getComparatorName(num) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : sign => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0160),
                    currentValue : oldCon?.getValue() ?? 0,
                    minValue     : 0,
                    maxValue     : 10,
                    callback     : TilesCount => {
                        if (TilesCount == null) {
                            action.setConTileComparator(null);
                            action.setConTileFilter(null);
                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        } else {
                            if (oldCon) {
                                oldCon.setValue(TilesCount);
                                oldCon.setComparator(sign);
                            } else {
                                action.setConTileComparator(ValueAndComparator.fromJson({
                                    value      : TilesCount,
                                    comparator : sign,
                                }));
                            }

                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        }
                    },
                });
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActFund(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1012),
        });
    }
    private _onTouchedGroupModifyActFund(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActFund();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActFund(null);
                    } else {
                        action.setActFund(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoId(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1013),
        });
    }
    private _onTouchedGroupModifyActCoId(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const gcData = this.getOpenData()?.war.getGcData();
        if (gcData == null) {
            return;
        }

        const act = action.getActCoId();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, {
            currentCoId        : act,
            availableCoIdArray : gcData.getAllEnabledCoArray().map(v => v.getCoId()),
            gameConfig         : gcData,
            isBan              : false,
            callbackOnConfirm  : newCoId => {
                action.setActCoId(newCoId);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
            callbackOnSetNull : () => {
                action.setActCoId(null);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoEnergy(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1014),
        });
    }
    private _onTouchedGroupModifyActCoEnergy(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActCoEnergy();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActCoEnergy(null);
                    } else {
                        action.setActCoEnergy(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActAliveState(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1015),
        });
    }
    private _onTouchedGroupModifyActAliveState(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.PlayerAliveState),
            availableNumberArray : [-1].concat(Players_Constants.AllAliveStateIdArray),
            currentNumber        : action.getActAliveState() ?? -1,
            getNumberMainText    : num => num === -1 ? `(${Lang_Utils.getText(Lang_TextType.TextType.B0022)})` : (Lang_Utils.getPlayerAliveStateName(num) ?? Lang_Constants.UndefinedError),
            callbackOnConfirm    : num => {
                if (num === -1) {
                    action.setActAliveState(null);
                } else {
                    action.setActAliveState(num);
                }
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActIsSkipTurn(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1016),
        });
    }
    private _onTouchedGroupModifyActIsSkipTurn(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const oldValue = action.getActIsSkipTurn();
        if (oldValue == null) {
            action.setActIsSkipTurn(true);
        } else if (oldValue) {
            action.setActIsSkipTurn(false);
        } else {
            action.setActIsSkipTurn(null);
        }
        Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoUsingSkillType(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1017),
        });
    }
    private _onTouchedGroupModifyActCoUsingSkillType(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.ActivatingCoSkillType),
            availableNumberArray : [-1].concat(CoSkills_Constants.AllSkillTypeIdArray),
            currentNumber        : action.getActCoUsingSkillType() ?? -1,
            getNumberMainText    : num => num === -1 ? `(${Lang_Utils.getText(Lang_TextType.TextType.B0022)})` : (Lang_Utils.getCoSkillTypeName(num) ?? Lang_Constants.UndefinedError),
            callbackOnConfirm    : num => {
                if (num === -1) {
                    action.setActCoUsingSkillType(null);
                } else {
                    action.setActCoUsingSkillType(num);
                }
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActActivateCoSkillType(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1018),
        });
    }
    private _onTouchedGroupModifyActActivateCoSkillType(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.TriggerCoSkillType),
            availableNumberArray : [-1].concat(CoSkills_Constants.AllSkillTypeIdArray),
            currentNumber        : action.getActActivateCoSkillType() ?? -1,
            getNumberMainText    : num => num === -1 ? `(${Lang_Utils.getText(Lang_TextType.TextType.B0022)})` : (Lang_Utils.getCoSkillTypeName(num) ?? Lang_Constants.UndefinedError),
            callbackOnConfirm    : num => {
                if (num === -1) {
                    action.setActActivateCoSkillType(null);
                } else {
                    action.setActActivateCoSkillType(num);
                }
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoMaxBoardCountOffset(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1019),
        });
    }
    private _onTouchedGroupModifyActCoMaxBoardCountOffset(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActCoMaxBoardCountOffset();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActCoMaxBoardCountOffset(null);
                    } else {
                        action.setActCoMaxBoardCountOffset(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoBoardCostPercentageOffset(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1020),
        });
    }
    private _onTouchedGroupModifyActCoBoardCostPercentageOffset(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActCoBoardCostPercentageOffset();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActCoBoardCostPercentageOffset(null);
                    } else {
                        action.setActCoBoardCostPercentageOffset(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCopOverridingBaseEnergy(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1025),
        });
    }
    private _onTouchedGroupModifyActCopOverridingBaseEnergy(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActCopOverridingBaseEnergy();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActCopOverridingBaseEnergy(null);
                    } else {
                        action.setActCopOverridingBaseEnergy(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActScopOverridingBaseEnergy(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1026),
        });
    }
    private _onTouchedGroupModifyActScopOverridingBaseEnergy(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActScopOverridingBaseEnergy();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActScopOverridingBaseEnergy(null);
                    } else {
                        action.setActScopOverridingBaseEnergy(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActCoZoneRadiusOffset(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1029),
        });
    }
    private _onTouchedGroupModifyActCoZoneRadiusOffset(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        const act = action.getActCoZoneRadiusOffset();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Multiplier),
            minValue     : -WarEvents_Constants.Event.MaxMultiplier,
            maxValue     : WarEvents_Constants.Event.MaxMultiplier,
            currentValue : act?.getMultiplierPct() ?? 100,
            callback     : newMultiplierPct => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Offset),
                minValue     : -WarEvents_Constants.Event.MaxOffset,
                maxValue     : WarEvents_Constants.Event.MaxOffset,
                currentValue : act?.getOffset() ?? 0,
                callback     : newOffset => {
                    const multiplierAndOffset = MultiplierAndOffset.fromJson({
                        multiplierPct : newMultiplierPct,
                        offset        : newOffset,
                    });
                    if (MultiplierAndOffsets_Utils.checkIsDefault(multiplierAndOffset)) {
                        action.setActCoZoneRadiusOffset(null);
                    } else {
                        action.setActCoZoneRadiusOffset(multiplierAndOffset);
                    }
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                },
            }),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    ////////////////////////////////////////////////////////////////////////////////
    // View functions.
    ////////////////////////////////////////////////////////////////////////////////
    private _updateView(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0533)} A${this.getOpenData()?.action.getWeaCommonData()?.getActionId()}`);
        this._btnType.setLangText(Lang_TextType.TextType.B0516);

        this._btnConPlayerFilter.setLangText(Lang_TextType.TextType.PlayerFilter);
        this._btnConUnitFilter.setLangText(Lang_TextType.TextType.UnitFilter);
        this._btnConUnitComparator.setLangText(Lang_TextType.TextType.Comparator);
        this._btnConTileFilter.setLangText(Lang_TextType.TextType.TileFilter);
        this._btnConTileComparator.setLangText(Lang_TextType.TextType.Comparator);

        this._btnActFund.setLangText(Lang_TextType.TextType.Fund);
        this._btnActCoId.setText(`CO`);
        this._btnActCoEnergy.setLangText(Lang_TextType.TextType.CoEnergy);
        this._btnActAliveState.setLangText(Lang_TextType.TextType.PlayerAliveState);
        this._btnActIsSkipTurn.setLangText(Lang_TextType.TextType.SkipATurn);
        this._btnActCoUsingSkillType.setLangText(Lang_TextType.TextType.ActivatingCoSkillType);
        this._btnActActivateCoSkillType.setLangText(Lang_TextType.TextType.TriggerCoSkillType);
        this._btnActCoMaxBoardCountOffset.setLangText(Lang_TextType.TextType.CoMaxBoardCountOffset);
        this._btnActCoBoardCostPercentageOffset.setLangText(Lang_TextType.TextType.CoBoardCostPercentageOffset);
        this._btnActCopOverridingBaseEnergy.setLangText(Lang_TextType.TextType.CopOverridingBaseEnergy);
        this._btnActScopOverridingBaseEnergy.setLangText(Lang_TextType.TextType.ScopOverridingBaseEnergy);
        this._btnActCoZoneRadiusOffset.setLangText(Lang_TextType.TextType.CoZoneRadiusOffset);

        this._updateLabelDescAndLabelError();

        this._updateLabelConPlayerFilter();
        this._updateLabelConUnitFilter();
        this._updateLabelConUnitComparator();
        this._updateLabelConTileFilter();
        this._updateLabelConTileComparator();

        this._updateLabelActFund();
        this._updateLabelActCoId();
        this._updateLabelActCoEnergy();
        this._updateLabelActAliveState();
        this._updateLabelActIsSkipTurn();
        this._updateLabelActCoUsingSkillType();
        this._updateLabelActActivateCoSkillType();
        this._updateLabelActCoMaxBoardCountOffset();
        this._updateLabelActCoBoardCostPercentageOffset();
        this._updateLabelActCopOverridingBaseEnergy();
        this._updateLabelActScopOverridingBaseEnergy();
        this._updateLabelActCoZoneRadiusOffset();
    }

    private _updateLabelDescAndLabelError(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const action            = openData.action;
        const war               = openData.war;
        const errorTip          = WarEvents_Actions_Utils_Common.getErrorTipForAction(openData.fullData, action, war);
        const labelError        = this._labelError;
        labelError.setText(errorTip || Lang_Utils.getText(Lang_TextType.TextType.B0493));
        labelError.setTextColor(errorTip ? Graphics_Constants.ColorValue.Red : Graphics_Constants.ColorValue.Green);
        this._labelDesc.setText(WarEvents_Actions_Utils_Common.getDetailDescForAction(action, war.getGcData()) || Lang_Constants.UndefinedError);
        this._groupDesc.arrangeItems();
    }

    private _updateLabelConPlayerFilter(): void {
        this._labelConPlayerFilter.setText(this._getAction()?.getConPlayerFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
    }

    private _updateLabelConUnitFilter(): void {
        this._labelConUnitFilter.setText(this._getAction()?.getConUnitFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
    }

    private _updateLabelConUnitComparator(): void {
        const comparator = this._getAction()?.getConUnitComparator();
        this._labelConUnitComparator.setText(comparator == null ? `` : ValueAndComparators_Utils.getBriefDesc(comparator));
    }

    private _updateLabelConTileFilter(): void {
        this._labelConTileFilter.setText(this._getAction()?.getConTileFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
    }

    private _updateLabelConTileComparator(): void {
        const comparator = this._getAction()?.getConTileComparator();
        this._labelConTileComparator.setText(comparator == null ? `` : ValueAndComparators_Utils.getBriefDesc(comparator));
    }

    private _updateLabelActFund(): void {
        const act = this._getAction()?.getActFund();
        this._labelActFund.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActCoId(): void {
        const gcData    = this.getOpenData()?.war.getGcData();
        const label     = this._labelActCoId;
        if (gcData == null) {
            label.setText(Lang_Constants.UndefinedError);
            return;
        }

        const act = this._getAction()?.getActCoId();
        this._labelActCoId.setText(act == null
            ? ``
            : (gcData.getCoBasicCfg(act)?.getName() ?? Lang_Constants.UndefinedError),
        );
    }

    private _updateLabelActCoEnergy(): void {
        const act = this._getAction()?.getActCoEnergy();
        this._labelActCoEnergy.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActAliveState(): void {
        const act = this._getAction()?.getActAliveState();
        this._labelActAliveState.setText(act == null
            ? ``
            : (Lang_Utils.getPlayerAliveStateName(act) ?? Lang_Constants.UndefinedError),
        );
    }

    private _updateLabelActIsSkipTurn(): void {
        const act = this._getAction()?.getActIsSkipTurn();
        this._labelActIsSkipTurn.setText(act == null
            ? ``
            : Lang_Utils.getTextForYesOrNo(act),
        );
    }

    private _updateLabelActCoUsingSkillType(): void {
        const act = this._getAction()?.getActCoUsingSkillType();
        this._labelActCoUsingSkillType.setText(act == null
            ? ``
            : (Lang_Utils.getCoSkillTypeName(act) ?? Lang_Constants.UndefinedError),
        );
    }

    private _updateLabelActActivateCoSkillType(): void {
        const act = this._getAction()?.getActActivateCoSkillType();
        this._labelActActivateCoSkillType.setText(act == null
            ? ``
            : (Lang_Utils.getCoSkillTypeName(act) ?? Lang_Constants.UndefinedError),
        );
    }

    private _updateLabelActCoMaxBoardCountOffset(): void {
        const act = this._getAction()?.getActCoMaxBoardCountOffset();
        this._labelActCoMaxBoardCountOffset.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActCoBoardCostPercentageOffset(): void {
        const act = this._getAction()?.getActCoBoardCostPercentageOffset();
        this._labelActCoBoardCostPercentageOffset.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActCopOverridingBaseEnergy(): void {
        const act = this._getAction()?.getActCopOverridingBaseEnergy();
        this._labelActCopOverridingBaseEnergy.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActScopOverridingBaseEnergy(): void {
        const act = this._getAction()?.getActScopOverridingBaseEnergy();
        this._labelActScopOverridingBaseEnergy.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _updateLabelActCoZoneRadiusOffset(): void {
        const act = this._getAction()?.getActCoZoneRadiusOffset();
        this._labelActCoZoneRadiusOffset.setText(act == null
            ? ``
            : MultiplierAndOffsets_Utils.getBriefDesc(act),
        );
    }

    private _getAction(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaSetPlayerStateSimple> {
        return this.getOpenData()?.action.getWeaSetPlayerStateSimple();
    }
}

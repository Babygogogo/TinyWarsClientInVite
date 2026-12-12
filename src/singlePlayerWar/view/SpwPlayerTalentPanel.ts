import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    RogueLike_Constants,
    RogueLike_Utils,
    SingleCustomWars_War,
    SingleFreeWars_War,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Utils_ClientErrorCode,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Players_Player,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";
import type { RogueLikeTalentCfg } from "../../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";

export interface OpenData {
    war                 : SingleCustomWars_War.War | SingleFreeWars_War.War;
    initialPlayerIndex? : number;
}

export function checkCanEditWarTalents(war: BaseWar_Model_War.War | null | undefined): war is SingleCustomWars_War.War | SingleFreeWars_War.War {
    return (war instanceof SingleCustomWars_War.War)
        || (war instanceof SingleFreeWars_War.War);
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                    : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                 : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupPlayerSwitch!          : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoHead!                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelPlayer!                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPreviousPlayer!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextPlayer!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                   : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelSelectedTitle!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnToggleSelectedListMode!  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoSelectedTalent!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listSelectedTalent!         : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _listSelectedTalentBrief!    : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForSelectedTalentBriefRenderer>;
    private readonly _btnClearForce!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClearInvalid!            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelAvailableTitle!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnRarityAll!               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityCommon!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityUncommon!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityRare!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityEpic!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityLegendary!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoAvailableTalent!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listAvailableTalent!        : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _labelStatus!                : Ui_Interfaces_IUiLabel.IUiLabel;

    private _selectedPlayerIndex       : number | null = null;
    private _selectedRarity            : RogueLike_Constants.RarityId | null = null;
    private _isSelectedTalentBriefMode = true;
    private _modifiedWar               : SingleCustomWars_War.War | SingleFreeWars_War.War | null = null;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                  callback : this.closePanel },
            { ui : this._btnPreviousPlayer,         callback : this._onTouchedBtnPreviousPlayer },
            { ui : this._btnNextPlayer,             callback : this._onTouchedBtnNextPlayer },
            { ui : this._btnToggleSelectedListMode, callback : this._onTouchedBtnToggleSelectedListMode },
            { ui : this._btnClearForce,             callback : this._onTouchedBtnClearForce },
            { ui : this._btnClearInvalid,           callback : this._onTouchedBtnClearInvalid },
            { ui : this._btnRarityAll,              callback : () => this._selectRarity(null) },
            { ui : this._btnRarityCommon,           callback : () => this._selectRarity(RogueLike_Constants.RarityId.Common) },
            { ui : this._btnRarityUncommon,         callback : () => this._selectRarity(RogueLike_Constants.RarityId.Uncommon) },
            { ui : this._btnRarityRare,             callback : () => this._selectRarity(RogueLike_Constants.RarityId.Rare) },
            { ui : this._btnRarityEpic,             callback : () => this._selectRarity(RogueLike_Constants.RarityId.Epic) },
            { ui : this._btnRarityLegendary,        callback : () => this._selectRarity(RogueLike_Constants.RarityId.Legendary) },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listSelectedTalent.setItemRendererClass(TalentRenderer);
        this._listSelectedTalentBrief.setItemRendererClass(SelectedTalentBriefRenderer);
        this._listAvailableTalent.setItemRendererClass(TalentRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        const war = this.getOpenData()?.war;
        if (!checkCanEditWarTalents(war)) {
            this.closePanel();
            return;
        }

        if ((this._modifiedWar != null) && (this._modifiedWar !== war) && (this._modifiedWar.getIsRunning())) {
            this._modifiedWar.updateTilesAndUnitsOnVisibilityChanged(false);
            this._modifiedWar = null;
        }

        this._selectedRarity            = null;
        this._isSelectedTalentBriefMode = true;
        this._selectedPlayerIndex       = this._resolveInitialPlayerIndex(this.getOpenData());
        await this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    protected override async _onClosed(): Promise<void> {
        if ((this._modifiedWar != null) && (this._modifiedWar.getIsRunning())) {
            this._modifiedWar.updateTilesAndUnitsOnVisibilityChanged(false);
        }

        this._modifiedWar         = null;
        this._selectedPlayerIndex = null;
        await Promise.all([
            this._listSelectedTalent.removeAllItems(),
            this._listSelectedTalentBrief.removeAllItems(),
            this._listAvailableTalent.removeAllItems(),
        ]);
        await super._onClosed();
    }

    private _onNotifyLanguageChanged(): void {
        void this._updateView();
    }

    private _resolveInitialPlayerIndex(openData: OpenData | null | undefined): number | null {
        const war = openData?.war;
        if (war == null) {
            return null;
        }

        const playersCount = war.getPlayersCountUnneutral();
        if (playersCount <= 0) {
            return null;
        }

        const initialPlayerIndex = openData?.initialPlayerIndex;
        if ((initialPlayerIndex != null) && (initialPlayerIndex >= Players_Constants.PlayerIndex.First) && (initialPlayerIndex <= playersCount)) {
            return initialPlayerIndex;
        }

        const playerIndexInTurn = war.getPlayerIndexInTurn();
        if ((playerIndexInTurn >= Players_Constants.PlayerIndex.First) && (playerIndexInTurn <= playersCount)) {
            return playerIndexInTurn;
        }

        return Players_Constants.PlayerIndex.First;
    }

    private _getEditablePlayers(): Players_Player.Player[] {
        const war = this.getOpenData()?.war;
        if (!checkCanEditWarTalents(war)) {
            return [];
        }
        return war.getPlayerManager().getAllPlayers(false);
    }

    private _getSelectedPlayer(): Players_Player.Player | null {
        const players = this._getEditablePlayers();
        if (players.length <= 0) {
            this._selectedPlayerIndex = null;
            return null;
        }

        const found = players.find(v => v.getPlayerIndex() === this._selectedPlayerIndex);
        if (found != null) {
            return found;
        }

        this._selectedPlayerIndex = players[0].getPlayerIndex();
        return players[0];
    }

    private _onTouchedBtnPreviousPlayer(): void {
        const players = this._getEditablePlayers();
        if (players.length <= 1) {
            return;
        }

        const currIndex = players.findIndex(v => v.getPlayerIndex() === this._selectedPlayerIndex);
        const nextIndex = currIndex <= 0 ? players.length - 1 : currIndex - 1;
        this._selectedPlayerIndex = players[nextIndex].getPlayerIndex();
        void this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    private _onTouchedBtnNextPlayer(): void {
        const players = this._getEditablePlayers();
        if (players.length <= 1) {
            return;
        }

        const currIndex = players.findIndex(v => v.getPlayerIndex() === this._selectedPlayerIndex);
        const nextIndex = currIndex < 0 ? 0 : (currIndex + 1) % players.length;
        this._selectedPlayerIndex = players[nextIndex].getPlayerIndex();
        void this._updateView({
            resetSelectedPosition  : true,
            resetAvailablePosition : true,
        });
    }

    private _onTouchedBtnToggleSelectedListMode(): void {
        this._isSelectedTalentBriefMode = !this._isSelectedTalentBriefMode;
        void this._updateSelectedTalentArea(true);
    }

    private _onTouchedBtnClearForce(): void {
        const war    = this.getOpenData()?.war;
        const player = this._getSelectedPlayer();
        if ((!checkCanEditWarTalents(war)) || (player == null)) {
            return;
        }

        if (player.getOwnedTalentArray().length <= 0) {
            return;
        }

        player.setOwnedTalentArrayAndRecalculateBonus([], war.getGcData(), true);
        this._modifiedWar = war;
        void this._updateView();
    }

    private _onTouchedBtnClearInvalid(): void {
        const war = this.getOpenData()?.war;
        if (!checkCanEditWarTalents(war)) {
            return;
        }

        const gameConfig = war.getGcData();
        let anyChanged   = false;
        for (const player of war.getPlayerManager().getAllPlayers(false)) {
            const { changed, prunedTalents } = RogueLike_Utils.pruneInvalidOwnedTalentArray({
                ownedTalentArray : player.getOwnedTalentArray(),
                coId             : player.getCoId(),
                gameConfig       : gameConfig,
            });
            if (changed) {
                player.setOwnedTalentArrayAndRecalculateBonus(prunedTalents, gameConfig, true);
                anyChanged = true;
            }
        }

        if (anyChanged) {
            this._modifiedWar = war;
            void this._updateView();
        }
    }

    private _selectRarity(rarity: RogueLike_Constants.RarityId | null): void {
        this._selectedRarity = rarity;
        void this._updateView({
            resetAvailablePosition : true,
        });
    }

    public setTalentCountForSelectedPlayer(talentId: number, nextCount: number): void {
        const war    = this.getOpenData()?.war;
        const player = this._getSelectedPlayer();
        if ((!checkCanEditWarTalents(war)) || (player == null)) {
            return;
        }

        const gameConfig   = war.getGcData();
        const talentCfg    = gameConfig.getRogueLikeTalentCfg(talentId);
        const target       = Math.max(0, Math.floor(nextCount));
        const currentOwned = player.getOwnedTalentArray();
        const currentCount = RogueLike_Utils.getOwnedTalentCount(currentOwned, talentId);
        if (target > currentCount) {
            if ((talentCfg == null) || (!talentCfg.getIsEnabled()) || (talentCfg.getBaseWeight() <= 0)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20));
                return;
            }

            const coId  = player.getCoId();
            const coCfg = gameConfig.getCoBasicCfg(coId);
            if ((coCfg == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, talentCfg, coId, coCfg.getCoEnergyTypeId()))) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22));
                return;
            }

            const maxAllowed = RogueLike_Utils.getMaxEditableTalentStackCount(talentCfg);
            if (target > maxAllowed) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21));
                return;
            }

            if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, talentCfg)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23));
                return;
            }

            if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitAfterSet(gameConfig, currentOwned, talentCfg, target)) {
                FloatText.show(Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24));
                return;
            }
        }

        const nextTalents = RogueLike_Utils.setOwnedTalentCount(currentOwned, talentId, target);
        if (nextTalents != null) {
            player.setOwnedTalentArrayAndRecalculateBonus(nextTalents, gameConfig, true);
            this._modifiedWar = war;
            void this._updateView();
        }
    }

    public openInputCountForSelectedPlayer(talentId: number, currentCount: number, maxAllowed: number): void {
        const war = this.getOpenData()?.war;
        if (!checkCanEditWarTalents(war)) {
            return;
        }

        const gameConfig = war.getGcData();
        const talentCfg  = gameConfig.getRogueLikeTalentCfg(talentId);
        const title      = talentCfg != null ? RogueLike_Utils.getTalentName(gameConfig, talentCfg) : `#${talentId}`;

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => title,
            currentValue : currentCount,
            minValue     : 0,
            maxValue     : Math.max(currentCount, maxAllowed),
            callback     : value => {
                this.setTalentCountForSelectedPlayer(talentId, value);
            },
        });
    }

    private async _updateView(options?: {
        resetSelectedPosition?  : boolean;
        resetAvailablePosition? : boolean;
    }): Promise<void> {
        this._updateStaticTexts();
        this._updatePlayerSwitch();
        this._updateFilterButtons();
        this._updateStatus();
        await this._updateTalentLists(options);
    }

    private _updateStaticTexts(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelSelectedTitle.setLangText(Lang_TextType.TextType.RlwSelectedTalents);
        this._labelAvailableTitle.setLangText(Lang_TextType.TextType.RlwAvailableTalents);
        this._labelNoSelectedTalent.setLangText(Lang_TextType.TextType.None);
        this._labelNoAvailableTalent.setLangText(Lang_TextType.TextType.None);
        this._btnClearForce.setLangText(Lang_TextType.TextType.B0391);
        this._btnClearInvalid.setLangText(Lang_TextType.TextType.RlwClearInvalid);
        this._btnClearInvalid.setIsVisible(true);

        this._btnRarityAll.setLangText(Lang_TextType.TextType.B0120);
        this._btnRarityCommon.setLangText(Lang_TextType.TextType.RlwRarityCommon);
        this._btnRarityUncommon.setLangText(Lang_TextType.TextType.RlwRarityUncommon);
        this._btnRarityRare.setLangText(Lang_TextType.TextType.RlwRarityRare);
        this._btnRarityEpic.setLangText(Lang_TextType.TextType.RlwRarityEpic);
        this._btnRarityLegendary.setLangText(Lang_TextType.TextType.RlwRarityLegendary);
    }

    private _updatePlayerSwitch(): void {
        const war     = this.getOpenData()?.war;
        const players = this._getEditablePlayers();
        const player  = this._getSelectedPlayer();
        if ((!checkCanEditWarTalents(war)) || (player == null)) {
            this._groupPlayerSwitch.setIsVisible(false);
            this._btnClearForce.setIsVisible(false);
            return;
        }

        const gameConfig  = war.getGcData();
        const playerIndex = player.getPlayerIndex();
        const coId        = player.getCoId();
        const coName      = gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`;
        this._groupPlayerSwitch.setIsVisible(true);
        this._btnClearForce.setIsVisible(true);
        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? ``);
        this._labelPlayer.setText(`${Lang_Utils.getPlayerForceName(playerIndex)} ${coName}`);
        this._btnPreviousPlayer.setIsVisible(players.length > 1);
        this._btnNextPlayer.setIsVisible(players.length > 1);
    }

    private _updateFilterButtons(): void {
        const buttons: [RogueLike_Constants.RarityId | null, Ui_Interfaces_IUiButton.IUiButton][] = [
            [null,                                      this._btnRarityAll],
            [RogueLike_Constants.RarityId.Common,       this._btnRarityCommon],
            [RogueLike_Constants.RarityId.Uncommon,     this._btnRarityUncommon],
            [RogueLike_Constants.RarityId.Rare,         this._btnRarityRare],
            [RogueLike_Constants.RarityId.Epic,         this._btnRarityEpic],
            [RogueLike_Constants.RarityId.Legendary,    this._btnRarityLegendary],
        ];
        for (const [rarity, btn] of buttons) {
            const isSelected = this._selectedRarity === rarity;
            btn.setTextColor(rarity == null ? 0xFFFFFF : RogueLike_Utils.getRarityColor(rarity));
            btn.setTextBold(isSelected);
            btn.setAlpha(isSelected ? 1 : 0.55);
        }
    }

    private _updateStatus(): void {
        const war = this.getOpenData()?.war;
        if (!checkCanEditWarTalents(war)) {
            this._labelStatus.setText(``);
            return;
        }

        const gameConfig = war.getGcData();
        const players    = war.getPlayerManager().getAllPlayers(false);
        let forcesCount  = 0;
        let totalStacks  = 0;

        for (const player of players) {
            const ownedTalentArray = player.getOwnedTalentArray();
            const errorCode        = RogueLike_Utils.getErrorCodeForPlayerOwnedTalentArray({
                ownedTalentArray : ownedTalentArray,
                coId             : player.getCoId(),
                gameConfig       : gameConfig,
            });
            if (errorCode !== Utils_ClientErrorCode.ClientErrorCode.NoError) {
                this._labelStatus.setText(`${Lang_Utils.getPlayerForceName(player.getPlayerIndex())}: ${Lang_Utils.getErrorText(errorCode)}`);
                this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Yellow);
                return;
            }

            const stacks = RogueLike_Utils.getTotalOwnedTalentCount(ownedTalentArray);
            if (stacks > 0) {
                ++forcesCount;
                totalStacks += stacks;
            }
        }

        this._labelStatus.setText(
            Lang_Utils.getFormattedText(Lang_TextType.TextType.RlwFormatAiPresetTalentsBrief, forcesCount, totalStacks),
        );
        this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Green);
    }

    private _createTalentRendererData({
        talentId,
        cfg,
        count,
        currentOwned,
        coId,
        coEnergyTypeId,
        gameConfig,
    }: {
        talentId       : number;
        cfg            : RogueLikeTalentCfg | null;
        count          : number;
        currentOwned   : readonly OwnedTalentData[];
        coId           : number;
        coEnergyTypeId : number | null;
        gameConfig     : GameConfigs_GameConfig.GameConfig;
    }): DataForTalentRenderer {
        let hintText   = ``;
        let canAddMore = true;
        let maxAllowed = 0;

        if ((cfg == null) || (!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
            canAddMore = false;
            hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20);
        } else {
            maxAllowed = RogueLike_Utils.getMaxEditableTalentStackCount(cfg);
            if ((coEnergyTypeId == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, coEnergyTypeId))) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22);
            } else if (count > maxAllowed) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21);
            } else if (RogueLike_Utils.hasTalentMutexConflict(gameConfig, currentOwned, cfg)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23);
            } else if ((count > 0) && RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitAfterSet(gameConfig, currentOwned, cfg, count)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24);
            } else if (count >= maxAllowed) {
                canAddMore = false;
            } else if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitAfterSet(gameConfig, currentOwned, cfg, count + 1)) {
                canAddMore = false;
                hintText   = Lang_Utils.getErrorText(Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24);
            }
        }

        return {
            talentId   : talentId,
            cfg        : cfg,
            count      : count,
            maxAllowed : maxAllowed,
            canAddMore : canAddMore,
            hintText   : hintText,
            gameConfig : gameConfig,
            panel      : this,
        };
    }

    private _compareTalentRendererData(a: DataForTalentRenderer, b: DataForTalentRenderer): number {
        const aRarity = a.cfg?.getRarity() ?? 0;
        const bRarity = b.cfg?.getRarity() ?? 0;
        return (aRarity - bRarity) || (a.talentId - b.talentId);
    }

    private async _updateTalentLists(options?: {
        resetSelectedPosition?  : boolean;
        resetAvailablePosition? : boolean;
    }): Promise<void> {
        await Promise.all([
            this._updateSelectedTalentArea(options?.resetSelectedPosition ?? false),
            this._updateAvailableTalentList(options?.resetAvailablePosition ?? false),
        ]);
    }

    private async _updateSelectedTalentArea(resetPosition: boolean): Promise<void> {
        const isBrief = this._isSelectedTalentBriefMode;
        this._btnToggleSelectedListMode.setLangText(isBrief ? Lang_TextType.TextType.B1187 : Lang_TextType.TextType.B1186);
        this._listSelectedTalent.setIsVisible(!isBrief);
        this._listSelectedTalentBrief.setIsVisible(isBrief);

        const war    = this.getOpenData()?.war;
        const player = this._getSelectedPlayer();
        if ((!checkCanEditWarTalents(war)) || (player == null)) {
            this._labelNoSelectedTalent.setIsVisible(true);
            await Promise.all([
                this._listSelectedTalent.removeAllItems(),
                this._listSelectedTalentBrief.removeAllItems(),
            ]);
            return;
        }

        const gameConfig   = war.getGcData();
        const currentOwned = player.getOwnedTalentArray();
        const countById    = new Map<number, number>();
        for (const owned of currentOwned) {
            const count = owned.getCount();
            if (count > 0) {
                countById.set(owned.getTalentId(), count);
            }
        }

        const coId           = player.getCoId();
        const coCfg          = gameConfig.getCoBasicCfg(coId);
        const coEnergyTypeId = coCfg?.getCoEnergyTypeId() ?? null;
        const selectedItems  : DataForTalentRenderer[] = [];
        for (const [talentId, count] of countById) {
            selectedItems.push(this._createTalentRendererData({
                talentId       : talentId,
                cfg            : gameConfig.getRogueLikeTalentCfg(talentId) ?? null,
                count          : count,
                currentOwned   : currentOwned,
                coId           : coId,
                coEnergyTypeId : coEnergyTypeId,
                gameConfig     : gameConfig,
            }));
        }
        selectedItems.sort((a, b) => this._compareTalentRendererData(a, b));

        this._labelNoSelectedTalent.setIsVisible(selectedItems.length <= 0);
        if (isBrief) {
            const briefItems: DataForSelectedTalentBriefRenderer[] = selectedItems.map(item => ({
                talentId   : item.talentId,
                cfg        : item.cfg,
                count      : item.count,
                maxAllowed : item.maxAllowed,
                gameConfig : item.gameConfig,
            }));
            await Promise.all([
                this._listSelectedTalent.removeAllItems(),
                this._listSelectedTalentBrief.bindData(briefItems, resetPosition),
            ]);
        } else {
            await Promise.all([
                this._listSelectedTalentBrief.removeAllItems(),
                this._listSelectedTalent.bindData(selectedItems, resetPosition),
            ]);
        }
    }

    private async _updateAvailableTalentList(resetPosition: boolean): Promise<void> {
        const war    = this.getOpenData()?.war;
        const player = this._getSelectedPlayer();
        if ((!checkCanEditWarTalents(war)) || (player == null)) {
            this._labelNoAvailableTalent.setIsVisible(true);
            await this._listAvailableTalent.removeAllItems();
            return;
        }

        const gameConfig   = war.getGcData();
        const currentOwned = player.getOwnedTalentArray();
        const countById    = new Map<number, number>();
        for (const owned of currentOwned) {
            const count = owned.getCount();
            if (count > 0) {
                countById.set(owned.getTalentId(), count);
            }
        }

        const coId           = player.getCoId();
        const coCfg          = gameConfig.getCoBasicCfg(coId);
        const coEnergyTypeId = coCfg?.getCoEnergyTypeId() ?? null;
        const availableItems : DataForTalentRenderer[] = [];
        for (const cfg of gameConfig.getAllRogueLikeTalentCfgArray()) {
            if ((!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
                continue;
            }
            if ((coEnergyTypeId == null) || (!RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, coEnergyTypeId))) {
                continue;
            }
            if ((this._selectedRarity != null) && (cfg.getRarity() !== this._selectedRarity)) {
                continue;
            }

            const talentId = cfg.getTalentId();
            availableItems.push(this._createTalentRendererData({
                talentId       : talentId,
                cfg            : cfg,
                count          : countById.get(talentId) ?? 0,
                currentOwned   : currentOwned,
                coId           : coId,
                coEnergyTypeId : coEnergyTypeId,
                gameConfig     : gameConfig,
            }));
        }
        availableItems.sort((a, b) => this._compareTalentRendererData(a, b));

        this._labelNoAvailableTalent.setIsVisible(availableItems.length <= 0);
        await this._listAvailableTalent.bindData(availableItems, resetPosition);
    }
}

interface DataForSelectedTalentBriefRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    cfg        : RogueLikeTalentCfg | null;
    count      : number;
    maxAllowed : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}

class SelectedTalentBriefRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForSelectedTalentBriefRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, cfg, count, maxAllowed, gameConfig } = openData;
        if (cfg != null) {
            const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
            const maxStackCount = cfg.getMaxStackCount() > 0 ? maxAllowed : 0;
            this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
            this._labelName.setTextColor(RogueLike_Utils.getRarityColor(rarity));
            this._labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(count, maxStackCount)}`);
            this._labelOwnedCount.setTextColor(0x69F0AE);
        } else {
            this._labelName.setText(`#${talentId}`);
            this._labelName.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelOwnedCount.setText(`x ${count}`);
            this._labelOwnedCount.setTextColor(Graphics_Constants.ColorValue.Red);
        }
    }
}

interface DataForTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    cfg        : RogueLikeTalentCfg | null;
    count      : number;
    maxAllowed : number;
    canAddMore : boolean;
    hintText   : string;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    panel      : Panel;
}

class TalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTalentRenderer> {
    private readonly _labelName!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRarity! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelHint!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnMinus!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelCount!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPlus!     : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnMinus,   callback : this._onTouchedBtnMinus },
            { ui : this._btnPlus,    callback : this._onTouchedBtnPlus },
            { ui : this._labelCount, callback : this._onTouchedLabelCount },
        ]);

        this._btnMinus.setText(`-`);
        this._btnPlus.setText(`+`);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, cfg, count, maxAllowed, canAddMore, hintText, gameConfig } = openData;
        if (cfg != null) {
            const rarity = cfg.getRarity() as RogueLike_Constants.RarityId;
            const color  = RogueLike_Utils.getRarityColor(rarity);
            this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
            this._labelName.setTextColor(color);
            this._labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
            this._labelRarity.setTextColor(color);
            this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
        } else {
            this._labelName.setText(`#${talentId}`);
            this._labelName.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelRarity.setText(`?`);
            this._labelRarity.setTextColor(Graphics_Constants.ColorValue.Red);
            this._labelDesc.setText(``);
        }

        this._labelHint.setText(hintText);
        const maxStackText = (cfg != null) && (cfg.getMaxStackCount() > 0) ? `/${maxAllowed}` : ``;
        this._labelCount.setText(`${count}${maxStackText}`);
        this._labelCount.setTextColor(count > 0 ? Graphics_Constants.ColorValue.Green : Graphics_Constants.ColorValue.Dark);

        const canMinus = count > 0;
        this._btnMinus.setIsVisible(true);
        this._btnMinus.setAlpha(canMinus ? 1 : 0.4);
        this._btnPlus.setIsVisible(true);
        this._btnPlus.setAlpha(canAddMore ? 1 : 0.4);
    }

    private _onTouchedBtnMinus(): void {
        const openData = this.getOpenData();
        if ((openData == null) || (openData.count <= 0)) {
            return;
        }
        openData.panel.setTalentCountForSelectedPlayer(openData.talentId, openData.count - 1);
    }

    private _onTouchedBtnPlus(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        openData.panel.setTalentCountForSelectedPlayer(openData.talentId, openData.count + 1);
    }

    private _onTouchedLabelCount(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        openData.panel.openInputCountForSelectedPlayer(openData.talentId, openData.count, openData.maxAllowed);
    }
}

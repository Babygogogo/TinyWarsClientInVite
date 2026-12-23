import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";

export interface PlayerTalentEntry {
    playerIndex      : number;
    coId             : number;
    ownedTalentArray : readonly OwnedTalentData[];
}

export interface OpenData {
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    ownedTalentArray?   : readonly OwnedTalentData[];
    coId?               : number | null;
    war?                : BaseWar_Model_War.War;
    playerEntries?      : readonly PlayerTalentEntry[];
    initialPlayerIndex? : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!             : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupPlayerSwitch!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupPlayer!            : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelPlayerName!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelPlayer!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _imgCo!                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _btnPreviousPlayer!      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNextPlayer!          : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnToggleOwnedListMode! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnAllTalents!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoOwned!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listOwnedTalent!        : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOwnedTalentRenderer>;
    private readonly _listOwnedTalentBrief!   : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOwnedTalentBriefRenderer>;

    private _isOwnedTalentBriefMode = true;
    private _playerIndex            : number | null = null;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,               callback : this.closePanel },
            { ui : this._btnPreviousPlayer,      callback : this._onTouchedBtnPreviousPlayer },
            { ui : this._btnNextPlayer,          callback : this._onTouchedBtnNextPlayer },
            { ui : this._btnToggleOwnedListMode, callback : this._onTouchedBtnToggleOwnedListMode },
            { ui : this._btnAllTalents,          callback : this._onTouchedBtnAllTalents },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listOwnedTalent.setItemRendererClass(OwnedTalentRenderer);
        this._listOwnedTalentBrief.setItemRendererClass(OwnedTalentBriefRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._isOwnedTalentBriefMode = true;
        this._playerIndex            = this._resolveInitialPlayerIndex(this.getOpenData());
        await this._updateView();
    }

    protected override async _onClosed(): Promise<void> {
        this._playerIndex = null;
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwAllTalentListPanel);
        await Promise.all([
            this._listOwnedTalent.removeAllItems(),
            this._listOwnedTalentBrief.removeAllItems(),
        ]);
        await super._onClosed();
    }

    private _resolveInitialPlayerIndex(openData: OpenData | null | undefined): number | null {
        if (openData == null) {
            return null;
        }
        const entries = openData.playerEntries;
        if ((entries != null) && (entries.length > 0)) {
            const initialPlayerIndex = openData.initialPlayerIndex;
            if ((initialPlayerIndex != null) && (entries.some(v => v.playerIndex === initialPlayerIndex))) {
                return initialPlayerIndex;
            }
            return entries[0].playerIndex;
        }

        const war = openData.war;
        if (war == null) {
            return null;
        }
        const playersCount = war.getPlayersCountUnneutral();
        if (playersCount <= 0) {
            return null;
        }
        const initialPlayerIndex = openData.initialPlayerIndex;
        if ((initialPlayerIndex != null) && (initialPlayerIndex >= 1) && (initialPlayerIndex <= playersCount)) {
            return initialPlayerIndex;
        }
        const playerIndexInTurn = war.getPlayerIndexInTurn();
        if ((playerIndexInTurn >= 1) && (playerIndexInTurn <= playersCount)) {
            return playerIndexInTurn;
        }
        return 1;
    }

    private _onNotifyLanguageChanged(): void {
        void this._updateView();
    }

    private async _onTouchedBtnPreviousPlayer(): Promise<void> {
        const openData    = this.getOpenData();
        const playerIndex = this._playerIndex;
        if ((openData == null) || (playerIndex == null)) {
            return;
        }

        const entries = openData.playerEntries;
        if ((entries != null) && (entries.length > 1)) {
            const currIdx     = entries.findIndex(v => v.playerIndex === playerIndex);
            const nextIdx     = currIdx <= 0 ? entries.length - 1 : currIdx - 1;
            this._playerIndex = entries[nextIdx].playerIndex;
            this._updateGroupPlayerSwitch();
            await this._updateOwnedTalentList();
            return;
        }

        const war = openData.war;
        if (war == null) {
            return;
        }
        const playersCount = war.getPlayersCountUnneutral();
        if (playersCount <= 1) {
            return;
        }

        const newPlayerIndex = playerIndex - 1;
        this._playerIndex    = newPlayerIndex <= 0 ? playersCount : newPlayerIndex;
        this._updateGroupPlayerSwitch();
        await this._updateOwnedTalentList();
    }

    private async _onTouchedBtnNextPlayer(): Promise<void> {
        const openData    = this.getOpenData();
        const playerIndex = this._playerIndex;
        if ((openData == null) || (playerIndex == null)) {
            return;
        }

        const entries = openData.playerEntries;
        if ((entries != null) && (entries.length > 1)) {
            const currIdx     = entries.findIndex(v => v.playerIndex === playerIndex);
            const nextIdx     = currIdx < 0 ? 0 : (currIdx + 1) % entries.length;
            this._playerIndex = entries[nextIdx].playerIndex;
            this._updateGroupPlayerSwitch();
            await this._updateOwnedTalentList();
            return;
        }

        const war = openData.war;
        if (war == null) {
            return;
        }
        const playersCount = war.getPlayersCountUnneutral();
        if (playersCount <= 1) {
            return;
        }

        const newPlayerIndex = playerIndex + 1;
        this._playerIndex    = newPlayerIndex > playersCount ? 1 : newPlayerIndex;
        this._updateGroupPlayerSwitch();
        await this._updateOwnedTalentList();
    }

    private async _onTouchedBtnToggleOwnedListMode(): Promise<void> {
        this._isOwnedTalentBriefMode = !this._isOwnedTalentBriefMode;
        await this._updateOwnedTalentList();
    }

    private _onTouchedBtnAllTalents(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwAllTalentListPanel, {
                gameConfig  : openData.gameConfig,
                initialCoId : this._getCurrentCoId(openData),
            });
        }
    }

    private _getCurrentCoId(openData: OpenData): number | null {
        const playerIndex = this._playerIndex;
        const entries     = openData.playerEntries;
        if ((entries != null) && (playerIndex != null)) {
            const entry = entries.find(v => v.playerIndex === playerIndex);
            if (entry != null) {
                return entry.coId;
            }
        }
        const war = openData.war;
        if ((war != null) && (playerIndex != null)) {
            return war.getPlayer(playerIndex).getCoId();
        }
        return openData.coId ?? null;
    }

    private async _updateView(): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelNoOwned.setLangText(Lang_TextType.TextType.None);
        this._labelPlayerName.setLangText(Lang_TextType.TextType.B0168);
        this._btnAllTalents.setLangText(Lang_TextType.TextType.RlwAllTalents);

        this._updateGroupPlayerSwitch();
        await this._updateOwnedTalentList();
    }

    private _updateGroupPlayerSwitch(): void {
        const openData    = this.getOpenData();
        const playerIndex = this._playerIndex;
        if ((openData == null) || (playerIndex == null)) {
            this._groupPlayerSwitch.setIsVisible(false);
            return;
        }

        const entries = openData.playerEntries;
        if ((entries != null) && (entries.length > 0)) {
            const entry = entries.find(v => v.playerIndex === playerIndex);
            if (entry == null) {
                this._groupPlayerSwitch.setIsVisible(false);
                return;
            }
            this._groupPlayerSwitch.setIsVisible(true);
            this._btnPreviousPlayer.setIsVisible(entries.length > 1);
            this._btnNextPlayer.setIsVisible(entries.length > 1);
            this._labelPlayer.setText(Lang_Utils.getPlayerForceName(playerIndex));
            this._groupPlayer.arrangeItems();
            this._imgCo.loadSource(Helpers_ImageSource.getCoEye(openData.gameConfig, entry.coId, true) ?? ``);
            return;
        }

        const war             = openData.war;
        const canSwitchPlayer = (war != null) && (war.getPlayersCountUnneutral() > 1);
        this._groupPlayerSwitch.setIsVisible(canSwitchPlayer);
        this._btnPreviousPlayer.setIsVisible(canSwitchPlayer);
        this._btnNextPlayer.setIsVisible(canSwitchPlayer);
        if (canSwitchPlayer) {
            this._labelPlayer.setText(Lang_Utils.getPlayerForceName(playerIndex));
            this._groupPlayer.arrangeItems();

            const player = war.getPlayer(playerIndex);
            this._imgCo.loadSource(Helpers_ImageSource.getCoEye(war.getGcData(), player.getCoId(), true) ?? ``);
        }
    }

    private _getCurrentOwnedTalentArray(openData: OpenData): readonly OwnedTalentData[] {
        const playerIndex = this._playerIndex;
        const entries     = openData.playerEntries;
        if ((entries != null) && (playerIndex != null)) {
            return entries.find(v => v.playerIndex === playerIndex)?.ownedTalentArray ?? [];
        }
        const war = openData.war;
        if ((war != null) && (playerIndex != null)) {
            return war.getPlayer(playerIndex).getOwnedTalentArray();
        }
        return openData.ownedTalentArray ?? [];
    }

    private async _updateOwnedTalentList(): Promise<void> {
        const isBrief = this._isOwnedTalentBriefMode;
        this._btnToggleOwnedListMode.setLangText(isBrief ? Lang_TextType.TextType.B1187 : Lang_TextType.TextType.B1186);
        this._listOwnedTalent.setIsVisible(!isBrief);
        this._listOwnedTalentBrief.setIsVisible(isBrief);

        const openData = this.getOpenData();
        if (openData == null) {
            this._labelNoOwned.setIsVisible(true);
            await Promise.all([
                this._listOwnedTalent.removeAllItems(),
                this._listOwnedTalentBrief.removeAllItems(),
            ]);
            return;
        }

        const gameConfig       = openData.gameConfig;
        const ownedTalentArray = this._getCurrentOwnedTalentArray(openData);

        if (isBrief) {
            const briefData: DataForOwnedTalentBriefRenderer[] = [];
            for (const owned of ownedTalentArray) {
                const count = owned.getCount();
                if (count <= 0) {
                    continue;
                }
                const talentId = owned.getTalentId();
                if (gameConfig.getRogueLikeTalentCfg(talentId) != null) {
                    briefData.push({
                        talentId   : talentId,
                        count      : count,
                        gameConfig : gameConfig,
                    });
                }
            }
            this._labelNoOwned.setIsVisible(briefData.length <= 0);
            await Promise.all([
                this._listOwnedTalent.removeAllItems(),
                this._listOwnedTalentBrief.bindData(briefData),
            ]);
        } else {
            const dataArray: DataForOwnedTalentRenderer[] = [];
            for (const owned of ownedTalentArray) {
                const count = owned.getCount();
                if (count <= 0) {
                    continue;
                }
                const talentId = owned.getTalentId();
                if (gameConfig.getRogueLikeTalentCfg(talentId) != null) {
                    dataArray.push({
                        talentId   : talentId,
                        count      : count,
                        gameConfig : gameConfig,
                    });
                }
            }
            this._labelNoOwned.setIsVisible(dataArray.length <= 0);
            await Promise.all([
                this._listOwnedTalentBrief.removeAllItems(),
                this._listOwnedTalent.bindData(dataArray),
            ]);
        }
    }
}

interface DataForOwnedTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    count      : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class OwnedTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForOwnedTalentRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!       : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, count, gameConfig } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
        const maxStackCount = cfg.getMaxStackCount();
        this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
        this._labelName.setTextColor(RogueLike_Utils.getRarityColor(rarity));
        this._labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(count, maxStackCount)}`);
        this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
    }
}

interface DataForOwnedTalentBriefRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    count      : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class OwnedTalentBriefRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForOwnedTalentBriefRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, count, gameConfig } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
        const maxStackCount = cfg.getMaxStackCount();
        this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
        this._labelName.setTextColor(RogueLike_Utils.getRarityColor(rarity));
        this._labelOwnedCount.setText(`x ${RogueLike_Utils.formatTalentCountText(count, maxStackCount)}`);
    }
}

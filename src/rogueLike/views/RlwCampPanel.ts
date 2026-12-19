import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_ImageSource,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    TaskObjectives_Utils,
    Timer_TimerModel,
    Tween_Executor,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Ui_Types_UiVerticalAlign,
    Utils_ServerErrorCode,
    WarRules_Utils_CommonData,
    type GameConfigs_GameConfig,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Interfaces_IUiZoomableMap,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";
import type { RogueLikeTalentCfg } from "../../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";
import type { RlwCampaignInfo } from "../../proto/schema/CommonProto/RogueLike/RlwCampaignInfo.ts";
import type { WarSave } from "../../proto/schema/CommonProto/RogueLike/WarSave.ts";
import type { WorldSave } from "../../proto/schema/CommonProto/RogueLike/WorldSave.ts";
import { SpmWarSaveSlotExtraData } from "../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _btnBack!                  : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupNavigator!           : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelSinglePlayer!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRogueLike!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelCamp!                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnAllTalents!            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelProgress!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupCo!                  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoHead!                : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelCoName!              : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelGold!                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelTotalScore!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupTalent!              : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelOwnedTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnToggleOwnedListMode!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelNoOwned!             : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listOwnedTalent!          : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOwnedTalentRenderer>;
    private readonly _listOwnedTalentBrief!     : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOwnedTalentBriefRenderer>;

    private readonly _groupMain!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelRightTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnToggleRightMode!       : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupShop!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelNoShopItems!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listShopTalent!           : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForShopTalentRenderer>;
    private readonly _listUnitAltTalent!        : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForUnitAltTalentRenderer>;
    private readonly _groupShopActions!         : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnReroll!                : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnToggleUnitAltShop!     : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupNextLevel!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _listStageLevel!           : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForStageLevelRenderer>;
    private readonly _groupLevelDetail!         : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _zoomMap!                  : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap;
    private readonly _labelLevelName!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupDifficultyButtons!   : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnDiff1!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDiff2!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDiff3!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDiff4!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelRuleMetrics!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelLevelIntel!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelForcesTitle!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listForce!                : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForForceRenderer>;

    private readonly _groupBattleActions!       : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnStartLevel!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnLoadWarSave!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRestartLevel!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnAbandonRun!            : Ui_Interfaces_IUiButton.IUiButton;

    private _worldSave              : WorldSave | null = null;
    private _warSave                : WarSave | null = null;
    private _gameConfig             : GameConfigs_GameConfig.GameConfig | null = null;
    private _campaignInfo           : RlwCampaignInfo | null = null;
    private _nextMapRawData         : MapRawData | null = null;
    private _selectedDifficultyId   : RogueLike_Constants.DifficultyId | null = null;
    private _skinIdArray            : number[] = [];
    private _isViewingShop          : boolean | null = null;
    private _isViewingUnitAltShop   = false;
    private _isOwnedTalentBriefMode = false;
    private _candidateLevelIdArray  : number[] = [];
    private _candidateMapRawDataMap = new Map<number, MapRawData | null>();
    private _selectedLevelId        = 0;
    private _loadedStageKey         = ``;
    private _loadedMapLevelKey      = ``;
    private _refreshVersion         = 0;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnBack,                   callback : this._onTouchedBtnBack },
            { ui : this._btnAllTalents,             callback : this._onTouchedBtnAllTalents },
            { ui : this._groupCo,                   callback : this._onTouchedGroupCo },
            { ui : this._btnAbandonRun,             callback : this._onTouchedBtnAbandonRun },
            { ui : this._btnToggleOwnedListMode,    callback : this._onTouchedBtnToggleOwnedListMode },
            { ui : this._btnToggleRightMode,        callback : this._onTouchedBtnToggleRightMode },
            { ui : this._btnReroll,                 callback : this._onTouchedBtnReroll },
            { ui : this._btnToggleUnitAltShop,      callback : this._onTouchedBtnToggleUnitAltShop },
            { ui : this._btnDiff1,                  callback : this._onTouchedBtnDiff1 },
            { ui : this._btnDiff2,                  callback : this._onTouchedBtnDiff2 },
            { ui : this._btnDiff3,                  callback : this._onTouchedBtnDiff3 },
            { ui : this._btnDiff4,                  callback : this._onTouchedBtnDiff4 },
            { ui : this._btnStartLevel,             callback : this._onTouchedBtnStartLevel },
            { ui : this._btnLoadWarSave,            callback : this._onTouchedBtnLoadWarSave },
            { ui : this._btnRestartLevel,           callback : this._onTouchedBtnRestartLevel },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",             callback : this._onNotifyLanguageChanged },
            { type : "MsgRlwStartLevel",            callback : this._onNotifyMsgRlwStartLevel },
            { type : "MsgRlwStartLevelFailed",      callback : this._onNotifyMsgRlwStartLevelFailed },
            { type : "MsgRlwShopBuyTalent",         callback : this._onNotifyWorldSaveUpdated },
            { type : "MsgRlwShopBuyOwnedTalent",    callback : this._onNotifyWorldSaveUpdated },
            { type : "MsgRlwShopBuyUnitAltTalent",  callback : this._onNotifyWorldSaveUpdated },
            { type : "MsgRlwShopSellTalent",        callback : this._onNotifyWorldSaveUpdated },
            { type : "MsgRlwShopReroll",            callback : this._onNotifyWorldSaveUpdated },
            { type : "MsgRlwAbandonRun",            callback : this._onNotifyMsgRlwAbandonRun },
        ]);
        this._enableKeyEscapeToClosePanel(() => {
            if ((GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel) != null)
                || (this._worldSave?.getPhase() === RogueLike_Constants.RunPhase.PostBattleReward)
            ) {
                return;
            }
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            this._onTouchedBtnBack();
        });

        this._listOwnedTalent.setItemRendererClass(OwnedTalentRenderer);
        this._listOwnedTalentBrief.setItemRendererClass(OwnedTalentBriefRenderer);
        this._listShopTalent.setItemRendererClass(ShopTalentRenderer);
        this._listUnitAltTalent.setItemRendererClass(UnitAltTalentRenderer);
        this._listForce.setItemRendererClass(ForceRenderer);
        this._listStageLevel.setItemRendererClass(StageLevelRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._isViewingShop          = null;
        this._isViewingUnitAltShop   = false;
        this._isOwnedTalentBriefMode = false;
        this._candidateLevelIdArray  = [];
        this._candidateMapRawDataMap.clear();
        this._selectedLevelId        = 0;
        this._loadedStageKey         = ``;
        await this._refreshAll(true);
    }

    protected override async _onClosed(): Promise<void> {
        ++this._refreshVersion;
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwAllTalentListPanel);
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel);
        this._zoomMap.clearMap();
        this._loadedMapLevelKey = ``;
        this._loadedStageKey    = ``;
        this._selectedLevelId   = 0;
        this._candidateLevelIdArray = [];
        this._candidateMapRawDataMap.clear();
        await Promise.all([
            this._listOwnedTalent.removeAllItems(),
            this._listOwnedTalentBrief.removeAllItems(),
            this._listShopTalent.removeAllItems(),
            this._listUnitAltTalent.removeAllItems(),
            this._listForce.removeAllItems(),
            this._listStageLevel.removeAllItems(),
        ]);
        await super._onClosed();
    }

    public async selectStageLevel(levelId: number): Promise<void> {
        const worldSave  = this._worldSave;
        const gameConfig = this._gameConfig;
        if ((worldSave == null) ||
            (gameConfig == null) ||
            (levelId === this._selectedLevelId) ||
            (!this._candidateLevelIdArray.includes(levelId))
        ) {
            return;
        }

        this._selectedLevelId = levelId;
        if (!this._candidateMapRawDataMap.has(levelId)) {
            const rlwCampaignId = worldSave.getRlwCampaignId();
            const mapRawData    = levelId > 0 ? await RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId) : null;
            if ((this._worldSave !== worldSave) || (!this._getIsOpened())) {
                return;
            }
            this._candidateMapRawDataMap.set(levelId, mapRawData ?? null);
        }
        this._nextMapRawData = this._candidateMapRawDataMap.get(levelId) ?? null;

        this._selectedDifficultyId = RogueLike_Utils.resolveSelectedDifficultyId({
            availableDifficultyIdArray : RogueLike_Utils.getAvailableDifficultyIdArray(this._nextMapRawData),
            preferredDifficultyId      : levelId === worldSave.getCurrentLevelId() ? worldSave.getCurrentDifficultyId() : null,
            fallbackDifficultyId       : this._selectedDifficultyId,
        });

        const playersCount = this._nextMapRawData?.getPlayersCountUnneutral() ?? 0;
        if (playersCount > 0) {
            const preferred = levelId === worldSave.getCurrentLevelId() ? worldSave.getActiveUnitAndTileSkinIdArray() : [];
            this._skinIdArray = RogueLike_Utils.createDefaultSkinIdArray(
                playersCount,
                preferred.length === playersCount ? preferred : this._skinIdArray,
            );
        } else {
            this._skinIdArray = [];
        }

        await this._updateNextLevelArea(worldSave, gameConfig);
    }

    public tickForceSkinId(playerIndex: number): void {
        this._skinIdArray = RogueLike_Utils.tickDistinctSkinId(this._skinIdArray, playerIndex);
        this._updateForceList();
    }

    public openForceTalentsPanel(initialPlayerIndex: number): void {
        const mapRawData = this._nextMapRawData;
        const gameConfig = this._gameConfig;
        const worldSave  = this._worldSave;
        if ((mapRawData == null) || (gameConfig == null) || (worldSave == null)) {
            return;
        }

        const diffRule = mapRawData.getRogueLikeMapData()?.getDifficultyRuleArray()
            .find(v => v.getDifficultyId() === this._selectedDifficultyId);
        const templateWarRule = mapRawData.getTemplateWarRuleArray()
            .find(v => v.getRuleId() === diffRule?.getTemplateWarRuleId());
        const commonData = templateWarRule?.getWarRuleCommonData();
        if (commonData == null) {
            return;
        }

        const playersCount  = mapRawData.getPlayersCountUnneutral();
        const playerEntries = [];
        for (let playerIndex = 1; playerIndex <= playersCount; ++playerIndex) {
            const playerRule = WarRules_Utils_CommonData.getPlayerRule(commonData, playerIndex);
            const aiCoId     = playerRule.getRlwAiCoId();
            const isHuman    = aiCoId == null;
            const talents    = isHuman
                ? worldSave.getOwnedTalentArray().filter(v => (v.getCount() > 0) && (gameConfig.getRogueLikeTalentCfg(v.getTalentId()) != null))
                : RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(diffRule, playerIndex, gameConfig);
            playerEntries.push({
                playerIndex      : playerIndex,
                coId             : isHuman ? worldSave.getCoId() : aiCoId,
                ownedTalentArray : talents,
            });
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel, {
            gameConfig         : gameConfig,
            playerEntries      : playerEntries,
            initialPlayerIndex : initialPlayerIndex,
        });
    }

    private _onTouchedBtnBack(): void {
        Helpers_GameFlow.gotoRlwCampaignListPanel();
    }

    private _onTouchedBtnAllTalents(): void {
        const gameConfig = this._gameConfig;
        if (gameConfig != null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwAllTalentListPanel, {
                gameConfig  : gameConfig,
                initialCoId : this._worldSave?.getCoId() ?? null,
            });
        }
    }

    private _onTouchedGroupCo(): void {
        const gameConfig = this._gameConfig;
        const coId       = this._worldSave?.getCoId();
        if ((gameConfig != null) && (coId != null)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, { gameConfig : gameConfig, coId : coId });
        }
    }

    private _onTouchedBtnAbandonRun(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwAbandonRun),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1031),
            callback   : () => RogueLike_Mains_Gateway.reqRlwAbandonRun(),
        });
    }

    private async _onTouchedBtnToggleOwnedListMode(): Promise<void> {
        this._isOwnedTalentBriefMode = !this._isOwnedTalentBriefMode;
        await this._updateOwnedTalentArea();
    }

    private _onTouchedBtnToggleRightMode(): void {
        this._isViewingShop = !this._isViewingShop;
        if (this._isViewingShop) {
            this._isViewingUnitAltShop = false;
        }
        this._updateRightArea();
    }

    private _onTouchedBtnReroll(): void {
        RogueLike_Mains_Gateway.reqRlwShopReroll();
    }

    private _onTouchedBtnToggleUnitAltShop(): void {
        this._isViewingUnitAltShop = !this._isViewingUnitAltShop;
        void this._updateRightArea();
    }

    private _onTouchedBtnDiff1(): void {
        this._selectDifficulty(RogueLike_Constants.DifficultyId.Easy);
    }

    private _onTouchedBtnDiff2(): void {
        this._selectDifficulty(RogueLike_Constants.DifficultyId.Normal);
    }

    private _onTouchedBtnDiff3(): void {
        this._selectDifficulty(RogueLike_Constants.DifficultyId.Hard);
    }

    private _onTouchedBtnDiff4(): void {
        this._selectDifficulty(RogueLike_Constants.DifficultyId.Nightmare);
    }

    private _selectDifficulty(difficultyId: RogueLike_Constants.DifficultyId): void {
        if (!RogueLike_Utils.getAvailableDifficultyIdArray(this._nextMapRawData).includes(difficultyId)) {
            return;
        }
        this._selectedDifficultyId = difficultyId;
        this._updateNextLevelInfo();
        this._updateForceList();
    }

    private _onTouchedBtnStartLevel(): void {
        const worldSave = this._worldSave;
        if (worldSave == null) {
            return;
        }

        const targetLevelId = this._selectedLevelId > 0 ? this._selectedLevelId : worldSave.getCurrentLevelId();
        if (this._checkWillClearWarSave(worldSave) && (targetLevelId !== worldSave.getCurrentLevelId())) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwStartLevel),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.RlwConfirmSwitchBranch),
                callback   : () => this._doStartLevel(targetLevelId),
            });
            return;
        }

        this._doStartLevel(targetLevelId);
    }

    private _doStartLevel(targetLevelId: number): void {
        const worldSave = this._worldSave;
        if (worldSave == null) {
            return;
        }
        if (this._nextMapRawData == null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1037),
            });
            return;
        }

        const difficultyId = RogueLike_Utils.resolveSelectedDifficultyId({
            availableDifficultyIdArray : RogueLike_Utils.getAvailableDifficultyIdArray(this._nextMapRawData),
            preferredDifficultyId      : this._selectedDifficultyId,
        });
        if (difficultyId == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const playersCount = this._nextMapRawData.getPlayersCountUnneutral();
        this._skinIdArray  = RogueLike_Utils.createDefaultSkinIdArray(playersCount, this._skinIdArray);
        RogueLike_Mains_Gateway.reqRlwStartLevel({
            levelId                : targetLevelId > 0 ? targetLevelId : undefined,
            difficultyId           : difficultyId,
            unitAndTileSkinIdArray : this._skinIdArray,
            slotExtraData          : new SpmWarSaveSlotExtraData(),
        });
    }

    private _onTouchedBtnLoadWarSave(): void {
        const worldSave = this._worldSave;
        const warSave   = this._warSave;
        if (!RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, warSave) || (warSave == null)) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        Helpers_GameFlow.gotoSinglePlayerWar({
            slotIndex     : null,
            warData       : RogueLike_Mains_Provider.decodeWarSaveData(warSave),
            slotExtraData : warSave.getExtraData() ?? null,
        });
    }

    private _onTouchedBtnRestartLevel(): void {
        const targetLevelId = this._selectedLevelId > 0
            ? this._selectedLevelId
            : (this._worldSave?.getCurrentLevelId() ?? 0);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwRestartLevel),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1040),
            callback   : () => this._doStartLevel(targetLevelId),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._renderAll();
    }

    private _onNotifyMsgRlwStartLevel(data: Notifications_Mapping.Mapping["MsgRlwStartLevel"]): void {
        const msg     = data?.msg;
        const warData = msg?.getWarData();
        if (warData == null) {
            return;
        }
        Helpers_GameFlow.gotoSinglePlayerWar({
            slotIndex     : null,
            warData       : warData,
            slotExtraData : msg?.getWarSave()?.getExtraData() ?? null,
        });
    }

    private _onNotifyMsgRlwStartLevelFailed(data: Notifications_Mapping.Mapping["MsgRlwStartLevelFailed"]): void {
        const errorCode = (data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
        if ((errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0040) ||
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0051)
        ) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1037),
                callback   : () => {
                    void this._refreshAll(true);
                },
            });
        }
    }

    private async _onNotifyWorldSaveUpdated(): Promise<void> {
        await this._refreshAll(false);
    }

    private _onNotifyMsgRlwAbandonRun(): void {
        Helpers_GameFlow.gotoRlwCampaignListPanel();
    }

    private async _refreshAll(forceSaveRequest: boolean): Promise<void> {
        const refreshVersion = ++this._refreshVersion;
        const userSave  = await RogueLike_Mains_Provider.getUserSave(forceSaveRequest);
        if ((this._refreshVersion !== refreshVersion) || (!this._getIsOpened())) {
            return;
        }
        const worldSave = userSave?.worldSave ?? null;
        const warSave   = userSave?.warSave ?? null;

        if (worldSave == null) {
            Helpers_GameFlow.gotoRlwCampaignListPanel();
            return;
        }
        if (worldSave.getPhase() === RogueLike_Constants.RunPhase.Completed) {
            RogueLike_Mains_Provider.openRlwFlowForWorldSave(worldSave);
            return;
        }

        const rlwCampaignId = worldSave.getRlwCampaignId();
        const configVersion = worldSave.getConfigVersion();
        const [gameConfig, campaignInfo] = await Promise.all([
            configVersion
                ? GameConfigs_Provider.getGameConfig(configVersion).catch(() => GameConfigs_Provider.getLatestGameConfig())
                : GameConfigs_Provider.getLatestGameConfig(),
            RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId),
        ]);
        if ((this._refreshVersion !== refreshVersion) || (!this._getIsOpened())) {
            return;
        }

        const currentStageIndex     = RogueLike_Utils.resolveCurrentStageIndex(campaignInfo, worldSave);
        const candidateLevelIdArray = RogueLike_Utils.getCandidateLevelIdArrayForCurrentStage(campaignInfo, worldSave);
        const stageKey              = `${rlwCampaignId}_${currentStageIndex}`;
        const worldLevelId          = worldSave.getCurrentLevelId();
        const selectedLevelId       = ((this._loadedStageKey === stageKey) && candidateLevelIdArray.includes(this._selectedLevelId))
            ? this._selectedLevelId
            : (candidateLevelIdArray.includes(worldLevelId)
                ? worldLevelId
                : (candidateLevelIdArray[0] ?? worldLevelId));

        const idsToFetch = candidateLevelIdArray.length > 0
            ? candidateLevelIdArray
            : (worldLevelId > 0 ? [worldLevelId] : []);
        const mapEntries = await Promise.all(idsToFetch.map(async levelId => [
            levelId,
            (await (levelId > 0 ? RogueLike_Mains_Provider.getLevelMapRawData(rlwCampaignId, levelId) : Promise.resolve(null))) ?? null,
        ] as const));
        if ((this._refreshVersion !== refreshVersion) || (!this._getIsOpened())) {
            return;
        }

        this._worldSave      = worldSave;
        this._warSave        = warSave;
        this._gameConfig     = gameConfig;
        this._campaignInfo   = campaignInfo ?? null;
        this._loadedStageKey = stageKey;
        this._candidateLevelIdArray = candidateLevelIdArray;
        this._candidateMapRawDataMap.clear();
        for (const [id, data] of mapEntries) {
            this._candidateMapRawDataMap.set(id, data);
        }
        this._selectedLevelId = selectedLevelId;
        this._nextMapRawData  = this._candidateMapRawDataMap.get(selectedLevelId) ?? null;

        this._selectedDifficultyId = RogueLike_Utils.resolveSelectedDifficultyId({
            availableDifficultyIdArray : RogueLike_Utils.getAvailableDifficultyIdArray(this._nextMapRawData),
            preferredDifficultyId      : selectedLevelId === worldLevelId ? worldSave.getCurrentDifficultyId() : null,
            fallbackDifficultyId       : this._selectedDifficultyId,
        });

        const playersCount = this._nextMapRawData?.getPlayersCountUnneutral() ?? 0;
        if (playersCount > 0) {
            const preferred = selectedLevelId === worldLevelId ? worldSave.getActiveUnitAndTileSkinIdArray() : [];
            this._skinIdArray = RogueLike_Utils.createDefaultSkinIdArray(
                playersCount,
                preferred.length === playersCount ? preferred : this._skinIdArray,
            );
        } else {
            this._skinIdArray = [];
        }

        if (!this._checkHasShop(worldSave)) {
            this._isViewingShop = false;
        } else if (this._isViewingShop == null) {
            const isBeforeFirstClear = worldSave.getLastClearedDifficultyId() <= 0;
            const hasInitialGold     = (this._campaignInfo?.getRlwCampaignCfg?.()?.getInitialGold() ?? 0) > 0;
            this._isViewingShop = (worldSave.getPhase() === RogueLike_Constants.RunPhase.LevelReady)
                && (worldSave.getShopTalentItemArray().length > 0)
                && ((!isBeforeFirstClear) || hasInitialGold || (worldSave.getGold() > 0));
        }

        await this._renderAll();
        if ((this._refreshVersion !== refreshVersion) || (!this._getIsOpened())) {
            return;
        }

        const cachedWorldSave = RogueLike_Mains_Provider.getCachedWorldSave();
        if (cachedWorldSave?.getPendingLevelClear() != null) {
            if (GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel) == null) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel, void 0);
            }
        } else if (cachedWorldSave?.getPhase() === RogueLike_Constants.RunPhase.PostBattleReward) {
            if (GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel) == null) {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel, void 0);
            }
        }
    }

    private _checkCanUseShop(worldSave: WorldSave): boolean {
        return (worldSave.getPendingLevelClear() == null)
            && ((worldSave.getPhase() === RogueLike_Constants.RunPhase.LevelReady)
                || (worldSave.getPhase() === RogueLike_Constants.RunPhase.InWar));
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    private _checkHasShop(_worldSave: WorldSave): boolean {
        return true;
    }

    private _checkWillClearWarSave(worldSave: WorldSave): boolean {
        return (worldSave.getPhase() === RogueLike_Constants.RunPhase.InWar)
            && RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, this._warSave);
    }

    private async _renderAll(): Promise<void> {
        const worldSave  = this._worldSave;
        const gameConfig = this._gameConfig;
        if ((worldSave == null) || (gameConfig == null)) {
            return;
        }

        this._btnBack.setLangText(Lang_TextType.TextType.B0146);
        this._btnAllTalents.setLangText(Lang_TextType.TextType.RlwAllTalents);
        this._labelSinglePlayer.setLangText(Lang_TextType.TextType.B0138);
        this._labelRogueLike.setLangText(Lang_TextType.TextType.RogueLike);
        this._labelCamp.setLangText(Lang_TextType.TextType.RlwCamp);
        this._groupNavigator.arrangeItems();

        this._btnAbandonRun.setLangText(Lang_TextType.TextType.RlwAbandonRun);
        this._labelOwnedTitle.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._labelNoOwned.setLangText(Lang_TextType.TextType.None);
        this._labelNoShopItems.setLangText(Lang_TextType.TextType.None);
        this._labelForcesTitle.setLangText(Lang_TextType.TextType.RlwForceColors);
        this._btnStartLevel.setLangText(Lang_TextType.TextType.RlwStartLevel);
        this._btnLoadWarSave.setLangText(Lang_TextType.TextType.RlwLoadWarSave);
        this._btnRestartLevel.setLangText(Lang_TextType.TextType.RlwRestartLevel);

        this._btnDiff1.setLangText(Lang_TextType.TextType.RlwDifficultyEasy);
        this._btnDiff2.setLangText(Lang_TextType.TextType.RlwDifficultyNormal);
        this._btnDiff3.setLangText(Lang_TextType.TextType.RlwDifficultyHard);
        this._btnDiff4.setLangText(Lang_TextType.TextType.RlwDifficultyNightmare);

        // Top Bar
        const campaignName = Lang_Utils.getLanguageText({ textArray : this._campaignInfo?.getNameArray() })
            ?? `#${worldSave.getRlwCampaignId()}`;
        const { currentStageOrder, totalStages } = RogueLike_Utils.getStageProgress(this._campaignInfo, worldSave);

        this._labelProgress.setText(`${campaignName} (${currentStageOrder} / ${totalStages})`);

        const coId   = worldSave.getCoId();
        const coName = gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`;
        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);
        this._labelCoName.setText(coName);
        this._labelGold.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwGold)}: ${worldSave.getGold()}`);
        this._labelTotalScore.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1114)}: ${worldSave.getTotalScore()}`);

        // Owned Talents
        await this._updateOwnedTalentArea();

        await this._updateRightArea();
    }

    private async _updateOwnedTalentArea(): Promise<void> {
        const worldSave  = this._worldSave;
        const gameConfig = this._gameConfig;
        if ((worldSave == null) || (gameConfig == null)) {
            return;
        }

        const isBrief = this._isOwnedTalentBriefMode;
        this._btnToggleOwnedListMode.setLangText(isBrief ? Lang_TextType.TextType.B1187 : Lang_TextType.TextType.B1186);
        this._listOwnedTalent.setIsVisible(!isBrief);
        this._listOwnedTalentBrief.setIsVisible(isBrief);

        const ownedArray = worldSave.getOwnedTalentArray();
        if (isBrief) {
            const briefData: DataForOwnedTalentBriefRenderer[] = [];
            for (const owned of ownedArray) {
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
            const canUseShop       = this._checkCanUseShop(worldSave);
            const willClearWarSave = this._checkWillClearWarSave(worldSave);
            const coId             = worldSave.getCoId();
            const ownedData: DataForOwnedTalentRenderer[] = [];
            for (const owned of ownedArray) {
                const count = owned.getCount();
                if (count <= 0) {
                    continue;
                }
                const talentId = owned.getTalentId();
                if (gameConfig.getRogueLikeTalentCfg(talentId) != null) {
                    ownedData.push({
                        talentId             : talentId,
                        count                : count,
                        ownedArray           : ownedArray,
                        gameConfig           : gameConfig,
                        gold                 : worldSave.getGold(),
                        canUseShop           : canUseShop,
                        willClearWarSave     : willClearWarSave,
                        coId                 : coId,
                        lockedCoEnergyTypeId : worldSave.getLockedCoEnergyTypeId(),
                    });
                }
            }
            this._labelNoOwned.setIsVisible(ownedData.length <= 0);
            await Promise.all([
                this._listOwnedTalentBrief.removeAllItems(),
                this._listOwnedTalent.bindData(ownedData),
            ]);
        }
    }

    private async _updateRightArea(): Promise<void> {
        const worldSave  = this._worldSave;
        const gameConfig = this._gameConfig;
        if ((worldSave == null) || (gameConfig == null)) {
            return;
        }

        const hasShop = this._checkHasShop(worldSave);
        this._btnToggleRightMode.setIsVisible(hasShop);

        const showShop = hasShop && !!this._isViewingShop;
        this._groupShop.setIsVisible(showShop);
        this._groupNextLevel.setIsVisible(!showShop);

        if (showShop) {
            this._labelRightTitle.setLangText(this._isViewingUnitAltShop
                ? Lang_TextType.TextType.RlwUnitAltShop
                : Lang_TextType.TextType.RlwTalentShop);
            this._btnToggleRightMode.setLangText(Lang_TextType.TextType.RlwLevel);
            await this._updateShopArea(worldSave, gameConfig);
        } else {
            this._labelRightTitle.setLangText(Lang_TextType.TextType.RlwLevel);
            this._btnToggleRightMode.setLangText(Lang_TextType.TextType.RlwTalentShop);
            await this._updateNextLevelArea(worldSave, gameConfig);
        }
    }

    private async _updateShopArea(worldSave: WorldSave, gameConfig: GameConfigs_GameConfig.GameConfig): Promise<void> {
        const canUseShop         = this._checkCanUseShop(worldSave);
        const hasShop            = this._checkHasShop(worldSave);
        const willClearWarSave   = this._checkWillClearWarSave(worldSave);
        const ownedArray         = worldSave.getOwnedTalentArray();
        const ownedCountMap      = new Map<number, number>();
        const ownedMutexToTalent = new Map<number, Set<number>>();
        for (const owned of ownedArray) {
            const count = owned.getCount();
            if (count <= 0) {
                continue;
            }
            const talentId = owned.getTalentId();
            const cfg      = gameConfig.getRogueLikeTalentCfg(talentId);
            if (cfg != null) {
                ownedCountMap.set(talentId, (ownedCountMap.get(talentId) ?? 0) + count);
                const mutexGroupId = cfg.getMutexGroupId();
                if (mutexGroupId !== 0) {
                    let set = ownedMutexToTalent.get(mutexGroupId);
                    if (set == null) {
                        set = new Set<number>();
                        ownedMutexToTalent.set(mutexGroupId, set);
                    }
                    set.add(talentId);
                }
            }
        }

        const checkHasMutexConflict = (cfg: RogueLikeTalentCfg): boolean => {
            const mutexGroupId = cfg.getMutexGroupId();
            const blockingSet  = mutexGroupId !== 0 ? ownedMutexToTalent.get(mutexGroupId) : null;
            return (blockingSet != null) && ([...blockingSet].some(id => id !== cfg.getTalentId()));
        };

        const isUnitAlt = this._isViewingUnitAltShop;
        this._listShopTalent.setIsVisible(!isUnitAlt);
        this._listUnitAltTalent.setIsVisible(isUnitAlt);

        const groupActions = this._groupShopActions;
        groupActions.removeAllItems(false);

        if (isUnitAlt) {
            const unitAltCfgs = RogueLike_Utils.getShopUnitAltTalentCfgArray(
                gameConfig,
                worldSave.getCoId(),
                worldSave.getLockedCoEnergyTypeId(),
            );
            const unitAltData: DataForUnitAltTalentRenderer[] = unitAltCfgs.map(cfg => {
                const talentId = cfg.getTalentId();
                return {
                    talentId         : talentId,
                    gold             : worldSave.getGold(),
                    canUseShop       : canUseShop,
                    willClearWarSave : willClearWarSave,
                    ownedCount       : ownedCountMap.get(talentId) ?? 0,
                    ownedArray       : ownedArray,
                    hasMutexConflict : checkHasMutexConflict(cfg),
                    gameConfig       : gameConfig,
                };
            });
            this._labelNoShopItems.setIsVisible(unitAltData.length <= 0);
            await Promise.all([
                this._listShopTalent.removeAllItems(),
                this._listUnitAltTalent.bindData(unitAltData),
            ]);

            this._btnReroll.setIsVisible(false);
            this._btnToggleUnitAltShop.setLangText(Lang_TextType.TextType.RlwTalentShop);
            groupActions.addItem(this._btnToggleUnitAltShop, false);
            groupActions.arrangeItems();
        } else {
            const items = worldSave.getShopTalentItemArray();
            const shopData: DataForShopTalentRenderer[] = [];
            for (let slotIndex = 0; slotIndex < items.length; ++slotIndex) {
                const item     = items[slotIndex];
                const talentId = item.getTalentId();
                const cfg      = gameConfig.getRogueLikeTalentCfg(talentId);
                if (cfg == null) {
                    continue;
                }
                shopData.push({
                    slotIndex        : slotIndex,
                    talentId         : talentId,
                    isSold           : item.getIsSold(),
                    gold             : worldSave.getGold(),
                    canUseShop       : canUseShop,
                    willClearWarSave : willClearWarSave,
                    ownedCount       : ownedCountMap.get(talentId) ?? 0,
                    ownedArray       : ownedArray,
                    hasMutexConflict : checkHasMutexConflict(cfg),
                    gameConfig       : gameConfig,
                });
            }
            this._labelNoShopItems.setIsVisible(shopData.length <= 0);
            await Promise.all([
                this._listUnitAltTalent.removeAllItems(),
                this._listShopTalent.bindData(shopData),
            ]);

            const rerollPrice = RogueLike_Utils.calculateShopRerollPrice(gameConfig.getRogueLikeGlobalCfg(), worldSave.getShopRerollCount());
            this._btnReroll.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwReroll)} (${rerollPrice})`);
            const canReroll = canUseShop && hasShop && (worldSave.getGold() >= rerollPrice);
            this._btnReroll.setIsTouchEnabled(canReroll);
            this._btnReroll.setAlpha(canReroll ? 1 : 0.5);
            this._btnReroll.setIsVisible(true);

            this._btnToggleUnitAltShop.setLangText(Lang_TextType.TextType.RlwUnitAltShop);
            groupActions.addItem(this._btnReroll, false);
            groupActions.addItem(this._btnToggleUnitAltShop, false);
            groupActions.arrangeItems();
        }
    }

    private async _updateNextLevelArea(worldSave: WorldSave, gameConfig: GameConfigs_GameConfig.GameConfig): Promise<void> {
        const hasAnyValidWarSave = (worldSave.getPhase() === RogueLike_Constants.RunPhase.InWar)
            && RogueLike_Mains_Provider.checkHasValidWarSave(worldSave, this._warSave);
        const levelId            = this._selectedLevelId > 0 ? this._selectedLevelId : worldSave.getCurrentLevelId();
        const hasMultiBranch     = this._candidateLevelIdArray.length >= 2;
        this._listStageLevel?.setIsVisible?.(hasMultiBranch);
        const detailSizer = this._groupLevelDetail?.checkAndInitSizerInfo?.();
        if (detailSizer != null) {
            const topOffset = hasMultiBranch ? 32 : 0;
            detailSizer.addSizerOptions({
                height        : { percentage : 100, extension : -(topOffset + 40) },
                verticalAlign : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Top, offset : topOffset },
            });
        }

        if (hasMultiBranch) {
            const stageDataArray: DataForStageLevelRenderer[] = this._candidateLevelIdArray.map(candidateId => {
                const candidateMap = this._candidateMapRawDataMap.get(candidateId);
                const candidateName = Lang_Utils.getLanguageText({ textArray : candidateMap?.getMapNameArray() }) ?? `#${candidateId}`;
                return {
                    levelId          : candidateId,
                    levelName        : candidateName,
                    isSelected       : candidateId === levelId,
                    hasActiveWarSave : hasAnyValidWarSave && (candidateId === worldSave.getCurrentLevelId()),
                    panel            : this,
                };
            });
            await this._listStageLevel?.bindData?.(stageDataArray);
        } else {
            await this._listStageLevel?.removeAllItems?.();
        }

        const mapRawData      = this._nextMapRawData;
        const enabledIds      = this._campaignInfo?.getEnabledLevelIdArray() ?? [];
        const isLevelEnabled  = enabledIds.includes(levelId);
        const mapRevision     = mapRawData?.getRogueLikeMapData()?.getRevision();
        const isRevisionMatch = (worldSave.getPhase() !== RogueLike_Constants.RunPhase.InWar)
            || (levelId !== worldSave.getCurrentLevelId())
            || ((mapRevision != null) && (mapRevision === worldSave.getCurrentLevelRevision()));
        const levelKey        = `${worldSave.getRlwCampaignId()}_${levelId}_${mapRevision ?? -1}`;

        if ((mapRawData == null) || (!isLevelEnabled)) {
            this._zoomMap.clearMap();
            this._loadedMapLevelKey = ``;
            this._labelLevelName.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1542)}: (${Lang_Utils.getText(Lang_TextType.TextType.A1037)})`);
            this._groupDifficultyButtons.removeAllItems(false);
            this._btnDiff1.setIsVisible(false);
            this._btnDiff2.setIsVisible(false);
            this._btnDiff3.setIsVisible(false);
            this._btnDiff4.setIsVisible(false);
            this._labelRuleMetrics.setText(``);
            this._labelLevelIntel.setText(``);
            await this._listForce.removeAllItems();
        } else {
            if (this._loadedMapLevelKey !== levelKey) {
                this._loadedMapLevelKey = levelKey;
                this._zoomMap.showMapByMapData({
                    mapRawData        : mapRawData,
                    gameConfig        : gameConfig,
                    overridingPlayers : null,
                });
            }
            const levelName = Lang_Utils.getLanguageText({ textArray : mapRawData.getMapNameArray() }) ?? `#${levelId}`;
            this._labelLevelName.setText(isRevisionMatch
                ? `${Lang_Utils.getText(Lang_TextType.TextType.B1542)}: ${levelName}`
                : `${Lang_Utils.getText(Lang_TextType.TextType.B1542)}: ${levelName} (${Lang_Utils.getText(Lang_TextType.TextType.A1036)})`);
            this._updateNextLevelInfo();
            await this._updateForceList();
        }

        const hasValidWarSave = hasAnyValidWarSave
            && (levelId === worldSave.getCurrentLevelId())
            && isLevelEnabled
            && isRevisionMatch;

        {
            const group = this._groupBattleActions;
            group.removeAllItems(false);

            if (!hasValidWarSave) {
                group.addItem(this._btnStartLevel, false);
            } else {
                group.addItem(this._btnLoadWarSave, false);
                group.addItem(this._btnRestartLevel, false);
            }
            group.addItem(this._btnAbandonRun, false);

            group.arrangeItems();
        }
    }

    private _updateNextLevelInfo(): void {
        const mapRawData       = this._nextMapRawData;
        const gameConfig       = this._gameConfig;
        const availableDiffIds = RogueLike_Utils.getAvailableDifficultyIdArray(mapRawData);
        const availableDiffSet = new Set(availableDiffIds);
        if ((this._selectedDifficultyId == null) || (!availableDiffSet.has(this._selectedDifficultyId))) {
            this._selectedDifficultyId = RogueLike_Utils.resolveSelectedDifficultyId({
                availableDifficultyIdArray : availableDiffIds,
                preferredDifficultyId      : this._worldSave?.getCurrentDifficultyId(),
            });
        }

        const diffButtons: [RogueLike_Constants.DifficultyId, Ui_Interfaces_IUiButton.IUiButton][] = [
            [RogueLike_Constants.DifficultyId.Easy,      this._btnDiff1],
            [RogueLike_Constants.DifficultyId.Normal,    this._btnDiff2],
            [RogueLike_Constants.DifficultyId.Hard,      this._btnDiff3],
            [RogueLike_Constants.DifficultyId.Nightmare, this._btnDiff4],
        ];
        this._groupDifficultyButtons.removeAllItems(false);
        for (const [diffId, btn] of diffButtons) {
            const isAvailable = availableDiffSet.has(diffId);
            btn.setIsVisible(isAvailable);
            if (isAvailable) {
                const isSelected = diffId === this._selectedDifficultyId;
                btn.setTextColor(isSelected ? 0xFFD54F : 0xFFFFFF);
                btn.setAlpha(isSelected ? 1 : 0.72);
                this._groupDifficultyButtons.addItem(btn, false);
            }
        }
        this._groupDifficultyButtons.arrangeItems();

        if ((mapRawData == null) || (gameConfig == null)) {
            this._labelRuleMetrics.setText(``);
            this._labelLevelIntel.setText(``);
            return;
        }

        const diffRule = mapRawData.getRogueLikeMapData()?.getDifficultyRuleArray()
            .find(v => v.getDifficultyId() === this._selectedDifficultyId);
        if (diffRule == null) {
            this._labelRuleMetrics.setText(Lang_Utils.getText(Lang_TextType.TextType.None));
            this._labelLevelIntel.setText(``);
            return;
        }

        this._labelRuleMetrics.setText([
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwStandardTurns)}: ${diffRule.getStandardTurns()} | ${Lang_Utils.getText(Lang_TextType.TextType.RlwStandardOps)}: ${diffRule.getStandardOperationsCount()}`,
            `${Lang_Utils.getText(Lang_TextType.TextType.RlwScoreMultiplierPct)}: ${diffRule.getScoreMultiplierPct()}% | ${Lang_Utils.getText(Lang_TextType.TextType.RlwGuaranteedScore)}: ${diffRule.getGuaranteedScore()}`,
        ].join(`\n`));

        const templateWarRule = mapRawData.getTemplateWarRuleArray()
            .find(v => v.getRuleId() === diffRule.getTemplateWarRuleId());
        const commonData      = templateWarRule?.getWarRuleCommonData();
        const hasFog          = !!commonData?.getHasFogByDefault();
        const weatherType     = commonData?.getDefaultWeatherType() ?? gameConfig.getDefaultWeatherType();
        const weatherName     = Lang_Utils.getWeatherName(weatherType, gameConfig) ?? Lang_Constants.UndefinedError;
        const trimmedTasks    = templateWarRule != null
            ? TaskObjectives_Utils.trimAndClone(mapRawData.getTaskObjectiveFullData(), templateWarRule.getTaskObjectiveIdArray())
            : null;
        const objectives      = trimmedTasks?.getTaskObjectiveArray() ?? [];
        const objText         = objectives.length > 0
            ? objectives.map(v => Lang_Utils.getLanguageText({ textArray : v.getDesc() }) ?? ``).filter(Boolean).join(`; `)
            : Lang_Utils.getText(Lang_TextType.TextType.None);

        this._labelLevelIntel.setText([
            `${Lang_Utils.getText(Lang_TextType.TextType.Weather)}: ${weatherName} | ${Lang_Utils.getText(Lang_TextType.TextType.B0020)}: ${Lang_Utils.getTextForYesOrNo(hasFog)}`,
            `${Lang_Utils.getText(Lang_TextType.TextType.B1214)}: ${objText}`,
        ].join(`\n`));
    }

    private async _updateForceList(): Promise<void> {
        const mapRawData = this._nextMapRawData;
        const gameConfig = this._gameConfig;
        const worldSave  = this._worldSave;
        if ((mapRawData == null) || (gameConfig == null) || (worldSave == null)) {
            await this._listForce.removeAllItems();
            return;
        }

        const diffRule = mapRawData.getRogueLikeMapData()?.getDifficultyRuleArray()
            .find(v => v.getDifficultyId() === this._selectedDifficultyId);
        const templateWarRule = mapRawData.getTemplateWarRuleArray()
            .find(v => v.getRuleId() === diffRule?.getTemplateWarRuleId());
        const commonData = templateWarRule?.getWarRuleCommonData();
        if (commonData == null) {
            await this._listForce.removeAllItems();
            return;
        }

        const playersCount = mapRawData.getPlayersCountUnneutral();
        this._skinIdArray  = RogueLike_Utils.createDefaultSkinIdArray(playersCount, this._skinIdArray);

        const dataArray: DataForForceRenderer[] = [];
        for (let playerIndex = 1; playerIndex <= playersCount; ++playerIndex) {
            const playerRule = WarRules_Utils_CommonData.getPlayerRule(commonData, playerIndex);
            const aiCoId     = playerRule.getRlwAiCoId();
            const isHuman    = aiCoId == null;
            const talents    = isHuman
                ? worldSave.getOwnedTalentArray().filter(v => (v.getCount() > 0) && (gameConfig.getRogueLikeTalentCfg(v.getTalentId()) != null))
                : RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(diffRule, playerIndex, gameConfig);
            dataArray.push({
                playerIndex : playerIndex,
                teamIndex   : playerRule.getTeamIndex(),
                isHuman     : isHuman,
                coId        : isHuman ? worldSave.getCoId() : aiCoId,
                skinId      : this._skinIdArray[playerIndex - 1],
                talentCount : RogueLike_Utils.getTotalOwnedTalentCount(talents),
                gameConfig  : gameConfig,
                panel       : this,
            });
        }
        await this._listForce.bindData(dataArray);
    }

    protected override async _showOpenAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._btnBack,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupNavigator,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._btnAllTalents,
            beginProps : { customAlpha : 0, customY : -20 },
            endProps   : { customAlpha : 1, customY : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupTalent,
            beginProps : { customAlpha : 0, customX : -20 },
            endProps   : { customAlpha : 1, customX : 20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupMain,
            beginProps : { customAlpha : 0 },
            endProps   : { customAlpha : 1 },
        });
        await Timer_TimerModel.wait();
    }
    protected override async _showCloseAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this._btnBack,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupNavigator,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._btnAllTalents,
            beginProps : { customAlpha : 1, customY : 20 },
            endProps   : { customAlpha : 0, customY : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupTalent,
            beginProps : { customAlpha : 1, customX : 20 },
            endProps   : { customAlpha : 0, customX : -20 },
        });
        Tween_Executor.Executor.reset({
            obj        : this._groupMain,
            beginProps : { customAlpha : 1 },
            endProps   : { customAlpha : 0 },
        });
        await Timer_TimerModel.wait();
    }
}

interface DataForOwnedTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId             : number;
    count                : number;
    ownedArray           : readonly OwnedTalentData[];
    gameConfig           : GameConfigs_GameConfig.GameConfig;
    gold                 : number;
    canUseShop           : boolean;
    willClearWarSave     : boolean;
    coId                 : number;
    lockedCoEnergyTypeId : number;
}
class OwnedTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForOwnedTalentRenderer> {
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnBuyAgain!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSell!         : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnBuyAgain, callback : this._onTouchedBtnBuyAgain },
            { ui : this._btnSell,     callback : this._onTouchedBtnSell },
        ]);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, count, gameConfig, gold, canUseShop, coId, lockedCoEnergyTypeId } = openData;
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

        const buyAgainPrice   = RogueLike_Utils.calculateTalentBuyOwnedPrice(cfg, count);
        const canShowBuyAgain = canUseShop
            && cfg.getIsEnabled()
            && (buyAgainPrice != null)
            && RogueLike_Utils.checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, lockedCoEnergyTypeId)
            && ((maxStackCount <= 0) || (count < maxStackCount));

        this._btnBuyAgain.setIsVisible(canShowBuyAgain);
        if (canShowBuyAgain && (buyAgainPrice != null)) {
            this._btnBuyAgain.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwBuyAgain)} (${buyAgainPrice})`);
            const canAfford = gold >= buyAgainPrice;
            this._btnBuyAgain.setIsTouchEnabled(canAfford);
            this._btnBuyAgain.setAlpha(canAfford ? 1 : 0.5);
        }

        this._btnSell.setIsVisible(canUseShop);
        if (canUseShop) {
            this._btnSell.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwSell)} (+${cfg.getSellPrice()})`);
        }
    }

    private _onTouchedBtnBuyAgain(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const talentId = openData.talentId;
        const cfg      = openData.gameConfig.getRogueLikeTalentCfg(talentId);
        if ((cfg == null) || (RogueLike_Utils.calculateTalentBuyOwnedPrice(cfg, openData.count) == null)) {
            return;
        }
        if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimit(openData.gameConfig, openData.ownedArray, cfg)) {
            FloatText.showLang(Lang_TextType.TextType.RlwExceedAdditionalCoSkillLimit);
            return;
        }
        if (openData.willClearWarSave) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwBuyAgain),
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1042),
                callback   : () => RogueLike_Mains_Gateway.reqRlwShopBuyOwnedTalent(talentId),
            });
        } else {
            RogueLike_Mains_Gateway.reqRlwShopBuyOwnedTalent(talentId);
        }
    }

    private _onTouchedBtnSell(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const cfg = openData.gameConfig.getRogueLikeTalentCfg(openData.talentId);
        if (cfg == null) {
            return;
        }
        const baseText = `${RogueLike_Utils.getTalentName(openData.gameConfig, cfg)} (+${cfg.getSellPrice()} ${Lang_Utils.getText(Lang_TextType.TextType.RlwGold)})`;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwSell),
            getContent : () => openData.willClearWarSave
                ? `${baseText}\n${Lang_Utils.getText(Lang_TextType.TextType.A1042)}`
                : baseText,
            callback : () => RogueLike_Mains_Gateway.reqRlwShopSellTalent(openData.talentId),
        });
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

interface DataForShopCardRendererBase extends Ui_Types_UiListItemData.UiListItemData {
    talentId         : number;
    gold             : number;
    canUseShop       : boolean;
    willClearWarSave : boolean;
    ownedCount       : number;
    ownedArray       : readonly OwnedTalentData[];
    hasMutexConflict : boolean;
    gameConfig       : GameConfigs_GameConfig.GameConfig;
}
function renderShopTalentCard({
    openData,
    isSold,
    labelRarity,
    labelName,
    labelOwnedCount,
    labelDesc,
    btnBuy,
}: {
    openData        : DataForShopCardRendererBase;
    isSold          : boolean;
    labelRarity     : Ui_Interfaces_IUiLabel.IUiLabel;
    labelName       : Ui_Interfaces_IUiLabel.IUiLabel;
    labelOwnedCount : Ui_Interfaces_IUiLabel.IUiLabel;
    labelDesc       : Ui_Interfaces_IUiLabel.IUiLabel;
    btnBuy          : Ui_Interfaces_IUiButton.IUiButton;
}): void {
    const { talentId, gold, canUseShop, ownedCount, hasMutexConflict, gameConfig } = openData;
    const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
    if (cfg == null) {
        return;
    }

    const rarity        = cfg.getRarity() as RogueLike_Constants.RarityId;
    const rarityColor   = RogueLike_Utils.getRarityColor(rarity);
    const maxStackCount = cfg.getMaxStackCount();
    labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
    labelRarity.setTextColor(rarityColor);
    labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
    labelName.setTextColor(rarityColor);
    labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));

    if (ownedCount > 0) {
        labelOwnedCount.setIsVisible(true);
        labelOwnedCount.setText(RogueLike_Utils.formatOwnedTalentCountText(ownedCount, maxStackCount));
    } else {
        labelOwnedCount.setIsVisible(false);
    }

    const payPrice = RogueLike_Utils.calculateTalentBuyPrice(cfg, ownedCount);
    if (isSold) {
        btnBuy.setText(`--`);
        btnBuy.setIsTouchEnabled(false);
        btnBuy.setAlpha(0.4);
    } else {
        btnBuy.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwBuy)} (${payPrice})`);
        const isAtMaxStack = (maxStackCount > 0) && (ownedCount >= maxStackCount);
        const canPurchase  = canUseShop && (!hasMutexConflict) && (!isAtMaxStack) && (gold >= payPrice);
        btnBuy.setIsTouchEnabled(canPurchase);
        btnBuy.setAlpha(canPurchase ? 1 : 0.5);
    }
}
function confirmAndBuyShopTalent(openData: DataForShopCardRendererBase, onConfirmBuy: () => void): void {
    const cfg = openData.gameConfig.getRogueLikeTalentCfg(openData.talentId);
    if (cfg == null) {
        return;
    }
    if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimit(openData.gameConfig, openData.ownedArray, cfg)) {
        FloatText.showLang(Lang_TextType.TextType.RlwExceedAdditionalCoSkillLimit);
        return;
    }
    if (openData.willClearWarSave) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwBuy),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1042),
            callback   : onConfirmBuy,
        });
    } else {
        onConfirmBuy();
    }
}

interface DataForShopTalentRenderer extends DataForShopCardRendererBase {
    slotIndex : number;
    isSold    : boolean;
}
class ShopTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForShopTalentRenderer> {
    private readonly _labelRarity!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelName!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnBuy!           : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnBuy, callback : this._onTouchedBtnBuy },
        ]);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        renderShopTalentCard({
            openData        : openData,
            isSold          : openData.isSold,
            labelRarity     : this._labelRarity,
            labelName       : this._labelName,
            labelOwnedCount : this._labelOwnedCount,
            labelDesc       : this._labelDesc,
            btnBuy          : this._btnBuy,
        });
    }

    private _onTouchedBtnBuy(): void {
        const openData = this.getOpenData();
        if ((openData == null) || openData.isSold) {
            return;
        }
        confirmAndBuyShopTalent(openData, () => RogueLike_Mains_Gateway.reqRlwShopBuyTalent(openData.slotIndex));
    }
}

type DataForUnitAltTalentRenderer = DataForShopCardRendererBase;
class UnitAltTalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForUnitAltTalentRenderer> {
    private readonly _labelRarity!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelName!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!        : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnBuy!           : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnBuy, callback : this._onTouchedBtnBuy },
        ]);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        renderShopTalentCard({
            openData        : openData,
            isSold          : false,
            labelRarity     : this._labelRarity,
            labelName       : this._labelName,
            labelOwnedCount : this._labelOwnedCount,
            labelDesc       : this._labelDesc,
            btnBuy          : this._btnBuy,
        });
    }

    private _onTouchedBtnBuy(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        confirmAndBuyShopTalent(openData, () => RogueLike_Mains_Gateway.reqRlwShopBuyUnitAltTalent(openData.talentId));
    }
}

interface DataForForceRenderer extends Ui_Types_UiListItemData.UiListItemData {
    playerIndex : number;
    teamIndex   : number;
    isHuman     : boolean;
    coId        : number;
    skinId      : number;
    talentCount : number;
    gameConfig  : GameConfigs_GameConfig.GameConfig;
    panel       : Panel;
}
class ForceRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForForceRenderer> {
    private readonly _groupForceCo!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgSkin!          : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _imgCoHead!        : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelPlayerType!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelPlayerInfo!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelCoName!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnTalents!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangeSkinId!  : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._groupForceCo,    callback : this._onTouchedGroupForceCo },
            { ui : this._btnTalents,      callback : this._onTouchedBtnTalents },
            { ui : this._btnChangeSkinId, callback : this._onTouchedBtnChangeSkinId },
        ]);
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { playerIndex, teamIndex, isHuman, coId, skinId, talentCount, gameConfig } = openData;
        this._imgSkin.loadSource(Helpers_ImageSource.getCoHeadFrame(skinId));
        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);
        this._labelPlayerType.setLangText(isHuman ? Lang_TextType.TextType.B0031 : Lang_TextType.TextType.B0607);
        this._labelPlayerInfo.setText(`${Lang_Utils.getPlayerForceName(playerIndex)} | ${Lang_Utils.getPlayerTeamName(teamIndex) ?? ``}`);
        this._labelCoName.setText(gameConfig.getCoBasicCfg(coId)?.getName() ?? `CO#${coId}`);
        this._btnTalents.setIsVisible(talentCount > 0);
        if (talentCount > 0) {
            this._btnTalents.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwTalent)} (${talentCount})`);
        }
        this._btnChangeSkinId.setLangText(Lang_TextType.TextType.B0609);
    }

    private _onTouchedGroupForceCo(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, {
            gameConfig : openData.gameConfig,
            coId       : openData.coId,
        });
    }

    private _onTouchedBtnTalents(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            openData.panel.openForceTalentsPanel(openData.playerIndex);
        }
    }

    private _onTouchedBtnChangeSkinId(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            openData.panel.tickForceSkinId(openData.playerIndex);
        }
    }
}

interface DataForStageLevelRenderer extends Ui_Types_UiListItemData.UiListItemData {
    levelId          : number;
    levelName        : string;
    isSelected       : boolean;
    hasActiveWarSave : boolean;
    panel            : Panel;
}
class StageLevelRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForStageLevelRenderer> {
    private readonly _imgBg!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelName! : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._applySettingsForWholeTouch();
    }

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const prefix = openData.hasActiveWarSave ? `▶ ` : ``;
        this._labelName.setText(`${prefix}${openData.levelName}`);
        this._labelName.setTextColor(openData.isSelected ? 0xFFD54F : 0xFFFFFF);
        this._imgBg.setAlpha(openData.isSelected ? 0.55 : 0.25);
        this.setAlpha(openData.isSelected ? 1 : 0.72);
    }

    public override onItemTapEvent(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            void openData.panel.selectStageLevel(openData.levelId);
        }
    }
}

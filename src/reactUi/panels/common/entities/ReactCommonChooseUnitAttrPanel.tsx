import { useEffect, useState, type ReactNode } from "react";
import { Sliders } from "lucide-react";
import {
    FloatText,
    ForceSkins_Utils,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Collection,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Units_Constants,
    Units_Utils_Common,
    Units_Utils_Serialization,
    type BaseWar_Model_War,
    type Common_View_CommonChooseUnitAttrPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { SerialUnit } from "../../../../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";
import { WeightedGridIndex } from "../../../../proto/schema/CommonProto/Structure/WeightedGridIndex.ts";
import { UnitSprite } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

let _persistedUnitData: SerialUnit | undefined;

function getErrorTipsForAddUnit({ unitData, war }: {
    unitData : SerialUnit;
    war      : BaseWar_Model_War.War;
}): string | null {
    const gameConfig = war.getGcData();
    const unitCfg    = gameConfig.getUnitTemplateCfg(unitData.getUnitType());
    if (unitCfg == null) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.B0525));
    }
    if (unitData.getGridIndex() != null) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.B0531));
    }
    const playerIndex = unitData.getPlayerIndex();
    if (playerIndex > war.getPlayersCountUnneutral() || playerIndex < Players_Constants.PlayerIndex.First) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.PlayerIndex));
    }
    if (!Units_Utils_Common.checkIsValidActionStateId(unitData.getActionState())) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.ActionState));
    }
    const currentFuel = unitData.getCurrentFuel();
    if (currentFuel < 0 || currentFuel > unitCfg.getMaxFuel()) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.Fuel));
    }
    const currentHp = unitData.getCurrentHp();
    if (currentHp < 0 || currentHp > unitCfg.getMaxHp()) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.Hp));
    }
    const currentBuildMaterial = unitData.getCurrentBuildMaterial();
    if (currentBuildMaterial < 0 || currentBuildMaterial > (unitCfg.getMaxBuildMaterial() ?? 0)) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial));
    }
    const currentProduceMaterial = unitData.getCurrentProduceMaterial();
    if (currentProduceMaterial < 0 || currentProduceMaterial > (unitCfg.getMaxProduceMaterial() ?? 0)) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial));
    }
    const currentPromotion = unitData.getCurrentPromotion();
    if (currentPromotion < 0 || currentPromotion > gameConfig.getUnitMaxPromotion()) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.Promotion));
    }
    const flareCurrentAmmo = unitData.getFlareCurrentAmmo();
    if (flareCurrentAmmo < 0 || flareCurrentAmmo > (unitCfg.getFlareMaxAmmo() ?? 0)) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo));
    }
    const primaryCurrentAmmo = unitData.getPrimaryWeaponCurrentAmmo();
    if (primaryCurrentAmmo < 0 || primaryCurrentAmmo > (unitCfg.getPrimaryWeaponMaxAmmo() ?? 0)) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo));
    }
    if (unitData.getLoaderUnitId() != null) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.B0528));
    }
    if (unitData.getIsDiving() && unitCfg.getDiveCfg() == null) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0064, Lang_Utils.getText(Lang_TextType.TextType.B0371));
    }
    if (!Units_Utils_Common.checkIsValidEncodedTagId(unitData.getGroupedTagId())) {
        return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.Tags));
    }
    return null;
}

export function ReactCommonChooseUnitAttrPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseUnitAttrPanel.OpenData>;
    openData : Common_View_CommonChooseUnitAttrPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [, setRev] = useState(0);
    const bump = (): void => setRev(v => v + 1);

    useEffect(() => {
        if (!openData) {
            return;
        }
        const war      = openData.war;
        const unitData = _persistedUnitData ??= Units_Utils_Serialization.createDefault({
            unitTypeId  : Units_Constants.UnitTypeId.First,
            playerIndex : Players_Constants.PlayerIndex.First,
            unitId      : -1,
            gridIndex   : { x : 0, y : 0 },
            gcData      : war.getGcData(),
        });
        unitData.setGridIndex(null);
        unitData.setPlayerIndex(Math.max(Players_Constants.PlayerIndex.First, war.getPlayerIndexInTurn()));
        bump();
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

    if (!openData || !_persistedUnitData) {
        return null;
    }

    const war         = openData.war;
    const gameConfig  = war.getGcData();
    const unitData    = _persistedUnitData;
    const unitType    = unitData.getUnitType();
    const unitCfg     = gameConfig.getUnitTemplateCfg(unitType);
    const playerIndex = unitData.getPlayerIndex();
    const errorTips   = getErrorTipsForAddUnit({ unitData : unitData, war : war });

    const renderField = (label: string, value: string, onClick: () => void): ReactNode => (
        <button
            type="button"
            onClick={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                onClick();
            }}
            className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
            style={{ background : "var(--tw-metallic-border)" }}
        >
            <div
                className="tw-chamfer-control-inner flex items-center justify-between gap-2 px-3 py-2"
                style={{ backgroundColor : "var(--tw-bg-elevated)" }}
            >
                <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                    {label}
                </span>
                <span className="truncate font-mono text-xs font-bold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                    {value}
                </span>
            </div>
        </button>
    );

    const tagIds       = Units_Utils_Common.getTagIdList(unitData.getGroupedTagId(), true);
    const destination  = unitData.getAiWeightedDestination();
    const destGrid     = destination?.getGridIndex();
    const actionState  = unitData.getActionState();
    const maxAmmo      = unitCfg?.getPrimaryWeaponMaxAmmo();
    const maxFlare     = unitCfg?.getFlareMaxAmmo();
    const maxBuild     = unitCfg?.getMaxBuildMaterial();
    const maxProduce   = unitCfg?.getMaxProduceMaterial();

    return (
        <TwModalFrame
            isOpen={true}
            title={openData.getTitleText()}
            icon={<Sliders className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-3xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton
                        variant="primary"
                        onClick={() => {
                            if (errorTips) {
                                FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                                return;
                            }
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                            openData.callback(unitData);
                            GamePanels_Manager.closePanel(config);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <div className="space-y-3">
                {/* Preview & Unit Type Header */}
                <div className="tw-elevated-surface flex flex-wrap items-center justify-between gap-3 p-3.5">
                    <div className="flex items-center gap-3">
                        <UnitSprite
                            unitTypeId={unitType}
                            skinId={ForceSkins_Utils.getFinalSkinId(war, playerIndex)}
                            playerIndex={playerIndex}
                            size={40}
                        />
                        <div>
                            <div className="text-sm font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                {Lang_Utils.getUnitName(unitType, gameConfig) ?? Lang_Constants.UndefinedError}
                            </div>
                            <div className="font-mono text-xs" style={{ color : "var(--tw-text-muted)" }}>
                                P{playerIndex} · #{unitType}
                            </div>
                        </div>
                    </div>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseUnitAndPlayerIndexPanel, {
                                gameConfig       : gameConfig,
                                currentUnitType  : unitData.getUnitType(),
                                unitTypeArray    : gameConfig.getAllUnitTypeArray(),
                                currentSkinId    : unitData.getPlayerIndex(),
                                playerIndexArray : Helpers_Collection.createRange(Players_Constants.PlayerIndex.First, war.getPlayersCountUnneutral() + 1, 1),
                                finalSkinIdArray : ForceSkins_Utils.getFinalSkinIdArray(war, false),
                                callback         : (nextType, nextPlayerIdx) => {
                                    unitData.setPlayerIndex(nextPlayerIdx);
                                    if (unitData.getUnitType() !== nextType) {
                                        unitData.setUnitType(nextType);
                                        Units_Utils_Serialization.fillNonTrivialDefaultValues(unitData, gameConfig);
                                    }
                                    bump();
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0525)}
                    </TwButton>
                </div>

                {/* Live Validation Banner */}
                <div
                    className="tw-elevated-surface px-3 py-2 text-xs font-semibold"
                    style={{ color : errorTips ? "var(--tw-danger)" : "var(--tw-success)" }}
                >
                    {errorTips || Lang_Utils.getText(Lang_TextType.TextType.B0493)}
                </div>

                {/* Attribute Grid */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.Hp),
                        String(unitData.getCurrentHp() ?? unitCfg?.getMaxHp() ?? "--"),
                        () => {
                            const maxHp = unitCfg?.getMaxHp() ?? 100;
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
                                minValue     : 1,
                                maxValue     : maxHp,
                                currentValue : unitData.getCurrentHp(),
                                callback     : value => {
                                    unitData.setCurrentHp(value === maxHp ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.Fuel),
                        String(unitData.getCurrentFuel() ?? unitCfg?.getMaxFuel() ?? "--"),
                        () => {
                            const maxFuel = unitCfg?.getMaxFuel() ?? 99;
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Fuel),
                                minValue     : 0,
                                maxValue     : maxFuel,
                                currentValue : unitData.getCurrentFuel(),
                                callback     : value => {
                                    unitData.setCurrentFuel(value === maxFuel ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.Promotion),
                        String(unitData.getCurrentPromotion() || 0),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.Promotion),
                                minValue     : 0,
                                maxValue     : gameConfig.getUnitMaxPromotion(),
                                currentValue : unitData.getCurrentPromotion() || 0,
                                callback     : value => {
                                    unitData.setCurrentPromotion(value === 0 ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.ActionState),
                        Lang_Utils.getUnitActionStateText(actionState ?? Units_Constants.ActionStateId.Idle) ?? Lang_Constants.UndefinedError,
                        () => {
                            unitData.setActionState(
                                actionState === Units_Constants.ActionStateId.Acted
                                    ? null
                                    : Units_Constants.ActionStateId.Acted,
                            );
                            bump();
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.AiMode),
                        Lang_Utils.getUnitAiModeName(unitData.getAiMode()) ?? Lang_Constants.UndefinedError,
                        () => {
                            const aiMode = unitData.getAiMode();
                            if (aiMode === Units_Constants.AiModeId.NoMove) {
                                unitData.setAiMode(Units_Constants.AiModeId.Normal);
                            } else if (aiMode === Units_Constants.AiModeId.Normal || aiMode == null) {
                                unitData.setAiMode(Units_Constants.AiModeId.WaitUntilCanAttack);
                            } else {
                                unitData.setAiMode(Units_Constants.AiModeId.NoMove);
                            }
                            bump();
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.AiDestination),
                        destination == null ? "--" : `${destGrid?.getX()}, ${destGrid?.getY()} (${destination.getWeight()})`,
                        () => {
                            const mapSize = war.getTileMap().getMapSize();
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1071),
                                minValue     : 0,
                                maxValue     : mapSize.getWidth() - 1,
                                currentValue : destGrid?.getX() ?? 0,
                                callback     : newX => {
                                    if (newX == null) {
                                        unitData.setAiWeightedDestination(null);
                                        bump();
                                        return;
                                    }
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                                        getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1072),
                                        minValue     : 0,
                                        maxValue     : mapSize.getHeight() - 1,
                                        currentValue : destGrid?.getY() ?? 0,
                                        callback     : newY => {
                                            if (newY == null) {
                                                unitData.setAiWeightedDestination(null);
                                                bump();
                                                return;
                                            }
                                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B1094),
                                                currentValue : destination?.getWeight() ?? 0,
                                                minValue     : -99999999,
                                                maxValue     : 99999999,
                                                getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.A0432),
                                                callback     : weight => {
                                                    unitData.setAiWeightedDestination(WeightedGridIndex.fromJson({
                                                        gridIndex : { x : newX, y : newY },
                                                        weight    : weight,
                                                    }));
                                                    bump();
                                                },
                                            });
                                        },
                                    });
                                },
                            });
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.Tags),
                        tagIds.length <= 0 ? "--" : tagIds.join("/"),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseMultiIntegerPanel, {
                                currentIntegerArray   : tagIds,
                                availableIntegerArray : Units_Constants.AllTagIdArray,
                                getTitleText          : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0092, Lang_Utils.getText(Lang_TextType.TextType.Tags)),
                                callbackOnConfirm     : nextTags => {
                                    unitData.setGroupedTagId(Units_Utils_Common.getEncodedTagId(nextTags));
                                    bump();
                                },
                            });
                        },
                    )}
                    {renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.CoOnboard),
                        Lang_Utils.getText(unitData.getIsCoOnboard() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No),
                        () => {
                            unitData.setIsCoOnboard(!unitData.getIsCoOnboard());
                            bump();
                        },
                    )}
                    {unitCfg?.getDiveCfg() != null && renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.B0371),
                        Lang_Utils.getText(unitData.getIsDiving() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No),
                        () => {
                            unitData.setIsDiving(!unitData.getIsDiving());
                            bump();
                        },
                    )}
                    {!!maxAmmo && renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo),
                        String(unitData.getPrimaryWeaponCurrentAmmo() ?? maxAmmo),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo),
                                minValue     : 0,
                                maxValue     : maxAmmo,
                                currentValue : unitData.getPrimaryWeaponCurrentAmmo() ?? maxAmmo,
                                callback     : value => {
                                    unitData.setPrimaryWeaponCurrentAmmo(value === maxAmmo ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {!!maxFlare && renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo),
                        String(unitData.getFlareCurrentAmmo() ?? maxFlare),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo),
                                minValue     : 0,
                                maxValue     : maxFlare,
                                currentValue : unitData.getFlareCurrentAmmo() ?? maxFlare,
                                callback     : value => {
                                    unitData.setFlareCurrentAmmo(value === maxFlare ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {!!maxBuild && renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial),
                        String(unitData.getCurrentBuildMaterial() ?? maxBuild),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial),
                                minValue     : 0,
                                maxValue     : maxBuild,
                                currentValue : unitData.getCurrentBuildMaterial() ?? maxBuild,
                                callback     : value => {
                                    unitData.setCurrentBuildMaterial(value === maxBuild ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                    {!!maxProduce && renderField(
                        Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial),
                        String(unitData.getCurrentProduceMaterial() ?? maxProduce),
                        () => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial),
                                minValue     : 0,
                                maxValue     : maxProduce,
                                currentValue : unitData.getCurrentProduceMaterial() ?? maxProduce,
                                callback     : value => {
                                    unitData.setCurrentProduceMaterial(value === maxProduce ? null : value);
                                    bump();
                                },
                            });
                        },
                    )}
                </div>
            </div>
        </TwModalFrame>
    );
}

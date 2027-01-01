import {
    Helpers_Gzip,
    Lang_TextType,
    Lang_Utils,
    LocalData_DeprecatedStorage,
    LocalData_Storage,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { MapEditorData } from "../../../proto/schema/CommonProto/Map/MapEditorData.ts";

export async function checkHasDeprecatedMapCache(): Promise<boolean> {
    const counts = await Promise.all([
        LocalData_DeprecatedStorage.StoreNormalMapRawData.getAllDataCount(),
        LocalData_DeprecatedStorage.StoreCampaignMapRawData.getAllDataCount(),
        LocalData_DeprecatedStorage.StoreMeFullData.getAllDataCount(),
    ]);
    return Math.max(...counts) > 0;
}

async function _exportCampaignMapCache(): Promise<number[][]> {
    const result: number[][] = [];
    const dict = await LocalData_DeprecatedStorage.StoreCampaignMapRawData.getAllEncodedDataDict();
    for (const [, subDict] of dict) {
        for (const [, encodedData] of subDict) {
            if (encodedData.length > 0) {
                result.push(Array.from(encodedData));
            }
        }
    }
    return result;
}

async function _exportNormalMapCache(): Promise<number[][]> {
    const result: number[][] = [];
    const dict = await LocalData_DeprecatedStorage.StoreNormalMapRawData.getAllEncodedDataDict();
    for (const [, encodedData] of dict) {
        if (encodedData.length > 0) {
            result.push(Array.from(encodedData));
        }
    }
    return result;
}

async function _exportMapEditorCache(): Promise<number[][]> {
    const result: number[][] = [];
    const dict = await LocalData_DeprecatedStorage.StoreMeFullData.getAllEncodedDataDict();
    for (const [, subDict] of dict) {
        for (const [, encodedMapEditorData] of subDict) {
            if (encodedMapEditorData.length > 0) {
                const decoded = MapEditorData.decode(Helpers_Gzip.decompress(encodedMapEditorData));
                const encodedMapRawData = decoded.getEncodedMapRawData();
                if ((encodedMapRawData != null) && (encodedMapRawData.length > 0)) {
                    result.push(Array.from(Helpers_Gzip.compress(encodedMapRawData)));
                }
            }
        }
    }
    return result;
}

export async function exportDeprecatedMapCache(): Promise<void> {
    let hasCache: boolean;
    try {
        hasCache = await checkHasDeprecatedMapCache();
    } catch {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0974),
        });
        return;
    }

    if (!hasCache) {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0976),
        });
        return;
    }

    let resultArray: [number[][], number[][], number[][]];
    try {
        resultArray = await Promise.all([
            _exportCampaignMapCache(),
            _exportNormalMapCache(),
            _exportMapEditorCache(),
        ]);
    } catch {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0974),
        });
        return;
    }

    const [campaignMap, normalMap, mapEditor] = resultArray;
    if ((campaignMap.length + normalMap.length + mapEditor.length) === 0) {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0974),
        });
        return;
    }

    const resultString = JSON.stringify({
        campaignMap: campaignMap,
        normalMap: normalMap,
        mapEditor: mapEditor,
    });

    try {
        window.focus();
        await navigator.clipboard.writeText(resultString);
    } catch {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0973),
        });
        return;
    }

    UiBridges_AppUiBridge.showHelp({
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0975),
    });
    LocalData_Storage.setShowExportMapCachePopup(false);
}

export async function maybePromptExportMapCacheOnLoginOpen(): Promise<void> {
    if (!LocalData_Storage.getShowExportMapCachePopup()) {
        return;
    }

    let hasCache: boolean;
    try {
        hasCache = await checkHasDeprecatedMapCache();
    } catch {
        return;
    }

    if (!hasCache) {
        LocalData_Storage.setShowExportMapCachePopup(false);
        return;
    }

    UiBridges_AppUiBridge.showConfirm({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1470),
        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0971),
        callback: () => {
            void exportDeprecatedMapCache();
        },
        callbackOnCancel: () => {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1470),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0972),
                callback: () => {
                    void exportDeprecatedMapCache();
                },
                callbackOnCancel: () => {
                    LocalData_Storage.setShowExportMapCachePopup(false);
                },
            });
        },
    });
}

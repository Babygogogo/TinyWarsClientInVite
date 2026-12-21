import {
    AuxiliaryTypes_ExternalStore,
    type AppSessions_SceneTypes,
} from "../internal.ts";

export type SceneListener = AuxiliaryTypes_ExternalStore.StoreListener<AppSessions_SceneTypes.AppSceneSnapshot>;

const _INITIAL_SCENE: AppSessions_SceneTypes.AppScene = Object.freeze({ type : "Boot" });

function _createSnapshot(
    scene    : AppSessions_SceneTypes.AppScene,
    revision : number,
): AppSessions_SceneTypes.AppSceneSnapshot {
    return Object.freeze({
        scene    : Object.freeze({ ...scene }),
        revision : revision,
    });
}

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<AppSessions_SceneTypes.AppSceneSnapshot>(
    _createSnapshot(_INITIAL_SCENE, 0),
);

export function getSnapshot(): AppSessions_SceneTypes.AppSceneSnapshot {
    return _store.getSnapshot();
}

export function getCurrentScene(): AppSessions_SceneTypes.AppScene {
    return _store.getSnapshot().scene;
}

export function setScene(scene: AppSessions_SceneTypes.AppScene): AppSessions_SceneTypes.AppSceneSnapshot {
    return _store.update((prev) => _createSnapshot(scene, prev.revision + 1));
}

export function subscribe(listener: SceneListener): () => void {
    return _store.subscribe(listener);
}

export function reset(): void {
    _store.reset(true);
}

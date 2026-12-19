import type { AppSessions_SceneTypes } from "../internal.ts";

export type SceneListener = (snapshot: AppSessions_SceneTypes.AppSceneSnapshot) => void;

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

let _snapshot: AppSessions_SceneTypes.AppSceneSnapshot = _createSnapshot(_INITIAL_SCENE, 0);
const _listeners = new Set<SceneListener>();

export function getSnapshot(): AppSessions_SceneTypes.AppSceneSnapshot {
    return _snapshot;
}

export function getCurrentScene(): AppSessions_SceneTypes.AppScene {
    return _snapshot.scene;
}

export function setScene(scene: AppSessions_SceneTypes.AppScene): AppSessions_SceneTypes.AppSceneSnapshot {
    const nextSnapshot = _createSnapshot(scene, _snapshot.revision + 1);
    _snapshot = nextSnapshot;

    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(nextSnapshot);
        }
    }

    return nextSnapshot;
}

export function subscribe(listener: SceneListener): () => void {
    _listeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _listeners.delete(listener);
    };
}

export function reset(): void {
    _snapshot = _createSnapshot(_INITIAL_SCENE, 0);
    _listeners.clear();
}

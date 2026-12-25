import {
    Networks_Manager,
} from "../internal.ts";

const HEARTBEAT_TIMEOUT_MS = 9_000;

export function init(): void {
    // Heartbeat uses RPC directly; no push listeners required.
}

export async function reqCommonHeartbeat(
    counter: number,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonHeartbeat"]>> {
    return await Networks_Manager.request("MsgCommonHeartbeat", c => {
        c.setCounter(counter);
    }, {
        timeoutMs : HEARTBEAT_TIMEOUT_MS,
    });
}

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadBoardInternalModules, loadInternalModules } from './helpers/load-modules.mjs'
import { collectEventListeners } from './helpers/collect-event-listeners.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createMockWebSocketClass() {
  const instances = []
  class MockWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '')
      this.binaryType = ''
      this.readyState = MockWebSocket.CONNECTING
      this.sent = []
      this.closeCalls = 0
      this.listeners = new Map()
      instances.push(this)
    }
    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type).add(listener)
    }
    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener)
    }
    send(data) {
      this.sent.push(data)
    }
    close() {
      ++this.closeCalls
      this.readyState = MockWebSocket.CLOSED
    }
    emit(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener(event)
      }
    }
  }
  return { MockWebSocket, instances }
}

function toArrayBuffer(bytes, requestId = 0) {
  const frame = new Uint8Array(4 + bytes.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(bytes, 4)
  return frame.buffer
}

test('notification interfaces enforce Mapping keys and bare payload types', () => {
  const filename = path.join(root, 'src', '__dispatch_type_test__.ts')
  const text = `
import {
    Notifications_Dispatcher as dispatcher,
    type Notifications_Types,
    Networks_Manager,
    Networks_MessageCodes,
} from "./internal.ts";
import {
    type Egret_Egret,
    Helpers_PointerInput,
    type Ui_Interfaces_IUiEventAgent,
    Ui_Types_UiInputEventType,
    Ui_Types_UiCommonEventType,
} from "./internalBoard.ts";
import type {
    Ui_Types_UiPointerEventListener,
    Ui_Types_UiInputEventListener,
} from "./internalLegacy.ts";
import type { S } from "./proto/schema/CommonProto/NetMessage/MsgUserLogin/S.ts";
import type { TaskObjectiveFullData } from "./proto/schema/CommonProto/TaskObjectives/TaskObjectiveFullData.ts";
import type { WarEventFullData } from "./proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
declare const response: S;
declare const taskObjectiveFullData: TaskObjectiveFullData;
declare const warEventFullData: WarEventFullData;
dispatcher.dispatch("GameShown");
dispatcher.dispatch("GameShown", undefined);
dispatcher.dispatch("WarCreator_PlayerInfoChanged", { playerIndex: 1 });
dispatcher.dispatch("MouseWheel", { num: 100 });
// @ts-expect-error Mouse-wheel notifications require the wrapped numeric value.
dispatcher.dispatch("MouseWheel", 100);
// @ts-expect-error Mouse-wheel data must contain a numeric num property.
dispatcher.dispatch("MouseWheel", { num: "100" });
dispatcher.dispatch("MeTaskObjectiveFullDataChanged");
dispatcher.dispatch("MeTaskObjectiveFullDataChanged", undefined);
const unsubObjective: () => void = dispatcher.addEventListener("MeTaskObjectiveFullDataChanged", data => {
    const value: undefined = data;
});
unsubObjective();
dispatcher.addEventListener("MeTaskObjectiveFullDataChanged", () => {});
// @ts-expect-error Task objective change notifications do not carry fullData.
dispatcher.dispatch("MeTaskObjectiveFullDataChanged", taskObjectiveFullData);
// @ts-expect-error Task objective change notifications reject wrapped fullData.
dispatcher.dispatch("MeTaskObjectiveFullDataChanged", { fullData: taskObjectiveFullData });
// @ts-expect-error An object containing undefined is still a payload.
dispatcher.dispatch("MeTaskObjectiveFullDataChanged", { fullData: undefined });
dispatcher.dispatch("WarEventFullDataChanged");
dispatcher.dispatch("WarEventFullDataChanged", undefined);
// @ts-expect-error War-event change notifications do not carry fullData.
dispatcher.dispatch("WarEventFullDataChanged", warEventFullData);
// @ts-expect-error War-event change notifications reject wrapped fullData.
dispatcher.dispatch("WarEventFullDataChanged", { fullData: warEventFullData });
dispatcher.addEventListener("WarEventFullDataChanged", data => {
    const value: undefined = data;
});
dispatcher.dispatch("WeSelectEvent", { eventId: 1, needScroll: true });
dispatcher.addEventListener("WeSelectEvent", data => {
    const eventId: number = data.eventId;
    const needScroll: boolean = data.needScroll;
});
// @ts-expect-error WeSelectEvent requires eventId and needScroll.
dispatcher.dispatch("WeSelectEvent");
// @ts-expect-error WeSelectEvent eventId must be a number.
dispatcher.dispatch("WeSelectEvent", { eventId: "1", needScroll: true });
// @ts-expect-error WeSelectEvent needScroll must be a boolean.
dispatcher.dispatch("WeSelectEvent", { eventId: 1, needScroll: "true" });
dispatcher.dispatch("MsgUserLogin", { msg: response });
// @ts-expect-error Numeric values are not Mapping keys.
dispatcher.dispatch(0);
// @ts-expect-error Unknown event keys are rejected.
dispatcher.dispatch("UnknownEvent");
// @ts-expect-error Events with required data cannot omit it.
dispatcher.dispatch("WarCreator_PlayerInfoChanged");
// @ts-expect-error Data must match the selected event.
dispatcher.dispatch("WarCreator_PlayerInfoChanged", { playerIndex: "1" });
// @ts-expect-error Required data cannot be undefined.
dispatcher.dispatch("WarCreator_PlayerInfoChanged", undefined);
// @ts-expect-error Events without data reject payloads.
dispatcher.dispatch("GameShown", { playerIndex: 1 });
// @ts-expect-error Network data must be wrapped.
dispatcher.dispatch("MsgUserLogin", response);
dispatcher.addEventListener("MouseWheel", data => {
    const value: number = data.num;
    // @ts-expect-error Callback data is inferred from the event key.
    const invalid: string = data.num;
});
dispatcher.addEventListener("MouseWheel", (_data, control) => {
    const dispatchControl: Notifications_Types.DispatchControl = control;
    dispatchControl.stopImmediatePropagation();
});
// @ts-expect-error Notification callbacks receive bare payloads, not Egret events.
dispatcher.addEventListener("MouseWheel", (e: Egret_Egret.Event<{ num: number }>) => {});
// @ts-expect-error No-data notification callbacks receive undefined, not Egret events.
dispatcher.addEventListener("GameShown", (e: Egret_Egret.Event<undefined>) => {});
dispatcher.addEventListener("GameShown", data => {
    const value: undefined = data;
});
dispatcher.addEventListener("MsgUserLogin", data => {
    const value: S = data.msg;
});
const playerCallback = (data: { playerIndex: number }) => {};
dispatcher.addEventListener("WarCreator_PlayerInfoChanged", playerCallback);
dispatcher.removeEventListener("WarCreator_PlayerInfoChanged", playerCallback);
// @ts-expect-error Numeric values are not listener keys.
dispatcher.addEventListener(0, () => {});
// @ts-expect-error Unknown listener keys are rejected.
dispatcher.addEventListener("UnknownEvent", () => {});
// @ts-expect-error Callback data cannot widen or override the selected key.
dispatcher.addEventListener("GameShown", playerCallback);
// @ts-expect-error Removal requires the matching key and callback type.
dispatcher.removeEventListener("MouseWheel", playerCallback);
const listeners: Notifications_Types.Listener[] = [
    { type: "MouseWheel", callback: data => { const num: number = data.num; } },
    { type: "MsgUserLogin", callback: data => { const msg: S = data.msg; } },
    { type: "GameShown", callback: data => { const value: undefined = data; } },
    { type: "GameShown", callback: () => {} },
    { type: "MouseRightButtonClicked", callback: (_data, control) => { control.stopImmediatePropagation(); } },
];
const unsubBatch: () => void = dispatcher.addEventListeners(listeners, undefined);
unsubBatch();
dispatcher.removeEventListeners(listeners, undefined);
// @ts-expect-error Batch entries must associate the correct key and callback.
const invalidListener: Notifications_Types.Listener = { type: "MouseWheel", callback: playerCallback };
const typedListener: Notifications_Types.Listener<"MouseWheel"> = {
    type: "MouseWheel", callback: data => { const num: number = data.num; },
};
declare const agent: Ui_Interfaces_IUiEventAgent.IUiEventAgent;
const pointerCallback = (e: Egret_Egret.Event<Helpers_PointerInput.PointerUnifiedEventData>) => {};
agent.addPointerEventListener(Helpers_PointerInput.PointerEventType.Press, e => {
    const event: Egret_Egret.Event<Helpers_PointerInput.PointerUnifiedEventData> = e;
    if (e.data) { const pointerId: number = e.data.pointerId; }
}, undefined);
agent.removePointerEventListener(Helpers_PointerInput.PointerEventType.Press, pointerCallback, undefined);
// @ts-expect-error Pointer listeners require pointer event data.
agent.addPointerEventListener(Helpers_PointerInput.PointerEventType.Press, playerCallback, undefined);
// @ts-expect-error Pointer listener removal requires matching event data.
agent.removePointerEventListener(Helpers_PointerInput.PointerEventType.Press, playerCallback, undefined);
declare const ui: Ui_Types_UiPointerEventListener.UiPointerEventListener["ui"];
const pointerListener: Ui_Types_UiPointerEventListener.UiPointerEventListener = {
    ui, callback: e => {
        const event: Egret_Egret.Event<Helpers_PointerInput.PointerUnifiedEventData> = e;
    },
};
const networkListener: Networks_Manager.MsgListener<"MsgUserLogin"> = {
    msgCode: Networks_MessageCodes.MessageCodes.MsgUserLogin,
    callback: data => { const msg: S = data; },
};
const unsubNet: () => void = Networks_Manager.addPushListeners([networkListener]);
unsubNet();
Networks_Manager.removePushListeners([networkListener]);
// @ts-expect-error Network callbacks receive responses directly, not notification wrappers.
const wrappedNetworkListener: Networks_Manager.MsgListener<"MsgUserLogin"> = { msgCode: Networks_MessageCodes.MessageCodes.MsgUserLogin, callback: (data: { msg: S }) => {} };
// @ts-expect-error Network callbacks receive bare responses, not Egret events.
const egretNetworkListener: Networks_Manager.MsgListener<"MsgUserLogin"> = { msgCode: Networks_MessageCodes.MessageCodes.MsgUserLogin, callback: (e: Egret_Egret.Event<S>) => {} };
// @ts-expect-error Message codes and callbacks must have matching data types.
const invalidNetworkListener: Networks_Manager.MsgListener = { msgCode: Networks_MessageCodes.MessageCodes.MsgUserLogin, callback: pointerCallback };
agent.addInputEventListener(Ui_Types_UiInputEventType.UiInputEventType.KeyDown, e => {
    const event: Egret_Egret.Event<KeyboardEvent> = e;
}, undefined);
agent.addInputEventListener(Ui_Types_UiInputEventType.UiInputEventType.KeyInput, e => {
    const event: Egret_Egret.Event<string> = e;
}, undefined);
agent.addInputEventListener(Ui_Types_UiInputEventType.UiInputEventType.FocusIn, e => {
    const event: Egret_Egret.Event<undefined> = e;
}, undefined);
// @ts-expect-error Input callbacks cannot override the selected event type.
agent.addInputEventListener(Ui_Types_UiInputEventType.UiInputEventType.KeyInput, pointerCallback, undefined);
// @ts-expect-error Input removal must use a matching callback.
agent.removeInputEventListener(Ui_Types_UiInputEventType.UiInputEventType.KeyInput, pointerCallback, undefined);
declare const inputUi: Ui_Types_UiInputEventListener.UiInputEventListener["ui"];
const inputListener: Ui_Types_UiInputEventListener.UiInputEventListener = {
    ui: inputUi,
    eventType: Ui_Types_UiInputEventType.UiInputEventType.KeyInput,
    callback: e => { const event: Egret_Egret.Event<string> = e; },
};
agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.ListItemSelectedByTap, e => {
    const event: Egret_Egret.Event<number> = e;
}, undefined);
agent.onceUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.SkinLoaded, e => {
    const event: Egret_Egret.Event<undefined> = e;
}, undefined);
agent.addAutoEnterFrameListener(e => {
    const event: Egret_Egret.Event<undefined> = e;
}, undefined);
// @ts-expect-error Common event data is determined by the selected key.
agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.SkinLoaded, playerCallback, undefined);
agent.dispatchUiCommonEvent(Ui_Types_UiCommonEventType.UiCommonEventType.SkinLoaded);
agent.dispatchUiCommonEvent(Ui_Types_UiCommonEventType.UiCommonEventType.ListItemSelectedByTap, 1);
// @ts-expect-error List selection requires its index.
agent.dispatchUiCommonEvent(Ui_Types_UiCommonEventType.UiCommonEventType.ListItemSelectedByTap);
// @ts-expect-error Skin-loaded events have no data.
agent.dispatchUiCommonEvent(Ui_Types_UiCommonEventType.UiCommonEventType.SkinLoaded, 1);
`
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  assert.equal(config.error, undefined)
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
  const host = ts.createCompilerHost(parsed.options)
  const getSourceFile = host.getSourceFile.bind(host)
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    path.resolve(file) === filename
      ? ts.createSourceFile(file, text, languageVersion, true)
      : getSourceFile(file, languageVersion, onError, shouldCreateNewSourceFile)
  const program = ts.createProgram([...parsed.fileNames, filename], parsed.options, host)
  const source = program.getSourceFile(filename)
  assert.equal(source?.text, text, 'The virtual type-test source must be compiled')
  const diagnostics = ts.getPreEmitDiagnostics(program)
  assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: file => file,
    getCurrentDirectory: () => root,
    getNewLine: () => '\n',
  }))
  const checker = program.getTypeChecker()
  const typesSource = program.getSourceFiles().find(file => file.fileName.endsWith('/notifications/Types.ts'))
  const dispatchControlDecl = typesSource?.statements.find(
    node => ts.isInterfaceDeclaration(node) && node.name.text === 'DispatchControl',
  )
  assert.ok(dispatchControlDecl, 'DispatchControl interface must exist in src/notifications/Types.ts')
  const dispatchControlType = checker.getTypeAtLocation(dispatchControlDecl)

  for (const implementation of program.getSourceFiles()) {
    if (implementation === source || implementation.isDeclarationFile
        || ['/egret/', '/proto/', '/node_modules/'].some(directory => implementation.fileName.includes(directory))) continue
    function checkEventType(node) {
      if (ts.isTypeReferenceNode(node) && node.typeName.getText() === 'Egret_Egret.Event') {
        assert.equal(node.typeArguments?.length, 1, `Application events must declare their data type: ${implementation.fileName}: ${node.getText()}`)
      }
      if (ts.isCallExpression(node) && node.expression.getText() === 'Notifications_Dispatcher.dispatch') {
        function checkArgument(argument) {
          if (ts.isAsExpression(argument) && ts.isIndexedAccessTypeNode(argument.type)) {
            assert.notEqual(argument.type.objectType.getText(), 'Notifications_Mapping.Mapping',
              `Dispatch data must be checked without a Mapping assertion: ${implementation.fileName}: ${argument.getText()}`)
          }
          ts.forEachChild(argument, checkArgument)
        }
        node.arguments.forEach(checkArgument)
      }
      ts.forEachChild(node, checkEventType)
    }
    checkEventType(implementation)
  }

  const networkListeners = collectEventListeners(program, { kind: 'network' })
  const notificationListeners = collectEventListeners(program, { kind: 'notification' })
  const uiListeners = collectEventListeners(program, { kind: 'other' })
  assert.ok(notificationListeners.size > 0, 'Notification listener declaration coverage must not be empty')
  assert.ok(networkListeners.size > 0, 'Network listener declaration coverage must not be empty')
  assert.ok(uiListeners.size > 0, 'UI and pointer listener declaration coverage must not be empty')

  for (const param of notificationListeners.keys()) {
    assert.equal(networkListeners.has(param), false, `Listener must not overlap notification and network: ${param.getText()}`)
    assert.equal(uiListeners.has(param), false, `Listener must not overlap notification and UI: ${param.getText()}`)
  }
  for (const param of networkListeners.keys()) {
    assert.equal(uiListeners.has(param), false, `Listener must not overlap network and UI: ${param.getText()}`)
  }

  function assertNoPayloadAssertions(parameter, location) {
    const payloadSymbol = checker.getSymbolAtLocation(parameter.name)
    function checkAssertions(node) {
      if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
        let expression = node.expression
        while (ts.isParenthesizedExpression(expression)) expression = expression.expression
        assert.notEqual(
          checker.getSymbolAtLocation(expression),
          payloadSymbol,
          `Event callbacks must use their declared payload type without assertions: ${location}`,
        )
      }
      ts.forEachChild(node, checkAssertions)
    }
    if (parameter.parent.body) checkAssertions(parameter.parent.body)
  }

  function assertBidirectionalMatch(payload, expectedTypes, location) {
    assert.equal(payload.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown), 0, `Listener data must be concrete: ${location}`)
    for (const expected of expectedTypes) {
      assert.ok(expected && checker.isTypeAssignableTo(expected, payload), `Listener must accept its registered data: ${location}`)
    }
    const members = payload.isUnion() ? payload.types : [payload]
    for (const member of members) {
      assert.ok([...expectedTypes].some(expected => checker.isTypeAssignableTo(member, expected)),
        `Listener data must match its registered events: ${location}`)
    }
  }

  // Notification listeners: bare payload matching Notifications_Mapping.Mapping[K], optional 2nd DispatchControl param
  for (const [parameter, expectedTypes] of notificationListeners) {
    const location = `${parameter.getSourceFile().fileName}: ${parameter.getText()}`
    assert.ok(parameter.type, `Notification listener must declare its payload type: ${location}`)
    assert.ok(
      !(ts.isTypeReferenceNode(parameter.type) && parameter.type.typeName.getText() === 'Egret_Egret.Event'),
      `Notification listener must use bare payload instead of Egret_Egret.Event: ${location}`,
    )
    const payload = checker.getTypeFromTypeNode(parameter.type)
    assertBidirectionalMatch(payload, expectedTypes, location)

    const params = parameter.parent.parameters
    assert.ok(params.length <= 2, `Notification listener may accept at most (data, control): ${location}`)
    if (params.length === 2) {
      const controlParam = params[1]
      assert.ok(controlParam.type, `Notification listener control parameter must be typed: ${location}`)
      const controlType = checker.getTypeFromTypeNode(controlParam.type)
      assert.ok(
        checker.isTypeAssignableTo(dispatchControlType, controlType)
          && checker.isTypeAssignableTo(controlType, dispatchControlType),
        `Notification listener 2nd parameter must be Notifications_Types.DispatchControl: ${location}`,
      )
    }
    assertNoPayloadAssertions(parameter, location)
  }

  // Network listeners: bare payload matching Networks_Manager.ResponseMapping["..."]
  for (const [parameter, expectedTypes] of networkListeners) {
    const location = `${parameter.getSourceFile().fileName}: ${parameter.getText()}`
    assert.ok(parameter.type, `Network listener must declare its payload type: ${location}`)
    assert.ok(
      !(ts.isTypeReferenceNode(parameter.type) && parameter.type.typeName.getText() === 'Egret_Egret.Event'),
      `Network listener must use bare payload instead of Egret_Egret.Event: ${location}`,
    )
    assert.ok(
      ts.isIndexedAccessTypeNode(parameter.type)
        && parameter.type.objectType.getText() === 'Networks_Manager.ResponseMapping'
        && ts.isLiteralTypeNode(parameter.type.indexType)
        && ts.isStringLiteral(parameter.type.indexType.literal),
      `Network listeners must declare ResponseMapping["message key"]: ${location}`,
    )
    const payload = checker.getTypeFromTypeNode(parameter.type)
    assertBidirectionalMatch(payload, expectedTypes, location)
    assert.equal(parameter.parent.parameters.length, 1, `Network listener must accept exactly one parameter: ${location}`)
    assertNoPayloadAssertions(parameter, location)
  }

  // UI / pointer / input / ENTER_FRAME listeners remain on Egret_Egret.Event<T>
  for (const [parameter, expectedTypes] of uiListeners) {
    const location = `${parameter.getSourceFile().fileName}: ${parameter.getText()}`
    assert.ok(ts.isTypeReferenceNode(parameter.type) && parameter.type.typeName.getText() === 'Egret_Egret.Event',
      `UI/pointer listener must use an Egret event: ${location}`)
    assert.equal(parameter.type.typeArguments?.length, 1, `Listener must declare its event data type: ${location}`)
    const payload = checker.getTypeFromTypeNode(parameter.type.typeArguments[0])
    assertBidirectionalMatch(payload, expectedTypes, location)
    {
      const eventSymbol = checker.getSymbolAtLocation(parameter.name)
      function checkDataAssertions(node) {
        if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
          let expression = node.expression
          while (ts.isParenthesizedExpression(expression)) expression = expression.expression
          assert.ok(!ts.isPropertyAccessExpression(expression) || expression.name.text !== 'data'
            || checker.getSymbolAtLocation(expression.expression) !== eventSymbol,
          `Event callbacks must use their declared data type without assertions: ${location}`)
        }
        ts.forEachChild(node, checkDataAssertions)
      }
      if (parameter.parent.body) checkDataAssertions(parameter.parent.body)
    }
  }
})

test('notification keys are used directly as event types and preserve bare payloads', async () => {
  const load = await loadBoardInternalModules()
  const internal = await load(path.join(root, 'src', 'internalBoard.ts'))
  assert.equal('Notifications_TypeId' in internal, false)
  assert.equal(existsSync(path.join(root, 'src', 'notifications', 'TypeId.ts')), false)
  assert.equal('Notifications_DataTypes' in internal, false)
  assert.equal(existsSync(path.join(root, 'src', 'notifications', 'DataTypes.ts')), false)
  const dispatcher = internal.Notifications_Dispatcher
  const mappingFile = path.join(root, 'src', 'notifications', 'Mapping.ts')
  const mappingSource = ts.createSourceFile(mappingFile, readFileSync(mappingFile, 'utf8'), ts.ScriptTarget.Latest, true)
  const mapping = mappingSource.statements.find(node => ts.isTypeAliasDeclaration(node) && node.name.text === 'Mapping')
  for (const member of mapping.type.members) {
    const key = member.name.getText(mappingSource)
    const received = []
    const listener = data => received.push(data)
    dispatcher.addEventListener(key, listener)
    try {
      dispatcher.dispatch(key)
      assert.deepEqual(received, [undefined])
    } finally {
      dispatcher.removeEventListener(key, listener)
    }
  }

  const wheelPayloads = [{ num: 100 }, { num: -100 }]
  const wheels = []
  const wheelListener = data => wheels.push(data)
  dispatcher.addEventListener('MouseWheel', wheelListener)
  try {
    wheelPayloads.forEach(payload => dispatcher.dispatch('MouseWheel', payload))
    assert.deepEqual(wheels, wheelPayloads)
    assert.equal(wheels[0], wheelPayloads[0])
    assert.equal(wheels[1], wheelPayloads[1])
  } finally {
    dispatcher.removeEventListener('MouseWheel', wheelListener)
  }

  const payload = { msg: { response: true } }
  const objectiveEvents = []
  const objectiveListener = data => objectiveEvents.push(data)
  dispatcher.addEventListener('MeTaskObjectiveFullDataChanged', objectiveListener)
  try {
    dispatcher.dispatch('MeTaskObjectiveFullDataChanged')
    dispatcher.dispatch('MeTaskObjectiveFullDataChanged', undefined)
    assert.deepEqual(objectiveEvents, [undefined, undefined])
  } finally {
    dispatcher.removeEventListener('MeTaskObjectiveFullDataChanged', objectiveListener)
  }

  const warEventChanges = []
  const warEventListener = data => warEventChanges.push(data)
  dispatcher.addEventListener('WarEventFullDataChanged', warEventListener)
  try {
    dispatcher.dispatch('WarEventFullDataChanged')
    dispatcher.dispatch('WarEventFullDataChanged', undefined)
    assert.deepEqual(warEventChanges, [undefined, undefined])
  } finally {
    dispatcher.removeEventListener('WarEventFullDataChanged', warEventListener)
  }

  const received = []
  const listener = data => received.push(data)
  dispatcher.addEventListeners([{ type: 'MsgUserLogin', callback: listener }], undefined)
  dispatcher.dispatch('MsgUserLogin', payload)
  dispatcher.removeEventListeners([{ type: 'MsgUserLogin', callback: listener }], undefined)
  dispatcher.dispatch('MsgUserLogin', payload)
  assert.equal(received.length, 1)
  assert.equal(received[0], payload)

  const context = { received: [] }
  function playerListener(data) {
    this.received.push(data)
  }
  const playerPayload = { playerIndex: 1 }
  dispatcher.addEventListener('WarCreator_PlayerInfoChanged', playerListener, context)
  dispatcher.addEventListener('WarCreator_PlayerInfoChanged', playerListener, context)
  dispatcher.dispatch('WarCreator_PlayerInfoChanged', playerPayload)
  dispatcher.removeEventListener('WarCreator_PlayerInfoChanged', playerListener, context)
  dispatcher.dispatch('WarCreator_PlayerInfoChanged', playerPayload)
  assert.deepEqual(context.received, [playerPayload])

  const defaultContext = { received: [] }
  const overrideContext = { received: [] }
  const listeners = [
    { type: 'WarCreator_PlayerInfoChanged', callback: playerListener },
    { type: 'WarCreator_PlayerInfoChanged', callback: playerListener, thisObject: overrideContext },
  ]
  dispatcher.addEventListeners(listeners, defaultContext)
  dispatcher.dispatch('WarCreator_PlayerInfoChanged', playerPayload)
  dispatcher.removeEventListeners(listeners, defaultContext)
  dispatcher.dispatch('WarCreator_PlayerInfoChanged', playerPayload)
  assert.deepEqual(defaultContext.received, [playerPayload])
  assert.deepEqual(overrideContext.received, [playerPayload])

  // UI/pointer/input/common listeners remain on Egret_Egret.Event
  const target = new internal.Egret_Egret.DisplayObject()
  const agent = new internal.Ui_Utils_UiEventAgent.UiEventAgent(target)
  const pointerContext = { received: [] }
  function pointerListener(event) {
    this.received.push(event.data)
  }
  const pointerType = internal.Helpers_PointerInput.PointerEventType.Press
  const pointerPayload = {
    pointerId: 1,
    stageX: 10,
    stageY: 20,
    wheelValue: undefined,
    lastHover: undefined,
    currentHover: target,
    lastPress: undefined,
    currentPress: target,
    rawEvent: {},
    dispatcher: target,
  }
  agent.addPointerEventListener(pointerType, pointerListener, pointerContext)
  agent.addPointerEventListener(pointerType, pointerListener, pointerContext)
  target.dispatchEventWith(pointerType, false, pointerPayload)
  agent.removePointerEventListener(pointerType, pointerListener, pointerContext)
  target.dispatchEventWith(pointerType, false, pointerPayload)
  assert.equal(pointerContext.received.length, 1)
  assert.equal(pointerContext.received[0], pointerPayload)

  const previousPoint = { x: 5, y: 10 }
  const cursorContext = {
    _currGlobalTouchPoints: new Map([[pointerPayload.pointerId, previousPoint]]),
    _prevGlobalTouchPoints: new Map([[pointerPayload.pointerId, previousPoint]]),
    _initialGlobalTouchPoint: previousPoint,
    _isTouchMovedOrMultiple: true,
    _touchIdForTouchingCursor: null,
  }
  const fieldDrags = []
  const fieldDragListener = data => fieldDrags.push(data)
  const cursorMove = internal.BaseWar_View_BwCursorView.BwCursorView.prototype._onPointerPressMove
  const moveEvent = new internal.Egret_Egret.Event(
    internal.Helpers_PointerInput.PointerEventType.PressMove, false, false, pointerPayload)
  dispatcher.addEventListener('BwFieldDragged', fieldDragListener)
  try {
    cursorMove.call(cursorContext, moveEvent)
    assert.equal(fieldDrags.length, 1)
    assert.equal(fieldDrags[0].current, cursorContext._currGlobalTouchPoints.get(pointerPayload.pointerId))
    assert.equal(fieldDrags[0].previous, previousPoint)
    cursorContext._prevGlobalTouchPoints.clear()
    assert.throws(() => cursorMove.call(cursorContext, moveEvent))
    assert.equal(fieldDrags.length, 1, 'Missing points must not dispatch invalid field data')
  } finally {
    dispatcher.removeEventListener('BwFieldDragged', fieldDragListener)
  }

  const inputEvents = []
  const inputType = internal.Ui_Types_UiInputEventType.UiInputEventType.KeyInput
  const inputCallback = event => inputEvents.push(event.data)
  agent.addInputEventListener(inputType, inputCallback, undefined)
  target.dispatchEventWith(inputType, false, 'typed text')
  agent.removeInputEventListener(inputType, inputCallback, undefined)
  target.dispatchEventWith(inputType, false, 'ignored')
  assert.deepEqual(inputEvents, ['typed text'])

  const selections = []
  const selectionType = internal.Ui_Types_UiCommonEventType.UiCommonEventType.ListItemSelectedByTap
  agent.onceUiCommonEventListener(selectionType, event => selections.push(event.data), undefined)
  agent.dispatchUiCommonEvent(selectionType, 2)
  agent.dispatchUiCommonEvent(selectionType, 3)
  assert.deepEqual(selections, [2])
})

test('Notifications_Dispatcher unsubscribe functions, priority ordering, stopImmediatePropagation, and snapshot safety', async () => {
  const load = await loadInternalModules()
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

  // 1. addEventListener & addEventListeners return idempotent unsubscribe functions
  {
    const calls = []
    const unsubSingle = dispatcher.addEventListener('MouseWheel', data => calls.push(`single:${data.num}`))
    const unsubBatch = dispatcher.addEventListeners([
      { type: 'MouseWheel', callback: data => calls.push(`batchA:${data.num}`) },
      { type: 'GameShown', callback: () => calls.push('batchB') },
    ])

    dispatcher.dispatch('MouseWheel', { num: 1 })
    dispatcher.dispatch('GameShown')
    assert.deepEqual(calls, ['single:1', 'batchA:1', 'batchB'])

    unsubSingle()
    unsubSingle() // idempotent
    dispatcher.dispatch('MouseWheel', { num: 2 })
    dispatcher.dispatch('GameShown')
    assert.deepEqual(calls, ['single:1', 'batchA:1', 'batchB', 'batchA:2', 'batchB'])

    unsubBatch()
    unsubBatch() // idempotent
    dispatcher.dispatch('MouseWheel', { num: 3 })
    dispatcher.dispatch('GameShown')
    assert.deepEqual(calls, ['single:1', 'batchA:1', 'batchB', 'batchA:2', 'batchB'])
  }

  // 2. Priority ordering (higher first, FIFO on tie) and nested-safe stopImmediatePropagation
  {
    const order = []
    const unsubs = [
      dispatcher.addEventListener('MouseWheel', () => order.push('p0-first'), undefined, 0),
      dispatcher.addEventListener('MouseWheel', () => order.push('p10-first'), undefined, 10),
      dispatcher.addEventListener('MouseWheel', () => order.push('p0-second'), undefined, 0),
      dispatcher.addEventListener('MouseWheel', () => order.push('p10-second'), undefined, 10),
      dispatcher.addEventListener('MouseWheel', () => order.push('p-1'), undefined, -1),
    ]
    try {
      dispatcher.dispatch('MouseWheel', { num: 5 })
      assert.deepEqual(order, ['p10-first', 'p10-second', 'p0-first', 'p0-second', 'p-1'])
    } finally {
      unsubs.forEach(u => u())
    }

    const propCalls = []
    const unsubInnerStop = dispatcher.addEventListener('GameShown', (_data, control) => {
      propCalls.push('inner-stop')
      control.stopImmediatePropagation()
    }, undefined, 10)
    const unsubInnerBlocked = dispatcher.addEventListener('GameShown', () => {
      propCalls.push('inner-blocked')
    }, undefined, 0)
    const unsubOuterFirst = dispatcher.addEventListener('MouseWheel', () => {
      propCalls.push('outer-before-nested')
      dispatcher.dispatch('GameShown')
      propCalls.push('outer-after-nested')
    }, undefined, 20)
    const unsubOuterSecond = dispatcher.addEventListener('MouseWheel', (_data, control) => {
      propCalls.push('outer-second-stop')
      control.stopImmediatePropagation()
    }, undefined, 10)
    const unsubOuterBlocked = dispatcher.addEventListener('MouseWheel', () => {
      propCalls.push('outer-blocked')
    }, undefined, 0)
    try {
      dispatcher.dispatch('MouseWheel', { num: 9 })
      assert.deepEqual(propCalls, [
        'outer-before-nested',
        'inner-stop',
        'outer-after-nested',
        'outer-second-stop',
      ])
    } finally {
      unsubInnerStop()
      unsubInnerBlocked()
      unsubOuterFirst()
      unsubOuterSecond()
      unsubOuterBlocked()
    }
  }

  // 3. Snapshot safety: self-removal, removing a subsequent listener, and adding during dispatch
  {
    const log = []
    let unsubLate = null
    let unsubSelf = null
    let unsubNext = null

    unsubSelf = dispatcher.addEventListener('MouseWheel', () => {
      log.push('self')
      unsubSelf()
      unsubNext()
      unsubLate = dispatcher.addEventListener('MouseWheel', () => log.push('late'))
    })
    unsubNext = dispatcher.addEventListener('MouseWheel', () => {
      log.push('next')
    })

    try {
      dispatcher.dispatch('MouseWheel', { num: 1 })
      // Snapshot of [self, next] runs completely; newly added 'late' must not fire in the current dispatch.
      assert.deepEqual(log, ['self', 'next'])

      log.length = 0
      dispatcher.dispatch('MouseWheel', { num: 2 })
      assert.deepEqual(log, ['late'])
    } finally {
      unsubSelf?.()
      unsubNext?.()
      unsubLate?.()
    }
  }
})

test('headless Networks_Manager registers, deduplicates, binds thisObject, unsubscribes, snapshots safely, and ignores null sData', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
  })
  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const { MessageCodes } = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  manager.init()
  assert.equal(instances.length, 1)
  const ws = instances[0]
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  // Deduplication, default thisObject, and per-listener thisObject override
  const defaultCtx = { name: 'default', received: [] }
  const overrideCtx = { name: 'override', received: [] }
  function onLogin(data) {
    this.received.push({ name: this.name, data })
  }

  const loginListeners = [
    { msgCode: MessageCodes.MsgUserLogin, callback: onLogin },
    { msgCode: MessageCodes.MsgUserLogin, callback: onLogin }, // duplicate -> ignored
    { msgCode: MessageCodes.MsgUserLogin, callback: onLogin, thisObject: overrideCtx },
  ]
  const unsubLogin = manager.addPushListeners(loginListeners, defaultCtx)

  const loginBytes = MessageContainer.fromJson({ MsgUserLogin: { s: {} } }).encode()
  ws.emit('message', { data: toArrayBuffer(loginBytes) })
  assert.equal(defaultCtx.received.length, 1)
  assert.equal(overrideCtx.received.length, 1)
  assert.equal(defaultCtx.received[0].name, 'default')
  assert.equal(overrideCtx.received[0].name, 'override')
  assert.equal(typeof defaultCtx.received[0].data.toJson, 'function')

  // Null/empty sData must not throw or invoke listeners
  const emptySBytes = MessageContainer.fromJson({ MsgUserLogin: {} }).encode()
  ws.emit('message', { data: toArrayBuffer(emptySBytes) })
  assert.equal(defaultCtx.received.length, 1)
  assert.equal(overrideCtx.received.length, 1)

  // Batch unsubscribe returned by addPushListeners
  unsubLogin()
  unsubLogin() // idempotent
  ws.emit('message', { data: toArrayBuffer(loginBytes) })
  assert.equal(defaultCtx.received.length, 1)
  assert.equal(overrideCtx.received.length, 1)

  // removePushListeners + snapshot safety when removing self during dispatch
  const snapLog = []
  let snapFirstListener = null
  const snapSecondListener = {
    msgCode: MessageCodes.MsgUserLogin,
    callback: () => snapLog.push('second'),
  }
  snapFirstListener = {
    msgCode: MessageCodes.MsgUserLogin,
    callback: () => {
      snapLog.push('first')
      manager.removePushListeners([snapFirstListener])
    },
  }
  manager.addPushListeners([snapFirstListener, snapSecondListener])
  ws.emit('message', { data: toArrayBuffer(loginBytes) })
  assert.deepEqual(snapLog, ['first', 'second'])

  snapLog.length = 0
  ws.emit('message', { data: toArrayBuffer(loginBytes) })
  assert.deepEqual(snapLog, ['second'])
  manager.removePushListeners([snapSecondListener])
})

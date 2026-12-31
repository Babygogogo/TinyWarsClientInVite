import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

async function loadUnloadGuardEnv() {
  const warnMessages = []
  const mockConsole = {
    ...console,
    warn: (...args) => warnMessages.push(args),
  }
  const listeners = new Map()
  const win = {
    URL,
    Number,
    CLIENT_VERSION: 'DEVELOP',
    console: mockConsole,
    addEventListener(type, fn) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
  }
  const load = await loadInternalModules({
    console: mockConsole,
    window: win,
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const guard = internal.AppSessions_UnloadGuard
  guard.resetForTest()
  return {
    guard,
    warnMessages,
    getListenerCount(type = 'beforeunload') {
      return (listeners.get(type) ?? []).length
    },
    dispatchBeforeUnload(event) {
      for (const fn of [...(listeners.get('beforeunload') ?? [])]) {
        fn(event)
      }
    },
  }
}

test('UnloadGuard validates guard ids, rejects duplicates, and unregisters idempotently with token safety', async () => {
  const { guard } = await loadUnloadGuardEnv()
  try {
    assert.equal(guard.getRegisteredGuardCount(), 0)
    assert.throws(() => guard.registerGuard('', () => true), /non-empty/)
    assert.throws(() => guard.registerGuard('   ', () => true), /non-empty/)

    const unregA1 = guard.registerGuard('formA', () => false)
    assert.equal(guard.getRegisteredGuardCount(), 1)
    assert.throws(() => guard.registerGuard('formA', () => true), /duplicate/)

    unregA1()
    unregA1()
    assert.equal(guard.getRegisteredGuardCount(), 0)

    // Re-registering the same id must not be deleted by stale disposer from earlier registration.
    const unregA2 = guard.registerGuard('formA', () => true)
    unregA1()
    assert.equal(guard.getRegisteredGuardCount(), 1)
    assert.equal(guard.hasDirtyGuard(), true)
    assert.deepEqual([...guard.getDirtyGuardIds()], ['formA'])

    unregA2()
    assert.equal(guard.getRegisteredGuardCount(), 0)
    assert.equal(guard.hasDirtyGuard(), false)
  } finally {
    guard.resetForTest()
  }
})

test('UnloadGuard combines multiple predicates, isolates throwing predicates, and returns frozen dirty ids', async () => {
  const { guard, warnMessages } = await loadUnloadGuardEnv()
  try {
    let dirtyA = false
    let dirtyB = false

    guard.registerGuard('cleanOrA', () => dirtyA)
    guard.registerGuard('throwing', () => {
      throw new Error('predicate boom')
    })
    guard.registerGuard('cleanOrB', () => dirtyB)

    assert.equal(guard.hasDirtyGuard(), false)
    assert.equal(warnMessages.length, 1)
    assert.match(String(warnMessages[0][0]), /throwing/)

    const cleanIds = guard.getDirtyGuardIds()
    assert.equal(Object.isFrozen(cleanIds), true)
    assert.deepEqual([...cleanIds], [])
    assert.equal(warnMessages.length, 2)

    dirtyB = true
    assert.equal(guard.hasDirtyGuard(), true)
    assert.deepEqual([...guard.getDirtyGuardIds()], ['cleanOrB'])

    dirtyA = true
    const bothIds = guard.getDirtyGuardIds()
    assert.equal(Object.isFrozen(bothIds), true)
    assert.deepEqual([...bothIds], ['cleanOrA', 'cleanOrB'])
  } finally {
    guard.resetForTest()
  }
})

test('UnloadGuard only calls preventDefault and sets returnValue when dirty, protecting BFCache when clean', async () => {
  const { guard, getListenerCount, dispatchBeforeUnload } = await loadUnloadGuardEnv()
  try {
    let isDirty = false
    guard.registerGuard('meEditor', () => isDirty)

    const uninstall1 = guard.install()
    const uninstall2 = guard.install()
    assert.equal(uninstall1, uninstall2)
    assert.equal(guard.isInstalled(), true)
    assert.equal(getListenerCount('beforeunload'), 1)

    // Clean state: must NOT call preventDefault or create/mutate returnValue.
    let cleanPreventCount = 0
    const cleanEvent = {
      preventDefault() {
        ++cleanPreventCount
      },
    }
    dispatchBeforeUnload(cleanEvent)
    assert.equal(cleanPreventCount, 0)
    assert.equal(Object.prototype.hasOwnProperty.call(cleanEvent, 'returnValue'), false)

    // Dirty state: calls preventDefault once and assigns returnValue = "".
    isDirty = true
    let dirtyPreventCount = 0
    const dirtyEvent = {
      preventDefault() {
        ++dirtyPreventCount
      },
    }
    dispatchBeforeUnload(dirtyEvent)
    assert.equal(dirtyPreventCount, 1)
    assert.equal(dirtyEvent.returnValue, '')

    // Uninstall is idempotent and stale uninstall handles cannot detach a newer install.
    uninstall1()
    uninstall1()
    assert.equal(guard.isInstalled(), false)
    assert.equal(getListenerCount('beforeunload'), 0)

    const uninstall3 = guard.install()
    assert.equal(guard.isInstalled(), true)
    assert.equal(getListenerCount('beforeunload'), 1)
    uninstall1()
    assert.equal(guard.isInstalled(), true)
    assert.equal(getListenerCount('beforeunload'), 1)

    uninstall3()
    assert.equal(guard.isInstalled(), false)
    assert.equal(getListenerCount('beforeunload'), 0)
  } finally {
    guard.resetForTest()
  }
})

test('UnloadGuard supports setRuntimeAdapterForTest and resetForTest restores default window adapter', async () => {
  const { guard, getListenerCount, dispatchBeforeUnload } = await loadUnloadGuardEnv()
  try {
    let adapterAdds = 0
    let adapterRemoves = 0
    let adapterListener = null

    guard.setRuntimeAdapterForTest({
      addBeforeUnloadListener(listener) {
        ++adapterAdds
        adapterListener = listener
        return () => {
          ++adapterRemoves
          if (adapterListener === listener) {
            adapterListener = null
          }
        }
      },
    })

    guard.registerGuard('draft', () => true)
    guard.install()
    assert.equal(adapterAdds, 1)
    assert.equal(getListenerCount('beforeunload'), 0)

    let prevented = 0
    const ev = { preventDefault() { ++prevented } }
    adapterListener(ev)
    assert.equal(prevented, 1)
    assert.equal(ev.returnValue, '')

    // resetForTest clears guards, detaches adapter listener, and restores default window adapter.
    guard.resetForTest()
    assert.equal(adapterRemoves, 1)
    assert.equal(guard.isInstalled(), false)
    assert.equal(guard.getRegisteredGuardCount(), 0)

    guard.registerGuard('restored', () => true)
    guard.install()
    assert.equal(adapterAdds, 1)
    assert.equal(getListenerCount('beforeunload'), 1)
    let winPrevented = 0
    const winEv = { preventDefault() { ++winPrevented } }
    dispatchBeforeUnload(winEv)
    assert.equal(winPrevented, 1)
    assert.equal(winEv.returnValue, '')
  } finally {
    guard.resetForTest()
  }
})

test('UnloadGuard skips guards unregistered dynamically during snapshot evaluation', async () => {
  const { guard } = await loadUnloadGuardEnv()
  try {
    let guardBEvaluated = 0
    let unregB = null

    guard.registerGuard('guardA', () => {
      unregB?.()
      return false
    })
    unregB = guard.registerGuard('guardB', () => {
      ++guardBEvaluated
      return true
    })

    assert.equal(guard.hasDirtyGuard(), false)
    assert.equal(guardBEvaluated, 0)
    assert.equal(guard.getRegisteredGuardCount(), 1)

    // Repeat with getDirtyGuardIds() to confirm consistent snapshot safety.
    let guardDEvaluated = 0
    let unregD = null
    guard.registerGuard('guardC', () => {
      unregD?.()
      return false
    })
    unregD = guard.registerGuard('guardD', () => {
      ++guardDEvaluated
      return true
    })

    assert.deepEqual([...guard.getDirtyGuardIds()], [])
    assert.equal(guardDEvaluated, 0)
    assert.equal(guard.getRegisteredGuardCount(), 2)
  } finally {
    guard.resetForTest()
  }
})

test('UnloadGuard install and uninstall gracefully no-op in window-less environments', async () => {
  for (const [label, win] of [
    ['window undefined', undefined],
    ['window without addEventListener', { URL, Number, CLIENT_VERSION: 'DEVELOP', console }],
  ]) {
    const load = await loadInternalModules({
      console,
      window: win,
    })
    const internal = await load(path.join(srcDir, 'internal.ts'))
    const guard = internal.AppSessions_UnloadGuard
    guard.resetForTest()
    try {
      guard.registerGuard('draft', () => true)
      const uninstall = guard.install()
      assert.equal(guard.isInstalled(), true, `${label}: expected isInstalled() true`)
      uninstall()
      assert.equal(guard.isInstalled(), false, `${label}: expected isInstalled() false after uninstall`)
    } finally {
      guard.resetForTest()
    }
  }
})

import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

async function loadInputGateModules() {
  const load = await loadInternalModules()
  const [inputGate, kbManager] = await Promise.all([
    load(path.join(srcDir, 'helpers', 'InputGate.ts')),
    load(path.join(srcDir, 'keyboard', 'KbManager.ts')),
  ])
  return { inputGate, kbManager }
}

test('InputGate starts unblocked with zero count in pure Node VM', async () => {
  const { inputGate } = await loadInputGateModules()
  try {
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)
  } finally {
    inputGate.resetForTest()
  }
})

test('InputGate pushPointerBlocker nests properly, notifies only on 0<->1 transitions, and releases idempotently', async () => {
  const { inputGate } = await loadInputGateModules()
  const transitions = []
  const unsubscribe = inputGate.subscribePointerBlocked(isBlocked => transitions.push(isBlocked))

  try {
    const releaseOuter = inputGate.pushPointerBlocker()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)
    assert.deepEqual(transitions, [true])

    const releaseInner = inputGate.pushPointerBlocker()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 2)
    assert.deepEqual(transitions, [true])

    // Repeated inner release is idempotent and does not unblock outer.
    releaseInner()
    releaseInner()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)
    assert.deepEqual(transitions, [true])

    // Releasing outer transitions 1 -> 0 and notifies false once.
    releaseOuter()
    releaseOuter()
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)
    assert.deepEqual(transitions, [true, false])
  } finally {
    unsubscribe()
    inputGate.resetForTest()
  }
})

test('InputGate subscribePointerBlocked uses snapshot safety and idempotent unsubscribe', async () => {
  const { inputGate } = await loadInputGateModules()
  const calls = []
  let unsubB = () => {}
  let unsubC = () => {}

  const unsubA = inputGate.subscribePointerBlocked(isBlocked => {
    calls.push(['A', isBlocked])
    if (isBlocked) {
      unsubB()
      unsubB()
      unsubC = inputGate.subscribePointerBlocked(next => {
        calls.push(['C', next])
      })
    }
  })
  unsubB = inputGate.subscribePointerBlocked(isBlocked => {
    calls.push(['B', isBlocked])
  })

  try {
    const release = inputGate.pushPointerBlocker()
    // B was unsubscribed before its turn, and C was added mid-transition.
    assert.deepEqual(calls, [['A', true]])

    unsubA()
    unsubA()
    release()
    // Only C remains subscribed for the 1 -> 0 transition.
    assert.deepEqual(calls, [['A', true], ['C', false]])
  } finally {
    unsubA()
    unsubB()
    unsubC()
    inputGate.resetForTest()
  }
})

test('InputGate pushModalBlocker coordinates pointer and keyboard blockers idempotently', async () => {
  const { inputGate, kbManager } = await loadInputGateModules()
  const transitions = []
  const unsubscribe = inputGate.subscribePointerBlocked(isBlocked => transitions.push(isBlocked))

  try {
    const releaseModal = inputGate.pushModalBlocker()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)
    assert.equal(kbManager.isBlocked(), true)
    assert.deepEqual(transitions, [true])

    // Independent keyboard and pointer blockers compose with pushModalBlocker.
    const releaseExtraKb = kbManager.pushBlocker()
    const releaseExtraPointer = inputGate.pushPointerBlocker()
    assert.equal(inputGate.getPointerBlockerCount(), 2)

    releaseModal()
    releaseModal()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)
    assert.equal(kbManager.isBlocked(), true)
    assert.deepEqual(transitions, [true])

    releaseExtraPointer()
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(kbManager.isBlocked(), true)
    assert.deepEqual(transitions, [true, false])

    releaseExtraKb()
    assert.equal(kbManager.isBlocked(), false)
  } finally {
    unsubscribe()
    inputGate.resetForTest()
  }
})

test('InputGate resetForTest clears blockers and listeners silently and invalidates stale handles', async () => {
  const { inputGate } = await loadInputGateModules()
  const transitions = []
  inputGate.subscribePointerBlocked(isBlocked => transitions.push(isBlocked))

  try {
    const staleRelease = inputGate.pushPointerBlocker()
    assert.deepEqual(transitions, [true])

    inputGate.resetForTest()
    // Reset must not broadcast false to pre-reset subscribers.
    assert.deepEqual(transitions, [true])
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)

    const freshRelease = inputGate.pushPointerBlocker()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)

    // Pre-reset handle must not affect post-reset blocker count.
    staleRelease()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)

    freshRelease()
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)
  } finally {
    inputGate.resetForTest()
  }
})

test('InputGate rolls back blocker tokens when a subscriber throws during 0->1 transition', async () => {
  const { inputGate, kbManager } = await loadInputGateModules()
  const unsubThrowing = inputGate.subscribePointerBlocked(isBlocked => {
    if (isBlocked) {
      throw new Error('listener boom')
    }
  })

  try {
    assert.throws(() => inputGate.pushPointerBlocker(), /listener boom/)
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)

    assert.throws(() => inputGate.pushModalBlocker(), /listener boom/)
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)
    assert.equal(kbManager.isBlocked(), false)

    unsubThrowing()

    const release = inputGate.pushPointerBlocker()
    assert.equal(inputGate.isPointerBlocked(), true)
    assert.equal(inputGate.getPointerBlockerCount(), 1)
    release()
    assert.equal(inputGate.isPointerBlocked(), false)
    assert.equal(inputGate.getPointerBlockerCount(), 0)
  } finally {
    unsubThrowing()
    inputGate.resetForTest()
  }
})

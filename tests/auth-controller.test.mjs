import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function collectTsFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const rel = path.relative(root, full).split(path.sep).join('/')
      if (rel === 'src/proto') continue
      collectTsFiles(full, out)
    } else if (entry.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

function createAuthControllerHarness() {
  const storage = new Map()
  const toasts = []
  const events = []
  let noSleepCalls = 0
  let serverTimestamp = 1000
  let isLoggedIn = false
  let isSilentAccount = false
  let selfAccount = null
  let selfSilentToken = null
  let activeSessionToken = null
  let activeSessionExpireTime = null
  let activeSessionIsPersistent = false

  const proxyHandlers = {
    reqLogin: async () => ({ ok: false, reason: 'notConnected' }),
    reqLoginBySessionToken: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserSilentLogin: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserRegister: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserCompleteAccount: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserSetPassword: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserRequestPasswordVerificationCode: async () => ({ ok: false, reason: 'notConnected' }),
    reqUserResetPasswordWithEmail: async () => ({ ok: false, reason: 'notConnected' }),
    reqLogout: async () => ({ ok: true, data: {} }),
  }

  class MockUserLogoutResponse {
    setReason(v) { this._reason = v }
    getReason() { return this._reason }
  }

  const internal = {
    Emails_Constants: {
      Common: {
        VerificationCodeLength: 6,
        VerificationCodeRefreshInterval: 60,
        VerificationCodeExpiration: 600,
      },
    },
    Helpers_NoSleep: {
      enable: () => { ++noSleepCalls },
    },
    Lang_TextType: {
      TextType: {
        A0001: 'A0001',
        A0002: 'A0002',
        A0003: 'A0003',
        A0004: 'A0004',
        A0147: 'A0147',
        A0367: 'A0367',
        A0368: 'A0368',
        A0867: 'A0867',
        B0170: 'B0170',
        B1334: 'B1334',
        F0091: 'F0091',
        F0204: 'F0204',
      },
    },
    Lang_Utils: {
      getText: code => `text:${code}`,
      getFormattedText: (code, arg) => `fmt:${code}:${arg}`,
    },
    LocalData_Storage: {
      setAccount: acc => { storage.set('Account', acc) },
      getAccount: () => storage.get('Account') ?? '',
      setSavedSessionToken: tok => { storage.set('SavedSessionToken', tok) },
      getSavedSessionToken: () => {
        const v = storage.get('SavedSessionToken')
        return v && v.length > 0 ? v : null
      },
      clearSavedSessionToken: () => { storage.delete('SavedSessionToken') },
      setSavedSessionAccount: acc => { storage.set('SavedSessionAccount', acc) },
      getSavedSessionAccount: () => {
        const v = storage.get('SavedSessionAccount')
        return v && v.length > 0 ? v : null
      },
      clearSavedSessionAccount: () => { storage.delete('SavedSessionAccount') },
      setIsRememberSession: remember => { storage.set('RememberSession', remember ? '1' : '0') },
      getIsRememberSession: () => {
        const v = storage.get('RememberSession')
        return v == null || v === '1'
      },
      setSilentLoginToken: tok => { storage.set('SilentLoginToken', tok) },
      getSilentLoginToken: () => storage.get('SilentLoginToken') ?? null,
      clearSilentLoginToken: () => { storage.delete('SilentLoginToken') },
    },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTimestamp,
    },
    UiBridges_AppUiBridge: {
      showToast: msg => { toasts.push(msg) },
      showToastLang: code => { toasts.push(`lang:${code}`) },
    },
    Users_Constants: {
      Common: { AdminUserId: 1000001 },
      LogoutTypeId: {
        SelfRequest: 0,
        LoginCollision: 1,
        NetworkFailure: 2,
        AccountBanned: 3,
        PasswordChanged: 4,
        AccountCompleted: 5,
        SessionRevoked: 6,
      },
    },
    Users_Model: {
      getIsLoggedIn: () => isLoggedIn,
      getIsSelfSilentAccount: () => isSilentAccount,
      setSelfAccount: acc => { selfAccount = acc },
      getSelfAccount: () => selfAccount,
      setSelfSilentLoginToken: tok => { selfSilentToken = tok },
      getSelfSilentLoginToken: () => selfSilentToken,
      setActiveSession: (tok, exp, persistent) => {
        activeSessionToken = tok
        activeSessionExpireTime = exp
        activeSessionIsPersistent = persistent
      },
      clearActiveSession: () => {
        activeSessionToken = null
        activeSessionExpireTime = null
        activeSessionIsPersistent = false
      },
      getActiveSessionToken: () => activeSessionToken,
      getActiveSessionExpireTime: () => activeSessionExpireTime,
      getActiveSessionIsPersistent: () => activeSessionIsPersistent,
      cleanupLocalTokensForLogoutReason: reason => {
        if (reason === internal.Users_Constants.LogoutTypeId.AccountBanned) {
          internal.LocalData_Storage.clearSavedSessionToken()
          internal.LocalData_Storage.clearSavedSessionAccount()
          return
        }
        if (reason === internal.Users_Constants.LogoutTypeId.AccountCompleted) {
          internal.LocalData_Storage.clearSilentLoginToken()
        }
        if (
          reason === internal.Users_Constants.LogoutTypeId.PasswordChanged
          || reason === internal.Users_Constants.LogoutTypeId.AccountCompleted
          || reason === internal.Users_Constants.LogoutTypeId.SessionRevoked
        ) {
          if (activeSessionToken != null && internal.LocalData_Storage.getSavedSessionToken() === activeSessionToken) {
            internal.LocalData_Storage.clearSavedSessionToken()
            internal.LocalData_Storage.clearSavedSessionAccount()
          }
        }
      },
    },
    Users_Proxy: {
      reqLogin: (...args) => proxyHandlers.reqLogin(...args),
      reqLoginBySessionToken: (...args) => proxyHandlers.reqLoginBySessionToken(...args),
      reqUserSilentLogin: (...args) => proxyHandlers.reqUserSilentLogin(...args),
      reqUserRegister: (...args) => proxyHandlers.reqUserRegister(...args),
      reqUserCompleteAccount: (...args) => proxyHandlers.reqUserCompleteAccount(...args),
      reqUserSetPassword: (...args) => proxyHandlers.reqUserSetPassword(...args),
      reqUserRequestPasswordVerificationCode: (...args) => proxyHandlers.reqUserRequestPasswordVerificationCode(...args),
      reqUserResetPasswordWithEmail: (...args) => proxyHandlers.reqUserResetPasswordWithEmail(...args),
      reqLogout: (...args) => proxyHandlers.reqLogout(...args),
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: {
        ExeUserLoginBySessionToken_0000: 18473,
        ExeUserLoginBySessionToken_0001: 18474,
        ExeUserLoginBySessionToken_0002: 18475,
        GrainUser_ExeUserLoginBySessionToken_0000: 18476,
        Common_RequestTooFrequent_0000: 9001,
      },
    },
  }

  const runTsModule = (relPath) => {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const exportsObj = {}
    const ctx = {
      console,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        if (specifier === '../proto/schema/CommonProto/NetMessage/MsgUserLogout/S.ts') {
          return { S: MockUserLogoutResponse }
        }
        throw new Error(`Unexpected require in AuthController test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.Notifications_Dispatcher = runTsModule('notifications/Dispatcher.ts')
  internal.Users_Utils = runTsModule('users/Utils.ts')
  const controller = runTsModule('appSessions/AuthController.ts')

  internal.Notifications_Dispatcher.addEventListener('MsgUserLogout', payload => {
    const reason = payload?.msg?.getReason?.()
    events.push(['MsgUserLogout', reason])
    internal.Users_Model.cleanupLocalTokensForLogoutReason(reason)
    internal.Users_Model.clearActiveSession()
    isLoggedIn = false
  }, null, 1)

  return {
    controller,
    storage,
    toasts,
    events,
    proxyHandlers,
    errorCodes: internal.Utils_ServerErrorCode.ServerErrorCode,
    dispatcher: internal.Notifications_Dispatcher,
    getNoSleepCalls: () => noSleepCalls,
    setServerTimestamp: v => { serverTimestamp = v },
    setLoggedIn: v => { isLoggedIn = v },
    setSilentAccount: v => { isSilentAccount = v },
    setActiveSession: (tok, exp, persistent) => internal.Users_Model.setActiveSession(tok, exp, persistent),
    getActiveSession: () => ({
      token: activeSessionToken,
      expireTime: activeSessionExpireTime,
      isPersistent: activeSessionIsPersistent,
    }),
    getSelfSilentToken: () => selfSilentToken,
  }
}

test('Static security guard: zero Sha1Generator, b64_sha1, reqRawLogin, or KEY_PASSWORD writes in client src/', () => {
  assert.equal(existsSync(path.join(srcDir, 'helpers', 'Sha1Generator.ts')), false)

  const forbiddenPatterns = [
    /\bSha1Generator\b/,
    /\bb64_sha1\b/,
    /\breqRawLogin\b/,
    /\bLocalData_Storage\.setPassword\b/,
    /\bLocalData_Storage\.getPassword\b/,
    /\bKEY_PASSWORD\b/,
    /\bKEY_REMEMBER_PASSWORD\b/,
  ]

  const violations = []
  for (const file of collectTsFiles(srcDir)) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const content = readFileSync(file, 'utf8')
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(content)) {
        violations.push(`${rel} matched ${pattern}`)
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('AuthController loginWithPassword persists token only when rememberSession=true and clears when false', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()
  const calls = []

  h.proxyHandlers.reqLogin = async (account, rawPwd, isPersistent, isAutoRelogin) => {
    calls.push({ account, rawPwd, isPersistent, isAutoRelogin })
    h.setLoggedIn(true)
    h.setActiveSession('sess-tok-1', 9999, isPersistent)
    return { ok: true, data: { getSessionToken: () => 'sess-tok-1', getSessionExpireTime: () => 9999 } }
  }

  // Remember = true
  const r1 = await h.controller.loginWithPassword('alice01', 'secret123', true)
  assert.deepEqual({ ...r1 }, { ok: true })
  assert.deepEqual(calls[0], { account: 'alice01', rawPwd: 'secret123', isPersistent: true, isAutoRelogin: false })
  assert.equal(h.storage.get('Account'), 'alice01')
  assert.equal(h.storage.get('SavedSessionToken'), 'sess-tok-1')
  assert.equal(h.storage.get('SavedSessionAccount'), 'alice01')
  assert.equal(h.controller.getSnapshot().phase, 'authenticated')
  assert.equal(h.controller.getSnapshot().hasSavedSession, true)
  assert.equal(h.controller.getSnapshot().savedAccount, 'alice01')

  // Unchecking remember immediately clears saved session
  h.controller.setRememberSession(false)
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)
  assert.equal(h.controller.getSnapshot().rememberSession, false)
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)

  // Remember = false does not persist token
  h.setLoggedIn(false)
  const r2 = await h.controller.loginWithPassword('alice01', 'secret123', false)
  assert.deepEqual({ ...r2 }, { ok: true })
  assert.equal(calls[1].isPersistent, false)
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)
  assert.equal(h.getActiveSession().token, 'sess-tok-1')
  assert.ok(h.getNoSleepCalls() >= 2)
  h.controller.resetForTest()
})

test('AuthController loginWithSavedSession handles success and auto-clears invalid token error codes', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  // Missing token
  const missing = await h.controller.loginWithSavedSession()
  assert.deepEqual({ ...missing }, { ok: false, reason: 'noSavedSession' })

  for (const invalidCode of [
    h.errorCodes.ExeUserLoginBySessionToken_0000,
    h.errorCodes.ExeUserLoginBySessionToken_0002,
    h.errorCodes.GrainUser_ExeUserLoginBySessionToken_0000,
  ]) {
    h.storage.set('SavedSessionToken', 'expired-tok')
    h.storage.set('SavedSessionAccount', 'alice01')
    h.setActiveSession('expired-tok', 100, true)
    h.proxyHandlers.reqLoginBySessionToken = async () => ({
      ok: false,
      reason: 'serverError',
      errorCode: invalidCode,
    })

    const res = await h.controller.loginWithSavedSession()
    assert.equal(res.ok, false)
    assert.equal(res.reason, 'serverError')
    assert.equal(res.errorCode, invalidCode)
    assert.equal(h.storage.has('SavedSessionToken'), false)
    assert.equal(h.storage.has('SavedSessionAccount'), false)
    assert.equal(h.getActiveSession().token, null)
    assert.equal(h.controller.getSnapshot().hasSavedSession, false)
    assert.equal(h.controller.getSnapshot().lastErrorCode, invalidCode)
  }

  // Success path
  h.storage.set('SavedSessionToken', 'good-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  let capturedOpts = null
  h.proxyHandlers.reqLoginBySessionToken = async (tok, isAuto, opts) => {
    capturedOpts = { tok, isAuto, isPersistent: opts?.isPersistent }
    h.setLoggedIn(true)
    return { ok: true, data: { getSessionExpireTime: () => 5555 } }
  }
  const okRes = await h.controller.loginWithSavedSession()
  assert.deepEqual({ ...okRes }, { ok: true })
  assert.deepEqual(capturedOpts, { tok: 'good-tok', isAuto: false, isPersistent: true })
  assert.equal(h.controller.getSnapshot().phase, 'authenticated')
  h.controller.resetForTest()
})

test('AuthController guest login and logout preserve regular saved session and SilentLoginToken', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  h.storage.set('SavedSessionToken', 'regular-saved-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  h.storage.set('SilentLoginToken', '$guest123:secret')

  h.proxyHandlers.reqUserSilentLogin = async tok => {
    assert.equal(tok, '$guest123:secret')
    h.setLoggedIn(true)
    h.setSilentAccount(true)
    h.setActiveSession('guest-temp-tok', 2000, false)
    return { ok: true, data: {} }
  }

  const loginRes = await h.controller.loginAsGuest()
  assert.deepEqual({ ...loginRes }, { ok: true })
  assert.equal(h.getSelfSilentToken(), '$guest123:secret')
  assert.equal(h.storage.get('SavedSessionToken'), 'regular-saved-tok')
  assert.equal(h.storage.get('SavedSessionAccount'), 'alice01')

  // Guest logout preserves BOTH regular SavedSessionToken and guest SilentLoginToken
  h.proxyHandlers.reqLogout = async () => ({ ok: true, data: {} })
  await h.controller.logout()
  assert.equal(h.storage.get('SavedSessionToken'), 'regular-saved-tok')
  assert.equal(h.storage.get('SavedSessionAccount'), 'alice01')
  assert.equal(h.storage.get('SilentLoginToken'), '$guest123:secret')
  assert.equal(h.getActiveSession().token, null)

  // Regular offline logout clears SavedSessionToken, preserves SilentLoginToken, and dispatches fallback MsgUserLogout
  h.setLoggedIn(true)
  h.setSilentAccount(false)
  h.setActiveSession('regular-saved-tok', 9999, true)
  h.proxyHandlers.reqLogout = async () => ({ ok: false, reason: 'disconnected' })
  h.events.length = 0
  await h.controller.logout()
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)
  assert.equal(h.storage.get('SilentLoginToken'), '$guest123:secret')
  assert.equal(h.getActiveSession().token, null)
  assert.deepEqual(h.events, [['MsgUserLogout', 0]])
  h.controller.resetForTest()
})

test('AuthController registerAndLogin chains with in-memory raw password without reading server password field', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  const bad = await h.controller.registerAndLogin('guest_123', 'pass123', 'pass123', 'Nick1')
  assert.equal(bad.ok, false)
  assert.equal(bad.reason, 'validation')

  const mismatch = await h.controller.registerAndLogin('newuser1', 'pass123', 'pass999', 'Nick1')
  assert.equal(mismatch.ok, false)
  assert.equal(mismatch.reason, 'validation')

  let loginPayload = null
  h.proxyHandlers.reqUserRegister = async (acc, pwd, nick) => {
    assert.deepEqual({ acc, pwd, nick }, { acc: 'newuser1', pwd: 'pass123', nick: 'Nick1' })
    // Deliberately omit getPassword() — server no longer returns password
    return { ok: true, data: { getAccount: () => 'newuser1' } }
  }
  h.proxyHandlers.reqLogin = async (acc, pwd, isPersistent, isAutoRelogin) => {
    loginPayload = { acc, pwd, isPersistent, isAutoRelogin }
    h.setLoggedIn(true)
    return { ok: true, data: { getSessionToken: () => 'new-sess-tok', getSessionExpireTime: () => 8888 } }
  }

  const res = await h.controller.registerAndLogin('newuser1', 'pass123', 'pass123', 'Nick1')
  assert.deepEqual({ ...res }, { ok: true })
  assert.deepEqual(loginPayload, { acc: 'newuser1', pwd: 'pass123', isPersistent: true, isAutoRelogin: false })
  assert.equal(h.storage.get('SavedSessionToken'), 'new-sess-tok')
  assert.equal(h.toasts.includes('text:A0004'), true)
  h.controller.resetForTest()
})

test('AuthController completeAccount, changePassword, and email reset cooldown/cleanup behave properly', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  h.proxyHandlers.reqUserCompleteAccount = async (acc, pwd, nick) => {
    assert.deepEqual({ acc, pwd, nick }, { acc: 'bound01', pwd: 'newpwd1', nick: 'BoundNick' })
    h.storage.set('SavedSessionToken', 'promoted-tok')
    h.storage.set('SavedSessionAccount', 'bound01')
    return { ok: true, data: {} }
  }
  const cRes = await h.controller.completeAccount('bound01', 'newpwd1', 'newpwd1', 'BoundNick')
  assert.deepEqual({ ...cRes }, { ok: true })
  assert.equal(h.controller.getSnapshot().hasSavedSession, true)

  h.proxyHandlers.reqUserSetPassword = async (oldPwd, newPwd) => {
    assert.deepEqual({ oldPwd, newPwd }, { oldPwd: 'legacy!', newPwd: 'better123' })
    h.storage.set('SavedSessionToken', 'rotated-tok')
    return { ok: true, data: {} }
  }
  const pRes = await h.controller.changePassword('legacy!', 'better123', 'better123')
  assert.deepEqual({ ...pRes }, { ok: true })

  // Password reset code request + cooldown
  h.setServerTimestamp(1000)
  h.proxyHandlers.reqUserRequestPasswordVerificationCode = async () => ({
    ok: true,
    data: { getEndTimestamp: () => 1600 }, // 1600 - 600 = 1000
  })
  const req1 = await h.controller.requestPasswordResetCode('bound01')
  assert.deepEqual({ ...req1 }, { ok: true })

  h.setServerTimestamp(1020)
  const req2 = await h.controller.requestPasswordResetCode('bound01')
  assert.equal(req2.ok, false)
  assert.equal(req2.reason, 'cooldown')

  // Reset password clears local saved session
  h.proxyHandlers.reqUserResetPasswordWithEmail = async (code, acc, pwd) => {
    assert.deepEqual({ code, acc, pwd }, { code: '123456', acc: 'bound01', pwd: 'reset123' })
    return { ok: true, data: {} }
  }
  const rRes = await h.controller.resetPasswordWithEmail('123456', 'bound01', 'reset123', 'reset123')
  assert.deepEqual({ ...rRes }, { ok: true })
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)
  h.controller.resetForTest()
})

test('AuthController attemptAutoRelogin guards re-entrancy, handles invalidToken, and keeps session on transientFailure', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  // No active token -> skipped
  assert.equal(await h.controller.attemptAutoRelogin(), 'skipped')

  // Re-entrancy guard + transientFailure preserves active session
  h.setActiveSession('active-tok', 5000, true)
  h.storage.set('SavedSessionToken', 'active-tok')
  h.storage.set('SavedSessionAccount', 'alice01')

  let resolveAttempt
  let attemptCount = 0
  h.proxyHandlers.reqLoginBySessionToken = (tok, isAuto, opts) => {
    ++attemptCount
    assert.equal(tok, 'active-tok')
    assert.equal(isAuto, true)
    assert.equal(opts.silentErrorToast, true)
    return new Promise(resolve => { resolveAttempt = resolve })
  }

  const p1 = h.controller.attemptAutoRelogin()
  assert.equal(h.controller.getSnapshot().phase, 'reconnecting')
  const p2 = await h.controller.attemptAutoRelogin()
  assert.equal(p2, 'skipped')
  assert.equal(attemptCount, 1)

  resolveAttempt({ ok: false, reason: 'serverError', errorCode: h.errorCodes.Common_RequestTooFrequent_0000 })
  assert.equal(await p1, 'transientFailure')
  assert.equal(h.getActiveSession().token, 'active-tok')
  assert.equal(h.storage.get('SavedSessionToken'), 'active-tok')

  // invalidToken clears both active and saved session
  h.proxyHandlers.reqLoginBySessionToken = async () => ({
    ok: false,
    reason: 'serverError',
    errorCode: h.errorCodes.ExeUserLoginBySessionToken_0002,
  })
  assert.equal(await h.controller.attemptAutoRelogin(), 'invalidToken')
  assert.equal(h.getActiveSession().token, null)
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)

  // succeeded restores authenticated phase
  h.setActiveSession('fresh-tok', 9000, false)
  h.proxyHandlers.reqLoginBySessionToken = async () => {
    h.setLoggedIn(true)
    return { ok: true, data: {} }
  }
  assert.equal(await h.controller.attemptAutoRelogin(), 'succeeded')
  assert.equal(h.controller.getSnapshot().phase, 'authenticated')
  h.controller.resetForTest()
})

test('AuthController snapshot stays synced with LocalData_Storage across forced logout reasons', async () => {
  const h = createAuthControllerHarness()
  h.controller.init()

  // AccountBanned unconditionally clears saved session even if activeToken differs.
  h.setLoggedIn(true)
  h.setActiveSession('other-tab-tok', 9999, true)
  h.storage.set('SavedSessionToken', 'saved-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  h.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 3 } })
  assert.equal(h.storage.has('SavedSessionToken'), false)
  assert.equal(h.storage.has('SavedSessionAccount'), false)
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)
  assert.equal(h.controller.getSnapshot().savedAccount, null)
  assert.equal(h.controller.getSnapshot().phase, 'idle')

  // PasswordChanged clears matching token and preserves newer token.
  h.setLoggedIn(true)
  h.setActiveSession('match-tok', 9999, true)
  h.storage.set('SavedSessionToken', 'match-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  h.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 4 } })
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)

  h.setLoggedIn(true)
  h.setActiveSession('old-tok', 9999, true)
  h.storage.set('SavedSessionToken', 'newer-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  h.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 4 } })
  assert.equal(h.storage.get('SavedSessionToken'), 'newer-tok')
  assert.equal(h.controller.getSnapshot().hasSavedSession, true)
  assert.equal(h.controller.getSnapshot().savedAccount, 'alice01')

  // AccountCompleted clears SilentLoginToken unconditionally and matching SavedSessionToken.
  h.setLoggedIn(true)
  h.setActiveSession('guest-tok', 9999, true)
  h.storage.set('SavedSessionToken', 'guest-tok')
  h.storage.set('SavedSessionAccount', 'guest_1')
  h.storage.set('SilentLoginToken', '$guest:1')
  h.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 5 } })
  assert.equal(h.storage.has('SilentLoginToken'), false)
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)

  // SessionRevoked clears matching token and refreshes snapshot immediately.
  h.setLoggedIn(true)
  h.setActiveSession('revoked-tok', 9999, true)
  h.storage.set('SavedSessionToken', 'revoked-tok')
  h.storage.set('SavedSessionAccount', 'alice01')
  h.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 6 } })
  assert.equal(h.controller.getSnapshot().hasSavedSession, false)
  assert.equal(h.controller.getSnapshot().savedAccount, null)
  assert.equal(h.controller.getSnapshot().phase, 'idle')

  h.controller.resetForTest()
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import {
  TOAST_TIMEOUT_MS,
  defaultPowershellPath,
  evaluateToastResult,
  resolveToastScript,
  showToast,
  toastArgs,
} from '../lib/toast.js'

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.killed = false
  child.kill = () => {
    child.killed = true
  }
  return child
}

test('toast: bundled WinRT helper exists; no other plugin is needed', () => {
  const script = resolveToastScript()
  assert.equal(typeof script, 'string')
  assert.match(script.replaceAll('\\', '/'), /\/assets\/win-toast\.ps1$/)
  assert.equal(existsSync(script), true)
})

test('toast: PowerShell path prefers the system-bundled Windows PowerShell', () => {
  const path = defaultPowershellPath({ SystemRoot: 'C:\\Windows' }).replaceAll('\\', '/')
  assert.equal(path, 'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe')
  assert.equal(defaultPowershellPath({}), 'powershell.exe')
})

test('toast: args pass title/body/host exe without changing the self-owned script', () => {
  const args = toastArgs('C:/plugin/assets/win-toast.ps1', '标题', '第一行\n第二行', 'C:/DSH/DeepSeek Harness.exe')
  assert.equal(args[args.indexOf('-File') + 1], 'C:/plugin/assets/win-toast.ps1')
  assert.equal(args[args.indexOf('-Title') + 1], '标题')
  assert.equal(args[args.indexOf('-Body') + 1], '第一行\n第二行')
  assert.equal(args[args.indexOf('-HostExe') + 1], 'C:/DSH/DeepSeek Harness.exe')
  assert.ok(args.includes('Bypass'))
  assert.ok(args.includes('Hidden'))
})

test('toast: only exit 0 with the "toast shown" marker counts as delivered', () => {
  assert.deepEqual(
    evaluateToastResult({ code: 0, stdout: 'toast shown appid=electron.app.DeepSeek Harness\r\n' }),
    { ok: true, appid: 'electron.app.DeepSeek Harness' },
  )
  assert.deepEqual(evaluateToastResult({ code: 0, stdout: 'toast shown\r\n' }), { ok: true, appid: null })
  const silentZero = evaluateToastResult({ code: 0, stdout: '', stderr: '' })
  assert.equal(silentZero.ok, false)
  assert.equal(silentZero.reason, 'no-confirmation')
  const failed = evaluateToastResult({ code: 1, stderr: 'toast failed: access denied\r\n' })
  assert.equal(failed.ok, false)
  assert.equal(failed.reason, 'exit-nonzero')
  assert.equal(failed.code, 1)
  assert.match(failed.detail, /access denied/)
  const timeout = evaluateToastResult({ timedOut: true, timeoutMs: 50 })
  assert.equal(timeout.reason, 'timeout')
  const spawnError = evaluateToastResult({ spawnError: new Error('ENOENT') })
  assert.equal(spawnError.reason, 'spawn-failed')
  assert.match(spawnError.detail, /ENOENT/)
})

test('toast: spawns non-detached with pipes and resolves after stdout confirms', async () => {
  const child = fakeChild()
  let spawned = null
  const pending = showToast('DSH 插件已更新 1 个，下次启动后生效', 'demo-plugin 1.0.0 → 1.1.0', {
    platform: 'win32',
    scriptPath: 'C:/plugin/assets/win-toast.ps1',
    powershellPath: 'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
    hostExe: 'C:/DSH/DeepSeek Harness.exe',
    spawnImpl: (command, args, options) => {
      spawned = { command, args, options }
      return child
    },
  })
  assert.equal(spawned.options.detached, false)
  assert.equal(spawned.options.windowsHide, true)
  assert.deepEqual(spawned.options.stdio, ['ignore', 'pipe', 'pipe'])
  assert.equal(spawned.command, 'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe')
  assert.ok(spawned.args.includes('C:/plugin/assets/win-toast.ps1'))

  child.stdout.write('toast shown appid=electron.app.DeepSeek Harness\r\n')
  child.emit('close', 0, null)
  const result = await pending
  assert.deepEqual(result, { ok: true, appid: 'electron.app.DeepSeek Harness' })
  assert.equal(child.killed, false)
})

test('toast: non-zero exit reports the helper stderr and is not a success', async () => {
  const child = fakeChild()
  const pending = showToast('t', 'b', {
    platform: 'win32',
    scriptPath: 'C:/plugin/assets/win-toast.ps1',
    spawnImpl: () => child,
  })
  child.stderr.write('toast failed: ToastNotificationManager unavailable\r\n')
  child.emit('close', 1, null)
  const result = await pending
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'exit-nonzero')
  assert.equal(result.code, 1)
  assert.match(result.detail, /ToastNotificationManager unavailable/)
})

test('toast: a hanging helper is killed at the timeout instead of hanging the update', async () => {
  const child = fakeChild()
  const result = await showToast('t', 'b', {
    platform: 'win32',
    scriptPath: 'C:/plugin/assets/win-toast.ps1',
    spawnImpl: () => child,
    timeoutMs: 30,
  })
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'timeout')
  assert.equal(child.killed, true)
  assert.ok(TOAST_TIMEOUT_MS >= 5000)
})

test('toast: spawn error and non-Windows never reject', async () => {
  const child = fakeChild()
  const pending = showToast('t', 'b', {
    platform: 'win32',
    scriptPath: 'C:/plugin/assets/win-toast.ps1',
    spawnImpl: () => child,
  })
  child.emit('error', new Error('ENOENT'))
  const spawnFailed = await pending
  assert.equal(spawnFailed.ok, false)
  assert.equal(spawnFailed.reason, 'spawn-failed')

  let called = false
  const unsupported = await showToast('t', 'b', {
    platform: 'linux',
    spawnImpl: () => {
      called = true
      return child
    },
  })
  assert.equal(unsupported.reason, 'unsupported-platform')
  assert.equal(called, false)
})

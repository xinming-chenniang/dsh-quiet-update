/**
 * 更新结果提示：自带 `assets/win-toast.ps1` 发 Windows toast，不依赖别的插件。
 *
 * 只借 Windows 自带组件（Windows PowerShell 5.1 + WinRT）。脚本成功送达时会在
 * stdout 打印 `toast shown appid=…`；只有退出码 0 且看到这一行才算成功。
 * 子进程不能 detached + stdio ignore：WinRT 的 Show() 那样会静默无效、退出码仍是 0。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const TOAST_TIMEOUT_MS = 15000
const MAX_CAPTURE = 4096
const BUNDLED_SCRIPT = fileURLToPath(new URL('../assets/win-toast.ps1', import.meta.url))

/** 插件自带的 toast 脚本；文件不在就返回 undefined。 */
export function resolveToastScript() {
  return existsSync(BUNDLED_SCRIPT) ? BUNDLED_SCRIPT : undefined
}

/** 绝对路径优先用系统自带的 Windows PowerShell 5.1；没有 SystemRoot 才退回 PATH。 */
export function defaultPowershellPath(env = process.env) {
  const root = env.SystemRoot || env.windir
  return root ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe'
}

export function toastArgs(script, title, body, hostExe) {
  return [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    script,
    '-Title',
    String(title ?? ''),
    '-Body',
    String(body ?? ''),
    '-HostExe',
    String(hostExe ?? ''),
  ]
}

function clip(value, max = 240) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function appendCapped(current, chunk) {
  if (current.length >= MAX_CAPTURE) return current
  return (current + String(chunk)).slice(0, MAX_CAPTURE)
}

/**
 * 把子进程的结果翻成统一对象。成功 = 退出码 0 且 stdout 有 `toast shown …`；
 * 仅 spawn 成功、或者退出码 0 但没这行，都算失败。
 */
export function evaluateToastResult({
  code = null,
  signal = null,
  stdout = '',
  stderr = '',
  timedOut = false,
  timeoutMs = TOAST_TIMEOUT_MS,
  spawnError = null,
} = {}) {
  if (spawnError) {
    return { ok: false, reason: 'spawn-failed', detail: clip(spawnError.message ?? spawnError) || 'spawn failed' }
  }
  if (timedOut) {
    return { ok: false, reason: 'timeout', detail: `toast helper did not finish within ${timeoutMs}ms` }
  }
  const text = String(stdout ?? '')
  const shown = /^toast shown(?:\s+appid=(.*))?\s*$/m.exec(text)
  const detail = clip(stderr) || clip(text) || (code === null ? 'helper was terminated' : `helper exited with code ${code}`)
  if (code === 0 && shown) {
    return { ok: true, appid: (shown[1] ?? '').trim() || null }
  }
  if (code === 0) {
    return { ok: false, reason: 'no-confirmation', detail }
  }
  return {
    ok: false,
    reason: 'exit-nonzero',
    code,
    ...(signal ? { signal } : {}),
    detail,
  }
}

/**
 * 发一条 Windows toast。异步等 helper 退出后再返回；永不 reject。
 *
 * options 是给单测留的注入点（platform / scriptPath / powershellPath / hostExe /
 * spawnImpl / timeoutMs）；正常调用只传 title、body。
 */
export function showToast(title, body, options = {}) {
  const platform = options.platform ?? process.platform
  if (platform !== 'win32') {
    return Promise.resolve({ ok: false, reason: 'unsupported-platform' })
  }
  const script = options.scriptPath ?? resolveToastScript()
  if (script === undefined) {
    return Promise.resolve({ ok: false, reason: 'script-missing' })
  }

  const powershell = options.powershellPath ?? defaultPowershellPath()
  const hostExe = options.hostExe ?? process.execPath
  const args = toastArgs(script, title, body, hostExe)
  const spawnImpl = options.spawnImpl ?? spawn
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : TOAST_TIMEOUT_MS

  let child
  try {
    child = spawnImpl(powershell, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: false,
    })
  } catch (error) {
    return Promise.resolve(evaluateToastResult({ spawnError: error }))
  }
  if (!child || typeof child.on !== 'function') {
    return Promise.resolve({ ok: false, reason: 'spawn-failed', detail: 'spawn did not return a child process' })
  }

  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let done = false
    const finish = (result) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      try {
        child.kill?.()
      } catch {
        // 已经退出就无所谓。
      }
      finish(evaluateToastResult({ stdout, stderr, timedOut: true, timeoutMs }))
    }, timeoutMs)
    timer.unref?.()

    child.stdout?.setEncoding?.('utf8')
    child.stderr?.setEncoding?.('utf8')
    child.stdout?.on?.('data', (chunk) => {
      stdout = appendCapped(stdout, chunk)
    })
    child.stderr?.on?.('data', (chunk) => {
      stderr = appendCapped(stderr, chunk)
    })
    child.on('error', (error) => finish(evaluateToastResult({ spawnError: error })))
    child.on('close', (code, signal) => finish(evaluateToastResult({ code, signal, stdout, stderr })))
  })
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_CONFIG } from '../lib/config.js'
import { buildStartToast, buildToast, startRun } from '../lib/run.js'

function makeContext({ busy = false, lock = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-quiet-update-run-'))
  const calls = { updateBundle: [], installBundle: [] }
  if (lock) writeFileSync(join(dir, 'package.json.lock'), String(process.pid))
  const pm = {
    profile: { dir },
    async listBundles() {
      return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
    },
    async listVersions() {
      return { status: 'listed', versions: [{ version: '1.1.0', prerelease: false }] }
    },
    async updateBundle(name, version) {
      calls.updateBundle.push({ name, version })
      return { from: '1.0.0', to: version, step: 'install', result: { changed: true, application: 'applied' } }
    },
    async installBundle(spec) {
      calls.installBundle.push(spec)
      return { application: 'applied' }
    },
  }
  const ctx = {
    get(name) {
      if (name === 'pluginManager') return pm
      if (name === 'agents') return { list: () => (busy ? [{ id: 'a1', status: 'running' }] : []) }
      if (name === 'profileContext') return { dir }
      return undefined
    },
  }
  const cleanup = () => rmSync(dir, { recursive: true, force: true })
  return { dir, ctx, calls, cleanup }
}

const silent = { ...DEFAULT_CONFIG, skip: [], toast: false, dryRun: true }

test('run: dry run reports would-update and never installs', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    const result = await startRun(ctx, silent, { trigger: 'tool', dryRun: true })
    assert.equal(result.status, 'dry-run')
    assert.equal(result.checked, 1)
    assert.deepEqual(result.results.map((item) => item.application), ['would-update'])
    assert.equal(calls.updateBundle.length, 0)
    assert.equal(existsSync(join(dir, '.dsh-quiet-update', 'state.json')), true)
  } finally {
    cleanup()
  }
})

test('run: real run updates through the manager and records it', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false })
    assert.equal(result.status, 'ok')
    assert.deepEqual(calls.updateBundle, [{ name: 'demo-plugin', version: '1.1.0' }])
    assert.equal(result.results[0].application, 'applied')
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.equal(state.lastRun.results[0].to, '1.1.0')
    assert.deepEqual(state.inProgress, [])
  } finally {
    cleanup()
  }
})

test('run: default config updates for real without any opt-in', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    const config = { ...DEFAULT_CONFIG, skip: [], toast: false }
    assert.equal(config.dryRun, false)
    const result = await startRun(ctx, config, { trigger: 'startup' })
    assert.equal(result.status, 'ok')
    assert.equal(result.dryRun, false)
    assert.deepEqual(calls.updateBundle, [{ name: 'demo-plugin', version: '1.1.0' }])
  } finally {
    cleanup()
  }
})

test('run: user config file can turn dryRun off', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    mkdirSync(join(dir, '.dsh-quiet-update'), { recursive: true })
    writeFileSync(join(dir, '.dsh-quiet-update', 'config.json'), JSON.stringify({ dryRun: false }))
    const result = await startRun(ctx, silent, { trigger: 'tool' })
    assert.equal(result.dryRun, false)
    assert.equal(calls.updateBundle.length, 1)
  } finally {
    cleanup()
  }
})

test('run: a running agent skips the run', async () => {
  const { ctx, calls, cleanup } = makeContext({ busy: true })
  try {
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool' })
    assert.equal(result.status, 'skipped')
    assert.equal(result.reason, 'agents-running')
    assert.equal(calls.updateBundle.length, 0)
  } finally {
    cleanup()
  }
})

test('run: a live profile lock skips the run', async () => {
  const { ctx, calls, cleanup } = makeContext({ lock: true })
  try {
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool' })
    assert.equal(result.status, 'skipped')
    assert.equal(result.reason, 'profile-locked')
    assert.equal(calls.updateBundle.length, 0)
  } finally {
    cleanup()
  }
})

test('toast: a real update says the new versions take effect on the next start', () => {
  const note = buildToast({
    results: [
      { name: 'demo-plugin', from: '1.0.0', to: '1.1.0', application: 'applied' },
      { name: 'other-plugin', from: '2.0.0', to: '2.1.0', application: 'restart-required' },
      { name: 'up-to-date', from: '3.0.0', to: null, application: 'skipped' },
    ],
    restartRequired: false,
  })
  assert.match(note.title, /已更新 2 个/)
  assert.match(note.title, /下次启动后生效/)
  assert.doesNotMatch(note.title, /重启/)
  assert.match(note.body, /demo-plugin 1\.0\.0 → 1\.1\.0/)
  assert.match(note.body, /下次启动 DeepSeek Harness 后新版本才会加载/)
  assert.match(note.body, /在此之前可能仍在跑旧代码/)
  assert.doesNotMatch(note.body, /重启/)
})

test('toast: a restart-required run uses the same next-start wording', () => {
  const note = buildToast({
    results: [{ name: 'a', from: '1.0.0', to: '1.1.0', application: 'restart-required' }],
    restartRequired: true,
  })
  assert.match(note.title, /下次启动后生效/)
  assert.doesNotMatch(note.title, /重启/)
  assert.match(note.body, /下次启动 DeepSeek Harness 后新版本才会生效/)
  assert.doesNotMatch(note.body, /重启/)
})

test('toast: failures are reported alongside the updates', () => {
  const note = buildToast({
    results: [
      { name: 'a', from: '1.0.0', to: '1.1.0', application: 'applied' },
      { name: 'b', from: '2.0.0', to: '2.1.0', application: 'failed' },
    ],
  })
  assert.match(note.body, /1 个更新失败/)
})

test('toast: nothing changed means no reminder', () => {
  assert.equal(buildToast({ results: [] }), null)
  assert.equal(buildToast({ results: [{ name: 'a', application: 'would-update' }] }), null)
  assert.equal(buildToast({ results: [{ name: 'a', application: 'skipped' }], candidates: 3 }), null)
  assert.equal(buildToast({ results: [{ name: 'a', application: 'failed' }] }), null)
})

test('run: nothing to install stays completely silent', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    // 候选存在、但没有兼容版本 → 不该发任何提醒，连日志里都不该有 toast 事件。
    ctx.get = (name) => {
      if (name === 'pluginManager') {
        return {
          profile: { dir },
          async listBundles() {
            return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
          },
          async listVersions() {
            return { status: 'listed', versions: [] }
          },
          async updateBundle() {
            throw new Error('must not install when no version is available')
          },
        }
      }
      if (name === 'agents') return { list: () => [] }
      if (name === 'profileContext') return { dir }
      return undefined
    }
    const result = await startRun(ctx, { ...silent, toast: true, dryRun: false }, { trigger: 'tool', dryRun: false })
    assert.equal(result.status, 'ok')
    assert.equal(result.results[0].application, 'skipped')
    const log = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
    assert.doesNotMatch(log, /"event":"toast-/)
    assert.doesNotMatch(log, /"event":"update-started"/)
  } finally {
    cleanup()
  }
})

test('toast: the start reminder tells the user not to open a session', () => {
  const note = buildStartToast([
    { name: 'ds-harness-remote', from: '0.6.4', to: '0.6.5' },
    { name: 'dsh-context', from: '0.73.3', to: '0.84.1' },
  ])
  assert.match(note.title, /开始安装 2 个/)
  assert.match(note.body, /ds-harness-remote 0\.6\.4 → 0\.6\.5/)
  assert.match(note.body, /先别开新会话/)
  assert.match(note.body, /1–2 分钟/)
  assert.match(note.body, /下次启动 DSH 即生效/)
  assert.doesNotMatch(note.body, /重启/)
})

test('toast: the start reminder folds long lists', () => {
  const planned = Array.from({ length: 8 }, (_, index) => ({ name: `p${index}`, from: '1.0.0', to: '1.1.0' }))
  const note = buildStartToast(planned)
  assert.match(note.body, /…另有 2 个/)
})

test('toast: no planned update means no start reminder', () => {
  assert.equal(buildStartToast([]), null)
  assert.equal(buildStartToast(undefined), null)
})

test('run: a real run logs update-started before installing', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false })
    const log = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
    assert.match(log, /"event":"update-started"/)
    assert.match(log, /"count":1/)
  } finally {
    cleanup()
  }
})

test('run: keeps the manager restart reason for the reminder and state', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    ctx.get = (name) => {
      if (name === 'pluginManager') {
        return {
          profile: { dir },
          async listBundles() {
            return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
          },
          async listVersions() {
            return { status: 'listed', versions: [{ version: '1.1.0' }] }
          },
          async updateBundle() {
            return {
              from: '1.0.0',
              to: '1.1.0',
              step: 'install',
              result: { changed: true, application: 'restart-required', restartReason: 'module-comparison' },
            }
          },
        }
      }
      if (name === 'agents') return { list: () => [] }
      if (name === 'profileContext') return { dir }
      return undefined
    }
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false })
    assert.equal(result.restartRequired, true)
    assert.equal(result.results[0].restartReason, 'module-comparison')
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.equal(state.lastRun.results[0].restartReason, 'module-comparison')
  } finally {
    cleanup()
  }
})

test('run: a failed install rolls back to the previous version', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    ctx.get = (name) => {
      if (name === 'pluginManager') {
        return {
          profile: { dir },
          async listBundles() {
            return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
          },
          async listVersions() {
            return { status: 'listed', versions: [{ version: '1.1.0' }] }
          },
          async updateBundle(name, version) {
            calls.updateBundle.push({ name, version })
            // 先删后装：remove 成功、install 失败，包就停在被删掉的状态。
            return { from: '1.0.0', to: version, step: 'install', result: { changed: false, application: 'failed' } }
          },
          async installBundle(spec) {
            calls.installBundle.push(spec)
            return { result: { application: 'applied' } }
          },
        }
      }
      if (name === 'agents') return { list: () => [] }
      if (name === 'profileContext') return { dir }
      return undefined
    }
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false })
    assert.equal(result.results[0].application, 'failed')
    assert.deepEqual(calls.installBundle, ['demo-plugin@1.0.0'])
    assert.deepEqual(result.repaired, [{ name: 'demo-plugin', action: 'rollback', version: '1.0.0' }])
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.deepEqual(state.inProgress, [])
  } finally {
    cleanup()
  }
})

test('run: a failed rollback keeps the entry for the next startup to repair', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    ctx.get = (name) => {
      if (name === 'pluginManager') {
        return {
          profile: { dir },
          async listBundles() {
            return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
          },
          async listVersions() {
            return { status: 'listed', versions: [{ version: '1.1.0' }] }
          },
          async updateBundle() {
            return { from: '1.0.0', to: '1.1.0', step: 'install', result: { changed: false, application: 'failed' } }
          },
          async installBundle() {
            throw new Error('registry unreachable')
          },
        }
      }
      if (name === 'agents') return { list: () => [] }
      if (name === 'profileContext') return { dir }
      return undefined
    }
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false })
    assert.equal(result.repaired[0].action, 'rollback-failed')
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.equal(state.inProgress.length, 1)
    assert.equal(state.inProgress[0].name, 'demo-plugin')
    assert.equal(state.inProgress[0].from, '1.0.0')
  } finally {
    cleanup()
  }
})

test('run: an agent that starts while versions are checked defers the whole round', async () => {
  const { dir, ctx, calls, cleanup } = makeContext()
  try {
    let busy = false
    const originalGet = ctx.get
    ctx.get = (name) => {
      if (name === 'agents') return { list: () => (busy ? [{ id: 'auto-resumed', status: 'running' }] : []) }
      return originalGet(name)
    }
    const pm = originalGet('pluginManager')
    const listVersions = pm.listVersions
    // 版本查询期间自动续跑恢复的会话开始跑 Turn。
    pm.listVersions = async (...args) => {
      busy = true
      return listVersions(...args)
    }
    const result = await startRun(ctx, { ...silent, dryRun: false, toast: true }, { trigger: 'startup', dryRun: false })
    assert.equal(result.status, 'skipped')
    assert.equal(result.reason, 'agents-running')
    assert.equal(result.deferred, 1)
    assert.equal(calls.updateBundle.length, 0)
    assert.deepEqual(result.results.map((item) => item.application), ['skipped'])
    assert.equal(result.results[0].step, 'pre-install')
    assert.equal(result.results[0].error, 'agents-running')
    const log = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
    assert.doesNotMatch(log, /"event":"update-started"/)
    assert.doesNotMatch(log, /"event":"toast-/)
    assert.match(log, /"event":"install-deferred"/)
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.deepEqual(state.inProgress, [])
    assert.equal(state.lastRun.deferred, 1)
  } finally {
    cleanup()
  }
})

test('run: an agent that starts after the first install defers only the remaining packages', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    const calls = { updateBundle: [] }
    let busy = false
    ctx.get = (name) => {
      if (name === 'pluginManager') {
        return {
          profile: { dir },
          async listBundles() {
            return [
              { name: 'first-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' },
              { name: 'second-plugin', update: 'registry', installed: true, enabled: true, version: '2.0.0' },
            ]
          },
          async listVersions(name) {
            return { status: 'listed', versions: [{ version: name === 'first-plugin' ? '1.1.0' : '2.1.0' }] }
          },
          async updateBundle(name, version) {
            calls.updateBundle.push({ name, version })
            // 第一个包刚装完，自动续跑的会话开始跑 Turn。
            busy = true
            return {
              from: name === 'first-plugin' ? '1.0.0' : '2.0.0',
              to: version,
              step: 'install',
              result: { changed: true, application: 'applied' },
            }
          },
        }
      }
      if (name === 'agents') return { list: () => (busy ? [{ id: 'auto-resumed', status: 'running' }] : []) }
      if (name === 'profileContext') return { dir }
      return undefined
    }
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'startup', dryRun: false })
    assert.equal(result.status, 'ok')
    assert.equal(result.reason, 'updates-deferred')
    assert.equal(result.deferred, 1)
    assert.deepEqual(calls.updateBundle, [{ name: 'first-plugin', version: '1.1.0' }])
    assert.deepEqual(result.results.map((item) => [item.name, item.application]), [
      ['first-plugin', 'applied'],
      ['second-plugin', 'skipped'],
    ])
    assert.equal(result.results[1].error, 'agents-running')
    const state = JSON.parse(readFileSync(join(dir, '.dsh-quiet-update', 'state.json'), 'utf8'))
    assert.deepEqual(state.inProgress, [])
    assert.equal(state.lastRun.deferred, 1)
  } finally {
    cleanup()
  }
})

test('run: force bypasses the per-install busy re-check', async () => {
  const { ctx, calls, cleanup } = makeContext({ busy: true })
  try {
    const result = await startRun(ctx, { ...silent, dryRun: false }, { trigger: 'tool', dryRun: false, force: true })
    assert.equal(result.status, 'ok')
    assert.equal(result.deferred, 0)
    assert.equal(calls.updateBundle.length, 1)
  } finally {
    cleanup()
  }
})

test('toast: an update logs toast-sent only with the delivered confirmation (appid included)', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    const calls = []
    const toastImpl = (title, body) => {
      calls.push({ title, body })
      return Promise.resolve({ ok: true, appid: 'electron.app.DeepSeek Harness' })
    }
    const result = await startRun(
      ctx,
      { ...silent, dryRun: false, toast: true, toastOnStart: false },
      { trigger: 'tool', dryRun: false, toastImpl },
    )
    assert.equal(result.status, 'ok')
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(calls.length, 1)
    assert.match(calls[0].title, /已更新 1 个，下次启动后生效/)
    const events = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const sent = events.find((event) => event.event === 'toast-sent')
    assert.deepEqual(
      { toast: sent?.toast, changed: sent?.changed, appid: sent?.appid },
      { toast: 'updated', changed: 1, appid: 'electron.app.DeepSeek Harness' },
    )
    assert.equal(events.some((event) => event.event === 'toast-failed' || event.event === 'toast-unavailable'), false)
  } finally {
    cleanup()
  }
})

test('toast: a failed helper is logged as toast-failed and never as toast-sent', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    const toastImpl = () => Promise.resolve({ ok: false, reason: 'exit-nonzero', code: 1, detail: 'toast failed: boom' })
    const result = await startRun(
      ctx,
      { ...silent, dryRun: false, toast: true, toastOnStart: false },
      { trigger: 'tool', dryRun: false, toastImpl },
    )
    assert.equal(result.status, 'ok')
    await new Promise((resolve) => setImmediate(resolve))
    const events = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const failed = events.find((event) => event.event === 'toast-failed')
    assert.deepEqual(
      { toast: failed?.toast, reason: failed?.reason, code: failed?.code, detail: failed?.detail },
      { toast: 'updated', reason: 'exit-nonzero', code: 1, detail: 'toast failed: boom' },
    )
    assert.equal(events.some((event) => event.event === 'toast-sent'), false)
  } finally {
    cleanup()
  }
})

test('toast: start reminder is awaited through the same confirmation path', async () => {
  const { dir, ctx, cleanup } = makeContext()
  try {
    const calls = []
    const toastImpl = (title, body) => {
      calls.push({ title, body })
      return Promise.resolve({ ok: true, appid: 'electron.app.DeepSeek Harness' })
    }
    const result = await startRun(
      ctx,
      { ...silent, dryRun: false, toast: true, toastOnStart: true },
      { trigger: 'tool', dryRun: false, toastImpl },
    )
    assert.equal(result.status, 'ok')
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(calls.length, 2)
    assert.match(calls[0].title, /开始安装 1 个/)
    assert.match(calls[1].title, /已更新 1 个，下次启动后生效/)
    const events = readFileSync(join(dir, '.dsh-quiet-update', 'log.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const sent = events.filter((event) => event.event === 'toast-sent').map((event) => event.toast)
    assert.deepEqual(sent, ['start', 'updated'])
  } finally {
    cleanup()
  }
})

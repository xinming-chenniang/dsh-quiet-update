import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_CONFIG } from '../lib/config.js'
import {
  abortNotice,
  beginNotice,
  currentNotice,
  dismissNotice,
  finishNotice,
  markNoticeItem,
  resetNotice,
} from '../lib/notice.js'
import { NOTICE_ROUTE, ROUTE_PREFIX, createNoticeHandler, registerNoticeRoute } from '../lib/route.js'
import { startRun } from '../lib/run.js'

function fakeRes() {
  const res = { status: 0, headers: null, body: '' }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers }
  res.end = (chunk) => { res.body += chunk ?? '' }
  res.json = () => JSON.parse(res.body)
  return res
}

function fakeReq({ method = 'GET', url = NOTICE_ROUTE, origin, host = '127.0.0.1:51318', remoteAddress = '127.0.0.1' } = {}) {
  return {
    method,
    url,
    headers: { host, ...(origin === undefined ? {} : { origin }) },
    socket: { remoteAddress },
  }
}

test('notice: begin → mark → finish → dismiss lifecycle', () => {
  resetNotice()
  assert.equal(currentNotice(), null)
  const seq = beginNotice([
    { name: 'a', from: '1.0.0', to: '1.1.0' },
    { name: 'b', from: '2.0.0', to: '2.1.0' },
    { name: 'c', from: '3.0.0', to: '3.1.0' },
  ], { profileDir: 'P' })
  const live = currentNotice('P')
  assert.equal(live.phase, 'updating')
  assert.equal(live.total, 3)
  assert.deepEqual(live.items.map((i) => i.status), ['pending', 'pending', 'pending'])

  markNoticeItem('a', 'applied')
  assert.equal(currentNotice('P').changed, 1)
  assert.equal(currentNotice('P').items[0].status, 'done')

  // 另一轮/别的 profile 看不到；传 P 才看到。
  assert.equal(currentNotice('other'), null)

  finishNotice(seq, {
    restartRequired: true,
    results: [
      { name: 'a', application: 'applied' },
      { name: 'b', application: 'failed' },
    ],
  })
  const done = currentNotice('P')
  assert.equal(done.phase, 'done')
  assert.equal(done.changed, 1)
  assert.equal(done.failed, 1)
  assert.equal(done.deferred, 1) // c 没轮到 → deferred
  assert.equal(done.restartRequired, true)
  assert.equal(done.error, null)

  assert.equal(dismissNotice(seq - 1), false, 'stale seq must not dismiss the current notice')
  assert.equal(dismissNotice(seq), true)
  assert.equal(currentNotice('P'), null)
  resetNotice()
})

test('notice: a stale finish does not rewrite the current notice; abort marks an error', () => {
  resetNotice()
  const oldSeq = beginNotice([{ name: 'a', from: '1', to: '2' }])
  const seq = beginNotice([{ name: 'b', from: '1', to: '2' }])
  assert.notEqual(seq, oldSeq)
  finishNotice(oldSeq, { results: [{ name: 'a', application: 'applied' }] })
  assert.equal(currentNotice().phase, 'updating')
  assert.equal(currentNotice().items[0].name, 'b')

  abortNotice({ message: 'boom' })
  const cur = currentNotice()
  assert.equal(cur.phase, 'done')
  assert.equal(cur.error, 'boom')
  resetNotice()
})

test('notice: empty planned list opens nothing', () => {
  resetNotice()
  assert.equal(beginNotice([]), null)
  assert.equal(beginNotice(undefined), null)
  assert.equal(currentNotice(), null)
})

test('route: GET returns the current notice; POST dismisses it; stale seq is 409', async () => {
  resetNotice()
  const dir = mkdtempSync(join(tmpdir(), 'dsh-quiet-update-route-'))
  const ctx = { get: (name) => (name === 'profileContext' ? { dir } : undefined) }
  const handler = createNoticeHandler(ctx)
  try {
    const empty = fakeRes()
    await handler(fakeReq(), empty, { principal: { kind: 'owner' } })
    assert.equal(empty.status, 200)
    assert.deepEqual(empty.json(), { ok: true, notice: null })

    const seq = beginNotice([{ name: 'demo', from: '1.0.0', to: '1.1.0' }], { profileDir: dir })
    const live = fakeRes()
    await handler(fakeReq(), live, { principal: { kind: 'owner' } })
    assert.equal(live.status, 200)
    assert.equal(live.headers['cache-control'], 'no-store')
    assert.equal(live.json().notice.seq, seq)
    assert.equal(live.json().notice.phase, 'updating')

    const stale = fakeRes()
    await handler(fakeReq({ method: 'POST', url: `${NOTICE_ROUTE}?seq=${seq + 9}` }), stale, { principal: { kind: 'owner' } })
    assert.equal(stale.status, 409)
    assert.equal(currentNotice(dir).seq, seq)

    const dismissed = fakeRes()
    await handler(fakeReq({ method: 'POST', url: `${NOTICE_ROUTE}?seq=${seq}` }), dismissed, { principal: { kind: 'owner' } })
    assert.equal(dismissed.status, 200)
    assert.deepEqual(dismissed.json(), { ok: true, dismissed: true })
    assert.equal(currentNotice(dir), null)
  } finally {
    resetNotice()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('route: rejects missing peer, non-loopback, cross-origin and wrong methods', async () => {
  resetNotice()
  const dir = mkdtempSync(join(tmpdir(), 'dsh-quiet-update-route-guard-'))
  const ctx = { get: (name) => (name === 'profileContext' ? { dir } : undefined) }
  const handler = createNoticeHandler(ctx)
  try {
    const peer = { principal: { kind: 'owner' } }
    const noPeer = fakeRes()
    await handler(fakeReq(), noPeer, undefined)
    assert.equal(noPeer.status, 401)

    const remote = fakeRes()
    await handler(fakeReq({ remoteAddress: '192.168.1.20' }), remote, peer)
    assert.equal(remote.status, 403)
    assert.equal(remote.json().code, 'forbidden')

    const cross = fakeRes()
    await handler(fakeReq({ origin: 'http://evil.example' }), cross, peer)
    assert.equal(cross.status, 403)
    assert.equal(cross.json().code, 'cross-origin')

    const sameOrigin = fakeRes()
    await handler(fakeReq({ origin: 'http://127.0.0.1:51318' }), sameOrigin, peer)
    assert.equal(sameOrigin.status, 200)

    const put = fakeRes()
    await handler(fakeReq({ method: 'PUT' }), put, peer)
    assert.equal(put.status, 405)
  } finally {
    resetNotice()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('route: registerNoticeRoute registers under the plugin prefix and cleans up through ctx.effect', () => {
  const routes = []
  let effectDispose
  const ctx = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => { routes.pop() }
      },
    },
    effect(fn) { effectDispose = fn() },
  }
  assert.equal(registerNoticeRoute(ctx), true)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, NOTICE_ROUTE)
  assert.equal(NOTICE_ROUTE, `${ROUTE_PREFIX}/notice`)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].auth, 'required')
  assert.equal(typeof routes[0].handler, 'function')
  effectDispose()
  assert.equal(routes.length, 0)
  // 没有 webServer 的宿主不算错，只是没有提醒框路由。
  assert.equal(registerNoticeRoute({}), false)
})

function makeContext({ onUpdate } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-quiet-update-notice-'))
  const pm = {
    profile: { dir },
    async listBundles() {
      return [{ name: 'demo-plugin', update: 'registry', installed: true, enabled: true, version: '1.0.0' }]
    },
    async listVersions() {
      return { status: 'listed', versions: [{ version: '1.1.0', prerelease: false }] }
    },
    async updateBundle(name, version) {
      if (typeof onUpdate === 'function') onUpdate()
      return { from: '1.0.0', to: version, step: 'install', result: { changed: true, application: 'applied' } }
    },
    async installBundle() { return { application: 'applied' } },
  }
  const ctx = {
    get(name) {
      if (name === 'pluginManager') return pm
      if (name === 'profileContext') return { dir }
      if (name === 'agents') return { list: () => [] }
      return undefined
    },
  }
  return { dir, ctx, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('run: the in-DSH notice is visible while installing and turns into a done/restart notice', async () => {
  resetNotice()
  const snapshots = []
  const { dir, ctx, cleanup } = makeContext({
    onUpdate: () => snapshots.push(currentNotice(dir)),
  })
  try {
    const config = { ...DEFAULT_CONFIG, skip: [], dryRun: false }
    const result = await startRun(ctx, config, { trigger: 'tool', dryRun: false })
    assert.equal(result.status, 'ok')
    assert.equal(snapshots.length, 1)
    assert.equal(snapshots[0].phase, 'updating', 'during updateBundle the notice must already be visible')
    assert.equal(snapshots[0].items[0].status, 'pending')

    const done = currentNotice(dir)
    assert.equal(done.phase, 'done')
    assert.equal(done.changed, 1)
    assert.equal(done.items[0].status, 'done')
    assert.equal(done.restartRequired, false)
  } finally {
    resetNotice()
    cleanup()
  }
})

test('run: banner:false or dry run never opens a notice', async () => {
  resetNotice()
  const { dir, ctx, cleanup } = makeContext()
  try {
    await startRun(ctx, { ...DEFAULT_CONFIG, skip: [], dryRun: true }, { trigger: 'tool', dryRun: true })
    assert.equal(currentNotice(dir), null, 'dry run changes nothing, so no notice')

    await startRun(ctx, { ...DEFAULT_CONFIG, skip: [], dryRun: false, banner: false }, { trigger: 'tool', dryRun: false })
    assert.equal(currentNotice(dir), null, 'banner:false opts out of the in-DSH notice')
  } finally {
    resetNotice()
    cleanup()
  }
})

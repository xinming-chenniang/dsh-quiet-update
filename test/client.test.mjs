import { test } from 'node:test'
import assert from 'node:assert/strict'

test('client: registers the persistent notice in shell.overlay', async () => {
  let definition
  globalThis.window = { __ModuleLoader__: { load(def) { definition = def } } }
  try {
    await import('../lib/client.js')
    assert.equal(definition.id, 'dsh-quiet-update')
    const fakeReact = { createElement() {}, useState() {}, useEffect() {}, useRef() {} }
    const plugin = definition.factory((name) => {
      assert.equal(name, 'react')
      return fakeReact
    })
    assert.deepEqual(plugin.inject, ['slots'])

    let registered = null
    let disposed = false
    let cleanup
    const ctx = {
      slots: {
        inject(slot, callback) {
          assert.equal(slot, 'shell.overlay')
          const dispose = callback()
          return () => { dispose?.(); disposed = true }
        },
        register(meta, Component) {
          registered = { meta, Component }
          return () => { registered.disposed = true }
        },
      },
      effect(fn) { cleanup = fn() },
    }
    plugin.apply(ctx)
    assert.equal(registered.meta.name, 'shell.overlay')
    assert.equal(registered.meta.id, 'quiet-update.notice')
    assert.equal(typeof registered.Component, 'function')
    cleanup()
    assert.equal(registered.disposed, true, 'ctx.effect cleans up the slot registration')
    assert.equal(disposed, true)

    const internals = plugin.__internals
    assert.equal(internals.ROUTE, '/__dsh-quiet-update/notice')
    assert.equal(internals.fill('{n} 个 / {n}', { n: 3 }), '3 个 / 3')
    assert.match(internals.ZH.updatingHint, /先别开新会话/)
    assert.match(internals.ZH.doneHint, /重启/)
    assert.match(internals.EN.updatingHint, /Do not start a new conversation/)
  } finally {
    delete globalThis.window
  }
})

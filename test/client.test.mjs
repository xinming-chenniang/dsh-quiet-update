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
    assert.match(internals.ZH.updatingHint, /下次启动 DSH 即生效/)
    assert.match(internals.ZH.doneHint, /下次启动 DeepSeek Harness 后新版本才会加载/)
    assert.match(internals.ZH.doneTitle, /下次启动后生效/)
    // 用户要求：提醒文案不写“需要重启 / 建议重启”。
    assert.doesNotMatch(internals.ZH.doneTitle, /重启/)
    assert.doesNotMatch(internals.ZH.doneHint, /重启/)
    assert.doesNotMatch(internals.ZH.updatingHint, /重启/)
    assert.doesNotMatch(internals.EN.doneTitle, /restart/i)
    assert.doesNotMatch(internals.EN.doneHint, /restart/i)
    assert.doesNotMatch(internals.EN.updatingHint, /restart/i)
    assert.equal(internals.ZH.restartTitle, undefined)
    assert.match(internals.EN.updatingHint, /Do not start a new conversation/)
  } finally {
    delete globalThis.window
  }
})

function createHarness() {
  const hooks = []
  let cursor = 0
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) }
    },
    useState(initial) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial
      return [hooks[i], function (next) { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next }]
    },
    useRef(initial) {
      const i = cursor++
      if (!(i in hooks)) hooks[i] = { current: initial }
      return hooks[i]
    },
    useEffect() {
      // 静态渲染断言：不执行轮询副作用。
    },
  }
  return {
    hooks,
    React,
    render(Component) {
      cursor = 0
      return Component()
    },
  }
}

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  if (typeof node !== 'object') return
  visit(node)
  for (const child of node.children || []) walk(child, visit)
}

function nodes(tree, predicate) {
  const out = []
  walk(tree, function (node) { if (predicate(node)) out.push(node) })
  return out
}

test('client: notice shows 6 rows by default and expands to all rows on click', async () => {
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'zh-CN' }, configurable: true, writable: true })
  try {
    const harness = createHarness()
    let definition
    globalThis.window = { __ModuleLoader__: { load(def) { definition = def } } }
    await import('../lib/client.js?expand-test')
    const plugin = definition.factory(() => harness.React)

    let Component = null
    plugin.apply({
      slots: {
        inject(slot, callback) { return callback() },
        register(meta, component) { Component = component; return () => {} },
      },
      effect(fn) { fn() },
    })
    assert.equal(typeof Component, 'function')

    const items = Array.from({ length: 9 }, function (_, i) {
      return { name: 'pkg-' + (i + 1), from: '1.0.0', to: '2.0.0', status: 'done' }
    })
    const notice = { seq: 7, phase: 'done', total: 9, changed: 9, failed: 0, deferred: 0, items }
    harness.hooks[0] = notice

    const nameSpans = (tree) => nodes(tree, (n) => n.type === 'span' && n.props.key === 'name')
    const toggleButtons = (tree) => nodes(tree, (n) => n.type === 'button' && n.props.key === 'toggle')

    let tree = harness.render(Component)
    assert.equal(nameSpans(tree).length, 6, '默认只显示前 6 行')
    let toggle = toggleButtons(tree)
    assert.equal(toggle.length, 1)
    assert.equal(toggle[0].props['aria-expanded'], false)
    assert.equal(toggle[0].children.join(''), '展开全部 9 个')

    toggle[0].props.onClick()
    tree = harness.render(Component)
    assert.equal(nameSpans(tree).length, 9, '点击后显示全部 9 行')
    toggle = toggleButtons(tree)
    assert.equal(toggle[0].props['aria-expanded'], true)
    assert.equal(toggle[0].children.join(''), '收起')
    const list = nodes(tree, (n) => n.type === 'div' && n.props.id === 'dsh-quiet-update-items')[0]
    assert.equal(list.props.style.maxHeight, '48vh')
    assert.equal(list.props.style.overflowY, 'auto')

    toggle[0].props.onClick()
    tree = harness.render(Component)
    assert.equal(nameSpans(tree).length, 6, '再点一次收起回 6 行')

    toggle = toggleButtons(tree)
    toggle[0].props.onClick()
    harness.hooks[0] = { ...notice, seq: 8 }
    tree = harness.render(Component)
    assert.equal(nameSpans(tree).length, 6, '新一轮提醒（新 seq）重新默认收起')

    harness.hooks[0] = { ...notice, total: 3, changed: 3, items: items.slice(0, 3) }
    tree = harness.render(Component)
    assert.equal(nameSpans(tree).length, 3)
    assert.equal(toggleButtons(tree).length, 0, '不超过 6 个时不显示展开按钮')
  } finally {
    delete globalThis.window
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator)
    else delete globalThis.navigator
  }
})

/**
 * dsh-quiet-update —— 客户端半部：DSH 内**持续显示**的更新提醒框。
 *
 * 为什么不是 Windows toast：更新前要用户“先别开新会话”，而 toast 几秒就消失；
 * 这里把提醒放在 `shell.overlay`（全帧浮层，高于各列、不被滚动容器裁掉）里，
 * 安装期间常驻、带进度；完成后留在页面上直到用户点「知道了」。
 *
 * 数据来自宿主半部注册的同源路由 `GET /__dsh-quiet-update/notice`（见 lib/route.js）：
 * - `phase: 'updating'`：安装中 → 不可关闭、不自动消失；页面刷新后照常显示（状态在宿主进程里）；
 * - `phase: 'done'`：已更新 N 个/失败 → 提示「下次启动后生效」，可点「知道了」关闭；
 * - 没有更新 → 接口回 `notice: null` → 组件不渲染任何东西（完全静默）。
 *
 * 约束：只依赖平台种子模块 `react`；不读别的插件 DOM；组件外什么都不挂。
 */
window.__ModuleLoader__.load({
  id: 'dsh-quiet-update',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const ROUTE = '/__dsh-quiet-update/notice'
    const POLL_MS = 1200
    const MAX_ITEMS = 6

    const ZH = {
      updatingTitle: 'DSH 插件正在后台更新（{n} 个）',
      updatingHint: '约 1–2 分钟。这期间先别开新会话；装完后下次启动 DSH 即生效。',
      progress: '已安装 {done} / {total}',
      deferred: '{n} 个推迟到下次启动',
      doneTitle: 'DSH 插件已更新 {n} 个，下次启动后生效',
      doneHint: '下次启动 DeepSeek Harness 后新版本才会加载。',
      failedLine: '{n} 个更新失败，详见插件管理日志。',
      failedTitle: 'DSH 插件自动更新失败',
      failedHint: '本轮没有更新任何插件，详情见插件管理日志。',
      errorTitle: 'DSH 插件自动更新中断',
      errorHint: '后台更新意外中断，详情见插件管理日志。',
      dismiss: '知道了',
      expandAll: '展开全部 {n} 个',
      collapse: '收起',
      statusDone: '已安装',
      statusFailed: '失败',
      statusPending: '等待安装',
      statusDeferred: '推迟',
      statusSkipped: '跳过',
    }
    const EN = {
      updatingTitle: 'Updating {n} DSH plugin(s) in the background',
      updatingHint: 'About 1–2 minutes. Do not start a new conversation meanwhile; new versions take effect the next time you start DSH.',
      progress: 'Installed {done} / {total}',
      deferred: '{n} deferred to the next start',
      doneTitle: 'Updated {n} DSH plugin(s); effective on next start',
      doneHint: 'New versions load on the next DeepSeek Harness start.',
      failedLine: '{n} update(s) failed; see the plugin manager log.',
      failedTitle: 'DSH plugin auto-update failed',
      failedHint: 'No plugin was updated this run; see the plugin manager log for details.',
      errorTitle: 'DSH plugin auto-update was interrupted',
      errorHint: 'The background update stopped unexpectedly; see the plugin manager log.',
      dismiss: 'Dismiss',
      expandAll: 'Show all {n}',
      collapse: 'Show less',
      statusDone: 'installed',
      statusFailed: 'failed',
      statusPending: 'waiting',
      statusDeferred: 'deferred',
      statusSkipped: 'skipped',
    }

    const STATUS_GLYPH = { done: '✓', failed: '✗', pending: '…', skipped: '–', deferred: '·' }

    function pickStrings() {
      let lang = ''
      try {
        lang = String((typeof navigator !== 'undefined' && navigator.language) || (document.documentElement && document.documentElement.lang) || 'zh')
      } catch {
        lang = 'zh'
      }
      return lang.toLowerCase().startsWith('zh') ? ZH : EN
    }

    function fill(template, values) {
      let out = template
      for (const key of Object.keys(values)) out = out.split('{' + key + '}').join(String(values[key]))
      return out
    }

    const cardStyle = {
      position: 'fixed',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 1080,
      width: 'min(560px, calc(100vw - 24px))',
      boxSizing: 'border-box',
      padding: '12px 14px',
      borderRadius: '12px',
      background: 'var(--dsw-alias-bg-overlay)',
      color: 'var(--dsw-alias-label-primary)',
      border: '1px solid var(--dsw-alias-border-l2)',
      boxShadow: 'var(--dsw-shadow-lv3, 0 12px 32px rgba(0, 0, 0, .28))',
      fontSize: '13px',
      lineHeight: 1.5,
      fontFamily: 'inherit',
      textAlign: 'left',
      pointerEvents: 'auto',
    }

    function QuietUpdateNotice() {
      const [notice, setNotice] = React.useState(null)
      const [expandedSeq, setExpandedSeq] = React.useState(-1)
      const dismissedRef = React.useRef(-1)

      React.useEffect(function () {
        let alive = true
        let timer = null

        function schedule(delay) {
          if (!alive) return
          if (timer !== null) window.clearTimeout(timer)
          timer = window.setTimeout(poll, delay)
        }

        function poll() {
          timer = null
          if (!alive) return
          fetch(ROUTE, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
            .then(function (res) { return res.ok ? res.json() : null })
            .then(function (payload) {
              if (!alive) return
              const next = payload && payload.ok && payload.notice ? payload.notice : null
              if (next !== null && next.seq === dismissedRef.current) return
              setNotice(function (prev) {
                if (prev === null && next === null) return prev
                if (JSON.stringify(prev) === JSON.stringify(next)) return prev
                return next
              })
            })
            .catch(function () { /* 路由不可用或瞬时失败：保留上一次画面，下次再试 */ })
            .then(function () {
              schedule(document.visibilityState === 'hidden' ? POLL_MS * 5 : POLL_MS)
            })
        }

        function onVisibility() {
          if (document.visibilityState === 'visible') schedule(0)
        }

        poll()
        document.addEventListener('visibilitychange', onVisibility)
        return function () {
          alive = false
          if (timer !== null) window.clearTimeout(timer)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [])

      if (notice === null || typeof notice !== 'object') return null

      const s = pickStrings()
      const items = Array.isArray(notice.items) ? notice.items : []
      const updating = notice.phase === 'updating'
      const total = Number.isFinite(notice.total) ? notice.total : items.length
      const done = items.filter(function (item) { return item.status === 'done' }).length
      const changed = Number.isFinite(notice.changed) ? notice.changed : done
      const failed = Number.isFinite(notice.failed) ? notice.failed : 0
      const deferred = Number.isFinite(notice.deferred) ? notice.deferred : 0
      const expanded = expandedSeq === notice.seq

      let title
      let hint
      let accent = 'var(--dsw-alias-brand-primary)'
      if (updating) {
        title = fill(s.updatingTitle, { n: total })
        hint = s.updatingHint
      } else if (typeof notice.error === 'string' && notice.error !== '') {
        title = s.errorTitle
        hint = s.errorHint
        accent = 'var(--dsw-alias-state-error-primary)'
      } else if (changed > 0) {
        title = fill(s.doneTitle, { n: changed })
        hint = s.doneHint
        accent = notice.restartRequired === true ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)'
      } else {
        title = s.failedTitle
        hint = s.failedHint
        accent = 'var(--dsw-alias-state-error-primary)'
      }

      function dismiss() {
        const seq = notice.seq
        dismissedRef.current = seq
        setNotice(null)
        fetch(ROUTE + '?seq=' + encodeURIComponent(String(seq)), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        }).catch(function () { /* 关闭失败不影响本地隐藏；下一次轮询若还在会再显示 */ })
      }

      const header = h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', gap: '9px' } }, [
        updating
          ? h('span', {
              key: 'spin',
              'aria-hidden': 'true',
              style: {
                flex: 'none',
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                border: '2px solid var(--dsw-alias-border-l2)',
                borderTopColor: accent,
                boxSizing: 'border-box',
                display: 'inline-block',
                animation: 'dsh-qu-spin .9s linear infinite',
              },
            })
          : h('span', {
              key: 'dot',
              'aria-hidden': 'true',
              style: { flex: 'none', width: '8px', height: '8px', borderRadius: '50%', background: accent, display: 'inline-block' },
            }),
        h('div', { key: 'title', style: { flex: '1 1 auto', minWidth: 0, fontWeight: 600, fontSize: '13.5px', overflowWrap: 'anywhere' } }, title),
        updating
          ? null
          : h('button', {
              key: 'dismiss',
              type: 'button',
              onClick: dismiss,
              style: {
                flex: 'none',
                padding: '3px 10px',
                borderRadius: '8px',
                border: '1px solid var(--dsw-alias-border-l2)',
                background: 'transparent',
                color: 'var(--dsw-alias-label-primary)',
                font: 'inherit',
                fontSize: '12.5px',
                cursor: 'pointer',
              },
            }, s.dismiss),
      ])

      const visible = expanded ? items : items.slice(0, MAX_ITEMS)
      const rows = visible.map(function (item) {
        const status = typeof item.status === 'string' ? item.status : 'pending'
        const label = s['status' + status.charAt(0).toUpperCase() + status.slice(1)] || status
        const color = status === 'failed'
          ? 'var(--dsw-alias-state-error-primary)'
          : status === 'done'
            ? 'var(--dsw-alias-state-success-primary)'
            : 'var(--dsw-alias-label-secondary)'
        return h('div', { key: item.name, style: { display: 'flex', alignItems: 'baseline', gap: '8px', minWidth: 0 } }, [
          h('span', { key: 'name', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 } }, String(item.name)),
          h('span', { key: 'ver', style: { flex: 'none', color: 'var(--dsw-alias-label-secondary)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }, (item.from || '?') + ' → ' + (item.to || '?')),
          h('span', { key: 'st', title: label, 'aria-label': label, style: { flex: 'none', width: '14px', textAlign: 'center', color: color } }, STATUS_GLYPH[status] || '…'),
        ])
      })
      const listStyle = { marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12.5px' }
      if (expanded) {
        listStyle.maxHeight = '48vh'
        listStyle.overflowY = 'auto'
        listStyle.paddingRight = '4px'
      }
      const list = items.length === 0 ? null : h('div', { key: 'list', id: 'dsh-quiet-update-items', style: listStyle }, rows)
      const toggle = items.length > MAX_ITEMS
        ? h('button', {
            key: 'toggle',
            type: 'button',
            'aria-expanded': expanded,
            'aria-controls': 'dsh-quiet-update-items',
            onClick: function () { setExpandedSeq(expanded ? -1 : notice.seq) },
            style: {
              marginTop: '6px',
              padding: '2px 0',
              border: 'none',
              background: 'transparent',
              color: 'var(--dsw-alias-brand-primary)',
              font: 'inherit',
              fontSize: '12px',
              cursor: 'pointer',
              textAlign: 'left',
            },
          }, expanded ? s.collapse : fill(s.expandAll, { n: items.length }))
        : null

      const progressBar = updating
        ? h('div', { key: 'bar', style: { height: '4px', marginTop: '9px', borderRadius: '2px', background: 'var(--dsw-alias-border-l1)', overflow: 'hidden' } },
            h('div', { style: { height: '100%', width: Math.max(4, Math.round((100 * Math.min(done, total)) / Math.max(1, total))) + '%', background: accent, transition: 'width .3s ease' } }))
        : null

      const lines = []
      if (progressBar !== null) lines.push(progressBar)
      const foot = []
      if (updating) foot.push(fill(s.progress, { done: done, total: total }))
      if (deferred > 0) foot.push(fill(s.deferred, { n: deferred }))
      if (!updating && failed > 0) foot.push(fill(s.failedLine, { n: failed }))
      foot.push(hint)
      lines.push(h('div', { key: 'hint', style: { marginTop: '7px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' } }, foot.join(' · ')))

      return h('div', {
        role: 'status',
        'aria-live': 'polite',
        'data-dsh-quiet-update-notice': notice.phase,
        style: cardStyle,
      }, [
        h('style', { key: 'kf' }, '@keyframes dsh-qu-spin{to{transform:rotate(360deg)}}'),
        header,
        list,
        toggle,
        ...lines,
      ])
    }

    const plugin = {
      name: 'ui-dsh-quiet-update',
      inject: ['slots'],
      apply(ctx) {
        const dispose = ctx.slots.inject('shell.overlay', function () {
          return ctx.slots.register(
            { name: 'shell.overlay', id: 'quiet-update.notice', order: 5 },
            QuietUpdateNotice,
          )
        })
        if (typeof ctx.effect === 'function') ctx.effect(() => dispose, 'dsh-quiet-update: notice overlay')
      },
    }

    // 测试缝：只给 Node 测试取 helper，不改变运行时行为。
    plugin.__internals = { ROUTE, POLL_MS, ZH, EN, pickStrings, fill }

    return plugin
  },
})

/**
 * DSH 内持续提醒框的数据源。
 *
 * 这份状态只活在当前 Host 进程里，不进 state.json：
 * - 安装开始 → `phase: 'updating'`：提醒框常驻，告诉用户“约 1–2 分钟，先别开新会话”；
 * - 一轮结束 → `phase: 'done'`：提醒框留在页面上提示重启，直到用户点「知道了」；
 * - Host 重启后模块状态清零：新版本此时已经加载，不再需要提示重启。
 *
 * 客户端半部（lib/client.js）轮询 `GET /__dsh-quiet-update/notice` 拿同一份数据。
 */

/** 视为“磁盘上已经换了新版本”的 application（与 run.js 的 CHANGED_APPLICATIONS 一致）。 */
const CHANGED_APPLICATIONS = ['applied', 'restart-required', 'overridden']

/** @type {{ seq: number, notice: object | null }} */
let state = { seq: 0, notice: null }

/** 单测用：清空提醒状态。 */
export function resetNotice() {
  state = { seq: 0, notice: null }
}

function copyItems(planned) {
  const items = []
  for (const item of Array.isArray(planned) ? planned : []) {
    if (item === null || typeof item !== 'object' || typeof item.name !== 'string' || item.name === '') continue
    items.push({
      name: item.name,
      from: typeof item.from === 'string' ? item.from : String(item.from ?? ''),
      to: typeof item.to === 'string' ? item.to : String(item.to ?? ''),
      status: 'pending',
    })
  }
  return items
}

function recount(notice) {
  notice.changed = notice.items.filter((entry) => entry.status === 'done').length
  notice.failed = notice.items.filter((entry) => entry.status === 'failed').length
  notice.deferred = notice.items.filter((entry) => entry.status === 'deferred').length
}

/**
 * 开始安装：记下一份 `updating` 提醒并返回它的序号；没有可提醒的条目返回 null。
 * @param {Array<{name: string, from?: string, to?: string}>} planned
 * @param {{ profileDir?: string }} [options]
 */
export function beginNotice(planned, options = {}) {
  const items = copyItems(planned)
  if (items.length === 0) return null
  state.seq += 1
  const notice = {
    seq: state.seq,
    profileDir: typeof options.profileDir === 'string' ? options.profileDir : null,
    phase: 'updating',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    total: items.length,
    changed: 0,
    failed: 0,
    deferred: 0,
    restartRequired: false,
    error: null,
    items,
  }
  state.notice = notice
  return notice.seq
}

/** 每装完一个包更新对应的那一行（pending → done / failed / skipped）。 */
export function markNoticeItem(name, application) {
  const notice = state.notice
  if (notice === null || notice.phase !== 'updating') return
  const item = notice.items.find((entry) => entry.name === name)
  if (item === undefined) return
  item.status = CHANGED_APPLICATIONS.includes(application)
    ? 'done'
    : application === 'failed'
      ? 'failed'
      : 'skipped'
  recount(notice)
}

/**
 * 一轮结束：把提醒翻成 `done`，以 summary 为准校准每个包的最终状态。
 * 没轮到安装的条目（被推迟/因忙碌 break）记成 `deferred`。
 */
export function finishNotice(seq, summary) {
  const notice = state.notice
  if (notice === null || notice.seq !== seq || notice.phase !== 'updating') return
  const results = Array.isArray(summary?.results) ? summary.results : []
  for (const item of notice.items) {
    const result = results.find((entry) => entry?.name === item.name)
    if (result === undefined) continue
    if (CHANGED_APPLICATIONS.includes(result.application)) item.status = 'done'
    else if (result.application === 'failed') item.status = 'failed'
    else item.status = 'skipped'
  }
  for (const item of notice.items) {
    if (item.status === 'pending') item.status = 'deferred'
  }
  notice.phase = 'done'
  notice.finishedAt = new Date().toISOString()
  notice.restartRequired = summary?.restartRequired === true
  notice.error = null
  recount(notice)
}

/** 流水线中途抛了意外错误：别让提醒框永远卡在“正在更新”。 */
export function abortNotice(error) {
  const notice = state.notice
  if (notice === null || notice.phase !== 'updating') return
  notice.phase = 'done'
  notice.finishedAt = new Date().toISOString()
  notice.error = typeof error?.message === 'string' && error.message !== '' ? error.message : String(error ?? 'update-failed')
}

/** 用户点「知道了」：同一条提醒隐藏；新一轮（新 seq）会重新出现。返回是否命中。 */
export function dismissNotice(seq) {
  const notice = state.notice
  if (notice === null) return false
  if (seq !== undefined && seq !== notice.seq) return false
  state.notice = null
  return true
}

/**
 * 给 HTTP 路由的 JSON 视图（拷贝，调用方改不到内部状态）。
 * 传了 profileDir 时只返回属于该 profile 的提醒，避免测试或多 profile 串台。
 */
export function currentNotice(profileDir) {
  const notice = state.notice
  if (notice === null) return null
  if (profileDir !== undefined && notice.profileDir !== null && notice.profileDir !== profileDir) return null
  return {
    seq: notice.seq,
    phase: notice.phase,
    startedAt: notice.startedAt,
    finishedAt: notice.finishedAt,
    total: notice.total,
    changed: notice.changed,
    failed: notice.failed,
    deferred: notice.deferred,
    restartRequired: notice.restartRequired,
    error: notice.error,
    items: notice.items.map((item) => ({ ...item })),
  }
}

/**
 * DSH 内持续提醒框的 HTTP 路由：
 *   GET  /__dsh-quiet-update/notice         → { ok, notice: {...} | null }
 *   POST /__dsh-quiet-update/notice?seq=N   → 关闭第 N 条提醒 { ok, dismissed }
 *
 * 只服务本机页面。准入照 dsh-button 1.4.1 的判据：
 *   - 新宿主：路由声明 `auth: 'required'`，WebServer 在 handler 之前完成 DSH 的
 *     Host/Origin 栅栏与浏览器凭证检查，通过时把 Peer 作为第三个参数交进来；
 *   - 老宿主：`ctx.connection.requestRejection` 仍在，照旧问它。
 * 再叠 loopback + 同源两道纵深防御。不读 body、不碰凭据、不出外网。
 */
import { currentNotice, dismissNotice } from './notice.js'
import { resolveProfileDir } from './run.js'

export const ROUTE_PREFIX = '/__dsh-quiet-update'
export const NOTICE_ROUTE = `${ROUTE_PREFIX}/notice`

const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/

function writeJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/** 软取宿主服务：inject 之外访问未就绪的服务会抛，这里兜底。 */
function softService(ctx, name) {
  try {
    if (typeof ctx?.get === 'function') {
      const value = ctx.get(name)
      if (value !== undefined) return value
    }
  } catch {
    // 同上。
  }
  try {
    return ctx?.[name]
  } catch {
    return undefined
  }
}

/**
 * 只接受通过 DSH 访问检查 + 本机 + 同源的请求。通过返回 true；否则已经写好响应并返回 false。
 * `methods` 是允许的方法。
 */
export function guardNoticeRequest(ctx, req, res, peer, methods = ['GET', 'POST']) {
  const legacyReject = softService(ctx, 'connection')?.requestRejection
  if (typeof legacyReject === 'function') {
    const rejection = legacyReject.call(softService(ctx, 'connection'), req)
    if (rejection !== undefined) {
      const unauthorized = rejection === 401
      writeJson(res, rejection, {
        ok: false,
        code: unauthorized ? 'unauthorized' : 'forbidden',
        message: unauthorized ? 'request needs an authenticated DSH session' : 'request rejected by the DSH access check',
      })
      return false
    }
  } else if (peer === undefined) {
    // `auth: 'required'` 保证走不到这里；留着是纵深防御，不把“没 Peer”当成放行。
    writeJson(res, 401, { ok: false, code: 'unauthorized', message: 'request needs an authenticated DSH session' })
    return false
  }
  const addr = req.socket?.remoteAddress ?? ''
  if (!LOOPBACK.test(addr)) {
    writeJson(res, 403, { ok: false, code: 'forbidden', message: 'dsh-quiet-update routes are loopback-only' })
    return false
  }
  if (!methods.includes(req.method)) {
    writeJson(res, 405, { ok: false, code: 'method-not-allowed', message: `method not allowed: ${req.method ?? ''}` })
    return false
  }
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== '') {
    let host = null
    try {
      host = new URL(origin).host
    } catch {
      host = null
    }
    if (host === null || host !== req.headers.host) {
      writeJson(res, 403, { ok: false, code: 'cross-origin', message: 'cross-origin request rejected' })
      return false
    }
  }
  return true
}

/** 创建路由 handler（导出给单测直接调用）。 */
export function createNoticeHandler(ctx) {
  return async (req, res, peer) => {
    if (!guardNoticeRequest(ctx, req, res, peer)) return
    const url = new URL(req.url ?? '/', 'http://localhost')
    const profileDir = resolveProfileDir(ctx)

    if (req.method === 'GET') {
      writeJson(res, 200, { ok: true, notice: currentNotice(profileDir) })
      return
    }

    // POST = 关闭提醒（seq 必须与当前提醒一致，避免关掉新一轮）。
    const seq = Number(url.searchParams.get('seq'))
    const notice = currentNotice(profileDir)
    if (notice === null) {
      writeJson(res, 200, { ok: true, dismissed: false })
      return
    }
    if (!Number.isSafeInteger(seq) || seq !== notice.seq) {
      writeJson(res, 409, { ok: false, code: 'stale-seq' })
      return
    }
    dismissNotice(seq)
    writeJson(res, 200, { ok: true, dismissed: true })
  }
}

/** 在 webServer 上注册路由；返回是否注册成功（没有 webServer ≠ 致命错误）。 */
export function registerNoticeRoute(ctx) {
  const webServer = softService(ctx, 'webServer')
  if (webServer === undefined || typeof webServer.register !== 'function') return false
  const handler = createNoticeHandler(ctx)
  try {
    const dispose = webServer.register({ kind: 'exact', path: NOTICE_ROUTE, auth: 'required', handler })
    if (typeof dispose === 'function') {
      ctx.effect(() => dispose, 'dsh-quiet-update: notice route')
    }
    return true
  } catch {
    // 路由冲突或宿主版本不认这个字段：提醒框不可用，但不影响更新本身。
    return false
  }
}

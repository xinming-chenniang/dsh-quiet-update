# dsh-quiet-update

Silent, startup-time updates for the third-party plugins installed in a DeepSeek Harness (DSH) profile.

- **Origin**: 2026-11-14, built for “update plugins automatically when DSH starts”.
- **What it is**: a host-side DSH plugin. About 15 seconds after the Host starts it calls the host's own
  `pluginManager` (`listBundles` → `listVersions` → `updateBundle`) and upgrades installed third-party npm
  plugins to the newest **compatible** version. It does not block startup, does not modify DSH itself, and
  never restarts the app.
- **Status**: `0.3.6`（2026-12-26 已发：npm `latest` = 0.3.6、tag `v0.3.6` + GitHub Release；新增 DSH 内持续提醒框，Windows toast 改为可选、默认关）。Renamed from `@xinming-chenniang/dsh-auto-update` on 2026-11-15 to stop competing
  with the five same-named “update DSH itself” plugins in the market), source at
  [xinming-chenniang/dsh-quiet-update](https://github.com/xinming-chenniang/dsh-quiet-update).
  The package updates for real by default (`dryRun: false`); set `dryRun: true` if you want discover-only.
  See [PUBLISHING.md](PUBLISHING.md) for market-readiness.
- **License**: MIT.

## 定位：窄而静默（2026-11-15 定）

这个插件只做一件事：**每次 Host 启动后，安静地把已装第三方插件升到最新兼容版**。
它服务于“不想让插件更新占用注意力”的场景，因此更新在后台发生，没事就不出声；
需要人做的只有两件——有更新时这 1–2 分钟别开新会话（开始提醒）；完成后下次启动 DSH 新版本即生效（完成提醒）。

明确的**非目标**（不做，也别再加）：

- 设置面板 / 市场式浏览与勾选界面（客户端半部只做更新提醒框这一件事，不加设置页）；
- 逐包白名单面板、界面化更新历史、快照与一键回滚；
- 启动之外的定时/空闲窗口调度（长期不重启就不更新，接受这个边界）；
- 修改 DSH 本体、安装目录或 `app.asar`。

判断标准：**新增一个功能前先问“它会不会让人多看一眼”**——会，就不做。
市场对比里这些是竞品的强项，不是这里的路线。

## 它做什么 / 不做什么

**做**（每个 Host 进程只跑一次）：

1. 等 `pluginManager` 就绪，再延迟 `delayMs`（默认 15 秒）。
2. 闸门：有 agent 在跑 → 每 60 秒重试、最多等 2 分钟（再久就放弃，等下一次启动）；
   profile 被活进程锁住、或插件市场有未完成的更新记录 → 跳过本轮。
3. 先收尾上次被中断的更新（`inProgress` 记录按磁盘实际版本判断）。
4. 对每个 `update: 'registry'` 的第三方已装依赖：先查更新版本 → 选最新兼容版，再统一安装；
   开始安装前先发出提醒（见第 5 条），列出准确的 `from → to`，说明“后台安装约 1–2 分钟，
   这期间先别开新会话”。**每个包动手前再查一次有没有 agent 在跑**（含自动续跑恢复的会话）；
   忙就把剩余未开始的包留到下次启动（已装完的照常记账），不让更新撞上刚刚开始的续跑。
5. **DSH 内持续提醒框（默认，`banner: true`）**：真正开始安装前，在 DSH 窗口顶部常驻显示
   「正在后台更新 N 个，约 1–2 分钟，这期间先别开新会话」，带进度条和逐包状态；完成后留在页面上提示
   「DSH 插件已更新 N 个，下次启动后生效」，列出 `from → to` 并说明**下次启动后新版本才会加载**，直到用户点「知道了」。
   超过 6 个时默认列前 6 条，底部「展开全部 N 个」可点开全量清单（超出可滚动），「收起」复原。
   提醒框是**客户端半部** `lib/client.js` 注册在 `shell.overlay` 的组件，轮询宿主路由
   `GET /__dsh-quiet-update/notice`（`lib/route.js`，只活在当前 Host 进程里）；页面刷新后仍能看到进行中的提醒，
   Host 重启后清零（新版本已加载）。安装中途每装完一个包状态实时更新。
6. 结果写 `<profile>/.dsh-quiet-update/state.json` + `log.ndjson`。可选的 Windows toast 默认关闭（`toast: false`）：
   显式打开后在安装开始 / 完成后各弹一条；完成提醒的标题写明「下次启动后生效」，正文逐条列 `from → to` 并说明下次启动后加载，
   有失败时一并报数量。通知用插件自带的 `assets/win-toast.ps1`（Windows PowerShell 5.1 + WinRT），
   不依赖 `dsh-notification`；非 Windows、脚本缺失或送达失败时只写日志，不报错。
   **没有可装更新时完全静默**：不提醒、不发“无更新”提示——只写日志。

**不做**：

- 不更新 `dshmarket` 自身（市场在桌面端不能自更新）、本插件自己、本地 `link:` 源码插件、GitHub 安装项、
  DSH 官方包。
- 不自动重启 DSH；下次启动才生效的更新留到下一次正常启动。
- 不修改 DSH 安装目录或 `app.asar`；不直接写 `package.json` / `pnpm-lock.yaml`（交给宿主管理器）。

## 安装

要求：`engines.dsh` 声明 `>=0.2.0-rc.2 <0.5.0-0`；本机实测 DSH `0.4.0-rc.1` / `0.3.0-rc.5` / `0.3.0-rc.4` / `0.3.0-rc.3` / `0.2.2-rc.3`（desktop）。

```sh
dsh plugin --profile <profile> add dsh-quiet-update
```

`<profile>` 换成你要装进的那个 profile 的名字，`--profile` 后面不能省（省了会把 `add` 当成 profile 名）。桌面版应用默认用 `desktop`，例如先完全退出 DSH 再运行：

```sh
dsh plugin --profile desktop add dsh-quiet-update
```

自己建过 profile 的，把 `desktop` 换成自己的 profile 名；不确定名字或用的不是桌面版，直接走下面的市场安装。

或在 DSH 的「插件 → 安装」里填包名，或直接搜 `dsh-quiet-update`。装完重启 DSH（宿主半边在进程启动时加载）。

> 贴进富文本编辑器时不要保留 `<profile>` 这种尖括号占位符，直接写具体名字；部分编辑器会把 `<profile>` 当成 HTML 标签吞掉，2026-12-19 的小红书帖就因此把命令贴成了 `--profile add`。

## 装上就更新（默认开启），也可以改回只查不装

包内 `cordis.patch.yml` 默认 `dryRun: false`：装完重启 DSH，启动约 15 秒后就会查询并安装兼容更新。没有可装更新时完全静默；有更新时先提醒，装完再提示「下次启动后生效」。

如果只想让它发现更新、不要安装（试运行或暂缓更新），二选一：

### A. 用户配置文件（推荐，无需改 YAML）

`<profile>/.dsh-quiet-update/config.json`，例如：

```json
{
  "dryRun": true,
  "skip": ["dshmarket", "dsh-quiet-update", "some-package"]
}
```

也可以让 agent 调 `auto_update_configure` 工具写这个文件。用户配置覆盖 DSH patch 配置；
`delayMs` 的改动在下一次 Host 启动生效。

### B. profile patch

```yaml
- id: dsh-quiet-update
  name: dsh-quiet-update
  config:
    dryRun: true
    busyRetryForMs: 120000
```

## 配置项

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 关掉整个启动更新 |
| `dryRun` | `false` | 默认真更新；置 `true` 只发现、不安装 |
| `delayMs` | `15000` | 启动后延迟 |
| `busyRetryMs` / `busyRetryForMs` | `60000` / `120000` | 有 agent 在跑时重试间隔 / 最长等待 |
| `includeDisabled` | `true` | 未选入 bundles 的已装依赖也更新 |
| `allowPrerelease` | `false` | 允许预发布版（当前已装预发布时自动放行） |
| `allowDeprecated` | `false` | 允许 registry 标了 deprecated 的版本 |
| `skip` | `['dshmarket','dsh-quiet-update']` | 永不自动更新的包名 |
| `banner` | `true` | DSH 内持续提醒框：安装期间常驻（先别开新会话 + 进度），完成后提示「下次启动后生效」直到点「知道了」 |
| `toast` / `toastOnStart` | `false` / `false` | 可选的 Windows 系统 toast：完成后 / 安装开始时各弹一条；需显式设 `true`。默认关，主提醒是 DSH 内提醒框 |
| `maxPackages` | `20` | 单轮最多处理候选数 |
| `lookupTimeoutMs` | `30000` | 单包版本查询超时 |

## 工具（agent 侧）

- `auto_update_status`：有效配置 + 最近一轮状态、逐包 `from → to`、是否需下次启动才生效、有没有中断记录。
- `auto_update_run`：立即跑一轮。`{ "dryRun": true }` 只发现；`{ "dryRun": false }` 真安装；
  `{ "names": ["some-package"] }` 限定包名；`{ "force": true }` 绕过“agent 在跑”闸门
  （只对**未装入当前组合**的包安全）。
- `auto_update_configure`：写用户配置文件，不用手改 YAML。

## 落盘

```
<profile>/.dsh-quiet-update/config.json   # 可选，用户配置
<profile>/.dsh-quiet-update/state.json    # lastRun 摘要 + inProgress
<profile>/.dsh-quiet-update/log.ndjson    # 逐事件日志，512KB 轮转成 .1
```

`state.json` 里 `lastRun.results[]` 每项：
`{ name, from, to, application, step, changed, restartReason, error, restore }`。
`application` 取值来自插件管理器：`applied` / `restart-required` / `overridden` / `failed` / `cancelled` / `would-update`（dry run）；
`restartReason` 是管理器给出的重启原因（`no-hmr` / `package-moved` / `host-module` / `unmanaged-plugin` / `module-comparison`），
没有给出时为 `null`。

## 安全 / 能力边界

- **进程**：只在 Windows 上、且 `toast` 相关开关打开（默认关）时，用 `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`
  执行插件自带的 `assets/win-toast.ps1`；一次提醒一个短命子进程（`detached:false`、stdout/stderr 走管道、15 秒超时）。
  退出码 0 且 stdout 出现 `toast shown …` 才记 `toast-sent`；失败记 `toast-failed`（带 `reason` / `code` / `detail`）；
  非 Windows 或脚本缺失记 `toast-unavailable`。不依赖 `dsh-notification`，也不从别的包解析脚本；`toast:false`（默认）时不起子进程。
- **HTTP 路由**：只在有 `webServer` 的宿主上注册 `GET/POST /__dsh-quiet-update/notice`（`auth: 'required'`，老宿主走
  `ctx.connection.requestRejection`；再叠 loopback + 同源）。GET 只返回提醒状态（包名、版本号、阶段），
  POST 只关闭提醒（`?seq=N`，seq 必须与当前提醒一致）。不读 body、不返回文件内容或凭据。
- **客户端半部**：`lib/client.js` 只向 `shell.overlay` 注册一个组件并轮询上述同源路由；不写别处 DOM、不读别的插件 DOM。
- **文件**：读 profile 的写锁 / `.dsh-market/pending-updates.json`；只在 `<profile>/.dsh-quiet-update/` 下写
  config/state/log。插件依赖、`node_modules`、`package.json` 的改动全部由宿主 `pluginManager` 完成。
- **网络**：宿主半部自己不 fetch；版本查询与安装由宿主的 `listVersions` / `updateBundle` 走 profile 的
  registry/代理配置。客户端半部只向同源的 `/__dsh-quiet-update/notice` 轮询提醒状态，不出网。
- **凭据**：不读、不传、不落任何 token 或凭据；无遥测。
- **范围**：只处理 `update === 'registry'` 的第三方 npm 依赖；`link:` / `file:` / GitHub / 官方包一律跳过。

## 兼容性

- `engines.dsh`：`>=0.2.0-rc.2 <0.5.0-0`。
- 实测：DSH `0.4.0-rc.1`（desktop，2026-12-27 升级后静默更新运行 `status: ok`）、`0.3.0-rc.5`（0.3.6 客户端半部已注册进 `shell.overlay`）；更早实测过 `0.3.0-rc.4`、`0.3.0-rc.3`、`0.2.2-rc.3`。
- 依赖 beta API `pluginManager.updateBundle`；服务缺失时安静跳过（`skipped: plugin-manager-unavailable`）。
- 低于 `0.2.2-rc.3` 的版本未逐一验证。

## 开发 / 验证

```sh
npm test
npm run check
npm pack --dry-run
```

运行期：

1. `auto_update_run { "dryRun": true }` → 返回候选清单，依赖版本不变。
2. `auto_update_run { "names": ["some-package"], "dryRun": false }` → 验证单包真实更新。
3. 下次启动 DSH 后读 `state.json`；`lastRun.trigger` 为 `startup`，`checked` 为 profile 依赖数。

## 实测经验 / 坑

- 桌面端 profile 由 Electron 独占，`dsh --profile desktop` 的 CLI 操作在应用运行时会被拒；
  在线更新只能走宿主内的 `pluginManager` 服务。
- `installBundle` 对已存在的包会报 `already-installed`（DSH 0.2.2-rc.3 没有原地更新），
  所以更新必须用 `updateBundle`（它内部先卸载再安装，失败会恢复旧版）。
- `dshmarket` 不能自更新：桌面端卸载会把市场从运行组合里摘掉，补装那步执行不到。
- **更新 ≠ 生效**：包是在启动后换到磁盘上的，宿主插件的新代码要下一次启动才加载。
  所以提醒必须写清「重启 DSH」；`application: 'applied'` 只说明管理动作成功，不等于新模块已在跑。
- **Windows toast 的静默空转**：Windows 11 上把 `powershell.exe` 以 `detached:true` + `stdio:'ignore'` 拉起时，
  `ToastNotificationManager.Show()` 可能什么都不显示，进程仍退出 0。0.3.4 之前因此出现过 71 条 `toast-sent`
  而用户从未见过通知。0.3.4 起改为 `detached:false` + 管道，并只认 stdout 的 `toast shown` 这一行
  （同 `dsh-notification` 0.2.0 README 的实测结论；其脚本与 MIT 许可证已随 `assets/` 一起 vendored）。

## English

A DSH host plugin that silently updates installed third-party npm plugins shortly after each Host start.
It uses the host's official `pluginManager` (`listBundles` → `listVersions` → `updateBundle`), so
compatibility checks, the profile lock, pnpm and failure recovery stay in the host. It handles
exact-pinned registry dependencies, skips `dshmarket` itself, local `link:` installs, GitHub installs and
official packages, and never restarts the app.

While plugins are actually installing it shows a persistent DSH notice box (`shell.overlay`, `banner: true`):
"do not start a new conversation for about 1–2 minutes" with progress, then "effective on next start" until
the user dismisses it. There is no notice when nothing is installed. Windows toasts are now optional and off by
default (`toast` / `toastOnStart`: `false`).

Installs update for real by default (`dryRun: false`). To make a profile discover-only, set
`<profile>/.dsh-quiet-update/config.json` to `{"dryRun": true}` or override it in a profile patch.
Install with `dsh plugin --profile <profile> add dsh-quiet-update`.
See [CHANGELOG.md](CHANGELOG.md) and [PUBLISHING.md](PUBLISHING.md).

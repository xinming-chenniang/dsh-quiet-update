# Changelog

## 0.3.8 — 2027-01-02

- **提醒框不再截断更新清单**：超过 6 个更新时默认仍列前 6 条，底部把原来不可点的「…另有 N 个」
  换成「展开全部 N 个」按钮；点开后全量列出（列表区 `maxHeight: 48vh`，超出可滚动），按钮变「收起」。
  新一轮提醒（新 `seq`）自动回到收起状态；不超过 6 个时不出现按钮。
- 测试 55 个（新增 1 条客户端渲染测试：默认 6 行 → 展开 9 行 → 收起 → 新 seq 重置 → ≤6 个无按钮）。

## 0.3.7 — 2026-12-27：适配 DSH 0.4

- `engines.dsh` 上界放宽到 `<0.5.0-0`（原 `<0.4.0` 会让 0.4.0 正式版判 `incompatible-version`）。
- `dsh.compatibility.dshReleases` 补 `0.4.0-rc.1: compatible`。
- 本机 0.4.0-rc.1 实测：升级后启动的静默更新运行 `status: ok`（检查 64 个 / 候选 15 个 / changed 0），行为与 0.3.0-rc.5 一致；升级指南无涉及接口变更；功能代码零改动。
- 验证：`npm test` **54/54**。

## 0.3.6 — 2026-12-26

- **新增 DSH 内持续提醒框，取代 Windows toast 成为默认提醒**：更新期间在 DSH 窗口顶部常驻显示
  「正在后台更新 N 个，约 1–2 分钟，这期间先别开新会话」，带进度条与逐包状态；完成后留在页面上提示
  「DSH 插件已更新 N 个，下次启动后生效」直到点「知道了」。没有可装更新时仍然完全静默。
  - 宿主半部新增 `lib/notice.js`：只活在当前 Host 进程里的提醒状态（`updating` → `done`），Host 重启后清零
    （新版本此时已经加载，不需要再提示重启）。
  - 新增 `lib/route.js`：`GET /__dsh-quiet-update/notice` 返回当前提醒、`POST …?seq=N` 关闭提醒（seq 必须匹配）。
    准入照 `dsh-button` 1.4.1 的判据：`auth: 'required'`（老宿主走 `ctx.connection.requestRejection`）+
    loopback + 同源，不读 body、不碰凭据、不出外网。
  - `lib/run.js`：在第一个包真正开始安装前 `beginNotice`；每装完一个包 `markNoticeItem`；`finish` 时
    `finishNotice` 以 summary 校准最终状态；意外抛错 `abortNotice`，不会让提醒框卡在“正在更新”。
    `banner: false` 或 dry-run 不打开提醒。
  - 新增客户端半部 `lib/client.js`（`window.__ModuleLoader__` 约定，无需构建）：注册到 `shell.overlay`
    （全帧浮层，不受滚动容器影响）；每 1.2s 轮询同源路由（页面隐藏时放慢到 6s）；页面刷新后仍能看到进行中的
    提醒（状态在宿主进程里）；点「知道了」隐藏当前 seq；没有更新不渲染任何东西。
- 新配置 `banner`（默认 `true`）。`toast` / `toastOnStart` 默认值改为 `false`——Windows toast 保留为可选，
  显式设 `true` 才弹。`auto_update_configure` / `auto_update_status` 支持并显示 `banner`。
- **文案不写“重启”**：DSH 内提醒框与 Windows toast 只说「下次启动后生效 / 下次启动后新版本才会加载」，
  不再出现「需要重启 / 建议重启」。
- 测试 54 个（新增 `test/notice.test.mjs` 8 个、`test/client.test.mjs` 1 个、settings 1 个；默认值断言更新）。

## 0.3.5 — 2026-12-19

- **默认改为装上就真更新**：`dryRun` 默认值从 `true` 改为 `false`（`lib/config.js`、`cordis.patch.yml` 两个 entry、README、术语表同步）。装上、重启 DSH 后，启动约 15 秒就会查询并安装兼容更新。
- 仍然尊重显式配置：已有用户配置或 profile patch 里写着 `dryRun: true` 的，继续只发现、不安装；可随时用 `auto_update_configure` 或 `config.json` 切回只查不装。
- 测试：默认配置无需任何 opt-in 就走真实安装（`test/run.test.mjs` 新增 1 条）；用户配置把 `dryRun: true` 覆盖默认的行为保留并修正断言；共 44 条。

## 0.3.4 — 2026-12-19

- **更新成功提醒改为插件自带、可确认送达的 Windows toast**，不再依赖 `dsh-notification`：
  - 新增 `assets/win-toast.ps1`：从 `dsh-notification` 0.2.0 的 `toast.ps1` vendored（MIT，Copyright (c) 2026 Nishit Patel；许可证随包放 `assets/win-toast.LICENSE.txt`），用 Windows 自带 Windows PowerShell 5.1 + WinRT 发通知，AppID 仍从 DSH 快捷方式解析。
  - 重写 `lib/toast.js`：用 `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` 的绝对路径；`detached:false`、`stdio:['ignore','pipe','pipe']`、15 秒超时；退出码 0 且 stdout 出现 `toast shown appid=…` 才算送达。修掉旧版 `detached:true` + `stdio:'ignore'` 时 WinRT `Show()` 静默无效、却记 `toast-sent` 的问题。
  - 日志：成功 `toast-sent` 带 `appid`；失败 `toast-failed` 带 `reason` / `code` / `detail`；非 Windows 或脚本缺失记 `toast-unavailable`。提醒不阻塞更新，失败不影响安装结果。
  - 测试 43 个（新增 11 个：`test/toast.test.mjs` 8 个覆盖自带脚本、参数、`toast shown` 判定、non-detached 管道、非零退出、超时 kill、spawn 错误 / 非 Windows；`test/run.test.mjs` 3 个覆盖成功 / 失败日志与开始提醒同一确认路径）。

## 0.3.3 — 2026-12-18

- **每个包安装前再查一眼“有没有 agent 在跑”**：启动轮开头的闸门只保证那一刻是空的；
  版本查询要花几十秒，期间自动续跑（`dsh-session-auto-resume`）或用户会话的 Turn 可能已经开始。
  现在每装一个包前复查一次 `agents.list()` 的 `running`；忙就把**剩余未开始**的包记为
  `skipped`（`step: 'pre-install'`、`error: 'agents-running'`）、记 `install-deferred` 日志，留到下一次启动；
  已经装完的照常记账，不碰 `inProgress`。
  - 全部被推迟 → 本轮 `skipped / agents-running`（启动轮按原预算重试）；装了一部分 → `ok / updates-deferred`。
  - “开始安装”的日志与提醒（`update-started` + toast）推迟到第一个包真正要装之前，避免先喊开始却一个都没装。
  - 显式 `force: true` 仍绕过这两道忙检查。
- 测试 32 个（新增：查询阶段变忙 → 全部推迟且不提醒；第一个装完后变忙 → 只推迟剩余；`force` 绕过复查）。

## 0.3.2 — 2026-12-13

- 补顶层 `engines.dsh`（`>=0.2.0-rc.2 <0.4.0`），符合 DSH 0.3.0 的兼容性声明口径（原来写在非标准的 `dsh.engines.dsh` 里）。

## 0.3.1 — 2026-12-02

- **升级失败会回滚了**（今天丢插件的直接修复）。宿主的 `updateBundle` 是「先 remove 再 install」：
  install 步失败时包会停在“已删”状态，而旧代码在 `finally` 里无条件清掉 `inProgress`，
  于是下次启动的 `repairInterrupted` 永远拿不到可修记录。当天因此丢了 5 个插件
  （thinking-levels / browser-cdp / ds-harness-remote / rewind / skills-manager）。
- 现在：失败先 `installBundle(name@from)` 装回旧版本（记 `repaired: rollback`）；
  回滚也失败则**保留 `inProgress`**，下次启动继续按 `from` 重试（记 `rollback-failed`）。
  `link:` / `github:` 这类没有版本号的来源记 `rollback-skipped`，不硬装。
- 测试 29 个（新增“失败回滚”与“回滚失败留档”两条）。

## 0.3.0 — 2026-11-15

- **改名**：`@xinming-chenniang/dsh-auto-update` → `dsh-quiet-update`，GitHub 仓库同名改。
  原因：市场里已有 5 个叫 `dsh-auto-update` 的条目（都在做 DSH 本体自更新），搜索会被淹没；
  新名与定位一致（静默、零交互）。
- 内部 id、模块说明符、默认 skip 名单、状态目录（`<profile>/.dsh-auto-update` → `.dsh-quiet-update`）、
  文档全部跟改。
- 无功能变化：0.2.1（完成提醒）/ 0.2.2（开始提醒）/ 0.2.3（无更新静默）照旧。

## 0.2.3 — 2026-11-15

- **无更新时完全静默**：删掉 `toastOnNoop`（“没更新也提示”）这条路径，现在没有可装更新就
  不发任何提醒——不开始提醒、也不发“无更新”提示，只写日志。
- 修复 `toastOnStart` 没进用户配置白名单（写进 `config.json` 也会被读回时丢掉）的问题；补了回归测试。
- `auto_update_status` 的配置行加上 `toastOnStart`。
- 测试 27 个（新增无更新静默、`toastOnStart` 往返、退役键忽略）。

## 0.2.2 — 2026-11-15

- **开始安装时先提醒**：查出可装的更新后、真正安装前发一条 toast，列出精确的 `name from → to`，
  并说明「后台安装约 1–2 分钟，这期间先别开新会话」——不用等装完才知道，避免用户在这个窗口里
  开会话把更新撞掉。新增配置 `toastOnStart`（默认 `true`，可关）。
- 流程改为「先把所有候选的版本查完，再统一安装」：开始提醒里的版本号是准确的，
  也避免装到一半才发现某候选没有兼容版本。
- 新增 `update-started` 日志事件。
- 测试 25 个（新增 3 个开始提醒文案用例 + 1 个配置默认值断言）。

## 0.2.1 — 2026-11-15

- 更新完成后的 Windows toast 改成“告诉用户该做什么”：标题写「建议重启 / 需要重启」，正文逐条列
  `name from → to`，并明确「重启 DeepSeek Harness 后新版本才会加载」；有失败时一并报数量。
- `state.json` 与 `auto_update_status` 的逐包结果新增 `restartReason`（管理器给出时）。
- 新增 `toast-sent` / `toast-unavailable` 日志，提醒发没发出去以后能查。
- 测试 21 个（新增 4 个 toast 文案用例 + 1 个 `restartReason` 用例）。

## 0.2.0 — 2026-11-15

市场准备版本（未发布到 npm / 市场）。

- **安全默认**：包内 `dryRun: true`，装上后只发现候选、不安装；用户在 `<profile>/.dsh-auto-update/config.json`
  或 profile patch 里显式关掉 `dryRun` 才会真正更新。
- 新增 `<profile>/.dsh-auto-update/config.json` 用户配置（原子写入；覆盖 patch 配置，不覆盖代码兜底）。
- 新增 `auto_update_configure` 工具，agent 可写配置，无需手改 YAML。
- `auto_update_status` 现在同时显示有效配置（enabled/dryRun/skip/…）。
- 测试从 8 个纯函数用例扩到 16 个，增加 `run.js` 的 stub 集成测试（dry run / 真安装 / 用户配置 / agent 忙 / profile 锁）。
- 增加 `LICENSE`、`CHANGELOG.md`、`assets/icon.svg`、`assets/icon-180.png`、CI、发布清单。
- `dsh.engines.dsh` 收紧到实测版本 `>=0.2.2-rc.3`；标注 `dsh.compatibility.dshReleases`。
- README 去掉本机绝对路径，补充英文摘要、配置、安全/能力边界、市场准备状态。

## 0.1.0 — 2026-11-14

首个可用版本。

- 宿主启动后约 15 秒后台检查已装插件，走官方 `pluginManager.updateBundle`。
- 支持精确锁版的第三方 npm 依赖；跳过 `dshmarket`、自身、`link:`/GitHub/官方包。
- profile 写锁 / 插件市场未完成更新 / agent 忙碌时不动；忙碌最多重试 2 分钟。
- 结果写 `<profile>/.dsh-auto-update/state.json` 与 `log.ndjson`；有变更发 Windows toast。
- `auto_update_status` / `auto_update_run` 工具。

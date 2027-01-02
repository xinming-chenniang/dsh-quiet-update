# 发布清单（market-ready 检查）

> 状态：**0.3.8 已发布（2027-01-02；npm `latest` = 0.3.8、tag `v0.3.8`、Release 资产与 npm tarball 同一份 43,041 B，SHA-256 `5e1e15e10f526753c1b1c6ed41b31b1b463173105bfbb823e040bec204d632fc`）；市场条目无 tarball，无需 PR（条目无版本字段，目录自动跟 npm `latest`）。** 下面「改名 / 0.3.0 在本地」等是 2026-11-15 的历史记录，保留不改。旧包 `@xinming-chenniang/dsh-auto-update@0.2.0`
> 仍在 npm；新包 `dsh-quiet-update` 需要先 `npm login`（2026-11-15 实测 `npm whoami` = `ENEEDAUTH`）。
> 市场 PR 等仓库创建满 1 天（2026-11-16 02:33 北京）。
> 市场规则以 [awesome-dsh-plugin contributing.md](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)
> 与本工作区 [RELEASING.md](../RELEASING.md) 为准。

## 改名（0.3.0，2026-11-15）

市场索引里已有 **5 个叫 `dsh-auto-update`** 的条目（都在做 DSH 本体自更新），我们的 scoped 包搜索时会被淹没。
用户拍板改名：

- npm 包：`@xinming-chenniang/dsh-auto-update` → **`dsh-quiet-update`**（unscoped，已确认未被占用）
- GitHub 仓库：`xinming-chenniang/dsh-auto-update` → **`xinming-chenniang/dsh-quiet-update`**
  （GitHub 改名保留仓库创建时间，旧 URL 301；**未实测市场 CI 是否认可改名后的创建时间**）
- 市场条目：`xinming-chenniang/dsh-quiet-update`
- 本地 profile 迁移（关 DSH 时做）：把 `link:` 换成 `link:D:/dsh/plugins/dsh-quiet-update`，
  patch 里的 id/name、`.dsh-auto-update` 状态目录一起改名，旧包 `npm deprecate` 指向新包。

## 定位（2026-11-15 用户拍板：做窄）

只做「启动后静默更新 + 两段提醒」，**不做 UI、白名单面板、界面历史、快照/回滚、启动外调度**。
理由：这个插件的场景就是“不想让插件更新占注意力”；上架文案要卖这个差异点，而不是跟
`dsh-plugin-upgrader` / `dsh-update-checker` 比面板完成度。详见 README「定位：窄而静默」。

## 已定

- 仓库：`https://github.com/xinming-chenniang/dsh-quiet-update`（public，default branch `main`，创建于 2026-11-14
  18:33Z；**创建满 1 天后**才满足市场 CI）
- npm 包名：`dsh-quiet-update`（unscoped；确认 npm 未占用）
- 默认开启：包内 `dryRun: false`（装上就真更新）；想只查不装由用户在配置或 patch 里设 `true`
- 版本：`0.3.0`（改名版；npm 上待发布）

## 已就绪

- [x] `dsh.bundle` manifest + `cordis.patch.yml`
- [x] 默认 `dryRun: false`：装上就真更新（0.3.5 由用户定；想只查不装可设回 `true`）
- [x] 用户配置：`<profile>/.dsh-quiet-update/config.json` + `auto_update_configure` 工具
- [x] `LICENSE` / `CHANGELOG.md` / `assets/icon.svg` / `assets/icon-180.png`
- [x] 英文摘要 + 安装/配置/安全说明（README）
- [x] `npm test`（27）、`npm run check`、`.github/workflows/ci.yml`
- [x] `dsh.engines.dsh` 收紧到实测版本 `>=0.2.2-rc.3`
- [x] 去掉 `private`，补 `repository` / `homepage` / `bugs` / `publishConfig`

## 公开前还需要

- [x] 改名：package / cordis.patch / 默认 skip / 状态目录 / README / 测试
- [x] `npm test`（27）+ `npm run check` + `npm pack --dry-run`
- [x] 重命名 GitHub 仓库为 `dsh-quiet-update` 并 push
- [x] `npm publish`（`dsh-quiet-update@0.3.0`，2026-11-18 staged + approve 发布成功）
- [x] GitHub tag + Release `v0.3.0`（资产 = 同一份 npm pack）—— 2026-11-18
- [x] 旧包 `npm deprecate @xinming-chenniang/dsh-auto-update "renamed to dsh-quiet-update"`（2026-11-18 执行，verified）
- [x] 仓库创建满 1 天（2026-11-14 18:33Z + 24h = **2026-11-16 02:33 北京**）
- [x] 市场 PR：只新增 `data/plugins/xinming-chenniang__dsh-quiet-update.yml`（PR #16604，2026-11-18）
- [x] 本地 profile 迁移（2026-11-18：依赖键 / bundles / patch id / `.dsh-quiet-update` 状态目录；`pnpm install` 通过；**重启后生效**）

发布结果：

| 版本 | npm | tag | Release | 备注 |
|---|---|---|---|---|
| 0.3.0 | 已发（2026-11-18，staged + approve） | `v0.3.0` 已 push | 已发 | 改名首发 |
| 0.3.1 | 已发（2026-12-02，staged `c11c04c1…` + approve；`dist-tags.latest` 实测 0.3.1） | `v0.3.1` 已 push | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.1>，资产 25,647 B） | 升级失败回滚修复；tag / Release 资产 / npm 三者 SHA1 `f472269d9df9b826c5ad4afd04c338f611d25c89` 一致 |
| 0.3.3 | 已发（2026-12-18，staged `27572ddb-3c1c-4afb-9072-b0280e5de266` + approve；`dist-tags.latest` 实测 0.3.3） | `v0.3.3` 已 push | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.3>，资产 26,670 B） | 每个包装前复查 agent 是否在跑，忙则推迟剩余；tag / Release 资产 / npm 三者 SHA1 `98a86a0a981e1ac086c3c8bf082ba6f036cc7889` 一致 |
| 0.3.4 | 已发（2026-12-19 02:15 北京，staged `bbbf17ae-1852-42a3-93d4-7580b24867e9` + 用户 2FA approve；`npm view dsh-quiet-update version` 实测 0.3.4） | `v0.3.4` 已 push | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.4>，资产 `dsh-quiet-update-0.3.4.tgz` 32,050 B） | 自带 WinRT 提醒脚本（vendored 自 `dsh-notification` 0.2.0，MIT），去掉对 `dsh-notification` 的插件依赖；修 `detached:true` 导致更新成功提醒静默不显示；43 测试全绿；tag / Release 资产 / npm tarball 三者 SHA-256 `da950e956affd3496a92929b79e39e4730a7c8cbe30ef99005c61244a8899aa5` 一致 |
| 0.3.5 | 已发（2026-12-19 04:5x 北京，staged `04090de2-12c5-473b-b1f7-a5f62f988b9e`；`npm view dsh-quiet-update version` 实测 0.3.5） | `v0.3.5` 已 push（`232e9e0`） | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.5>，资产 `dsh-quiet-update-0.3.5.tgz` 32,327 B） | 默认 `dryRun: false`（装上就真更新，显式 true 回归只查）；44 测试全绿；tag / Release 资产 / npm tarball 三者 SHA-256 `32c9f7b8877b22c5a2b5eefe651f34582d630fa304eb4db674a6952e589c2b1a` 一致 |
| 0.3.6 | 已发（2026-12-26 04:0x 北京，staged `4a600a02-4617-4738-8161-f92496924113` + approve；`npm view dsh-quiet-update version` / `dist-tags.latest` 实测 0.3.6；`dist.shasum` 4404e25b…） | `v0.3.6` 已 push（`519858b`） | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.6>，资产 `dsh-quiet-update-0.3.6.tgz` 42,636 B） | 新增 DSH 内持续提醒框（`shell.overlay` 客户端半部 + `/__dsh-quiet-update/notice` 路由），安装期间常驻「先别开新会话」+ 进度，完成后提示「下次启动后生效」直到点「知道了」；`banner` 默认 `true`，`toast` / `toastOnStart` 改为默认 `false`；54 测试全绿；tag / Release 资产 / npm tarball 三者 SHA-256 `2f255a938c80f77eaa0515343f333bf3e2265867f4eff240e8b16d53e300b0a9` 一致；市场描述刷新 PR #26666 |
| 0.3.8 | 已发（2027-01-02，GitHub Release `v0.3.8` 触发 publish 工作流，Trusted Publisher/OIDC 直接发布；`npm view dsh-quiet-update version` / `dist-tags.latest` 实测 0.3.8） | `v0.3.8` 已 push（`2bac652`） | 已发（<https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.8>，资产 `dsh-quiet-update-0.3.8.tgz` 43,041 B） | 提醒框超过 6 个更新时默认列前 6 条，底部「展开全部 N 个」点开全量清单（列表区 `maxHeight: 48vh` 可滚动），可「收起」，新 seq 自动收起；55 测试全绿；tag / Release 资产 / npm tarball 三者 SHA-256 `5e1e15e10f526753c1b1c6ed41b31b1b463173105bfbb823e040bec204d632fc` 一致；市场条目无 tarball，无需 PR |

- npm：https://www.npmjs.com/package/dsh-quiet-update
- GitHub Release：https://github.com/xinming-chenniang/dsh-quiet-update/releases/tag/v0.3.0
- CI：待跑

市场条目草稿：

```yaml
url: https://github.com/xinming-chenniang/dsh-quiet-update
name: xinming-chenniang/dsh-quiet-update
category: market
description:
  en: 'Silently updates installed third-party DSH plugins shortly after startup through the host plugin manager — exact-pinned versions included. Stays completely silent when there is nothing to install; only a short heads-up before installing and a restart reminder afterwards. Skips the market, itself, local link installs and GitHub installs.'
  zh: 'DSH 启动后在后台静默更新已装第三方插件，支持精确锁版的依赖；没有可装更新时完全不出声，只在开始安装前提醒一次、装完提醒重启。走官方插件管理器，跳过市场自身、本地 link 与 GitHub 安装项。'
icon: https://raw.githubusercontent.com/xinming-chenniang/dsh-quiet-update/main/assets/icon-180.png
```

## 本地迁移（2026-11-15 定：下次关 DSH 时做）

当前 profile 里生效的仍是旧目录 `D:\dsh\plugins\dsh-auto-update` 的 `link:`。关 DSH 后按顺序：

1. 关 DSH（宿主退出，profile 解锁）。
2. profile `package.json`：依赖键改成 `"dsh-quiet-update": "link:D:/dsh/plugins/dsh-quiet-update"`，
   `dsh.profile.bundles` 里同名项一起换。
3. profile `cordis.patch.yml`：两条覆盖条目的 `id` / `name` 改成 `dsh-quiet-update` / `dsh-quiet-update-tools`
   与 `dsh-quiet-update` 模块名。
4. profile `.dsh-auto-update/` 目录改名 `.dsh-quiet-update/`（保留历史与 state）。
5. profile 里跑一次 `pnpm install`，保持 lock 一致。
6. 重启 DSH 验收：`auto_update_status` 显示新配置行，`listBundles` 里是 `dsh-quiet-update`；
   `auto_update_run { dryRun: true }` 有返回。
7. 确认新包在跑后，旧目录 `D:\dsh\plugins\dsh-auto-update` 归档或删除。

## 市场 PR（2026-11-15 定：手动开）

仓库满 1 天 = **2026-11-16 02:33 北京** 之后，用已推好的 fork 分支开 PR：

```
分支：xinming-chenniang/awesome-dsh-plugin:add/dsh-quiet-update
标题：Add dsh-quiet-update
```

只新增 `data/plugins/xinming-chenniang__dsh-quiet-update.yml`；CI 的年龄闸门在
`scripts/check-submission.mjs`（`MIN_AGE_DAYS = 1`）。

## 仍然是短板的

- **依赖 beta API** `updateBundle`：DSH 升级时要跟着验证。
- **只吃启动那一次**：长期不重启就不更新；这是“做窄”接受的边界，不打算补定时调度。
- 市场已有 6+ 个同类更新器，且多数有面板；我们只靠“静默 + 精确锁版 + 无更新不打扰”差异化，
  评审仍可能以“已被覆盖”为由不收。

## 有意不做（不是短板，是路线）

- 没有设置面板 / 逐包勾选界面（客户端半部只做更新期间的持续提醒框，见 0.3.6）；
- 没有界面化历史、快照与一键回滚（回滚交给宿主 `updateBundle` 的失败恢复）；
- 不提供启动外的定时/空闲窗口调度。

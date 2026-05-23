# 本地数据说明

浏览器预览使用 `localStorage` 保存运行数据，键名为：

```text
codex-calendar-assistant:v1
```

当前种子数据在 `src/seed.js`。

Electron 运行时使用项目 `data` 目录下的本地 JSON 文件，路径为：

```text
D:\codex\Codex日历助手\data\calendar-state.json
```

备份文件会写到：

```text
D:\codex\Codex日历助手\data\backups
```

入口位置会写到：

```text
D:\codex\Codex日历助手\data\window-state.json
```

Electron 用户数据、会话、缓存、日志和崩溃信息会放在：

```text
D:\codex\Codex日历助手\data\electron-user-data
D:\codex\Codex日历助手\data\electron-session
D:\codex\Codex日历助手\data\electron-cache
D:\codex\Codex日历助手\data\electron-logs
D:\codex\Codex日历助手\data\electron-crashes
```

这样做是为了避免 Chromium 默认缓存目录权限问题，并让桌面模式产生的运行文件集中在项目目录里。

Obsidian 同步设置会写到：

```text
D:\codex\Codex日历助手\data\calendar-settings.json
```

OpenRouter API Key 和默认模型也会写在同一个设置文件里。该文件只保存在本机项目目录，不会进入时间轴数据；请不要把包含真实 Key 的 `calendar-settings.json` 发给别人。

Gmail OAuth Client ID、Client Secret、refresh token、搜索规则和上次同步时间也会写在同一个设置文件里。Gmail 接入使用 `gmail.readonly` 权限，当前只读取邮件元数据、发件人、主题、日期和摘要，用于生成底部机会提醒；不会发送、删除或修改邮件。

Gmail 同步状态会记录上次扫描封数、命中机会数、新增提醒数、更新线程数和最近错误。同步时会按 `gmailThreadId` 合并同一个邮件线程；同一线程有新回复时，会更新已有提醒并重新标记为未读，而不是生成重复卡片。

渲染层不会直接获得 Node.js 权限，只通过 `electron/preload.cjs` 暴露的 `window.codexCalendarStore`、`window.codexCalendarObsidian` 和 `window.codexCalendarWindow` 读写数据、同步 Daily Note 与移动窗口。后续要迁移 SQLite 时，优先替换 Electron 主进程里的存储实现，保持前端数据结构和调用接口稳定。

核心数据边界：

- `events`：外部承诺，进入时间轴。
- `timeBlocks`：用户主动锁定的自我安排，进入时间轴。
- `tasks`：默认只留在规划页，安排到具体时段后才生成 `timeBlock`。
- `candidates`：从聊天或邮件文本中识别出的待确认变更，只在用户确认后才写入、改期或取消事件。
- `opportunities`：重要机会提醒，只进入底部提示，不直接占用时间轴。
- `review`：每日复盘内容，不参与时间轴冲突。

Obsidian 写入规则：

- 浏览器预览没有本地文件系统权限，只生成当天 Markdown 下载。
- Electron 模式需要先选择 Vault，Daily Notes 目录默认为 `Daily Notes`，也可以留空写入 Vault 根目录。
- 同步时只更新 Daily Note 中 `<!-- Codex Calendar Assistant: start -->` 与 `<!-- Codex Calendar Assistant: end -->` 之间的块；已有笔记正文不会被整篇覆盖。

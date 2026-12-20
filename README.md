# 开工确认单（Kickoff Confirmation）

开工前，AI 先把它的理解**写满**成一张确认单；你在对话输入框**上方**的可编辑表单里直接改，点「确认并开工」之后它才会动手。

一个 DeepSeek Harness（DSH）插件：给需要动手的任务加一道「先确认理解，再开始改」的闸门，支持原地编辑、逐格润色、按对话启用和草稿恢复。

## 安装

需要已安装支持插件的 DeepSeek Harness（桌面版 / Web）。

1. 下载这个仓库：`git clone https://github.com/zcmwhh/dsh-kickoff-confirm.git`，或在 GitHub 页面选 **Code → Download ZIP** 后解压。
2. 在 DSH 的「插件」页选择「添加插件 / Add plugin」，选中含 `package.json` 的 `dsh-kickoff-confirm` 文件夹。
3. 启用「开工确认单」，新开一个会话（默认的 `cordis` 预设会启用它），发一个需要动手的任务即可。

插件没有第三方依赖，也不需要构建。若当前版本的界面没有本地目录添加入口，可以把文件夹路径交给 DSH 里的 AI，请它用 `plugin_manager` 的 `install_bundle` 安装。

## 使用

1. 模型接到需要动手的任务，先调用 `align_first`，预填 6 个字段和待确认问题。
2. 对话输入框正上方（`conversation.input.dock`）出现一条**收起的**「开工确认单」摘要条（显示目标摘要 +「展开确认单」）。宽度和圆角与同在上方的任务进度条模块对齐（同一套 clearance / dock-inset 公式，`--dsw-radius-md` 圆角、`--dsw-elevation-panel` 阴影）。默认只占一行，不挡对话；点展开后才是可编辑表单，最高约 42% 视口高度、内部滚动，右上角可随时「收起」（编辑不会丢），底部「确认并开工」始终可见。

   **主区（展开）**
   - **目标与交付** `goal`：给谁看、为什么做、最后要交付什么（目的 + 交付物 + 范围）
   - **验收标准** `acceptance`：怎样算做好了，逐条可检验
   - **待确认问题** `questions`：带选项的问题（单选/多选，也可在输入框写自定义答案）

   **折叠区（点「展开补充约束」）**
   - **必须** `must`：硬约束
   - **不要** `avoid`：非目标
   - **材料** `materials`：路径、链接、示例
   - **不确定时** `uncertainty`：拿不准时怎么办（默认「先查证；仍不确定就问我」）

3. **每格可原地修改**。每格旁边有「润色」：
   - 点它弹出小输入框「想怎么润色这一格？」——填方向，例如「更具体」「补两条验收点」「加例子」「扩写背景」「正式一点」；留空则更清晰、更具体、保留原意。
   - AI 会按方向重写 / 扩写这一格（可以添细节和验收点），只显示**前后对照**——点「接受润色」才会替换这一格，也可以「放弃」。
   - 它不会改其他字段；手动编辑同一格会作废还没接受的润色结果。另有「恢复初稿」「全部恢复初稿」。
4. **确认并开工**：把你改完的最终 `fields` 和问题的 `answers` 作为权威版本回传给模型。目标与交付、验收标准不能为空；**每个待确认问题都要选择或填写**。
5. 你确认前，默认拦截 `write`、`edit`、`apply_patch`、`pwsh`、`cua_run_code`、`subagent`、`subagent_fork`、`workflow`。用户确认前，改动类工具会被「开工确认单」拦截。
6. 交付前，提示词要求模型逐条对照 `acceptance` 自检，并区分「已核实」与「未核实」。
7. 你发来新的消息后需要重新对齐；如果之前确认过一张，确认单底部会出现「沿用上次确认单」，可以一键复用上次的最终 fields / answers。确认结果记录在会话日志的 `tool/result` meta 里，恢复会话仍然有效；运行时上下文等注入不会冲掉已确认状态。

只读调查（`read`、`grep`、`glob` 等）不需要确认。简单只读的 `pwsh` 命令（例如 `Get-ChildItem`、`Get-Content`、`Select-Object` 组成的单条管道）也自动放行；带分号、重定向、脚本块、子表达式或写操作的一律照常拦截。

**默认只在 `cordis` 预设启用。** 其他预设的会话不显示提示词、不做拦截，也看不到 `align_first` 工具。定时任务、goal 自动续跑、自动恢复、后台任务通知等自动来源的消息不需要对齐。

## 按对话启用 / 停用

在 DSH「设置」→「开工确认单」页面里：

- 先按工作区列出（每个工作区一条可点击的下拉栏，显示 `已启用/总数`）；点开后才是该工作区里的非空对话（子代理、side 会话不在列表里），不在任何工作区的列在「未分组」。每个对话一行开关，标明「默认启用 / 默认停用 / 已手动启用 / 已手动停用」。
- 没有手动设置过的对话沿用默认（`onlyPresets` / `skipPresets` 规则：cordis 启用，其它预设停用）。
- 点开关会立即保存：该对话的提示词、`align_first` 工具可见性（`tools.restrict`）和门禁随之改变；有手动设置的行可点「恢复默认」。
- 手动开关持久化到 profile 目录下的 `align-first-session-overrides.json`，重启后仍在；文件坏掉按空设置处理。
- 设置读写、确认、取消、润色、沿用上次都走同源 HTTP bridge（`POST /api/align-first/bridge`），不再写会话命令日志；旧的内部命令保留兼容，仍用 `conversation.chat.commandview` 的隐藏渲染遮住历史命令行。
- 设置页顶部有「总开关」（关掉后所有对话都不启用），下面是对话 / 工作区搜索和「只看已启用」；每个工作区栏显示「已启用/总数」。总开关和按对话开关一起持久化到 `align-first-session-overrides.json`。
- 确认单底部新增「放弃本次」（需点两次确认）：拒绝等待中的 `align_first`，模型收到 `cancelled` 后停止本轮；不会把它当成已确认。
- 编辑中的 fields、answers 存在 localStorage（按 session、按 callId 区分），刷新后同一张确认单会恢复上次未提交的编辑；提交、取消或确认单消失时清掉。
- 如果本轮之前已确认过一次，新确认单底部会出现「沿用上次确认单」：用上次确认的 fields 和 answers 直接确认本次（仅当前进程内记得上次；发 `peek-last` 查询，`reuse-last` 确认）。
- 同一用户消息已经确认过后再调用 `align_first` 直接返回 `already_confirmed`，不再弹表单。
- **新对话行上也能直接开**：在「新对话」页工作区 / 标准模式那一行右侧有「开工确认单：开 / 关」小开关，发送第一条消息前就能给这个新对话单独启用（标准模式默认关，cordis 预设默认开）。它和设置页的按对话开关是同一份持久化设置；空白新对话不会列在设置页里，用这个开关管理。

## 配置

配置写在插件行的 `config` 里（都可省略）：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `enforce` | `true` | 设为 `false` 时只保留提示词和 `align_first` 工具，不做硬拦截。 |
| `gateTools` | `["write","edit","apply_patch","pwsh","cua_run_code","subagent","subagent_fork","workflow"]` | 需要先确认才能调用的工具名。传 `[]` 等价于不做硬拦截；传数组会整体替换默认值。 |
| `onlyPresets` | `["cordis"]` | 只对这些 agent preset 启用。传 `[]` 表示不限制（此时 `skipPresets` 仍生效）。 |
| `skipPresets` | `["qq-chat","qq-chat-v2"]` | 这些 preset 不启用。 |
| `pwshReadOnly` | `true` | 简单只读的 `pwsh` 命令自动放行；设为 `false` 则所有 `pwsh` 都要先确认。 |

## 边界与限制

- 这是协作式提醒，不是沙箱。只有 `gateTools` 里的工具名会被硬拦截；其它有副作用的工具和纯文字回答依赖提示词自律。
- `pwshReadOnly` 是启发式（只看首段命令名和危险字符），不是安全边界。
- 子代理会话和 side 会话不拦截、看不到 `align_first`；默认拦截父会话的 `subagent`、`subagent_fork`、`workflow`。
- **确认单依赖 Web 客户端**：`client.js` 注册在 `conversation.input.dock`（输入框上方的同一栏）。如果没有 Web 客户端/槽位不可用，`align_first` 会一直等，没有超时。
- **草稿保存在浏览器 localStorage 里**：同一浏览器、同一会话刷新页面会恢复未提交的 fields / answers；换设备、清理站点数据会丢；暂不支持多标签页同时编辑。
- **润色是一次额外的模型调用**（用当前会话的 provider/model），有等待时间和费用；接口返回前该格会被禁用。润色是建议，只有你点「接受润色」才生效。
- 一次最多 6 个待确认问题、每题最多 8 个选项、至少 2 个选项；每个问题都必须回答。
- `align_first` 的参数从 v1.3 的 `understanding/assumptions/acceptance(数组)/unknowns` 改成了 `goal/must/avoid/acceptance/materials/uncertainty/questions`（六项全是字符串，`questions` 仍是带选项的数组）。
- 自动来源的判定依赖消息的 `source.kind`（定时、goal、自动恢复等视为自动；`runtime-context` 等上下文注入不会视为新任务）。
- 会话读不到用户消息，或插件内部判定出错时会放行，不会卡住正常任务。
- 在「插件」页停用「开工确认单」即可移除工具、提示词、拦截、确认单和润色。

## 许可

[MIT](LICENSE)

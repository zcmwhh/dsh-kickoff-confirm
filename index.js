/**
 * 开工确认单（Kickoff Confirmation）—— DeepSeek Harness 的 Host + Client 插件。
 *
 * 开工前：调用 align_first 预填一张「开工确认单」，用户在输入框上方的可编辑表单里
 * 修改或点「润色」让 AI 扩写；点「确认并开工」后，最终字段回传模型并放行门禁。
 * 未确认时用 tools.guard 拦截常见改动类工具；交付前由提示词要求逐条对照验收标准自检。
 *
 * 本文件不依赖第三方包，只使用 DSH 运行时提供的 ctx 服务。
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const name = 'align-first'
export const inject = ['tools', 'systemPrompt', 'agents', 'sessionProjections', 'commands']

export const ALIGN_TOOL = 'align_first'
export const FORM_PROJECTION_KEY = 'alignFirstForm'
export const SUBMIT_COMMAND = 'align-first-submit'
export const POLISH_COMMAND = 'align-first-polish'
export const CANCEL_COMMAND = 'align-first-cancel'
export const SETTINGS_GET_COMMAND = 'align-first-settings-get'
export const SETTINGS_SET_COMMAND = 'align-first-settings-set'
export const BRIDGE_PATH = '/api/align-first/bridge'

/** 确认单的 6 个文本字段（「目的 + 交付」合并为 goal）。 */
export const SURVEY_FIELDS = ['goal', 'must', 'avoid', 'acceptance', 'materials', 'uncertainty']
export const SURVEY_FIELD_LABELS = {
  goal: '目标与交付',
  must: '必须',
  avoid: '不要',
  acceptance: '验收标准',
  materials: '材料',
  uncertainty: '不确定时',
}

const DEFAULT_GATE_TOOLS = [
  'write',
  'edit',
  'apply_patch',
  'pwsh',
  'cua_run_code',
  'subagent',
  'subagent_fork',
  'workflow',
]
const DEFAULT_SKIP_PRESETS = ['qq-chat', 'qq-chat-v2']
const DEFAULT_ONLY_PRESETS = ['cordis']
const DEFAULT_UNCERTAINTY = '先查证；仍不确定就问我。'

/**
 * 不是“驱动模型干活”的用户角色消息：上下文注入、回执、提问回复等。
 * 找“本轮驱动消息”时跳过它们，避免这些注入把刚确认过的状态冲掉。
 */
export const CONTEXT_SOURCE_KINDS = new Set([
  'runtime-context',
  'time-context',
  'skill-catalog',
  'agent-message',
  'subagent-settled',
  'user-approval',
  'user-question-reply',
  'action-cards',
  'agent-instructions',
  'cua-activity',
  'plugin-reference',
  'ptc-mode',
])

const READ_ONLY_PWSH_PREFIXES = [
  'get-',
  'test-',
  'measure-',
  'resolve-',
  'select-',
  'sort-',
  'where-',
  'format-',
  'group-',
  'compare-',
  'join-',
  'split-',
  'convertfrom-',
  'convertto-',
  'foreach-',
  'read-',
  'show-',
]
const READ_ONLY_PWSH_EXACT = new Set(['out-string', 'write-output', 'write-host', 'ls', 'dir', 'cat', 'type', 'pwd', 'echo'])

const MAX_TEXT = 2000
const MAX_QUESTIONS = 6
const MAX_OPTIONS = 8
const MAX_QUESTION_CHARS = 600
const MAX_OPTION_LABEL = 120
const MAX_OPTION_DESCRIPTION = 400
const MAX_FIELD_CHARS = 6000
const MAX_DIRECTION_CHARS = 1000

const GUIDE = [
  '## 开工确认单（Kickoff Confirmation）',
  '',
  '接到需要动手完成的任务时，先调用 align_first 生成「开工确认单」，由用户修改并点「确认并开工」后再执行。先把六项写满（没有的写「无」），再写 questions：',
  '只做纯问答、查资料或只读调查时，不要调用 align_first；直接用 read、grep、glob、web_search、web_fetch 等只读工具或只读 pwsh 即可。',
  '- goal：目标与交付——给谁看、为什么做、要交付什么（目的 + 交付物 + 范围）；',
  '- must：必须满足的硬约束；',
  '- avoid：不要做 / 非目标；',
  '- acceptance：可逐条检验的验收标准；',
  '- materials：要用的材料、路径、链接或示例；',
  '- uncertainty：拿不准时希望 AI 怎么办（默认「先查证；仍不确定就问我」）；',
  '- questions：需要用户决定的待确认项（数组，没有就 []）。每项必须是带至少 2 个选项的问题 { question, options: [{ label, description? }], multi_select? }；推荐项放第一位并在 label 末尾加「（推荐）」。',
  '',
  '用户会在这张可编辑确认单里直接改这些字段，还可以点每格的「润色」让 AI 按方向扩写或改写。工具结果里的 fields 和 answers 是用户确认后的最终版本，必须以此为准——不要再引用你调用时写的旧稿。',
  '只有返回 status: "confirmed" 后，同一轮用户消息内才可以继续动手，不要重复确认。',
  '用户确认前，改动类工具会被「开工确认单」拦截。被拦截时先判断：若只是查资料/回答纯问答，不要调用 align_first，改用 read、grep、glob、web_search、web_fetch 或简化的只读 pwsh；确实要改动或执行修改类命令时，再调用 align_first。不要绕过。',
  'align_first 会等用户回答（不会自动超时或取消）；用户没有确认前，不要继续改动。',
  '只有用户亲手发来的消息需要对齐；定时任务等自动消息不需要。',
  '交付前逐条对照 acceptance 自检，并明确区分「已核实」与「未核实」；未核实的内容不要当作事实陈述。',
].join('\n')

const FIELDS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: Object.fromEntries(SURVEY_FIELDS.map(key => [key, { type: 'string' }])),
  required: [...SURVEY_FIELDS],
}

const RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['confirmed', 'unavailable', 'already_confirmed', 'cancelled'] },
    forUserMessageSeq: { type: 'number' },
    answers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          question: { type: 'string' },
          selected: { type: 'array', items: { type: 'string' } },
          custom: { type: 'string' },
        },
        required: ['question', 'selected', 'custom'],
      },
    },
    fields: FIELDS_SCHEMA,
    note: { type: 'string' },
  },
  required: ['status', 'forUserMessageSeq', 'answers', 'note'],
}

const PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    goal: {
      type: 'string',
      description: '目标与交付：给谁、为什么做、最后要交付什么（目的 + 交付物 + 范围），用一两段话写满。',
    },
    must: {
      type: 'string',
      description: '必须满足的硬约束；没有就写「无」。',
    },
    avoid: {
      type: 'string',
      description: '不要做 / 非目标；没有就写「无」。',
    },
    acceptance: {
      type: 'string',
      description: '可逐条检验的验收标准（可写多行）。',
    },
    materials: {
      type: 'string',
      description: '要用的材料、文件路径、链接或示例；没有就写「无」。',
    },
    uncertainty: {
      type: 'string',
      description: '拿不准时希望 AI 怎么办，例如「先查证；仍不确定就问我」；用户可直接修改。',
    },
    questions: {
      type: 'array',
      description: '待确认的问题（数组，没有就给 []）。每个待确认项都必须写成带可选项的问题，不要把问题只写成文字陈述。每项要有 question 和至少 2 个 options；用户可以直接点选，或在输入框写自定义答案。',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          question: { type: 'string', description: '要问用户的完整问题。' },
          options: {
            type: 'array',
            description: '可选答案，至少 2 个；推荐项放第一位，并在 label 末尾加「（推荐）」。',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                label: { type: 'string', description: '选项的短标签。' },
                description: { type: 'string', description: '可选的说明文字。' },
              },
              required: ['label'],
            },
          },
          multi_select: { type: 'boolean', description: '是否允许多选；默认 false。' },
        },
        required: ['question', 'options'],
      },
    },
  },
  required: ['goal', 'must', 'avoid', 'acceptance', 'materials', 'uncertainty', 'questions'],
}

function isRecord(value) {
  return typeof value === 'object' && value !== null
}

function cleanString(value, max) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

/** 确认单 6 个字段的裁剪；空 uncertainty 用默认口令补齐。 */
export function normalizeFields(value) {
  const raw = isRecord(value) ? value : {}
  const fields = {}
  for (const key of SURVEY_FIELDS) fields[key] = cleanString(raw[key], MAX_FIELD_CHARS)
  if (fields.uncertainty === '') fields.uncertainty = DEFAULT_UNCERTAINTY
  return fields
}

/**
 * 校验并整理 questions：每项必须是有 question 和至少 2 个不同 options 的对象。
 * 不合法时抛错（模型会收到清晰的错误信息并修正重试）。
 */
export function prepareQuestions(value) {
  if (!Array.isArray(value)) throw new Error('align_first 的 questions 必须是数组；没有待确认项就传 []。')
  if (value.length > MAX_QUESTIONS) throw new Error(`align_first 的 questions 最多 ${MAX_QUESTIONS} 个。`)
  return value.map((entry, index) => {
    const where = `align_first.questions[${index}]`
    if (!isRecord(entry)) throw new Error(`${where} 必须是对象 { question, options, multi_select? }。`)
    const question = cleanString(entry.question, MAX_QUESTION_CHARS)
    if (question === '') throw new Error(`${where}.question 不能为空。`)
    if (!Array.isArray(entry.options)) throw new Error(`${where}.options 必须是至少 2 项的数组。`)
    if (entry.options.length > MAX_OPTIONS) throw new Error(`${where}.options 最多 ${MAX_OPTIONS} 项。`)
    const seen = new Set()
    const options = []
    for (let optionIndex = 0; optionIndex < entry.options.length; optionIndex += 1) {
      const option = entry.options[optionIndex]
      if (!isRecord(option)) throw new Error(`${where}.options[${optionIndex}] 必须是 { label, description? }。`)
      const label = cleanString(option.label, MAX_OPTION_LABEL)
      if (label === '') throw new Error(`${where}.options[${optionIndex}].label 不能为空。`)
      if (seen.has(label)) throw new Error(`${where} 的选项 label 不能重复：「${label}」。`)
      seen.add(label)
      const description = cleanString(option.description, MAX_OPTION_DESCRIPTION)
      options.push(description === '' ? { label } : { label, description })
    }
    if (options.length < 2) throw new Error(`${where}.options 至少要 2 个不同的选项。`)
    return { question, options, multiSelect: entry.multi_select === true || entry.multiSelect === true }
  })
}

/** 校验 AI 调用 align_first 的六项 + questions。 */
export function validateSurveyArgs(args) {
  const raw = isRecord(args) ? args : {}
  if (typeof raw.goal !== 'string' || raw.goal.trim() === '') {
    throw new Error('align_first 需要非空的 goal（目标与交付）：给谁、为什么做、要交付什么。')
  }
  if (typeof raw.acceptance !== 'string' || raw.acceptance.trim() === '') {
    throw new Error('align_first 需要非空的 acceptance（验收标准）：怎样算做好了。')
  }
  if (raw.questions === undefined) {
    throw new Error('align_first 需要 questions 数组：没有待确认项就传 questions: []。')
  }
  return { fields: normalizeFields(raw), questions: prepareQuestions(raw.questions) }
}

/** 校验用户从确认单提交回来的六项文本。 */
export function validateEditedFields(value) {
  if (!isRecord(value)) throw new Error('确认单字段格式不对。')
  const fields = normalizeFields(value)
  if (fields.goal === '') throw new Error('「目标与交付」不能为空。')
  if (fields.acceptance === '') throw new Error('「验收标准」不能为空。')
  return fields
}

/** 校验待确认问题的选择答案；每个问题都必须有选择或自定义文字。 */
export function validateSubmittedAnswers(value, questions) {
  if (!Array.isArray(value) || value.length !== questions.length) {
    throw new Error(`需要提交 ${questions.length} 个待确认问题的答案。`)
  }
  return value.map((entry, index) => {
    if (!isRecord(entry)) throw new Error(`第 ${index + 1} 个待确认问题的答案格式不对。`)
    const selected = Array.isArray(entry.selected)
      ? entry.selected.filter(item => typeof item === 'string')
      : []
    const custom = cleanString(entry.custom, MAX_TEXT)
    if (selected.length === 0 && custom === '') {
      throw new Error(`待确认问题还没有回答：${questions[index].question}`)
    }
    return { question: questions[index].question, selected: [...new Set(selected)], custom }
  })
}

const LOOSE_SCHEMA = {
  parse(value) { return value },
  safeParse(value) { return { success: true, data: value } },
}

/** 由 align_first 的 tool/call 参数构造对客户端可见的待填确认单。 */
export function createFormView(callId, args) {
  try {
    const { fields, questions } = validateSurveyArgs(args)
    return {
      callId: String(callId),
      fields,
      questions: questions.map((item, index) => ({
        id: `align_q_${index + 1}`,
        question: item.question,
        options: item.options.map(option => ({ ...option })),
        multiSelect: item.multiSelect === true,
      })),
    }
  } catch {
    return null
  }
}

/**
 * 会话投影的纯 fold：tool/call align_first 打开确认单；同 callId 的 tool/result 或 turn/end 关闭。
 * 不需要额外保存用户编辑——草稿只在浏览器组件里，提交后由 tool/result 收口。
 */
export function applyAlignFormEvent(state, event) {
  try {
    if (!isRecord(event)) return state
    if (event.type === 'tool/call' && event.data?.name === ALIGN_TOOL) {
      let args
      try { args = JSON.parse(event.data.arguments) } catch { return state }
      return createFormView(event.data.callId, args) ?? state
    }
    if (event.type === 'tool/result' && state) {
      const callId = event.data?.message?.toolCallId
      if (callId !== undefined && callId === state.callId) return null
      return state
    }
    if (event.type === 'turn/end' && state) return null
    return state
  } catch {
    return state
  }
}

/** 注册给客户端 useProjection('alignFirstForm') 的会话投影。 */
export const alignFormProjectionDefinition = {
  key: FORM_PROJECTION_KEY,
  stateSchema: LOOSE_SCHEMA,
  init: () => null,
  apply: applyAlignFormEvent,
  wire: { viewSchema: LOOSE_SCHEMA, view: state => state },
  stateVersion: 1,
}

/** 读取插件行的 config；非法字段回退到默认值。 */
export function resolveOptions(config = {}) {
  const raw = isRecord(config) ? config : {}
  const strings = value => Array.isArray(value)
    ? value.filter(entry => typeof entry === 'string' && entry.trim() !== '')
    : undefined
  const gateTools = strings(raw.gateTools) ?? DEFAULT_GATE_TOOLS
  const skipPresets = strings(raw.skipPresets) ?? DEFAULT_SKIP_PRESETS
  const onlyPresets = strings(raw.onlyPresets) ?? DEFAULT_ONLY_PRESETS
  return {
    enforce: raw.enforce !== false,
    gateTools: new Set(gateTools),
    skipPresets: new Set(skipPresets),
    onlyPresets: new Set(onlyPresets),
    pwshReadOnly: raw.pwshReadOnly !== false,
    sessionOverrides: new Map(),
    globalEnabled: true,
  }
}

/**
 * 最近一条“驱动本轮工作”的用户角色消息，跳过 runtime-context 等上下文注入。
 * 返回 { seq, kind }；找不到时返回 null。kind === 'user' 才是人工发来的消息。
 */
export function latestDriverMessage(session) {
  if (!session || typeof session.snapshotEvents !== 'function') return null
  const events = session.snapshotEvents()
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (!isRecord(event) || event.type !== 'user/message') continue
    const rawKind = event.data?.source?.kind
    const kind = typeof rawKind === 'string' && rawKind !== '' ? rawKind : 'user'
    if (CONTEXT_SOURCE_KINDS.has(kind)) continue
    return { seq: typeof event.seq === 'number' ? event.seq : -1, kind }
  }
  return null
}

/** 最近一条人工发来的用户消息 seq；自动消息或找不到时返回 -1。 */
export function latestHumanMessageSeq(session) {
  const driver = latestDriverMessage(session)
  return driver && driver.kind === 'user' ? driver.seq : -1
}

/**
 * 该用户消息之后是否已经有一条“已确认”的 align_first 结果。
 * 依据是会话日志里的 tool/result.meta.alignFirst，而不是进程内缓存；恢复会话后同样有效。
 * 兼容旧版把随后的上下文注入 seq 记进 forUserMessageSeq 的记录（它同样 >= 人工消息 seq）。
 */
export function isAlignmentConfirmed(session, forSeq) {
  if (!session || typeof session.snapshotEvents !== 'function') return false
  if (typeof forSeq !== 'number' || forSeq < 0) return false
  const events = session.snapshotEvents()
  for (const event of events) {
    if (!isRecord(event) || event.type !== 'tool/result') continue
    if (typeof event.seq !== 'number' || event.seq <= forSeq) continue
    const marker = event.data?.meta?.alignFirst
    if (marker?.status === 'confirmed'
      && typeof marker?.forUserMessageSeq === 'number'
      && marker.forUserMessageSeq >= forSeq) return true
  }
  return false
}

/** 当前会话的 agent preset id；没有就返回空字符串。 */
export function presetOf(ctx, session) {
  const direct = session?.header?.agentPreset
  if (typeof direct === 'string' && direct !== '') return direct
  try {
    const presets = ctx?.get?.('agentPresets') ?? ctx?.agentPresets
    const id = presets?.presetForSession?.(session)
    if (typeof id === 'string') return id
  } catch {
    // 读不到预设名时按空字符串处理
  }
  return ''
}

/**
 * 本会话是否启用插件：不是 subagent/side，preset 在 onlyPresets 内（空集合表示不限制），
 * 且不在 skipPresets 里。默认只对 cordis 预设启用。
 */
export function isDefaultEnabledSession(ctx, session, options) {
  if (!session) return false
  const origin = session.header?.origin
  if (origin === 'subagent' || origin === 'side') return false
  const preset = presetOf(ctx, session)
  if (preset !== '' && options.skipPresets.has(preset)) return false
  if (options.onlyPresets.size > 0 && !options.onlyPresets.has(preset)) return false
  return true
}

/**
 * 生效的启用判定：subagent/side 永远停用；有按对话的手动开关（sessionOverrides）时听手动的；
 * 没设置过就沿用默认（onlyPresets / skipPresets）。
 */
export function isEnabledSession(ctx, session, options) {
  if (!session) return false
  const origin = session.header?.origin
  if (origin === 'subagent' || origin === 'side') return false
  if (options.globalEnabled === false) return false
  const override = options.sessionOverrides instanceof Map ? options.sessionOverrides.get(session.id) : undefined
  if (override === true) return true
  if (override === false) return false
  return isDefaultEnabledSession(ctx, session, options)
}

/** 按对话开关的持久化文件位置（profile 目录下的 JSON 文件）。 */
export function sessionOverridesFile() {
  const base = process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh')
  return path.join(base, 'align-first-session-overrides.json')
}

/** 读取总开关 + 按对话开关（坏文件按默认设置处理）。 */
export function loadAlignFirstSettings(file = sessionOverridesFile()) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!isRecord(parsed)) return { overrides: new Map(), globalEnabled: true }
    const source = isRecord(parsed.overrides) ? parsed.overrides : {}
    const out = new Map()
    for (const [id, value] of Object.entries(source)) {
      if (id !== '' && typeof value === 'boolean') out.set(id, value)
    }
    return { overrides: out, globalEnabled: parsed.globalEnabled !== false }
  } catch {
    return { overrides: new Map(), globalEnabled: true }
  }
}

/** 原子写入总开关 + 按对话开关文件（先写 .tmp 再 rename）。 */
export function saveAlignFirstSettings(state, file = sessionOverridesFile()) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({
    version: 2,
    globalEnabled: state.globalEnabled !== false,
    overrides: Object.fromEntries(state.overrides ?? []),
  }, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, file)
}

/** 读取按对话开关（兼容旧调用）。 */
export function loadSessionOverrides(file = sessionOverridesFile()) {
  return loadAlignFirstSettings(file).overrides
}

/** 写按对话开关并保留现有总开关（兼容旧调用）。 */
export function saveSessionOverrides(overrides, file = sessionOverridesFile()) {
  const current = loadAlignFirstSettings(file)
  saveAlignFirstSettings({ globalEnabled: current.globalEnabled, overrides }, file)
}

/**
 * 判断一条 pwsh 命令是否“看起来只读”。这是减少误拦的启发式，不是安全边界：
 * 接受由分号/换行分隔的多条简单管道；每条管道的每段都以白名单里的只读 cmdlet 开头，
 * 且不含变量、子表达式、脚本块、重定向、后台等。仍然是启发式，不是安全边界。
 */
export function isReadOnlyPwsh(args) {
  try {
    if (!isRecord(args) || typeof args.command !== 'string') return false
    if (args.run_in_background === true) return false
    const command = args.command.trim()
    if (command === '' || command.length > 4000) return false
    for (const token of ['`', '$', '(', ')', '{', '}', '&', '=', '>', '<', '::']) {
      if (command.includes(token)) return false
    }
    const statements = command.replace(/\r\n?/g, '\n').split(/[;\n]/).map(statement => statement.trim())
    if (statements.length === 0 || statements.some(statement => statement === '')) return false
    for (const statement of statements) {
      const segments = statement.split('|').map(segment => segment.trim())
      if (segments.length === 0 || segments.some(segment => segment === '')) return false
      for (const segment of segments) {
        const match = /^([A-Za-z][A-Za-z0-9-]*)/.exec(segment)
        if (!match) return false
        const verb = match[1].toLowerCase()
        const allowed = READ_ONLY_PWSH_EXACT.has(verb)
          || READ_ONLY_PWSH_PREFIXES.some(prefix => verb.startsWith(prefix))
        if (!allowed) return false
      }
    }
    return true
  } catch {
    return false
  }
}

/**
 * tools.guard 的判定：只有“最新的人工驱动消息尚未确认 + 命中 gateTools”才拒绝。
 * 自动消息（schedule/goal/...）不需要确认；简单只读的 pwsh 命令也放行。
 * 任何内部异常都放行，避免提示插件把正常任务卡死。
 */
export function gateDecision(ctx, exec, options) {
  try {
    if (!options.enforce) return undefined
    if (!isRecord(exec) || typeof exec.name !== 'string') return undefined
    if (exec.name === ALIGN_TOOL) return undefined
    if (!options.gateTools.has(exec.name)) return undefined
    const agent = exec.agent
    const session = agent?.session
    if (!session) return undefined
    if (!isEnabledSession(ctx, session, options)) return undefined
    const driver = latestDriverMessage(session)
    if (!driver || driver.kind !== 'user' || driver.seq < 0) return undefined
    if (exec.name === 'pwsh' && options.pwshReadOnly !== false && isReadOnlyPwsh(exec.arguments)) return undefined
    if (isAlignmentConfirmed(session, driver.seq)) return undefined
    return {
      reason: `「开工确认单」检查未通过：本轮用户消息还没有经过 align_first 确认，已拦截 ${exec.name}。`
        + '先判断是否只是查资料或回答纯问答：如果是，不要调用 align_first；改用 read、grep、glob、web_search、web_fetch 等只读工具，或把 pwsh 命令简化为只读形式。'
        + '只有确实需要改动或执行修改类命令时才调用 align_first：用 goal、must、avoid、acceptance、materials、uncertainty 和 questions 写出开工确认单，请用户确认后继续。'
        + '不要绕过这项检查，也不要对同一条用户消息重复确认。',
      info: { name: 'align-first', code: 'ALIGNMENT_REQUIRED' },
    }
  } catch {
    return undefined
  }
}

function unavailable(forSeq, note) {
  return { status: 'unavailable', forUserMessageSeq: forSeq, answers: [], note }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

/** 解析客户端命令的 rawInput JSON；失败抛清晰错误。 */
export function parseUiPayload(rawInput) {
  let parsed
  try {
    parsed = JSON.parse(String(rawInput ?? '').trim())
  } catch {
    throw new Error('客户端命令的数据不是合法 JSON。')
  }
  if (!isRecord(parsed)) throw new Error('客户端命令的数据格式不对。')
  return parsed
}

/** 生成给润色模型的 system + user 文本。 */
export function buildPolishPrompt(field, fields, current, direction) {
  const label = SURVEY_FIELD_LABELS[field] ?? field
  const formText = SURVEY_FIELDS
    .map(key => `【${SURVEY_FIELD_LABELS[key]}】\n${fields[key] === '' ? '（空）' : fields[key]}`)
    .join('\n\n')
  const system = '你是「开工确认单」插件里的润色助手。用户会给你一张开工确认单里某一格的当前文字、整张确认单和「润色方向」。'
    + '请只输出这一格改写后的纯文本，不要解释、不要代码块、不要加引号。'
    + '规则：1) 严格按润色方向处理（例如更具体、补充验收点、加例子、写更多细节、语气正式）；可以扩写，但不得编造用户没说过的事实，也不要把推测写成用户已经确定的要求；'
    + '2) 保留用户原文里的数字、名字、路径和否定条件；3) 用用户的语言写，通常为简体中文，排版清晰，必要时用短列表或编号；'
    + '4) 不要输出别的字段，也不要输出整张表，只输出这一格的新内容。'
  const user = [
    `字段：${label}（${field}）`,
    `润色方向：${direction || '未指定。按更清晰、更具体、保留原意润色。'}`,
    '',
    '当前这一格的文字：',
    current || '（空）',
    '',
    '整张确认单（含用户目前的编辑）：',
    formText,
    '',
    '请只输出这一格润色后的新文字。',
  ].join('\n')
  return { system, user }
}

function cleanPolishedText(text) {
  let value = String(text ?? '').trim()
  const fenced = /^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```\s*$/.exec(value)
  if (fenced) value = fenced[1].trim()
  return value.slice(0, MAX_FIELD_CHARS)
}

/** 从 invocation 推当前会话的模型配置。 */
function modelConfigOf(agent) {
  try {
    return agent?.session?.requestHeader?.()?.config ?? undefined
  } catch {
    return undefined
  }
}

/** 内部操作共享逻辑：HTTP bridge 与兼容用的内部命令都走这里。 */
function createUiActions(ctx, pending, options) {
  const entryFor = payload => {
    const entry = pending.get(payload.callId)
    if (!entry) throw new Error('没有正在等待确认的确认单（可能已经提交、取消或过期）。')
    return entry
  }
  const verify = (entry, payload, context) => {
    if (context?.agentId !== undefined && entry.agentId !== context.agentId) {
      throw new Error('没有正在等待确认的确认单（可能已经提交或已取消）。')
    }
    if (payload.sessionId !== undefined && entry.sessionId !== payload.sessionId) {
      throw new Error('确认单不属于当前对话。')
    }
  }
  return {
    submit(payload, context = {}) {
      const entry = entryFor(payload)
      verify(entry, payload, context)
      const fields = validateEditedFields(payload.fields)
      const answers = validateSubmittedAnswers(payload.answers, entry.questions)
      pending.delete(payload.callId)
      entry.resolve({ fields, answers })
      return { message: '确认单已提交，等待模型继续。' }
    },
    cancel(payload, context = {}) {
      const entry = entryFor(payload)
      verify(entry, payload, context)
      pending.delete(payload.callId)
      entry.resolve({ cancelled: true })
      return { message: '已放弃本次对齐。' }
    },
    async polish(payload, context = {}) {
      if (!SURVEY_FIELDS.includes(payload.field)) throw new Error('未知的确认单字段。')
      const entry = entryFor(payload)
      verify(entry, payload, context)
      const current = cleanString(payload.current, MAX_FIELD_CHARS)
      const direction = cleanString(payload.direction, MAX_DIRECTION_CHARS)
      const fields = normalizeFields(payload.fields)
      fields[payload.field] = current
      const prompt = buildPolishPrompt(payload.field, fields, current, direction)
      const llm = ctx.get?.('llm') ?? ctx.llm
      if (!llm || typeof llm.stream !== 'function') throw new Error('当前安装没有可用的模型服务。')
      const config = modelConfigOf(entry.agent)
      if (!config?.provider || !config?.model) throw new Error('还没有可用的模型配置，请稍后再试。')
      let text = ''
      let blockText = ''
      const stream = llm.stream({
        provider: config.provider,
        model: config.model,
        system: prompt.system,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
        maxTokens: 1400,
        temperature: 0.3,
        signal: context.signal,
      })
      for await (const chunk of stream) {
        if (!isRecord(chunk)) continue
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        else if (chunk.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') blockText = chunk.block.text
        else if (chunk.type === 'finish') {
          const reason = chunk.reason
          if (reason?.kind === 'error') throw new Error(reason.failure?.message ?? '润色模型调用失败')
          if (reason?.kind === 'aborted') throw new Error('润色被取消')
        }
      }
      const polished = cleanPolishedText(text || blockText)
      if (polished === '') throw new Error('模型没有返回润色结果。')
      return { text: polished }
    },
    reuseLast(payload, context = {}) {
      const entry = entryFor(payload)
      verify(entry, payload, context)
      const prev = options.lastConfirmed?.get(entry.sessionId)
      if (!prev) throw new Error('还没有上一次已确认的确认单可以沿用。')
      pending.delete(payload.callId)
      entry.resolve({ fields: prev.fields, answers: prev.answers, reused: true })
      return { message: '已沿用上次确认单并确认本次。' }
    },
    peekLast(payload) {
      const entry = pending.get(payload.callId)
      const sid = typeof payload.sessionId === 'string' && payload.sessionId !== ''
        ? payload.sessionId
        : entry?.sessionId
      const prev = sid ? options.lastConfirmed?.get(sid) : undefined
      return { available: Boolean(prev), forUserMessageSeq: prev?.seq ?? null }
    },
  }
}

/** 旧的内部命令保留作兼容；Web 客户端已改走 HTTP bridge，不再写命令日志。 */
function registerUiCommands(ctx, actions) {
  const fail = error => ({ kind: 'error', text: errorMessage(error) })
  ctx.commands.register({
    name: SUBMIT_COMMAND,
    description: '提交「开工确认单」的编辑结果（「开工确认单」插件内部使用）',
    input: { hint: '由确认单界面自动发送' },
    recordInput: false,
    handler(invocation) {
      try {
        const value = actions.submit(parseUiPayload(invocation.rawInput), { agentId: invocation.agent?.id })
        return { kind: 'success', text: value.message }
      } catch (error) {
        return fail(error)
      }
    },
  })
  ctx.commands.register({
    name: POLISH_COMMAND,
    description: '按用户方向润色确认单中的一格（「开工确认单」插件内部使用）',
    input: { hint: '由确认单界面自动发送' },
    recordInput: false,
    async handler(invocation) {
      try {
        const value = await actions.polish(parseUiPayload(invocation.rawInput), {
          agentId: invocation.agent?.id,
          signal: invocation.signal,
        })
        return { kind: 'success', text: JSON.stringify({ text: value.text }) }
      } catch (error) {
        return fail(error)
      }
    },
  })
  ctx.commands.register({
    name: CANCEL_COMMAND,
    description: '放弃当前等待确认的确认单（「开工确认单」插件内部使用）',
    input: { hint: '由确认单界面自动发送' },
    recordInput: false,
    handler(invocation) {
      try {
        const value = actions.cancel(parseUiPayload(invocation.rawInput), { agentId: invocation.agent?.id })
        return { kind: 'success', text: value.message }
      } catch (error) {
        return fail(error)
      }
    },
  })
}

function createTool(ctx, options, pending) {
  return {
    name: ALIGN_TOOL,
    host: 'independent',
    description: '仅在确实需要动手改动（写文件、运行修改类命令、调用会动手的工具）时调用。纯问答、查资料或只读调查不要调用本工具：优先用 read、grep、glob、web_search、web_fetch 或简单只读 pwsh；被门禁拦下但只是查资料时，也不要为了继续查资料而调用本工具。生成「开工确认单」并等用户在可编辑表单里确认：填 goal（目标与交付）、must（必须）、avoid（不要）、acceptance（验收标准）、materials（材料）、uncertainty（不确定时）和 questions（带选项的待确认问题）。用户会原地修改这些字段，还可以点「润色」让 AI 按方向扩写；点「确认并开工」后的最终 fields 与 answers 会回传，必须以此为准。只有 status 为 "confirmed" 后才能继续改动；unavailable 表示当前不能确认（自动消息、子代理、非启用预设等）。',
    parameters: PARAMETERS,
    output: {
      schema: RESULT_SCHEMA,
      render(_args, value) {
        let text = value.note
        if (value.fields) {
          text += '\n\n最终确认单（用户确认版，以此为准）：\n'
          for (const key of SURVEY_FIELDS) {
            text += `\n【${SURVEY_FIELD_LABELS[key]}】\n${value.fields[key] === '' ? '（空）' : value.fields[key]}\n`
          }
        }
        if (Array.isArray(value.answers) && value.answers.length > 0) {
          text += '\n\n待确认问题的回答（answers）：\n' + JSON.stringify(value.answers, null, 2)
        }
        return [{ type: 'text', text }]
      },
      presentationMeta(_args, value) {
        return {
          alignFirst: {
            v: 1,
            status: value.status,
            forUserMessageSeq: value.forUserMessageSeq,
          },
        }
      },
    },
    async execute(args, exec) {
      const { fields, questions } = validateSurveyArgs(isRecord(args) ? args : {})

      const agent = exec?.agent
      const session = agent?.session
      if (!agent || !session) {
        return unavailable(-1, '当前没有可与用户交互的会话，无法确认。请把假设与未决问题写入最终结果。')
      }
      if (session.header?.origin === 'subagent') {
        return unavailable(-1, '子代理不能直接向用户提问。请把 assumptions、questions 与 acceptance 汇报给父代理，由父代理调用 align_first 请用户确认。')
      }
      if (!isEnabledSession(ctx, session, options)) {
        return unavailable(-1, '当前角色预设不启用「开工确认单」，请直接按该角色的规则完成工作。')
      }
      const driver = latestDriverMessage(session)
      if (!driver || driver.seq < 0) {
        return unavailable(-1, '当前会话没有需要对齐的用户消息，无需确认，直接继续。')
      }
      if (driver.kind !== 'user') {
        return unavailable(driver.seq, `当前消息来自自动流程（source.kind = "${driver.kind}"），无需对齐确认；直接继续完成它，并照常做交付前自检。`)
      }
      const forSeq = driver.seq
      if (isAlignmentConfirmed(session, forSeq)) {
        return {
          status: 'already_confirmed',
          forUserMessageSeq: forSeq,
          answers: [],
          note: `本轮（用户消息 #${forSeq}）已经确认过确认单，不再重复弹出。请直接按上一条 confirmed 结果里的最终 fields 与 answers 继续，不要再次调用 align_first。`,
        }
      }
      const callId = exec.callId

      const submission = await new Promise((resolve, reject) => {
        const signal = exec.signal
        const onAbort = () => {
          pending.delete(callId)
          const reason = signal?.reason
          reject(reason instanceof Error ? reason : new Error('align_first was aborted'))
        }
        if (signal?.aborted) {
          onAbort()
          return
        }
        signal?.addEventListener?.('abort', onAbort, { once: true })
        pending.set(callId, {
          callId,
          agentId: agent.id,
          agent,
          sessionId: session.id,
          forSeq,
          fields,
          questions,
          resolve(value) {
            signal?.removeEventListener?.('abort', onAbort)
            resolve(value)
          },
          reject,
        })
      })

      if (submission.cancelled) {
        return {
          status: 'cancelled',
          forUserMessageSeq: forSeq,
          answers: [],
          note: '用户已点击「放弃本次」，放弃了确认单。请立即停止本轮，不要调用任何改动类工具；用简短文字请用户指示下一步即可。',
        }
      }
      try {
        options.lastConfirmed?.set(session.id, { seq: forSeq, fields: submission.fields, answers: submission.answers })
      } catch {
        // 沿用上次的功能只是便利；记录失败不影响本轮确认
      }
      const note = submission.reused
        ? `用户选择沿用上次确认单，并确认用于本轮（用户消息 #${forSeq}）。下面 fields 是本轮生效的最终版本，必须以此为准；同一轮用户消息内不要再次调用 align_first。交付前逐条对照 acceptance 自检。`
        : `用户已在「开工确认单」中编辑并点击「确认并开工」（用户消息 #${forSeq}）。下面 fields 是用户确认后的最终版本，必须以此为准（可能和 AI 原稿不同）；answers 是待确认问题的回答。按最终确认单执行；同一轮用户消息内不要再次调用 align_first。交付前逐条对照 acceptance 自检。`
      return {
        status: 'confirmed',
        forUserMessageSeq: forSeq,
        fields: submission.fields,
        answers: submission.answers,
        note,
      }
    },
  }
}

export async function apply(ctx, config = {}) {
  const options = resolveOptions(config)
  const pending = new Map()
  const savedSettings = loadAlignFirstSettings()
  options.sessionOverrides = savedSettings.overrides
  options.globalEnabled = savedSettings.globalEnabled
  options.lastConfirmed = new Map()

  let order = 501
  try {
    const planPolicy = ctx.systemPrompt.getSectionOrder('PLAN_POLICY')
    if (typeof planPolicy === 'number') order = planPolicy + 1
  } catch {
    // 保留默认顺序
  }

  ctx.systemPrompt.section({
    name: 'align-first:policy',
    order,
    interpolate: false,
    text: context => {
      try {
        const session = context?.session
        if (session && !isEnabledSession(ctx, session, options)) return ''
      } catch {
        // 判断预设失败时仍给出规则
      }
      return GUIDE
    },
  })

  ctx.tools.register(createTool(ctx, options, pending))
  ctx.tools.guard(exec => gateDecision(ctx, exec, options))
  const uiActions = createUiActions(ctx, pending, options)
  registerUiCommands(ctx, uiActions)

  // 确认单的会话投影：client 通过 useProjection('alignFirstForm') 读取。
  await ctx.sessionProjections.register(alignFormProjectionDefinition)

  // 停用本插件的会话（其它 preset、subagent/side，或按对话开关关掉）连 align_first 工具也看不到；
  // 通过设置页重新启用时要撤销 restrict。
  const hidden = new Map() // sessionId -> { agent, dispose }
  const hideFrom = agent => {
    const id = agent?.session?.id
    if (!id) return
    const existing = hidden.get(id)
    if (existing?.agent === agent) return
    if (existing) {
      try { existing.dispose() } catch { /* ignore */ }
      hidden.delete(id)
    }
    try {
      const dispose = agent.ctx?.tools?.restrict?.({ deny: [ALIGN_TOOL] })
      if (typeof dispose === 'function') hidden.set(id, { agent, dispose })
    } catch {
      // 隐藏失败不影响提示词与 guard 的跳过
    }
  }
  const unhide = id => {
    const existing = hidden.get(id)
    if (!existing) return
    try { existing.dispose() } catch { /* ignore */ }
    hidden.delete(id)
  }
  const review = agent => {
    try {
      const session = agent?.session
      if (!session) return
      if (isEnabledSession(ctx, session, options)) unhide(session.id)
      else hideFrom(agent)
    } catch {
      // ignore
    }
  }
  try {
    for (const agent of ctx.agents.list()) review(agent)
  } catch {
    // agents 服务不可用时只依赖提示词与 guard
  }
  ctx.on('agent/created', ({ agent }) => { review(agent) })
  ctx.on('agent/disposed', ({ agent }) => {
    const id = agent?.session?.id
    if (id && hidden.get(id)?.agent === agent) hidden.delete(id)
  })
  ctx.effect(() => () => {
    for (const entry of hidden.values()) {
      try { entry.dispose() } catch { /* ignore */ }
    }
    hidden.clear()
    for (const entry of pending.values()) {
      try { entry.reject(new Error('align-first plugin unloaded')) } catch { /* ignore */ }
    }
    pending.clear()
  })

  // 读取「开工确认单」设置页需要的状态：总开关 + 手动开关 + 当前 live 会话的默认值。
  const settingsSnapshot = () => {
    const overrides = Object.fromEntries(options.sessionOverrides ?? [])
    const defaults = {}
    try {
      const sessions = ctx.get?.('sessions')?.list?.() ?? []
      for (const session of sessions) {
        if (!session?.id) continue
        if (session.header?.origin === 'subagent' || session.header?.origin === 'side') continue
        defaults[session.id] = isDefaultEnabledSession(ctx, session, options)
      }
    } catch {
      // 读不到 live 会话时 defaults 留空，页面仍显示「默认（按预设）」
    }
    return { globalEnabled: options.globalEnabled !== false, overrides, defaults }
  }

  const applySettingsChange = payload => {
    const nextOverrides = new Map(options.sessionOverrides ?? [])
    let nextGlobal = options.globalEnabled !== false
    if (typeof payload.global === 'boolean') {
      nextGlobal = payload.global
    } else {
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : ''
      if (sessionId === '') throw new Error('缺少对话 ID。')
      if (payload.value !== 'on' && payload.value !== 'off' && payload.value !== 'default') {
        throw new Error('开关值必须是 on、off 或 default。')
      }
      if (payload.value === 'default') nextOverrides.delete(sessionId)
      else nextOverrides.set(sessionId, payload.value === 'on')
    }
    saveAlignFirstSettings({ globalEnabled: nextGlobal, overrides: nextOverrides })
    options.sessionOverrides = nextOverrides
    options.globalEnabled = nextGlobal
    try { for (const agent of ctx.agents.list()) review(agent) } catch { /* ignore */ }
    return settingsSnapshot()
  }

  // 旧的内部命令保留作兼容；客户端已通过下面的 HTTP bridge 读写，不再产生命令日志。
  ctx.commands.register({
    name: SETTINGS_GET_COMMAND,
    description: '读取「开工确认单」按对话的启用设置（插件内部使用）',
    input: { hint: '由设置页面自动发送' },
    recordInput: false,
    handler() {
      try {
        return { kind: 'success', text: JSON.stringify(settingsSnapshot()) }
      } catch (error) {
        return { kind: 'error', text: errorMessage(error) }
      }
    },
  })
  ctx.commands.register({
    name: SETTINGS_SET_COMMAND,
    description: '设置某个对话是否启用「开工确认单」（插件内部使用）',
    input: { hint: '由设置页面自动发送' },
    recordInput: false,
    handler(invocation) {
      try {
        return { kind: 'success', text: JSON.stringify(applySettingsChange(parseUiPayload(invocation.rawInput))) }
      } catch (error) {
        return { kind: 'error', text: errorMessage(error) }
      }
    },
  })

  const runUiAction = async (payload, signal) => {
    if (!isRecord(payload) || typeof payload.action !== 'string') throw new Error('缺少内部操作 action。')
    switch (payload.action) {
      case 'submit': return uiActions.submit(payload, {})
      case 'cancel': return uiActions.cancel(payload, {})
      case 'polish': return uiActions.polish(payload, { signal })
      case 'reuse-last': return uiActions.reuseLast(payload, {})
      case 'peek-last': return uiActions.peekLast(payload)
      case 'pending-list': return {
        count: pending.size,
        sessions: [...new Set([...pending.values()].map(entry => entry.sessionId).filter(Boolean))],
      }
      case 'settings-get': return settingsSnapshot()
      case 'settings-set': return applySettingsChange(payload)
      default: throw new Error('未知的内部操作：' + payload.action)
    }
  }

  const bridgeFetch = async request => {
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    try {
      const payload = await request.json()
      const value = await runUiAction(payload, request.signal)
      return new Response(JSON.stringify({ ok: true, value }), { status: 200, headers })
    } catch (error) {
      return new Response(JSON.stringify({ ok: false, error: errorMessage(error) }), { status: 200, headers })
    }
  }

  const registerBridge = scope => {
    try {
      scope.effect(() => scope.connection.fetch.register({
        path: BRIDGE_PATH,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: bridgeFetch,
      }))
    } catch {
      // 没有 connection 服务时退化为客户端请求报错；核心的工具、提示词与门禁不受影响
    }
  }
  try {
    if (typeof ctx.inject === 'function') ctx.inject(['connection'], registerBridge)
    else registerBridge(ctx)
  } catch {
    // 宿主没有实现 inject 时忽略
  }
}

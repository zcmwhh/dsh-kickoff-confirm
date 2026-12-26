import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  apply,
  applyAlignFormEvent,
  ALIGN_TOOL,
  buildPolishPrompt,
  FORM_PROJECTION_KEY,
  gateDecision,
  isAlignmentConfirmed,
  isEnabledSession,
  isReadOnlyPwsh,
  latestDriverMessage,
  latestHumanMessageSeq,
  loadAlignFirstSettings,
  loadSessionOverrides,
  normalizeFields,
  prepareQuestions,
  resolveOptions,
  saveSessionOverrides,
  sessionOverridesFile,
  SURVEY_FIELDS,
  validateEditedFields,
  validateSubmittedAnswers,
  validateSurveyArgs,
} from '../index.js'

process.env.DSH_PROFILE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'align-first-test-'))
beforeEach(() => { fs.rmSync(sessionOverridesFile(), { force: true }) })
after(() => { fs.rmSync(process.env.DSH_PROFILE_DIR, { recursive: true, force: true }) })

const HUMAN = { seq: 1, type: 'user/message', data: { source: { kind: 'user' } } }

const INPUT = {
  goal: '给项目写一个新的 README，给贡献者看。',
  must: '用中文。',
  avoid: '不要改源代码。',
  acceptance: 'README 在仓库根目录\n包含安装和用法两节',
  materials: 'README.md 与 package.json',
  uncertainty: '先查证；仍不确定就问我',
  questions: [
    {
      question: 'README 是否保留旧的 License 段落？',
      options: [{ label: '保留', description: '保留旧的 License 段落。' }, { label: '删掉' }],
    },
  ],
}

const EDITED_FIELDS = {
  goal: '给新贡献者写一份中文 README（目的：上手更快）。',
  must: '用中文；不要改动现有 API。',
  avoid: '不要重写代码。',
  acceptance: '包含安装、用法、FAQ 三节',
  materials: 'README.md、package.json、docs/',
  uncertainty: '先查证；仍不确定就问我。',
}

function makeSession(events, overrides = {}) {
  return {
    id: overrides.id ?? 'session-test',
    header: { agentPreset: 'cordis', ...overrides.header },
    snapshotEvents: () => events,
    requestHeader: () => ({ config: { provider: 'fake-provider', model: 'fake-model' } }),
    ...overrides.session,
  }
}

function makeExec(name, session, args) {
  return { name, agent: { session }, arguments: args }
}

function fakeRuntime() {
  const calls = { restricted: [], listeners: {}, agentsList: [], sessions: [], commands: {}, bridgeRoutes: {} }
  const ctx = {
    connection: {
      fetch: {
        register(route) { calls.bridgeRoutes[route.path] = route; return async () => {} },
      },
    },
    systemPrompt: {
      getSectionOrder: () => 500,
      section(section) { calls.section = section; return () => {} },
    },
    tools: {
      register(tool) { calls.tool = tool; return () => {} },
      guard(guard) { calls.guard = guard; return () => {} },
    },
    agents: { list: () => calls.agentsList },
    on(event, handler) { calls.listeners[event] = handler; return () => {} },
    effect(callback) {
      const cleanup = callback()
      calls.effects ??= []
      calls.effects.push(cleanup)
      return () => {}
    },
    commands: {
      register(definition) { calls.commands[definition.name] = definition; return () => {} },
    },
    sessionProjections: {
      async register(definition) { calls.projection = definition; return { dispose: async () => {} } },
    },
    get(name) {
      if (name === 'llm') return calls.llm
      if (name === 'sessions') return { list: () => calls.sessions }
      return undefined
    },
  }
  return { ctx, calls }
}

async function bridge(calls, payload) {
  const route = calls.bridgeRoutes['/api/align-first/bridge']
  assert.ok(route, 'bridge route registered')
  const response = await route.fetch({ json: async () => payload })
  return await response.json()
}

async function setup(config = {}) {
  const { ctx, calls } = fakeRuntime()
  await apply(ctx, config)
  return { ctx, calls }
}

function startForm(calls, { callId = 'call-1', input = INPUT, session = makeSession([HUMAN]) } = {}) {
  const agent = { id: 'agent-1', session }
  const exec = { agent, callId, signal: new AbortController().signal }
  const promise = calls.tool.execute(input, exec)
  return { promise, agent, exec }
}

function submitPayload(callId, overrides = {}) {
  return JSON.stringify({
    callId,
    fields: EDITED_FIELDS,
    answers: [{ selected: ['保留'], custom: '' }],
    ...overrides,
  })
}

test('normalizeFields copies the six text fields and fills the default uncertainty', () => {
  const fields = normalizeFields({ ...INPUT, uncertainty: '', extra: 'ignored' })
  assert.deepEqual(Object.keys(fields), SURVEY_FIELDS)
  assert.equal(fields.goal, INPUT.goal)
  assert.equal(fields.uncertainty, '先查证；仍不确定就问我。')
})

test('prepareQuestions requires real selectable questions', () => {
  assert.deepEqual(prepareQuestions([]), [])
  assert.deepEqual(prepareQuestions([
    { question: '  选哪个？  ', options: [{ label: 'A', description: ' a ' }, { label: 'B' }], multi_select: true },
  ]), [{
    question: '选哪个？',
    options: [{ label: 'A', description: 'a' }, { label: 'B' }],
    multiSelect: true,
  }])

  assert.throws(() => prepareQuestions('nope'), /questions 必须是数组/)
  assert.throws(() => prepareQuestions([null]), /必须是对象/)
  assert.throws(() => prepareQuestions([{ question: '  ', options: [{ label: 'A' }, { label: 'B' }] }]), /question 不能为空/)
  assert.throws(() => prepareQuestions([{ question: '选哪个？' }]), /options 必须是至少 2 项的数组/)
  assert.throws(() => prepareQuestions([{ question: '选哪个？', options: [{ label: 'A' }] }]), /至少要 2 个不同的选项/)
  assert.throws(() => prepareQuestions([{ question: '选哪个？', options: [{ label: 'A' }, { label: 'A' }] }]), /不能重复/)
})

test('validateSurveyArgs requires goal, acceptance and questions; edited fields must keep goal and acceptance', () => {
  const parsed = validateSurveyArgs(INPUT)
  assert.equal(parsed.fields.goal, INPUT.goal)
  assert.equal(parsed.questions.length, 1)
  assert.equal(parsed.questions[0].multiSelect, false)

  assert.throws(() => validateSurveyArgs({ ...INPUT, goal: '  ' }), /goal/)
  assert.throws(() => validateSurveyArgs({ ...INPUT, acceptance: '' }), /acceptance/)
  assert.throws(() => validateSurveyArgs({ ...INPUT, questions: undefined }), /questions 数组/)

  assert.throws(() => validateEditedFields({ ...EDITED_FIELDS, goal: '' }), /目标与交付/)
  assert.throws(() => validateEditedFields({ ...EDITED_FIELDS, acceptance: '   ' }), /验收标准/)
  assert.equal(validateEditedFields(EDITED_FIELDS).acceptance, EDITED_FIELDS.acceptance)
})

test('validateSubmittedAnswers requires an answer (selection or custom text) for every question', () => {
  const questions = validateSurveyArgs(INPUT).questions
  assert.deepEqual(validateSubmittedAnswers([{ selected: ['保留'], custom: '' }], questions), [
    { question: INPUT.questions[0].question, selected: ['保留'], custom: '' },
  ])
  assert.deepEqual(validateSubmittedAnswers([{ selected: [], custom: ' 我来说 ' }], questions), [
    { question: INPUT.questions[0].question, selected: [], custom: '我来说' },
  ])
  assert.throws(() => validateSubmittedAnswers([], questions), /需要提交 1 个/)
  assert.throws(() => validateSubmittedAnswers([{ selected: [], custom: '  ' }], questions), /还没有回答/)
})

test('latestDriverMessage skips context injections and reports the driving message kind', () => {
  const events = [
    HUMAN,
    { seq: 2, type: 'user/message', data: { source: { kind: 'runtime-context' } } },
    { seq: 3, type: 'user/message', data: { source: { kind: 'time-context' } } },
    { seq: 4, type: 'tool/result', data: {} },
    { seq: 6, type: 'user/message', data: { source: { kind: 'user-question-reply' } } },
  ]
  assert.deepEqual(latestDriverMessage(makeSession(events)), { seq: 1, kind: 'user' })
  assert.equal(latestHumanMessageSeq(makeSession(events)), 1)

  events.push({ seq: 8, type: 'user/message', data: { source: { kind: 'schedule' } } })
  assert.deepEqual(latestDriverMessage(makeSession(events)), { seq: 8, kind: 'schedule' })
  assert.equal(latestHumanMessageSeq(makeSession(events)), -1)

  assert.equal(latestDriverMessage(makeSession([])), null)
  assert.equal(latestDriverMessage(undefined), null)
})

test('a confirmation after the human message counts; context-seq legacy markers also count', () => {
  const events = [
    HUMAN,
    { seq: 3, type: 'tool/result', data: { meta: { alignFirst: { v: 1, status: 'confirmed', forUserMessageSeq: 1 } } } },
  ]
  assert.equal(isAlignmentConfirmed(makeSession(events), 1), true)
  assert.equal(isAlignmentConfirmed(makeSession(events), 2), false)

  const legacy = [
    HUMAN,
    { seq: 2, type: 'user/message', data: { source: { kind: 'runtime-context' } } },
    { seq: 4, type: 'tool/result', data: { meta: { alignFirst: { v: 1, status: 'confirmed', forUserMessageSeq: 2 } } } },
  ]
  assert.equal(isAlignmentConfirmed(makeSession(legacy), 1), true)

  events.push({ seq: 5, type: 'user/message', data: { source: { kind: 'user' } } })
  assert.equal(isAlignmentConfirmed(makeSession(events), 5), false)
})

test('gateDecision blocks a gated tool until the current human message is confirmed', () => {
  const options = resolveOptions({})
  const events = [
    HUMAN,
    { seq: 2, type: 'user/message', data: { source: { kind: 'runtime-context' } } },
  ]
  const session = makeSession(events)
  const denial = gateDecision(null, makeExec('write', session), options)
  assert.equal(typeof denial.reason, 'string')
  assert.match(denial.reason, /align_first/)
  assert.equal(denial.info.code, 'ALIGNMENT_REQUIRED')
  for (const name of ['subagent', 'subagent_fork', 'workflow']) {
    assert.ok(gateDecision(null, makeExec(name, session), options), `${name} should be gated by default`)
  }

  assert.equal(gateDecision(null, makeExec('read', session), options), undefined)
  assert.equal(gateDecision(null, makeExec(ALIGN_TOOL, session), options), undefined)

  events.push({
    seq: 4,
    type: 'tool/result',
    data: { meta: { alignFirst: { v: 1, status: 'confirmed', forUserMessageSeq: 1 } } },
  })
  events.push({ seq: 5, type: 'user/message', data: { source: { kind: 'time-context' } } })
  assert.equal(gateDecision(null, makeExec('write', session), options), undefined)

  events.push({ seq: 7, type: 'user/message', data: { source: { kind: 'user' } } })
  assert.ok(gateDecision(null, makeExec('write', session), options))
})

test('automated driving messages do not require confirmation', () => {
  const options = resolveOptions({})
  for (const kind of ['schedule', 'goal', 'session-auto-resume', 'tool-jobs']) {
    const events = [HUMAN, { seq: 3, type: 'user/message', data: { source: { kind } } }]
    assert.equal(gateDecision(null, makeExec('write', makeSession(events)), options), undefined, kind)
  }
})

test('gateDecision skips non-interactive, disabled and preset-excluded cases', () => {
  const base = [HUMAN]
  const blocked = resolveOptions({})
  const sub = makeSession(base, { header: { origin: 'subagent' } })
  assert.equal(gateDecision(null, makeExec('write', sub), blocked), undefined)
  assert.equal(gateDecision(null, makeExec('write', makeSession(base)), resolveOptions({ enforce: false })), undefined)
  assert.equal(gateDecision(null, makeExec('write', makeSession(base)), resolveOptions({ gateTools: ['edit'] })), undefined)

  const qq = makeSession(base, { header: { agentPreset: 'qq-chat-v2' } })
  assert.equal(gateDecision(null, makeExec('write', qq), blocked), undefined)
  assert.ok(gateDecision(null, makeExec('write', qq), resolveOptions({ skipPresets: [], onlyPresets: [] })))
  assert.ok(gateDecision(null, makeExec('write', qq), resolveOptions({ skipPresets: [], onlyPresets: ['cordis', 'qq-chat-v2'] })))

  const standard = makeSession(base, { header: { agentPreset: 'standard' } })
  assert.equal(gateDecision(null, makeExec('write', standard), blocked), undefined)
  assert.ok(gateDecision(null, makeExec('write', standard), resolveOptions({ onlyPresets: ['cordis', 'standard'] })))
  assert.equal(isEnabledSession(null, makeSession(base), blocked), true)
  assert.equal(isEnabledSession(null, standard, blocked), false)
})

test('isReadOnlyPwsh allows simple read-only pipelines and rejects anything ambiguous', () => {
  assert.equal(isReadOnlyPwsh({ command: 'Get-ChildItem -Force' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'Get-Content .\\README.md -TotalCount 20 | Select-Object -First 5' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'Get-ChildItem; Get-Content x' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'Get-ChildItem\r\nGet-Content x | Select-String foo' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'ls; pwd' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'Read-Host -Prompt x' }), true)
  assert.equal(isReadOnlyPwsh({ command: 'Get-ChildItem | Where-Object { $_.Length -gt 1MB }' }), false)
  for (const command of [
    'Set-Content out.txt hi',
    'Get-Content a.txt; Set-Content b.txt hi',
    'Get-Content a.txt | Set-Content b.txt hi',
    'Get-ChildItem; Get-Content $env:USERPROFILE\\x',
    'Get-ChildItem\r\nRemove-Item x',
    'Get-ChildItem;;Get-Content x',
    'Get-ChildItem | ForEach-Object -MemberName Delete',
    'Get-ChildItem > list.txt',
    'Get-ChildItem; Remove-Item x',
    '[IO.File]::WriteAllText("x","y")',
    'Get-Item .\\x | ForEach-Object { Remove-Item $_ }',
    'Get-Content $env:USERPROFILE\\x',
    'Get-Item (Remove-Item x)',
  ]) assert.equal(isReadOnlyPwsh({ command }), false, command)
  assert.equal(isReadOnlyPwsh({ command: 'Get-ChildItem', run_in_background: true }), false)
  assert.equal(isReadOnlyPwsh(null), false)
})

test('gateDecision exempts only read-only pwsh before confirmation', () => {
  const options = resolveOptions({})
  const session = makeSession([HUMAN])
  assert.equal(gateDecision(null, makeExec('pwsh', session, { command: 'Get-ChildItem -Force' }), options), undefined)
  assert.ok(gateDecision(null, makeExec('pwsh', session, { command: 'Set-Content out.txt hi' }), options))
  assert.ok(gateDecision(null, makeExec('pwsh', session, { command: 'Get-ChildItem; Remove-Item x' }), options))
  const strict = resolveOptions({ pwshReadOnly: false })
  assert.ok(gateDecision(null, makeExec('pwsh', session, { command: 'Get-ChildItem' }), strict))
})

test('gateDecision tells pure Q&A to use read-only tools instead of aligning', () => {
  const options = resolveOptions({})
  const session = makeSession([HUMAN])
  const decision = gateDecision(null, makeExec('cua_run_code', session), options)
  assert.ok(decision)
  assert.match(decision.reason, /只是查资料或回答纯问答/)
  assert.match(decision.reason, /read、grep、glob、web_search、web_fetch/)
  assert.match(decision.reason, /不要调用 align_first/)
  assert.match(decision.reason, /只有确实需要改动/)
})

test('applyAlignFormEvent opens a form on align_first tool/call and closes it on its tool/result or turn/end', () => {
  const call = {
    type: 'tool/call',
    seq: 2,
    data: { callId: 'call-1', name: ALIGN_TOOL, arguments: JSON.stringify(INPUT) },
  }
  const state = applyAlignFormEvent(null, call)
  assert.equal(state.callId, 'call-1')
  assert.equal(state.fields.goal, INPUT.goal)
  assert.deepEqual(state.questions[0], {
    id: 'align_q_1',
    question: INPUT.questions[0].question,
    options: INPUT.questions[0].options,
    multiSelect: false,
  })

  const otherResult = { type: 'tool/result', seq: 3, data: { message: { toolCallId: 'other' } } }
  assert.equal(applyAlignFormEvent(state, otherResult), state)
  assert.equal(applyAlignFormEvent(state, { type: 'turn/end', seq: 4, data: {} }), null)

  const result = { type: 'tool/result', seq: 5, data: { message: { toolCallId: 'call-1' } } }
  assert.equal(applyAlignFormEvent(state, result), null)

  const otherTool = { type: 'tool/call', seq: 6, data: { callId: 'c2', name: 'read', arguments: '{}' } }
  assert.equal(applyAlignFormEvent(null, otherTool), null)
  assert.equal(applyAlignFormEvent(null, { type: 'tool/call', seq: 7, data: { callId: 'c3', name: ALIGN_TOOL, arguments: '{oops' } }), null)
})

test('apply registers the projection, the tool, the guard and the commands', async () => {
  const { ctx, calls } = await setup()
  assert.ok(calls.section.text({ session: makeSession([]) }).includes('开工确认单'))
  assert.match(calls.section.text({ session: makeSession([]) }), /纯问答.*不要调用 align_first/)
  assert.match(calls.tool.description, /纯问答.*不要调用本工具/)
  assert.equal(calls.section.text({ session: makeSession([], { header: { agentPreset: 'qq-chat' } }) }), '')
  assert.equal(calls.projection.key, FORM_PROJECTION_KEY)
  assert.equal(typeof calls.tool.execute, 'function')
  assert.equal(typeof calls.commands['align-first-submit'].handler, 'function')
  assert.equal(typeof calls.commands['align-first-polish'].handler, 'function')
  assert.equal(typeof calls.bridgeRoutes['/api/align-first/bridge'].fetch, 'function')
})

test('align_first waits for the Chinese form submit and returns the edited, authoritative fields', async () => {
  const { calls } = await setup()
  const session = makeSession([HUMAN])
  const { promise, agent, exec } = startForm(calls, { session })

  let settled = false
  promise.then(() => { settled = true }, () => { settled = true })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(settled, false)

  const submit = calls.commands['align-first-submit']
  const accepted = await submit.handler({
    agent,
    rawInput: ' ' + submitPayload('call-1'),
    signal: exec.signal,
  })
  assert.equal(accepted.kind, 'success')

  const result = await promise
  assert.equal(result.status, 'confirmed')
  assert.equal(result.forUserMessageSeq, 1)
  assert.deepEqual(result.fields, EDITED_FIELDS)
  assert.deepEqual(result.answers, [
    { question: INPUT.questions[0].question, selected: ['保留'], custom: '' },
  ])
  assert.equal(calls.tool.output.presentationMeta(INPUT, result).alignFirst.status, 'confirmed')
  const rendered = calls.tool.output.render({}, result).map(block => block.text).join('\n')
  assert.match(rendered, /给新贡献者写一份中文 README/)
  assert.match(rendered, /待确认问题的回答/)

  const again = await submit.handler({ agent, rawInput: ' ' + submitPayload('call-1'), signal: exec.signal })
  assert.equal(again.kind, 'error')
})

test('submit validation errors leave the form pending; a later valid submit can still resolve it', async () => {
  const { calls } = await setup()
  const { promise, agent, exec } = startForm(calls)
  const submit = calls.commands['align-first-submit']

  const badFields = await submit.handler({
    agent,
    rawInput: ' ' + submitPayload('call-1', { fields: { ...EDITED_FIELDS, goal: '' } }),
    signal: exec.signal,
  })
  assert.equal(badFields.kind, 'error')
  assert.match(badFields.text, /目标与交付/)

  const noAnswer = await submit.handler({
    agent,
    rawInput: ' ' + submitPayload('call-1', { answers: [{ selected: [], custom: '' }] }),
    signal: exec.signal,
  })
  assert.equal(noAnswer.kind, 'error')
  assert.match(noAnswer.text, /还没有回答/)

  const ok = await submit.handler({ agent, rawInput: ' ' + submitPayload('call-1'), signal: exec.signal })
  assert.equal(ok.kind, 'success')
  assert.equal((await promise).status, 'confirmed')
})

test('polish command calls the LLM with the field, direction, current text and full form', async () => {
  const { ctx, calls } = await setup()
  const { promise, agent, exec } = startForm(calls)
  calls.llm = {
    stream(options) {
      calls.llmOptions = options
      return (async function* () {
        yield { type: 'text-delta', text: '给新贡献者的' }
        yield { type: 'text-delta', text: '中文 README' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }

  const polish = calls.commands['align-first-polish']
  const answer = await polish.handler({
    agent,
    rawInput: ' ' + JSON.stringify({
      callId: 'call-1',
      field: 'goal',
      current: '旧的目标',
      direction: '更具体，加受众',
      fields: EDITED_FIELDS,
    }),
    signal: exec.signal,
  })
  assert.equal(answer.kind, 'success')
  assert.equal(JSON.parse(answer.text).text, '给新贡献者的中文 README')
  assert.equal(calls.llmOptions.provider, 'fake-provider')
  assert.equal(calls.llmOptions.model, 'fake-model')
  assert.match(calls.llmOptions.system, /润色/)
  assert.match(calls.llmOptions.messages[0].content[0].text, /更具体，加受众/)
  assert.match(calls.llmOptions.messages[0].content[0].text, /旧的目标/)

  const invalidField = await polish.handler({
    agent,
    rawInput: ' ' + JSON.stringify({ callId: 'call-1', field: 'nope', current: '', direction: '', fields: EDITED_FIELDS }),
    signal: exec.signal,
  })
  assert.equal(invalidField.kind, 'error')

  const submit = calls.commands['align-first-submit']
  await submit.handler({ agent, rawInput: ' ' + submitPayload('call-1'), signal: exec.signal })
  await promise
})

test('buildPolishPrompt keeps the direction, field and current text together', () => {
  const prompt = buildPolishPrompt('acceptance', EDITED_FIELDS, '旧验收理由', '补两条可验证的标准')
  assert.match(prompt.system, /润色/)
  assert.match(prompt.user, /验收标准/)
  assert.match(prompt.user, /补两条可验证的标准/)
  assert.match(prompt.user, /旧验收理由/)
  assert.match(prompt.user, /目标与交付/)
})

test('align_first declines to ask on automated messages, subagents, and validates the new fields', async () => {
  const { ctx, calls } = await setup()
  const autoSession = makeSession([
    HUMAN,
    { seq: 3, type: 'user/message', data: { source: { kind: 'schedule' } } },
  ])
  const autoResult = await calls.tool.execute(INPUT, {
    agent: { id: 'agent-1', session: autoSession },
    callId: 'auto-1',
    signal: new AbortController().signal,
  })
  assert.equal(autoResult.status, 'unavailable')
  assert.match(autoResult.note, /自动流程/)

  const session = makeSession([HUMAN], { header: { origin: 'subagent' } })
  const subResult = await calls.tool.execute(INPUT, {
    agent: { id: 'agent-2', session },
    callId: 'sub-1',
    signal: new AbortController().signal,
  })
  assert.equal(subResult.status, 'unavailable')

  await assert.rejects(() => calls.tool.execute({ ...INPUT, goal: '  ' }, {
    agent: { id: 'agent-1', session: makeSession([HUMAN]) },
    callId: 'bad-1',
    signal: new AbortController().signal,
  }), /goal/)
  await assert.rejects(() => calls.tool.execute({ ...INPUT, questions: [{ question: 'q', options: [{ label: 'A' }] }] }, {
    agent: { id: 'agent-1', session: makeSession([HUMAN]) },
    callId: 'bad-2',
    signal: new AbortController().signal,
  }), /至少要 2 个/)
})

test('apply hides align_first from disabled agents, including newly created ones', async () => {
  const { ctx, calls } = fakeRuntime()
  const excludedAgent = {
    session: makeSession([HUMAN], { header: { agentPreset: 'standard' } }),
    ctx: { tools: { restrict(filter) { calls.restricted.push(filter); return () => {} } } },
  }
  const enabledAgent = {
    session: makeSession([HUMAN], { header: { agentPreset: 'cordis' } }),
    ctx: { tools: { restrict() { throw new Error('must not restrict the enabled agent') } } },
  }
  calls.agentsList = [excludedAgent, enabledAgent]
  await apply(ctx, {})
  assert.equal(calls.restricted.length, 1)
  assert.deepEqual(calls.restricted[0], { deny: [ALIGN_TOOL] })

  calls.listeners['agent/created']({
    agent: {
      session: makeSession([HUMAN], { header: { agentPreset: 'standard' } }),
      ctx: { tools: { restrict(filter) { calls.restricted.push(filter); return () => {} } } },
    },
  })
  assert.equal(calls.restricted.length, 2)
})

test('per-session override files round-trip and tolerate a corrupt file', () => {
  const file = sessionOverridesFile()
  saveSessionOverrides(new Map([['s-a', true], ['s-b', false]]), file)
  assert.deepEqual([...loadSessionOverrides(file).entries()], [['s-a', true], ['s-b', false]])
  fs.writeFileSync(file, 'not json', 'utf8')
  assert.equal(loadSessionOverrides(file).size, 0)
})

test('settings commands show defaults, persist an override, and change gate + tool visibility', async () => {
  const { ctx, calls } = fakeRuntime()
  const stdSession = makeSession([HUMAN], { id: 's-std', header: { agentPreset: 'standard' } })
  const cordSession = makeSession([HUMAN], { id: 's-cord' })
  calls.sessions = [stdSession, cordSession]
  let disposed = 0
  const stdAgent = {
    id: 'agent-std',
    session: stdSession,
    ctx: { tools: { restrict(filter) { calls.restricted.push(filter); return () => { disposed += 1 } } } },
  }
  calls.agentsList = [stdAgent]
  await apply(ctx, {})
  assert.equal(calls.restricted.length, 1)
  assert.equal(calls.guard(makeExec('write', stdSession)), undefined)

  const get = calls.commands['align-first-settings-get']
  const set = calls.commands['align-first-settings-set']
  const getFirst = await get.handler({ rawInput: ' {}', agent: stdAgent, signal: new AbortController().signal })
  assert.equal(getFirst.kind, 'success')
  const first = JSON.parse(getFirst.text)
  assert.equal(first.defaults['s-std'], false)
  assert.equal(first.defaults['s-cord'], true)
  assert.equal(first.overrides['s-std'], undefined)

  const setOn = await set.handler({
    rawInput: ' ' + JSON.stringify({ sessionId: 's-std', value: 'on' }),
    agent: stdAgent,
    signal: new AbortController().signal,
  })
  assert.equal(setOn.kind, 'success')
  assert.equal(JSON.parse(setOn.text).overrides['s-std'], true)
  assert.equal(disposed, 1)
  assert.ok(calls.guard(makeExec('write', stdSession)))
  assert.equal(loadSessionOverrides(sessionOverridesFile()).get('s-std'), true)

  const { ctx: ctx2, calls: calls2 } = fakeRuntime()
  calls2.sessions = [stdSession]
  await apply(ctx2, {})
  const get2 = calls2.commands['align-first-settings-get']
  const getAfterRestart = await get2.handler({ rawInput: ' {}', agent: stdAgent, signal: new AbortController().signal })
  assert.equal(JSON.parse(getAfterRestart.text).overrides['s-std'], true)

  const setDefault = await set.handler({
    rawInput: ' ' + JSON.stringify({ sessionId: 's-std', value: 'default' }),
    agent: stdAgent,
    signal: new AbortController().signal,
  })
  assert.equal(setDefault.kind, 'success')
  assert.equal(JSON.parse(setDefault.text).overrides['s-std'], undefined)
  assert.equal(calls.guard(makeExec('write', stdSession)), undefined)
  assert.equal(calls.restricted.length, 2)
})

test('align_first hard-stops a repeat call after the same user message is confirmed', async () => {
  const { calls } = await setup()
  const events = [HUMAN]
  const session = makeSession(events)
  const firstForm = startForm(calls, { session })
  const submit = calls.commands['align-first-submit']
  await submit.handler({ agent: firstForm.agent, rawInput: ' ' + submitPayload('call-1'), signal: firstForm.exec.signal })
  assert.equal((await firstForm.promise).status, 'confirmed')
  events.push({
    seq: 2,
    type: 'tool/result',
    data: { meta: { alignFirst: { v: 1, status: 'confirmed', forUserMessageSeq: 1 } } },
  })

  const again = await calls.tool.execute(INPUT, {
    agent: firstForm.agent,
    callId: 'call-2',
    signal: new AbortController().signal,
  })
  assert.equal(again.status, 'already_confirmed')
  assert.equal(again.fields, undefined)
  assert.match(again.note, /不再重复/)
})

test('cancel rejects the wait without confirming; the gate stays closed', async () => {
  const { calls } = await setup()
  const session = makeSession([HUMAN])
  const form = startForm(calls, { session })
  const cancelled = await bridge(calls, { action: 'cancel', sessionId: 'session-test', callId: 'call-1' })
  assert.equal(cancelled.ok, true)
  const result = await form.promise
  assert.equal(result.status, 'cancelled')
  assert.match(result.note, /停止本轮/)
  assert.ok(calls.guard(makeExec('write', session)))
  const after = await bridge(calls, { action: 'submit', callId: 'call-1', sessionId: 'session-test' })
  assert.equal(after.ok, false)
})

test('the form can reuse last confirmed fields for a new human message', async () => {
  const { calls } = await setup()
  const events = [HUMAN]
  const session = makeSession(events)
  const firstForm = startForm(calls, { session })
  await calls.commands['align-first-submit'].handler({
    agent: firstForm.agent,
    rawInput: ' ' + submitPayload('call-1'),
    signal: firstForm.exec.signal,
  })
  await firstForm.promise
  events.push({
    seq: 2,
    type: 'tool/result',
    data: { meta: { alignFirst: { v: 1, status: 'confirmed', forUserMessageSeq: 1 } } },
  })
  events.push({ seq: 3, type: 'user/message', data: { source: { kind: 'user' } } })

  const earlyPeek = await bridge(calls, { action: 'peek-last', sessionId: 'session-test' })
  assert.equal(earlyPeek.value.available, true)
  const secondForm = startForm(calls, { session, callId: 'call-2' })
  const peek = await bridge(calls, { action: 'peek-last', callId: 'call-2' })
  assert.equal(peek.ok, true)
  assert.equal(peek.value.available, true)
  const reused = await bridge(calls, { action: 'reuse-last', callId: 'call-2', sessionId: 'session-test' })
  assert.equal(reused.ok, true)
  const result = await secondForm.promise
  assert.equal(result.status, 'confirmed')
  assert.equal(result.forUserMessageSeq, 3)
  assert.deepEqual(result.fields, EDITED_FIELDS)
  assert.match(result.note, /沿用上次/)
})

test('HTTP bridge handles submit and polish without the command channel', async () => {
  const { calls } = await setup()
  const form = startForm(calls)
  calls.llm = {
    stream(options) {
      calls.llmOptions = options
      return (async function* () {
        yield { type: 'text-delta', text: '润色后的目标' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  const polished = await bridge(calls, {
    action: 'polish', callId: 'call-1', sessionId: 'session-test', field: 'goal',
    current: '旧目标', direction: '更清楚', fields: EDITED_FIELDS,
  })
  assert.equal(polished.ok, true)
  assert.equal(polished.value.text, '润色后的目标')
  const submitted = await bridge(calls, {
    action: 'submit', callId: 'call-1', sessionId: 'session-test',
    fields: EDITED_FIELDS, answers: [{ selected: ['保留'], custom: '' }],
  })
  assert.equal(submitted.ok, true)
  assert.equal((await form.promise).status, 'confirmed')
})

test('the global master switch overrides per-session rules and persists', async () => {
  const { calls } = await setup()
  const session = makeSession([HUMAN], { id: 's-global' })
  assert.ok(calls.guard(makeExec('write', session)))
  const off = await bridge(calls, { action: 'settings-set', global: false })
  assert.equal(off.ok, true)
  assert.equal(off.value.globalEnabled, false)
  assert.equal(loadAlignFirstSettings().globalEnabled, false)
  assert.equal(calls.guard(makeExec('write', session)), undefined)
  const on = await bridge(calls, { action: 'settings-set', global: true })
  assert.equal(on.value.globalEnabled, true)
  assert.ok(calls.guard(makeExec('write', session)))
})

test('pending-list reports waiting confirmations, then clears after submit', async () => {
  const { calls } = await setup()
  const form = startForm(calls)
  const before = await bridge(calls, { action: 'pending-list' })
  assert.equal(before.ok, true)
  assert.equal(before.value.count, 1)
  assert.deepEqual(before.value.sessions, ['session-test'])
  const submitted = await bridge(calls, {
    action: 'submit', callId: 'call-1', sessionId: 'session-test',
    fields: EDITED_FIELDS, answers: [{ selected: ['保留'], custom: '' }],
  })
  assert.equal(submitted.ok, true)
  await form.promise
  const after = await bridge(calls, { action: 'pending-list' })
  assert.equal(after.value.count, 0)
  assert.deepEqual(after.value.sessions, [])
})

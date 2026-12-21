window.__ModuleLoader__.load({
  id: 'dsh-kickoff-confirm',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState, useLayoutEffect, useRef } = React

    const FIELD_MAX = 6000
    const FIELD_META = [
      { key: 'goal', label: '目标与交付', hint: '给谁看、为什么做、最后要交付什么（目的 + 交付物 + 范围）。', rows: 4, main: true },
      { key: 'acceptance', label: '验收标准', hint: '怎样算做好了？逐条写，可检验。', rows: 4, main: true },
      { key: 'must', label: '必须', hint: '必须满足的硬约束；没有就写「无」。', rows: 2, main: false },
      { key: 'avoid', label: '不要', hint: '非目标、不要做的事；没有就写「无」。', rows: 2, main: false },
      { key: 'materials', label: '材料', hint: '要用的路径、链接、示例；没有就写「无」。', rows: 2, main: false },
      { key: 'uncertainty', label: '不确定时', hint: '拿不准时怎么办，例如「先查证；仍不确定就问我」。', rows: 2, main: false },
    ]
    const META_BY_KEY = Object.fromEntries(FIELD_META.map(item => [item.key, item]))
    const MAIN_KEYS = FIELD_META.filter(item => item.main).map(item => item.key)
    const ADV_KEYS = FIELD_META.filter(item => !item.main).map(item => item.key)

    const CSS = `
.af-card { box-sizing:border-box; width:calc(100% - 2 * var(--dsh-composer-side-clearance, 16px) - 4 * var(--dsh-composer-dock-inset, 8px)); max-width:calc(var(--dsh-composer-card-max-width, 912px) - 4 * var(--dsh-composer-dock-inset, 8px)); max-height:min(42vh, 480px); margin:0 auto 8px; padding:12px 14px 10px; border:0; border-radius:var(--dsw-radius-md); background:var(--dsw-specific-menu); box-shadow:var(--dsw-elevation-panel); color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.55; display:flex; flex-direction:column; overflow:hidden; }
.af-card.af-card-pending { border:1px solid var(--dsw-alias-state-warn-primary); box-shadow:var(--dsw-elevation-panel), 0 0 0 1px var(--dsw-alias-state-warn-primary); }
.af-card.af-card-collapsed.af-card-pending { animation:af-attention 2.4s ease-in-out infinite; }
@keyframes af-attention { 0%,100% { box-shadow:var(--dsw-elevation-panel), 0 0 0 1px var(--dsw-alias-state-warn-primary); } 50% { box-shadow:var(--dsw-elevation-panel), 0 0 0 2px var(--dsw-alias-state-warn-primary); } }
@media (prefers-reduced-motion: reduce) { .af-card.af-card-collapsed.af-card-pending { animation:none; } }
.af-card-collapsed { max-height:none; }
.af-card-collapsed .af-head { align-items:center; }
.af-scroll { min-height:0; overflow-y:auto; padding-right:4px; flex:1 1 auto; }
.af-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; }
.af-title-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.af-title { font-size:15px; font-weight:600; }
.af-badge { display:inline-flex; align-items:center; gap:5px; padding:1px 8px; border-radius:999px; border:1px solid var(--dsw-alias-state-warn-primary); background:var(--dsw-alias-state-warn-tertiary); color:var(--dsw-alias-label-primary); font-size:11px; line-height:18px; font-weight:700; white-space:nowrap; }
.af-badge-dot { width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-warn-primary); }
.af-lead { color:var(--dsw-alias-label-secondary); font-size:12px; margin-top:2px; }
.af-field { margin-top:12px; }
.af-label-row { display:flex; align-items:center; gap:8px; justify-content:space-between; }
.af-label { font-weight:600; font-size:13px; }
.af-hint { color:var(--dsw-alias-label-secondary); font-size:11.5px; margin:2px 0 4px; }
.af-actions { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.af-ta { box-sizing:border-box; width:100%; resize:vertical; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; padding:7px 9px; line-height:1.5; }
.af-ta:focus { outline:none; border-color:var(--dsw-alias-brand-primary); }
.af-ta:disabled { opacity:.65; }
.af-btn { font:inherit; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:5px 12px; background:transparent; color:var(--dsw-alias-label-primary); cursor:pointer; }
.af-btn:hover { border-color:var(--dsw-alias-border-l2); }
.af-btn:disabled { opacity:.5; cursor:default; }
.af-btn-primary { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-primary); font-weight:600; }
.af-confirm-cta { background:var(--dsw-alias-state-warn-tertiary); border-color:var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-label-primary); font-weight:700; box-shadow:0 0 0 1px var(--dsw-alias-state-warn-primary); }
.af-link { font:inherit; font-size:12px; background:none; border:none; padding:2px 4px; color:var(--dsw-alias-label-secondary); cursor:pointer; text-decoration:underline; text-underline-offset:2px; }
.af-link:disabled { opacity:.5; cursor:default; }
.af-link-danger { color:var(--dsw-alias-state-error-primary); }
.af-polish-btn { font:inherit; font-size:12px; padding:2px 9px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; background:transparent; color:var(--dsw-alias-label-primary); cursor:pointer; }
.af-polish-btn:disabled { opacity:.45; cursor:default; }
.af-panel { margin-top:8px; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; background:var(--dsw-alias-bg-layer-2); padding:9px 10px; }
.af-panel-title { font-size:12px; font-weight:600; margin-bottom:6px; }
.af-input { box-sizing:border-box; width:100%; border:1px solid var(--dsw-alias-border-l1); border-radius:7px; padding:6px 8px; font:inherit; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); }
.af-input:focus { outline:none; border-color:var(--dsw-alias-brand-primary); }
.af-panel-actions { display:flex; gap:6px; margin-top:7px; align-items:center; flex-wrap:wrap; }
.af-diff { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.af-diff-col { min-width:0; }
.af-diff-label { font-size:11.5px; color:var(--dsw-alias-label-secondary); margin-bottom:3px; }
.af-diff-text { white-space:pre-wrap; word-break:break-word; border:1px solid var(--dsw-alias-border-l1); border-radius:7px; padding:6px 8px; max-height:180px; overflow:auto; background:var(--dsw-alias-bg-base); }
.af-section-title { margin-top:16px; font-size:13px; font-weight:600; }
.af-q { margin-top:9px; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; padding:8px 10px; }
.af-qtitle { font-weight:600; margin-bottom:5px; }
.af-options { display:flex; flex-direction:column; gap:4px; }
.af-option { text-align:left; font:inherit; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:5px 8px; background:transparent; color:var(--dsw-alias-label-primary); cursor:pointer; display:flex; flex-direction:column; gap:1px; }
.af-option-on { border-color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-bg-layer-2); }
.af-option-desc { font-size:11.5px; color:var(--dsw-alias-label-secondary); font-weight:400; }
.af-q-custom { margin-top:5px; }
.af-q-err { color:var(--dsw-alias-state-warn-primary); font-size:11.5px; margin-top:3px; }
.af-footer { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-top:14px; padding-top:10px; border-top:1px solid var(--dsw-alias-border-l1); }
.af-foot-hint { color:var(--dsw-alias-label-secondary); font-size:11.5px; }
.af-error { width:100%; color:var(--dsw-alias-state-error-primary); font-size:12px; white-space:pre-wrap; }
.af-notice { width:100%; color:var(--dsw-alias-state-success-primary); font-size:12px; }
.af-adv-toggle { margin-top:10px; }
@media (max-width:640px) { .af-diff { grid-template-columns:1fr; } }
`

    function initDraft(view) {
      const fields = {}
      for (const meta of FIELD_META) {
        fields[meta.key] = view && view.fields && typeof view.fields[meta.key] === 'string' ? view.fields[meta.key] : ''
      }
      const questions = view && Array.isArray(view.questions) ? view.questions : []
      return { fields, answers: questions.map(() => ({ selected: [], custom: '' })) }
    }

    function copyDraft(draft) {
      const fields = {}
      for (const meta of FIELD_META) fields[meta.key] = draft.fields[meta.key]
      return {
        fields,
        answers: draft.answers.map(answer => ({ selected: [...answer.selected], custom: answer.custom })),
      }
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    const BRIDGE_ROUTE = 'api/align-first/bridge'

    /** 客户端→宿主的内部通道：普通同源 fetch，不写会话命令日志。 */
    async function callBridge(payload) {
      let response
      try {
        response = await fetch(BRIDGE_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'same-origin',
          cache: 'no-store',
        })
      } catch (cause) {
        throw new Error('没有连上本地插件服务：' + messageOf(cause))
      }
      let data = null
      try { data = await response.json() } catch { /* 下面报错 */ }
      if (!response.ok) {
        throw new Error(data && data.error ? data.error : '插件服务请求失败（' + response.status + '）。')
      }
      if (!data || data.ok !== true) {
        throw new Error(data && data.error ? data.error : '插件服务没有返回结果。')
      }
      return data.value
    }

    function draftKey(sessionId) {
      return 'dsh-align-first.draft.' + (sessionId || 'session')
    }

    function loadSavedDraft(sessionId, view) {
      try {
        if (typeof localStorage === 'undefined') return null
        const raw = localStorage.getItem(draftKey(sessionId))
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || parsed.callId !== view.callId || !parsed.draft) return null
        const draft = initDraft(view)
        const saved = parsed.draft
        if (saved.fields && typeof saved.fields === 'object') {
          for (const meta of FIELD_META) {
            if (typeof saved.fields[meta.key] === 'string') {
              draft.fields[meta.key] = saved.fields[meta.key].slice(0, FIELD_MAX)
            }
          }
        }
        if (Array.isArray(saved.answers) && saved.answers.length === draft.answers.length) {
          for (let i = 0; i < draft.answers.length; i += 1) {
            const answer = saved.answers[i]
            if (!answer) continue
            if (Array.isArray(answer.selected)) {
              const labels = view.questions[i].options.map(option => option.label)
              draft.answers[i].selected = answer.selected.filter(label => typeof label === 'string' && labels.includes(label))
            }
            if (typeof answer.custom === 'string') draft.answers[i].custom = answer.custom
          }
        }
        return draft
      } catch {
        return null
      }
    }

    function saveDraft(sessionId, callId, draft) {
      try {
        if (typeof localStorage === 'undefined') return
        localStorage.setItem(draftKey(sessionId), JSON.stringify({ callId, draft }))
      } catch {
        // 浏览器禁用存储时只是不保存草稿
      }
    }

    function clearDraft(sessionId) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(draftKey(sessionId))
      } catch {
        // ignore
      }
    }

    const PREFS_KEY = 'dsh-kickoff-confirm.prefs.v1'
    let prefsCache = null
    const prefsListeners = new Set()
    const notifiedCallIds = new Set()
    let chimeContext = null

    function normalizePrefs(raw) {
      return {
        autoExpandFirst: !(raw && raw.autoExpandFirst === false),
        systemNotification: Boolean(raw && raw.systemNotification === true),
        sound: Boolean(raw && raw.sound === true),
      }
    }

    function getPrefs() {
      if (prefsCache) return prefsCache
      let parsed = null
      try {
        if (typeof localStorage !== 'undefined') parsed = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
      } catch {
        parsed = null
      }
      prefsCache = normalizePrefs(parsed)
      return prefsCache
    }

    function setPrefs(patch) {
      const next = normalizePrefs({ ...getPrefs(), ...patch })
      prefsCache = next
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      } catch {
        // 浏览器禁用存储时仅本次生效
      }
      for (const listener of prefsListeners) {
        try { listener(next) } catch { /* ignore */ }
      }
      return next
    }

    function usePrefs() {
      const [prefs, setPrefsState] = useState(() => getPrefs())
      useEffect(() => {
        const listener = next => setPrefsState(next)
        prefsListeners.add(listener)
        setPrefsState(getPrefs())
        const onStorage = event => {
          if (event.key !== PREFS_KEY) return
          prefsCache = null
          setPrefsState(getPrefs())
        }
        window.addEventListener('storage', onStorage)
        return () => {
          prefsListeners.delete(listener)
          window.removeEventListener('storage', onStorage)
        }
      }, [])
      return prefs
    }

    function notificationPermission() {
      try {
        return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
      } catch {
        return 'unsupported'
      }
    }

    function showPendingNotification(callId) {
      try {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
        const notification = new Notification('开工确认单', {
          body: '有一张开工确认单等你确认，填完点「确认并开工」模型才会继续。',
          tag: 'kickoff-confirm-' + callId,
        })
        notification.onclick = () => {
          try { window.focus(); notification.close() } catch { /* ignore */ }
        }
        return true
      } catch {
        return false
      }
    }

    /** 纯 Web Audio 合成两声短提示音，不需要音频文件或网络。 */
    async function playChime() {
      try {
        if (typeof window === 'undefined') return false
        const Ctor = window.AudioContext || window.webkitAudioContext
        if (!Ctor) return false
        if (!chimeContext) chimeContext = new Ctor()
        if (chimeContext.state === 'suspended') await chimeContext.resume()
        if (chimeContext.state !== 'running') return false
        const ctx = chimeContext
        const now = ctx.currentTime
        for (const [frequency, offset] of [[784, 0], [1046.5, 0.16]]) {
          const oscillator = ctx.createOscillator()
          const gain = ctx.createGain()
          const at = now + offset
          oscillator.type = 'sine'
          oscillator.frequency.setValueAtTime(frequency, at)
          gain.gain.setValueAtTime(0.0001, at)
          gain.gain.exponentialRampToValueAtTime(0.16, at + 0.025)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
          oscillator.connect(gain)
          gain.connect(ctx.destination)
          oscillator.start(at)
          oscillator.stop(at + 0.24)
        }
        return true
      } catch {
        return false
      }
    }

    let pendingSessionsCache = new Set()
    const pendingSessionListeners = new Set()
    let pendingListRequest = null
    const PENDING_TITLE_RE = /^\(\d+\)\s*待确认\s*·\s*/

    function publishPendingSessions(values) {
      const next = new Set(Array.isArray(values) ? values.filter(value => typeof value === 'string') : [])
      if (next.size === pendingSessionsCache.size && [...next].every(id => pendingSessionsCache.has(id))) return
      pendingSessionsCache = next
      for (const listener of pendingSessionListeners) {
        try { listener(next) } catch { /* ignore */ }
      }
    }

    function refreshPendingSessions() {
      if (pendingListRequest) return pendingListRequest
      pendingListRequest = callBridge({ action: 'pending-list' })
        .then(value => {
          publishPendingSessions(value && Array.isArray(value.sessions) ? value.sessions : [])
        })
        .catch(() => { /* 设置/重载期间读不到时保留上一次状态 */ })
        .finally(() => { pendingListRequest = null })
      return pendingListRequest
    }

    function usePendingSessions() {
      const [pending, setPending] = useState(() => pendingSessionsCache)
      useEffect(() => {
        const listener = next => setPending(next)
        pendingSessionListeners.add(listener)
        setPending(pendingSessionsCache)
        return () => { pendingSessionListeners.delete(listener) }
      }, [])
      return pending
    }

    const PENDING_CSS = `
.af-side-dot { display:inline-flex; align-items:center; justify-content:center; flex:none; width:16px; height:16px; pointer-events:none; }
.af-side-dot::before { content:''; width:8px; height:8px; border-radius:50%; background:var(--dsw-alias-state-warn-primary); box-shadow:0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); }
`

    /** 侧栏某一行角落的待确认红点：只读、不拦点击。 */
    function PendingSessionDot(props) {
      const { sessionId } = props
      const pending = usePendingSessions()
      if (!sessionId || !pending.has(sessionId)) return null
      return h('span', {
        className: 'af-side-dot',
        role: 'img',
        'aria-label': '开工确认单待你确认',
        title: '开工确认单待你确认',
        'data-align-first-pending': 'true',
      }, h('style', null, PENDING_CSS))
    }

    /** 全局待确认计数：轮询 Host 的 pending Map，给窗口标题加角标，并用红点同步侧栏。 */
    function PendingMonitor() {
      const pending = usePendingSessions()
      const count = pending.size

      useEffect(() => {
        void refreshPendingSessions()
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden') void refreshPendingSessions()
        }, 2200)
        const bump = () => { void refreshPendingSessions() }
        window.addEventListener('focus', bump)
        window.addEventListener('dsh-kickoff-confirm:pending-changed', bump)
        return () => {
          clearInterval(timer)
          window.removeEventListener('focus', bump)
          window.removeEventListener('dsh-kickoff-confirm:pending-changed', bump)
        }
      }, [])

      useEffect(() => {
        if (count <= 0) return undefined
        const prefix = '(' + count + ') 待确认 · '
        const apply = () => {
          try {
            const base = document.title.replace(PENDING_TITLE_RE, '')
            const next = prefix + base
            if (document.title !== next) document.title = next
          } catch { /* ignore */ }
        }
        apply()
        let observer = null
        const titleElement = document.querySelector('title')
        if (titleElement && typeof MutationObserver !== 'undefined') {
          observer = new MutationObserver(apply)
          observer.observe(titleElement, { childList: true, subtree: true, characterData: true })
        }
        return () => {
          try {
            if (observer) observer.disconnect()
            document.title = document.title.replace(PENDING_TITLE_RE, '')
          } catch { /* ignore */ }
        }
      }, [count])

      return null
    }

    function AlignSurvey(props) {
      const { useProjection, sessionId } = props
      const view = useProjection('alignFirstForm')
      const [draft, setDraft] = useState(null)
      const [initial, setInitial] = useState(null)
      const [callId, setCallId] = useState(null)
      const [expanded, setExpanded] = useState(false)
      const [collapsed, setCollapsed] = useState(true)
      const [polish, setPolish] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [reuseAvailable, setReuseAvailable] = useState(false)
      const [cancelArmed, setCancelArmed] = useState(false)
      const viewCallId = view && view.callId

      useEffect(() => {
        if (!view) {
          if (callId !== null) {
            clearDraft(sessionId)
            setCallId(null)
            setDraft(null)
            setInitial(null)
            setExpanded(false)
            setCollapsed(true)
            setPolish(null)
            setBusy(false)
            setError('')
            setNotice('')
            setReuseAvailable(false)
            setCancelArmed(false)
          }
          return
        }
        if (view.callId !== callId) {
          const next = initDraft(view)
          const saved = loadSavedDraft(sessionId, view)
          setCallId(view.callId)
          setDraft(saved || next)
          setInitial(copyDraft(next))
          setExpanded(false)
          setCollapsed(getPrefs().autoExpandFirst === false)
          setPolish(null)
          setBusy(false)
          setError('')
          setNotice(saved ? '已恢复上次未提交的编辑。' : '')
          setReuseAvailable(false)
          setCancelArmed(false)
        }
      }, [view, callId, sessionId])

      useEffect(() => {
        if (!viewCallId) return undefined
        let alive = true
        callBridge({ action: 'peek-last', callId: viewCallId, sessionId })
          .then(value => { if (alive) setReuseAvailable(Boolean(value && value.available)) })
          .catch(() => { if (alive) setReuseAvailable(false) })
        return () => { alive = false }
      }, [viewCallId, sessionId])

      useEffect(() => {
        if (callId && draft) saveDraft(sessionId, callId, draft)
      }, [draft, callId, sessionId])

      useEffect(() => {
        if (!viewCallId || notifiedCallIds.has(viewCallId)) return
        notifiedCallIds.add(viewCallId)
        const current = getPrefs()
        if (current.systemNotification) showPendingNotification(viewCallId)
        if (current.sound) void playChime()
      }, [viewCallId])

      useEffect(() => {
        void refreshPendingSessions()
        if (!viewCallId) return undefined
        const timer = setTimeout(() => { void refreshPendingSessions() }, 350)
        return () => clearTimeout(timer)
      }, [viewCallId])

      if (!view || !draft) return null

      function changeField(key, value) {
        setDraft(prev => prev ? ({ ...prev, fields: { ...prev.fields, [key]: value } }) : prev)
        if (polish && polish.key === key) setPolish(null)
        if (error) setError('')
        if (cancelArmed) setCancelArmed(false)
      }

      function restoreField(key) {
        if (!initial) return
        setDraft(prev => prev ? ({ ...prev, fields: { ...prev.fields, [key]: initial.fields[key] } }) : prev)
        setPolish(null)
      }

      function restoreAll() {
        if (!initial) return
        setDraft(copyDraft(initial))
        setPolish(null)
        setNotice('已恢复 AI 初稿。')
      }

      function openPolish(key) {
        setPolish({ key, phase: 'input', direction: '', base: draft.fields[key], candidate: '' })
      }

      async function startPolish() {
        if (!polish || polish.phase === 'loading') return
        const currentPolish = polish
        const currentText = draft.fields[currentPolish.key]
        const payload = {
          callId: view.callId,
          field: currentPolish.key,
          direction: currentPolish.direction || '',
          current: currentText,
          fields: draft.fields,
        }
        setPolish({ ...currentPolish, phase: 'loading', base: currentText })
        try {
          const value = await callBridge({ action: 'polish', sessionId, ...payload })
          const text = value && typeof value.text === 'string' ? value.text : ''
          if (text === '') throw new Error('没有拿到润色结果。')
          setPolish(prev => prev && prev.key === currentPolish.key && prev.phase === 'loading'
            ? { ...prev, phase: 'result', candidate: text }
            : prev)
        } catch (cause) {
          setPolish(prev => prev && prev.key === currentPolish.key
            ? { ...prev, phase: 'error', message: messageOf(cause) }
            : prev)
        }
      }

      function acceptPolish() {
        if (!polish || polish.phase !== 'result') return
        const key = polish.key
        const candidate = polish.candidate
        setDraft(prev => prev ? ({ ...prev, fields: { ...prev.fields, [key]: candidate } }) : prev)
        setPolish(null)
        setNotice('已应用润色（还没提交；确认无误后点「确认并开工」）。')
        setError('')
      }

      function toggleOption(qi, label) {
        const question = view.questions[qi]
        setDraft(prev => {
          if (!prev) return prev
          const answer = prev.answers[qi]
          const has = answer.selected.includes(label)
          const selected = question.multiSelect
            ? (has ? answer.selected.filter(item => item !== label) : [...answer.selected, label])
            : (has ? [] : [label])
          const answers = prev.answers.slice()
          answers[qi] = { ...answer, selected }
          return { ...prev, answers }
        })
        if (error) setError('')
        if (cancelArmed) setCancelArmed(false)
      }

      function setCustom(qi, value) {
        setDraft(prev => {
          if (!prev) return prev
          const answers = prev.answers.slice()
          answers[qi] = { ...answers[qi], custom: value }
          return { ...prev, answers }
        })
        if (error) setError('')
        if (cancelArmed) setCancelArmed(false)
      }

      async function submitForm() {
        if (busy) return
        if (!draft.fields.goal.trim()) {
          setError('「目标与交付」不能为空。')
          return
        }
        if (!draft.fields.acceptance.trim()) {
          setError('「验收标准」不能为空。')
          return
        }
        const unanswered = view.questions.filter((question, index) => {
          const answer = draft.answers[index]
          return answer.selected.length === 0 && answer.custom.trim() === ''
        })
        if (unanswered.length > 0) {
          setError('还有 ' + unanswered.length + ' 个待确认问题没有回答。')
          return
        }
        setBusy(true)
        setError('')
        try {
          const value = await callBridge({
            action: 'submit',
            sessionId,
            callId: view.callId,
            fields: draft.fields,
            answers: view.questions.map((question, index) => ({
              selected: [...draft.answers[index].selected],
              custom: draft.answers[index].custom.trim(),
            })),
          })
          setNotice((value && value.message) || '已提交；模型收到的是你确认后的最终确认单。')
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy(false)
        }
      }

      async function reusePrevious() {
        if (busy) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const value = await callBridge({ action: 'reuse-last', sessionId, callId: view.callId })
          setNotice((value && value.message) || '已沿用上次确认单。')
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy(false)
        }
      }

      async function cancelForm() {
        if (busy) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const value = await callBridge({ action: 'cancel', sessionId, callId: view.callId })
          setNotice((value && value.message) || '已放弃本次对齐。')
          setCancelArmed(false)
        } catch (cause) {
          setError(messageOf(cause))
          setCancelArmed(false)
        } finally {
          setBusy(false)
        }
      }

      function requestCancel() {
        if (busy) return
        if (!cancelArmed) {
          setCancelArmed(true)
          setNotice('再点一次「确认放弃」就会放弃本次对齐，模型会停下来。')
          return
        }
        cancelForm()
      }

      function renderPolishPanel(key) {
        const state = polish
        if (!state || state.key !== key) return null
        if (state.phase === 'input') {
          return h('div', { className: 'af-panel' },
            h('div', { className: 'af-panel-title' }, '想怎么润色这一格？'),
            h('input', {
              className: 'af-input',
              autoFocus: true,
              value: state.direction,
              placeholder: '例如：更具体、补充验收点、加例子、扩写背景、正式一点（留空 = 更清晰具体，保留原意）',
              onChange: event => {
                const value = event.target.value
                setPolish(prev => prev ? { ...prev, direction: value } : prev)
              },
              onKeyDown: event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  startPolish()
                }
              },
            }),
            h('div', { className: 'af-panel-actions' },
              h('button', { type: 'button', className: 'af-btn af-btn-primary', onClick: startPolish }, '开始润色'),
              h('button', { type: 'button', className: 'af-btn', onClick: () => setPolish(null) }, '取消')
            )
          )
        }
        if (state.phase === 'loading') {
          return h('div', { className: 'af-panel' },
            h('div', { className: 'af-panel-title' }, '正在按你的方向润色这一格…')
          )
        }
        if (state.phase === 'error') {
          return h('div', { className: 'af-panel' },
            h('div', { className: 'af-panel-title' }, '润色失败'),
            h('div', { className: 'af-error' }, state.message || '未知错误'),
            h('div', { className: 'af-panel-actions' },
              h('button', { type: 'button', className: 'af-btn', onClick: startPolish }, '重试'),
              h('button', { type: 'button', className: 'af-btn', onClick: () => setPolish(null) }, '关闭')
            )
          )
        }
        return h('div', { className: 'af-panel' },
          h('div', { className: 'af-panel-title' }, '润色结果（接受后才会替换这一格）'),
          h('div', { className: 'af-diff' },
            h('div', { className: 'af-diff-col' },
              h('div', { className: 'af-diff-label' }, '修改前'),
              h('div', { className: 'af-diff-text' }, state.base || '（空）')
            ),
            h('div', { className: 'af-diff-col' },
              h('div', { className: 'af-diff-label' }, '润色后'),
              h('div', { className: 'af-diff-text' }, state.candidate)
            )
          ),
          h('div', { className: 'af-panel-actions' },
            h('button', { type: 'button', className: 'af-btn af-btn-primary', onClick: acceptPolish }, '接受润色'),
            h('button', { type: 'button', className: 'af-btn', onClick: () => setPolish(null) }, '放弃')
          )
        )
      }

      function renderField(key) {
        const meta = META_BY_KEY[key]
        const active = polish && polish.key === key
        const loading = Boolean(active && polish.phase === 'loading')
        return h('div', { className: 'af-field', key },
          h('div', { className: 'af-label-row' },
            h('label', { className: 'af-label', htmlFor: 'af-field-' + key }, meta.label),
            h('div', { className: 'af-actions' },
              draft.fields[key] !== initial.fields[key]
                ? h('button', { type: 'button', className: 'af-link', disabled: loading, onClick: () => restoreField(key) }, '恢复初稿')
                : null,
              h('button', {
                type: 'button',
                className: 'af-polish-btn',
                disabled: loading || busy,
                onClick: () => openPolish(key),
              }, '润色')
            )
          ),
          h('div', { className: 'af-hint' }, meta.hint),
          h('textarea', {
            id: 'af-field-' + key,
            className: 'af-ta',
            rows: meta.rows,
            maxLength: FIELD_MAX,
            value: draft.fields[key],
            disabled: loading,
            onChange: event => changeField(key, event.target.value),
          }),
          renderPolishPanel(key)
        )
      }

      function renderQuestion(question, index) {
        const answer = draft.answers[index]
        const answered = answer.selected.length > 0 || answer.custom.trim() !== ''
        return h('div', { className: 'af-q', key: index },
          h('div', { className: 'af-qtitle' }, '待确认 ' + (index + 1) + '｜' + question.question),
          h('div', { className: 'af-options', role: question.multiSelect ? 'group' : 'radiogroup' },
            question.options.map(option => {
              const on = answer.selected.includes(option.label)
              return h('button', {
                key: option.label,
                type: 'button',
                className: 'af-option' + (on ? ' af-option-on' : ''),
                'aria-pressed': on,
                onClick: () => toggleOption(index, option.label),
              },
                h('span', { className: 'af-option-label' }, option.label),
                option.description ? h('span', { className: 'af-option-desc' }, option.description) : null
              )
            })
          ),
          h('textarea', {
            className: 'af-ta af-q-custom',
            rows: 2,
            placeholder: '其他答案 / 补充（可留空；不选选项也可以直接写）',
            value: answer.custom,
            onChange: event => setCustom(index, event.target.value),
          }),
          !answered ? h('div', { className: 'af-q-err' }, '尚未回答') : null
        )
      }

      if (collapsed) {
        const goalSummary = draft.fields.goal.replace(/\s+/g, ' ').trim()
        return h('section', { className: 'af-card af-card-collapsed af-card-pending', 'aria-label': '开工确认单' },
          h('style', null, CSS),
          h('div', { className: 'af-head' },
            h('div', null,
              h('div', { className: 'af-title-row' },
                h('span', { className: 'af-title' }, '开工确认单'),
                h('span', { className: 'af-badge' }, h('span', { className: 'af-badge-dot', 'aria-hidden': true }), '待你确认')
              ),
              h('div', { className: 'af-lead' }, goalSummary
                ? '目标：' + (goalSummary.length > 64 ? goalSummary.slice(0, 64) + '…' : goalSummary)
                : 'AI 已按它的理解填好；展开后可以修改、润色并确认。')
            ),
            h('button', { type: 'button', className: 'af-btn af-btn-primary af-confirm-cta', onClick: () => setCollapsed(false) }, '展开并确认')
          )
        )
      }

      return h('section', { className: 'af-card af-card-pending', 'aria-label': '开工确认单' },
        h('style', null, CSS),
        h('div', { className: 'af-head' },
          h('div', null,
            h('div', { className: 'af-title-row' },
              h('span', { className: 'af-title' }, '开工确认单'),
              h('span', { className: 'af-badge' }, h('span', { className: 'af-badge-dot', 'aria-hidden': true }), '待你确认')
            ),
            h('div', { className: 'af-lead' }, 'AI 已按它的理解填好。请直接改不对的地方；确认后它才会动手。')
          ),
          h('button', { type: 'button', className: 'af-link', onClick: () => setCollapsed(true) }, '收起')
        ),
        h('div', { className: 'af-scroll' },
          MAIN_KEYS.map(renderField),
          view.questions.length > 0
            ? h('div', null,
                h('div', { className: 'af-section-title' }, '待确认问题'),
                view.questions.map(renderQuestion)
              )
            : null,
          h('button', {
            type: 'button',
            className: 'af-link af-adv-toggle',
            'aria-expanded': expanded,
            onClick: () => setExpanded(value => !value),
          }, (expanded ? '收起' : '展开') + '补充约束：必须 / 不要 / 材料 / 不确定时'),
          expanded ? ADV_KEYS.map(renderField) : null
        ),
        h('div', { className: 'af-footer' },
          error ? h('div', { className: 'af-error' }, error) : null,
          notice ? h('div', { className: 'af-notice' }, notice) : null,
          h('button', {
            type: 'button',
            className: 'af-btn af-btn-primary',
            disabled: busy,
            onClick: submitForm,
          }, busy ? '提交中…' : '确认并开工'),
          reuseAvailable
            ? h('button', {
                type: 'button',
                className: 'af-btn',
                disabled: busy,
                title: '用上次已确认的 fields 和 answers 直接确认本次',
                onClick: reusePrevious,
              }, '沿用上次确认单')
            : null,
          h('button', { type: 'button', className: 'af-link', onClick: restoreAll, disabled: busy }, '全部恢复初稿'),
          h('button', {
            type: 'button',
            className: 'af-link af-link-danger',
            disabled: busy,
            onClick: requestCancel,
          }, cancelArmed ? '确认放弃' : '放弃本次'),
          h('span', { className: 'af-foot-hint' }, '模型只有在你确认后才会继续。')
        )
      )
    }

    const SETTINGS_CSS = `
.af-set { max-width:760px; margin:0 auto; padding:4px 0 24px; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.6; }
.af-set-title { margin:0 0 6px; font-size:18px; font-weight:600; }
.af-set-lead { margin:0 0 14px; color:var(--dsw-alias-label-secondary); }
.af-set-error { color:var(--dsw-alias-state-error-primary); margin:8px 0; white-space:pre-wrap; }
.af-set-notice { color:var(--dsw-alias-state-success-primary); margin:8px 0; }
.af-set-empty { color:var(--dsw-alias-label-secondary); padding:16px 0; }
.af-set-row { display:flex; align-items:center; gap:12px; padding:10px 12px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; margin-bottom:8px; background:var(--dsw-alias-bg-layer-1); }
.af-set-main { flex:1; min-width:0; }
.af-set-rowtitle { font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.af-set-meta { color:var(--dsw-alias-label-secondary); font-size:11.5px; margin-top:2px; }
.af-set-toggle { flex:none; width:40px; height:22px; border-radius:999px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); position:relative; cursor:pointer; padding:0; }
.af-set-toggle[aria-checked='true'] { border-color:var(--dsw-alias-brand-primary); }
.af-set-knob { position:absolute; top:2px; left:2px; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-label-secondary); transition:left 120ms ease; }
.af-set-toggle[aria-checked='true'] .af-set-knob { left:20px; background:var(--dsw-alias-brand-primary); }
.af-set-toggle:disabled { opacity:0.5; cursor:default; }
.af-set-reset { font:inherit; font-size:11.5px; color:var(--dsw-alias-label-secondary); background:none; border:none; padding:0 2px; cursor:pointer; text-decoration:underline; text-underline-offset:2px; margin-left:8px; }
.af-set-tag { display:inline-block; margin-left:6px; padding:0 6px; border-radius:999px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:400; }
.af-set-group { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; margin-bottom:8px; overflow:hidden; background:var(--dsw-alias-bg-layer-1); }
.af-set-groupbar { display:flex; align-items:center; gap:8px; width:100%; border:0; background:transparent; color:var(--dsw-alias-label-primary); font:inherit; padding:10px 12px; cursor:pointer; text-align:left; }
.af-set-caret { width:14px; flex:none; color:var(--dsw-alias-label-secondary); }
.af-set-grouptitle { font-weight:600; flex:0 1 auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.af-set-groupmeta { margin-left:auto; color:var(--dsw-alias-label-secondary); font-size:11.5px; white-space:nowrap; }
.af-set-groupbody { padding:0 8px 4px; border-top:1px solid var(--dsw-alias-border-l1); }
.af-set-groupbody .af-set-row { border:0; border-radius:0; margin-bottom:0; background:transparent; padding:8px 4px; }
.af-set-groupbody .af-set-row + .af-set-row { border-top:1px solid var(--dsw-alias-border-l1); }
.af-set-global { display:flex; align-items:center; gap:12px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; padding:10px 12px; margin-bottom:10px; background:var(--dsw-alias-bg-layer-1); }
.af-set-tools { display:flex; align-items:center; gap:10px; margin:0 0 10px; flex-wrap:wrap; }
.af-set-search { flex:1 1 220px; min-width:150px; box-sizing:border-box; padding:6px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; }
.af-set-search:focus { outline:none; border-color:var(--dsw-alias-brand-primary); }
.af-set-only { display:flex; align-items:center; gap:5px; color:var(--dsw-alias-label-secondary); font-size:12px; white-space:nowrap; cursor:pointer; }
.af-set-prefs { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; margin-bottom:10px; background:var(--dsw-alias-bg-layer-1); }
.af-set-prefs-title { font-weight:600; font-size:13px; }
.af-set-prefs-lead { color:var(--dsw-alias-label-secondary); font-size:11.5px; margin:2px 0 6px; }
.af-set-pref-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; min-height:28px; }
.af-set-pref-check { display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-size:13px; }
.af-set-pref-hint { color:var(--dsw-alias-label-secondary); font-size:11.5px; }
.af-set-pref-grow { flex:1 1 220px; min-width:140px; }
.af-set-pref-indent { padding-left:22px; margin-bottom:4px; }
.af-set-pref-test { font:inherit; font-size:12px; padding:2px 9px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; background:transparent; color:var(--dsw-alias-label-primary); cursor:pointer; }
.af-set-pref-test:disabled { opacity:.45; cursor:default; }
.af-set-pref-row input[type='checkbox'] { accent-color:var(--dsw-alias-brand-primary); }
`

    function AlignSettings(props) {
      const { useSessions, useWorkspaces } = props
      const sessionState = useSessions(snapshot => snapshot)
      const workspaceState = useWorkspaces(snapshot => snapshot)
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState('')
      const [openGroups, setOpenGroups] = useState({})
      const [query, setQuery] = useState('')
      const [onlyEnabled, setOnlyEnabled] = useState(false)
      const prefs = usePrefs()
      const [notifPermission, setNotifPermission] = useState(() => notificationPermission())

      const ids = sessionState && Array.isArray(sessionState.ids) ? sessionState.ids : []
      const sessions = ids
        .map(id => sessionState && sessionState.byId ? sessionState.byId[id] : undefined)
        .filter(session => session && !session.blank && session.origin !== 'subagent' && session.origin !== 'side')
      const currentId = sessions.find(session => (session.retainedBy && session.retainedBy.mainView ? session.retainedBy.mainView : 0) > 0)?.id

      // 按工作区分组：工作区自带 sessionIds，剩下的列入「未分组」。
      const visible = new Map(sessions.map(session => [session.id, session]))
      const groupedIds = new Set()
      const groups = []
      const workspaces = workspaceState && Array.isArray(workspaceState.items) ? workspaceState.items : []
      for (const workspace of workspaces) {
        const members = (workspace.sessionIds || [])
          .map(id => visible.get(id))
          .filter(Boolean)
        if (members.length === 0) continue
        for (const member of members) groupedIds.add(member.id)
        groups.push({
          key: workspace.workspaceId,
          title: workspace.title || workspace.path || '工作区',
          path: workspace.path || '',
          sessions: members,
        })
      }
      const ungrouped = sessions.filter(session => !groupedIds.has(session.id))
      if (ungrouped.length > 0) {
        groups.push({ key: '__ungrouped__', title: '未分组', path: '', sessions: ungrouped })
      }

      useEffect(() => {
        let alive = true
        setLoading(true)
        setError('')
        callBridge({ action: 'settings-get' })
          .then(value => {
            if (!alive) return
            setState(value && typeof value === 'object' ? value : null)
          })
          .catch(cause => { if (alive) setError(messageOf(cause)) })
          .finally(() => { if (alive) setLoading(false) })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        const refresh = () => setNotifPermission(notificationPermission())
        window.addEventListener('focus', refresh)
        return () => window.removeEventListener('focus', refresh)
      }, [])

      async function postSettings(payload, successText, busyKey) {
        if (busy) return
        setBusy(busyKey)
        setError('')
        setNotice('')
        try {
          const value = await callBridge({ action: 'settings-set', ...payload })
          setState(value && typeof value === 'object' ? value : null)
          setNotice(successText)
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      function change(sessionId, value) {
        return postSettings({ sessionId, value }, '已保存；这个对话的提示词、align_first 可见性和门禁立即更新。', sessionId)
      }

      function changeGlobal(next) {
        return postSettings({ global: next }, next ? '总开关已开启。' : '总开关已关闭：所有对话都不启用「开工确认单」。', '__global__')
      }

      function toggleAutoExpand(next) {
        setError('')
        setPrefs({ autoExpandFirst: next })
        setNotice(next ? '已开启：新确认单首次出现时会自动展开。' : '已关闭：新确认单首次出现时保持收起。')
      }

      async function toggleSound(next) {
        setError('')
        setNotice('')
        setPrefs({ sound: next })
        if (!next) {
          setNotice('提示音已关闭。')
          return
        }
        setNotice('提示音已开启；正在试播以确认浏览器允许播放。')
        const ok = await playChime()
        if (ok) setNotice('提示音已开启，并已播放试听。')
        else setError('提示音已开启，但浏览器阻止了播放；请点「试听提示音」或检查系统音量。')
      }

      async function trySound() {
        setError('')
        setNotice('')
        const ok = await playChime()
        if (ok) setNotice('已播放提示音。')
        else setError('浏览器阻止了提示音：请检查系统音量，并先点一次页面后再试。')
      }

      async function toggleNotification(next) {
        setError('')
        setNotice('')
        if (!next) {
          setPrefs({ systemNotification: false })
          setNotifPermission(notificationPermission())
          setNotice('系统通知已关闭。')
          return
        }
        const current = notificationPermission()
        if (current === 'unsupported') {
          setError('当前运行环境不支持系统通知。')
          return
        }
        let result = current
        if (current === 'default') {
          try {
            result = await Notification.requestPermission()
          } catch (cause) {
            setError('请求通知权限失败：' + messageOf(cause))
            return
          }
        }
        setNotifPermission(notificationPermission())
        if (result !== 'granted') {
          setPrefs({ systemNotification: false })
          setError(result === 'denied'
            ? '通知权限被拒绝。请在浏览器或系统设置里允许本页通知后再试。'
            : '还没有授予通知权限。')
          return
        }
        setPrefs({ systemNotification: true })
        setNotice('系统通知已开启；新确认单出现时会提醒你。')
      }

      function sendTestNotification() {
        setError('')
        setNotice('')
        try {
          if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
            setError('还没有通知权限，请先打开「系统通知」开关并授权。')
            return
          }
          const notification = new Notification('开工确认单', { body: '这是一条测试通知：新确认单出现时你会收到这样的提醒。' })
          notification.onclick = () => {
            try { window.focus(); notification.close() } catch { /* ignore */ }
          }
          setNotice('已发送测试通知。')
        } catch (cause) {
          setError('发送测试通知失败：' + messageOf(cause))
        }
      }

      const overrides = state && state.overrides ? state.overrides : {}
      const defaults = state && state.defaults ? state.defaults : {}
      const globalEnabled = state ? state.globalEnabled !== false : true
      const hasOwn = value => Object.prototype.hasOwnProperty.call(overrides, value)

      function effectiveOf(session) {
        if (!state) return false
        const overridden = hasOwn(session.id)
        const base = overridden ? overrides[session.id] === true : defaults[session.id] === true
        return globalEnabled && base
      }

      const normalizedQuery = query.trim().toLowerCase()
      const filtering = normalizedQuery !== '' || onlyEnabled
      const visibleGroups = groups
        .map(group => {
          const workspaceMatch = normalizedQuery !== ''
            && ((group.title || '') + ' ' + (group.path || '')).toLowerCase().includes(normalizedQuery)
          const members = group.sessions.filter(session => {
            if (onlyEnabled && !effectiveOf(session)) return false
            if (normalizedQuery === '' || workspaceMatch) return true
            return ((session.displayTitle || session.title || '') + ' ' + (session.cwd || ''))
              .toLowerCase().includes(normalizedQuery)
          })
          return { ...group, sessions: members }
        })
        .filter(group => group.sessions.length > 0)

      function renderRow(session) {
        const overridden = hasOwn(session.id)
        const value = overridden ? overrides[session.id] === true : undefined
        const def = defaults[session.id]
        const base = overridden ? value : def === true
        const effective = globalEnabled && base
        const baseMeta = overridden
          ? (value ? '已手动启用' : '已手动停用')
          : def === true
            ? '默认启用'
            : def === false
              ? '默认停用'
              : '默认（按预设：cordis 启用，其它停用）'
        const meta = globalEnabled ? baseMeta : '总开关关闭 · ' + baseMeta
        const disabled = !state || busy === session.id || busy === '__global__' || !globalEnabled
        return h('div', { className: 'af-set-row', key: session.id },
          h('div', { className: 'af-set-main' },
            h('div', { className: 'af-set-rowtitle' },
              session.displayTitle || session.title || session.id,
              session.id === currentId ? h('span', { className: 'af-set-tag' }, '当前对话') : null
            ),
            h('div', { className: 'af-set-meta' },
              meta,
              overridden
                ? h('button', {
                    type: 'button', className: 'af-set-reset', disabled,
                    onClick: () => change(session.id, 'default'),
                  }, '恢复默认')
                : null
            )
          ),
          h('button', {
            type: 'button',
            role: 'switch',
            className: 'af-set-toggle',
            'aria-checked': effective,
            'aria-label': (session.displayTitle || session.id) + '：启用开工确认单',
            disabled,
            onClick: () => change(session.id, effective ? 'off' : 'on'),
          }, h('span', { className: 'af-set-knob' }))
        )
      }

      function renderGroup(group) {
        const open = filtering || openGroups[group.key] === true
        const enabledCount = group.sessions.filter(effectiveOf).length
        return h('div', { className: 'af-set-group', key: group.key },
          h('button', {
            type: 'button',
            className: 'af-set-groupbar',
            'aria-expanded': open,
            onClick: () => setOpenGroups(prev => ({ ...prev, [group.key]: !prev[group.key] })),
          },
            h('span', { className: 'af-set-caret', 'aria-hidden': true }, open ? '▾' : '▸'),
            h('span', { className: 'af-set-grouptitle', title: group.path || group.title }, group.title),
            h('span', { className: 'af-set-groupmeta' }, enabledCount + '/' + group.sessions.length + ' 已启用')
          ),
          open
            ? h('div', { className: 'af-set-groupbody' }, group.sessions.map(renderRow))
            : null
        )
      }

      function renderPrefs() {
        const permissionText = notifPermission === 'granted'
          ? '已授权'
          : notifPermission === 'denied'
            ? '已拒绝（需到浏览器/系统设置里允许）'
            : notifPermission === 'default'
              ? '未授权，开启时会请求'
              : '当前环境不支持'
        return h('div', { className: 'af-set-prefs' },
          h('div', { className: 'af-set-prefs-title' }, '提醒偏好'),
          h('div', { className: 'af-set-prefs-lead' }, '只保存在这个浏览器里。未确认时的高亮、徽标和标题/侧栏提示始终开启。'),
          h('label', { className: 'af-set-pref-row af-set-pref-check' },
            h('input', { type: 'checkbox', checked: prefs.autoExpandFirst, onChange: event => toggleAutoExpand(event.target.checked) }),
            h('span', null, '新确认单首次出现时自动展开')
          ),
          h('div', { className: 'af-set-pref-hint af-set-pref-indent' }, '手动「收起」后会保持收起；下一张新确认单再自动展开。'),
          h('div', { className: 'af-set-pref-row' },
            h('label', { className: 'af-set-pref-check' },
              h('input', { type: 'checkbox', checked: prefs.systemNotification, onChange: event => { void toggleNotification(event.target.checked) } }),
              h('span', null, '系统通知')
            ),
            h('span', { className: 'af-set-pref-hint af-set-pref-grow' }, '权限：' + permissionText),
            h('button', {
              type: 'button',
              className: 'af-set-pref-test',
              disabled: notifPermission !== 'granted' || !prefs.systemNotification,
              onClick: sendTestNotification,
            }, '测试通知')
          ),
          h('div', { className: 'af-set-pref-row' },
            h('label', { className: 'af-set-pref-check' },
              h('input', { type: 'checkbox', checked: prefs.sound, onChange: event => { void toggleSound(event.target.checked) } }),
              h('span', null, '提示音')
            ),
            h('span', { className: 'af-set-pref-hint af-set-pref-grow' }, '浏览器合成，受自动播放策略限制；首次可点试听解锁。'),
            h('button', { type: 'button', className: 'af-set-pref-test', onClick: () => { void trySound() } }, '试听提示音')
          )
        )
      }

      return h('section', { className: 'af-set', 'aria-label': '开工确认单设置' },
        h('style', null, SETTINGS_CSS),
        h('h2', { className: 'af-set-title' }, '开工确认单'),
        h('p', { className: 'af-set-lead' }, '选择哪些对话启用「开工确认单」。没有单独设置的对话沿用默认：cordis 预设启用，其它预设停用。开关保存后立即生效。'),
        error ? h('div', { className: 'af-set-error' }, error) : null,
        notice ? h('div', { className: 'af-set-notice' }, notice) : null,
        h('div', { className: 'af-set-global' },
          h('div', { className: 'af-set-main' },
            h('div', { className: 'af-set-rowtitle' }, '总开关'),
            h('div', { className: 'af-set-meta' }, globalEnabled ? '已开启：按下面的工作区和对话开关生效。' : '已关闭：所有对话都不启用「开工确认单」。')
          ),
          h('button', {
            type: 'button',
            role: 'switch',
            className: 'af-set-toggle',
            'aria-checked': globalEnabled,
            'aria-label': '启用「开工确认单」总开关',
            disabled: !state || busy !== '',
            onClick: () => changeGlobal(!globalEnabled),
          }, h('span', { className: 'af-set-knob' }))
        ),
        renderPrefs(),
        h('div', { className: 'af-set-tools' },
          h('input', {
            type: 'search',
            className: 'af-set-search',
            placeholder: '搜索对话或工作区…',
            'aria-label': '搜索对话或工作区',
            value: query,
            onChange: event => setQuery(event.target.value),
          }),
          h('label', { className: 'af-set-only' },
            h('input', { type: 'checkbox', checked: onlyEnabled, onChange: event => setOnlyEnabled(event.target.checked) }),
            '只看已启用'
          )
        ),
        visibleGroups.length === 0
          ? h('div', { className: 'af-set-empty' }, sessions.length === 0
            ? '还没有可用于设置的对话。先在某个对话里发一条消息后再来这里。'
            : '没有匹配的对话。')
          : visibleGroups.map(renderGroup),
        loading ? h('div', { className: 'af-set-meta' }, '加载中…') : null
      )
    }

    const HERO_CSS = `
.af-hero-wrap { display:inline-flex; align-items:center; min-width:0; }
.af-hero-toggle { display:inline-flex; align-items:center; gap:4px; min-width:0; min-height:28px; padding:0 8px; border:none; border-radius:var(--dsw-radius-sm); background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; line-height:20px; font-weight:500; white-space:nowrap; cursor:pointer; }
.af-hero-toggle:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); }
.af-hero-dot { flex:none; width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-label-caption); }
.af-hero-toggle[aria-checked='true'] .af-hero-dot { background:var(--dsw-alias-brand-primary); }
.af-hero-toggle:disabled { cursor:default; color:var(--dsw-alias-label-quaternary); }
`

    /** 新对话行（工作区 + 标准模式）右边的小开关：在第一条消息前就能给这个对话启用「开工确认单」。 */
    function AlignHeroToggle(props) {
      const { sessionId } = props
      const [state, setState] = useState(null)
      const [busy, setBusy] = useState(false)
      const [failed, setFailed] = useState('')

      useEffect(() => {
        if (!sessionId) return undefined
        let alive = true
        callBridge({ action: 'settings-get' })
          .then(value => { if (alive) setState(value) })
          .catch(cause => { if (alive) setFailed(messageOf(cause)) })
        return () => { alive = false }
      }, [sessionId])

      if (!sessionId) return null

      const hasState = Boolean(state)
      const globalEnabled = hasState ? state.globalEnabled !== false : true
      const overrides = state && state.overrides ? state.overrides : {}
      const defaults = state && state.defaults ? state.defaults : {}
      const hasOverride = Object.prototype.hasOwnProperty.call(overrides, sessionId)
      const defaultEnabled = defaults[sessionId] === true
      const enabled = globalEnabled && (hasOverride ? overrides[sessionId] === true : defaultEnabled)

      async function toggle() {
        if (busy || !hasState || !globalEnabled) return
        setBusy(true)
        setFailed('')
        try {
          const value = await callBridge({ action: 'settings-set', sessionId, value: enabled ? 'off' : 'on' })
          setState(value)
        } catch (cause) {
          setFailed(messageOf(cause))
        } finally {
          setBusy(false)
        }
      }

      let title
      if (failed) title = '「开工确认单」设置不可用：' + failed
      else if (!hasState) title = '正在读取「开工确认单」设置…'
      else if (!globalEnabled) title = '「开工确认单」总开关已关闭，请到 设置 → 开工确认单 打开'
      else if (hasOverride) title = enabled ? '已为这个对话手动启用「开工确认单」' : '已为这个对话手动停用「开工确认单」'
      else title = defaultEnabled ? '这个对话默认启用「开工确认单」' : '这个对话默认停用「开工确认单」；点击启用'

      return h('span', { className: 'af-hero-wrap' },
        h('style', null, HERO_CSS),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'af-hero-toggle',
          'aria-checked': enabled,
          'aria-label': '为此对话启用「开工确认单」',
          'aria-busy': busy,
          disabled: busy || !hasState || !globalEnabled,
          title,
          onClick: toggle,
        },
          h('span', { className: 'af-hero-dot' }),
          !hasState ? '开工确认单…' : (enabled ? '开工确认单：开' : '开工确认单：关')
        )
      )
    }

    /** 内部命令（设置读取、提交、润色）不在对话里留下可见的命令行。 */
    function HiddenCommandView() {
      const ref = useRef(null)
      useLayoutEffect(() => {
        const el = ref.current
        if (!el || typeof el.closest !== 'function') return undefined
        const flowItem = el.closest('[data-chat-flow-kind="command"]')
        if (!flowItem) return undefined
        flowItem.hidden = true
        return () => { flowItem.hidden = false }
      }, [])
      return h('span', { ref, style: { display: 'none' }, 'data-align-first-hidden': '' })
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const AlignSurveyBound = props => h(AlignSurvey, props)
        const AlignSettingsBound = props => h(AlignSettings, props)
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'align-first-form',
          order: 30,
        }, AlignSurveyBound))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'align-first',
          order: 40,
          label: '开工确认单',
        }, AlignSettingsBound))
        const AlignHeroBound = props => h(AlignHeroToggle, props)
        ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({
          name: 'conversation.hero.options',
          id: 'align-first-hero-toggle',
          order: 10,
          label: '开工确认单',
        }, AlignHeroBound))
        const PendingMonitorBound = () => h(PendingMonitor, null)
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'align-first-pending-monitor',
          order: 900,
        }, PendingMonitorBound))
        const PendingDotBound = props => h(PendingSessionDot, props)
        ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
          name: 'sidebar.session.row.trailing',
          id: 'align-first-pending-dot',
          order: 10,
          label: '开工确认单待你确认',
        }, PendingDotBound))
        for (const key of ['align-first-submit', 'align-first-polish', 'align-first-cancel', 'align-first-settings-get', 'align-first-settings-set']) {
          ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
            name: 'conversation.chat.commandview',
            key,
          }, HiddenCommandView))
        }
      },
    }
  },
})

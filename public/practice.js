import { api, dateLabel, difficultyOptions, esc, icon, skills } from './ui.js';

const draftPrefix = 'muse-talk:draft:';
const skillName = (id) => skills[id] || '沟通能力';
const segment = (value) => encodeURIComponent(value);

function newRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function draftStorage() {
  try { return globalThis.sessionStorage; } catch { return null; }
}

export function createDraft(key, { storage = draftStorage(), createId = newRequestId } = {}) {
  const storageKey = `${draftPrefix}${key}`;
  let text = '';
  let requestId = '';
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) || 'null');
    if (typeof saved?.text === 'string') text = saved.text;
    if (typeof saved?.requestId === 'string') requestId = saved.requestId;
  } catch { /* The composer also works without tab storage. */ }

  function persist() {
    try { storage?.setItem(storageKey, JSON.stringify({ text, requestId })); } catch { /* Keep the draft in memory. */ }
  }

  return {
    get value() { return text; },
    set(value) {
      if (value.trim() !== text.trim()) requestId = '';
      text = value;
      persist();
    },
    submit() {
      const content = text.trim();
      if (!content) return null;
      if (!requestId) requestId = createId();
      persist();
      return { content, requestId };
    },
    clear(submitted) {
      if (submitted) {
        try {
          const current = storage ? JSON.parse(storage.getItem(storageKey) || 'null') : { text, requestId };
          if (current?.text?.trim() !== submitted.content || current.requestId !== submitted.requestId) return false;
        } catch { return false; }
      }
      text = '';
      requestId = '';
      persist();
      return true;
    },
  };
}

const text = (value) => esc(value ?? '');
const list = (items, fallback = '本次没有需要补充的内容。') => items?.length
  ? `<ul class="practice-list">${items.map((item) => `<li>${text(item)}</li>`).join('')}</ul>`
  : `<p class="practice-muted">${text(fallback)}</p>`;

function pageHeader(title, description) {
  return `<header class="practice-heading"><h1>${text(title)}</h1><p>${text(description)}</p></header>`;
}

function button(label, action, { symbol, style = 'plain', extra = '' } = {}) {
  return `<button type="button" class="practice-button practice-button--${style}" data-action="${action}" ${extra}>${symbol ? icon(symbol, 17) : ''}<span>${text(label)}</span></button>`;
}

function link(label, target, { symbol, style = 'plain' } = {}) {
  return `<a class="practice-button practice-button--${style}" href="#${text(target)}">${symbol ? icon(symbol, 17) : ''}<span>${text(label)}</span></a>`;
}

function modelNotice(config) {
  if (config?.mode === 'live') return '';
  const label = config?.mode === 'demo'
    ? '本地演示 · 反馈由预设规则生成'
    : '模型尚未配置。请在服务端配置模型后使用 AI 功能。';
  return `<p class="practice-model-note">${icon('info', 16)}<span>${label}</span>${config?.mode !== 'demo' ? '<a href="#settings">查看设置</a>' : ''}</p>`;
}

function errorText(error) {
  return error?.message || '操作未完成，请稍后再试。';
}

function setMessage(node, message, isError = false) {
  node.hidden = !message;
  node.textContent = message;
  node.dataset.error = String(isError);
  node.setAttribute('role', isError ? 'alert' : 'status');
}

function notice(className = '') {
  return `<p class="practice-notice ${className}" hidden></p>`;
}

function loading(label) {
  return `<p class="practice-loading" role="status"><span class="practice-spinner" aria-hidden="true"></span>${text(label)}</p>`;
}

function clockTime(value) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(time);
}

function avatar(name, tone = '') {
  return `<span class="practice-avatar ${tone}" aria-hidden="true">${text(Array.from(name || 'Muse')[0])}</span>`;
}

function messageMarkup(messages, person) {
  return messages.map((message) => {
    const fromUser = message.role === 'user';
    const time = message.createdAt ? clockTime(message.createdAt) : '';
    return `<article class="practice-message ${fromUser ? 'practice-message--user' : 'practice-message--partner'}">
      ${fromUser ? '' : avatar(person)}
      <div class="practice-message-body"><div class="practice-message-meta"><span>${fromUser ? '你' : text(person)}</span>${time ? `<time datetime="${text(message.createdAt)}">${text(time)}</time>` : ''}</div>
      <p class="practice-bubble">${text(message.content)}</p></div>
    </article>`;
  }).join('');
}

function composer(id, label, placeholder) {
  return `<form class="practice-composer" novalidate>
    <label class="practice-sr" for="${id}">${text(label)}</label>
    <textarea id="${id}" name="content" rows="2" maxlength="2000" placeholder="${text(placeholder)}" required></textarea>
    <button class="practice-button practice-button--primary practice-send" type="submit" aria-label="发送" title="发送">${icon('send', 20)}<span>发送</span></button>
  </form>`;
}

function bindDraft(input, draft, onChange = () => {}) {
  input.value = draft.value;
  input.addEventListener('input', () => {
    draft.set(input.value);
    onChange();
  });
}

function bindEnter(input) {
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
    event.preventDefault();
    input.form.requestSubmit();
  });
}

const assistLevels = [
  { id: 'hints', label: '思考提示' },
  { id: 'suggestions', label: '推荐表达' },
  { id: 'analysis', label: '深度分析' },
];

function assistResults(level, result) {
  if (level === 'hints') return `<h3>${text(result.title || '你可以从这些方向想')}</h3>${list(result.items)}`;
  if (level === 'suggestions') return `<div class="practice-suggestions">${(result.items || []).map((item, index) => `
    <article class="practice-suggestion"><div><span class="practice-tag">${text(item.style)}</span><p class="practice-quote">${text(item.text)}</p></div>
    <details><summary>为什么这样说</summary><dl class="practice-meta-list">
      <div><dt>表达思路</dt><dd>${text(item.why)}</dd></div>
      <div><dt>沟通作用</dt><dd>${text(item.effect)}</dd></div>
      <div><dt>可能得到的回应</dt><dd>${text(item.possibleReply)}</dd></div>
      <div><dt>适合的场景</dt><dd>${text(item.suitable)}</dd></div>
    </dl></details>${button('填入输入框', 'fill', { symbol: 'edit', style: 'soft', extra: `data-index="${index}"` })}</article>
  `).join('')}</div>`;
  const observations = (result.observations || []).map((item) => `<article class="practice-suggestion">
    <h3>${text(item.issue)}</h3><p>${text(item.evidence)}</p><p><strong>可以尝试</strong> ${text(item.advice)}</p>
  </article>`).join('');
  return observations || '<p class="practice-muted">还没有足够的对话来判断。可以先尝试回复一轮。</p>';
}

async function renderChat(root, route, ctx) {
  const path = `/api/sessions/${segment(route.id)}`;
  let { session } = await api(path);
  if (!ctx.active()) return;
  if (session.status === 'completed') {
    ctx.navigate(`report/${segment(session.id)}`);
    return;
  }
  const { scene } = session;
  const draft = createDraft(`chat:${session.id}`);
  root.innerHTML = `<div class="practice-page practice-chat-page">
    ${link('情景库', 'library', { symbol: 'arrow-left', style: 'back' })}
    <section class="practice-chat practice-card" aria-label="对话训练">
      <header class="practice-chat-head">
        <div class="practice-chat-title"><span class="practice-tag">${text(session.difficulty)}</span><h1>${text(scene.title)}</h1></div>
        <div class="practice-row practice-chat-actions">
          <span data-status class="practice-status"></span>
          ${button('暂停', 'pause', { symbol: 'pause', style: 'plain' })}
          ${button('结束练习', 'finish', { style: 'outline' })}
        </div>
      </header>
      <div class="practice-character">${avatar(scene.person)}<div><strong>${text(scene.person)}</strong><p>${text(scene.relationship)} · ${text(scene.personality)}</p></div>
        <details><summary>场景详情</summary><div class="practice-character-detail"><p><strong>${text(scene.person)}</strong> ${text(scene.relationship)} · ${text(scene.personality)}</p><p>${text(scene.background || scene.description)}</p><p><strong>目标</strong> ${text(scene.goal)}</p><p><strong>任务</strong> ${text(scene.task)}</p></div></details>
      </div>
      <div class="practice-chat-log" role="log" aria-label="对话记录" aria-live="polite" tabindex="0"><div class="practice-message-list"></div></div>
      <footer class="practice-chat-footer">
        ${modelNotice(ctx.config)}
        ${notice()}
        <div class="practice-toolbar">${button('我不知道怎么回答', 'assist', { symbol: 'sparkles', style: 'soft', extra: `aria-expanded="false" aria-controls="practice-assist"` })}</div>
        <section class="practice-assist" id="practice-assist" aria-labelledby="assist-title" hidden>
          <div class="practice-assist-head"><h2 id="assist-title">${icon('sparkles', 18)} 回答助手</h2>${button('关闭辅助', 'close-assist', { symbol: 'x', style: 'icon' })}</div>
          <div class="practice-tablist" role="tablist" aria-label="辅助方式">${assistLevels.map(({ id, label }) => `<button type="button" role="tab" id="assist-tab-${id}" aria-controls="assist-content" data-level="${id}">${label}</button>`).join('')}</div>
          <div class="practice-assist-results" id="assist-content" role="tabpanel" tabindex="0"></div>
        </section>
        ${composer('practice-chat-input', '你的回复', '输入你的回复…')}
      </footer>
    </section>
  </div>`;

  const log = root.querySelector('.practice-chat-log');
  const messages = root.querySelector('.practice-message-list');
  const form = root.querySelector('.practice-composer');
  const input = form.elements.content;
  const send = form.querySelector('[type="submit"]');
  const feedback = root.querySelector('.practice-notice');
  const status = root.querySelector('[data-status]');
  const open = root.querySelector('[data-action="assist"]');
  const close = root.querySelector('[data-action="close-assist"]');
  const pause = root.querySelector('[data-action="pause"]');
  const finish = root.querySelector('[data-action="finish"]');
  const drawer = root.querySelector('.practice-assist');
  const tabs = Array.from(drawer.querySelectorAll('[role="tab"]'));
  const results = drawer.querySelector('.practice-assist-results');
  const assistCache = new Map();
  let currentLevel = 'hints';
  let action = '';
  let assistSequence = 0;

  function syncControls() {
    const paused = session.status === 'paused';
    status.textContent = paused ? '已暂停' : '练习中';
    status.dataset.paused = String(paused);
    pause.innerHTML = `${icon(paused ? 'play' : 'pause', 17)}<span>${paused ? '继续练习' : '暂停'}</span>`;
    pause.disabled = Boolean(action);
    finish.disabled = Boolean(action) || !session.messages.some((message) => message.role === 'user');
    finish.title = finish.disabled && !action ? '回复至少一轮后即可复盘' : '';
    open.disabled = Boolean(action) || paused;
    input.readOnly = Boolean(action) || paused;
    input.placeholder = paused ? '继续练习后可以回复' : '输入你的回复…';
    send.disabled = Boolean(action) || paused || !drawer.hidden || !draft.value.trim();
  }

  function showMessages(pendingText) {
    const visible = pendingText ? [...session.messages, { role: 'user', content: pendingText }] : session.messages;
    messages.innerHTML = messageMarkup(visible, scene.person) + (pendingText ? loading('对方正在输入…') : '');
    log.scrollTop = log.scrollHeight;
  }

  function hideAssistant(focusTarget) {
    drawer.hidden = true;
    drawer.closest('.practice-chat').classList.remove('practice-chat--assisted');
    assistSequence += 1;
    open.setAttribute('aria-expanded', 'false');
    syncControls();
    focusTarget?.focus();
  }

  async function showAssistLevel(level) {
    currentLevel = level;
    const sequence = ++assistSequence;
    for (const tab of tabs) {
      const selected = tab.dataset.level === level;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    results.setAttribute('aria-labelledby', `assist-tab-${level}`);
    results.scrollTop = 0;
    if (assistCache.has(level)) {
      results.innerHTML = assistResults(level, assistCache.get(level));
      return;
    }
    results.innerHTML = loading('正在分析当前对话…');
    try {
      const { result } = await api(`${path}/assist`, 'POST', { level });
      if (!ctx.active() || sequence !== assistSequence) return;
      assistCache.set(level, result);
      results.innerHTML = assistResults(level, result);
    } catch (error) {
      if (!ctx.active() || sequence !== assistSequence) return;
      results.innerHTML = `<p role="alert">${text(errorText(error))}</p>${button('重试', 'retry-assist', { style: 'outline' })}`;
    }
  }

  open.addEventListener('click', () => {
    if (!drawer.hidden) return hideAssistant(open);
    drawer.hidden = false;
    drawer.closest('.practice-chat').classList.add('practice-chat--assisted');
    open.setAttribute('aria-expanded', 'true');
    syncControls();
    showAssistLevel('hints');
    tabs[0].focus();
    log.scrollTop = log.scrollHeight;
  });
  close.addEventListener('click', () => hideAssistant(open));
  for (const tab of tabs) {
    tab.addEventListener('click', () => showAssistLevel(tab.dataset.level));
    tab.addEventListener('keydown', (event) => {
      const keys = { ArrowRight: 1, ArrowLeft: -1 };
      if (!(event.key in keys) && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : (tabs.indexOf(tab) + keys[event.key] + tabs.length) % tabs.length;
      tabs[index].focus();
      showAssistLevel(tabs[index].dataset.level);
    });
  }
  drawer.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideAssistant(open);
  });
  results.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (target?.dataset.action === 'retry-assist') showAssistLevel(currentLevel);
    if (target?.dataset.action !== 'fill') return;
    const suggestion = assistCache.get('suggestions')?.items[Number(target.dataset.index)];
    if (!suggestion) return;
    input.value = suggestion.text.slice(0, input.maxLength);
    draft.set(input.value);
    hideAssistant(input);
    input.setSelectionRange(input.value.length, input.value.length);
  });

  pause.addEventListener('click', async () => {
    if (action) return;
    action = 'pause';
    hideAssistant();
    setMessage(feedback, '');
    const nextStatus = session.status === 'paused' ? 'active' : 'paused';
    try {
      ({ session } = await api(`${path}/status`, 'POST', { status: nextStatus }));
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      action = '';
      syncControls();
    }
  });

  finish.addEventListener('click', async () => {
    if (action) return;
    action = 'finish';
    hideAssistant();
    setMessage(feedback, '正在生成本次复盘…');
    try {
      ({ session } = await api(`${path}/finish`, 'POST', {}));
      if (ctx.active()) draft.clear();
      if (ctx.active()) ctx.navigate(`report/${segment(session.id)}`);
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      action = '';
      syncControls();
    }
  });

  bindDraft(input, draft, syncControls);
  bindEnter(input);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    const payload = draft.submit();
    if (!payload) return;
    action = 'send';
    syncControls();
    setMessage(feedback, '');
    showMessages(payload.content);
    try {
      ({ session } = await api(`${path}/messages`, 'POST', payload));
      if (draft.clear(payload)) input.value = '';
      assistCache.clear();
      if (!ctx.active() && location.hash === `#chat/${segment(session.id)}`) ctx.navigate(`chat/${segment(session.id)}`);
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      action = '';
      syncControls();
      showMessages();
    }
  });

  showMessages();
  syncControls();
}

function panel(title, content, className = '') {
  return `<section class="practice-card practice-panel ${className}"><h2>${text(title)}</h2>${content}</section>`;
}

const ratings = ['尚未掌握', '正在练习', '基本掌握', '能够独立运用'];

function abilityBar(value, label) {
  const rating = typeof value === 'number' && value >= 1 && value <= 4 ? value : 0;
  return `<div class="practice-ability-bar" aria-label="${text(label)}" role="img">${Array.from({ length: 4 }, (_, index) => `<span class="${index < rating ? 'filled' : ''}"></span>`).join('')}</div>`;
}

async function renderReport(root, route, ctx) {
  const { session } = await api(`/api/sessions/${segment(route.id)}`);
  if (!ctx.active()) return;
  const { scene, report } = session;
  if (!report) {
    root.innerHTML = `<div class="practice-page">${pageHeader('练习复盘', '对话结束后会生成复盘。')}${link('继续对话', `chat/${segment(session.id)}`, { style: 'primary' })}</div>`;
    return;
  }
  const issues = (report.issues || []).map((item) => `<article class="practice-insight"><span class="practice-tag">${text(skillName(item.skill))}</span><h3>${text(item.issue)}</h3><p>${text(item.evidence)}</p><p><strong>下次试试</strong> ${text(item.advice)}</p></article>`).join('');
  const examples = (report.examples || []).map((item) => `<article class="practice-insight">
    <p><strong>原话</strong></p><blockquote>「${text(item.quote)}」</blockquote><p>${text(item.comment)}</p>
    <p><strong>另一种表达</strong></p><blockquote class="practice-alternative">${text(item.rewrite)}</blockquote></article>`).join('');
  const dimensionRows = (report.dimensions || []).map((item) => {
    const label = ratings[item.rating - 1] || '本次未观察到';
    return `<article class="practice-dimension"><h3>${text(skillName(item.skill))}</h3>${abilityBar(item.rating, label)}<span class="practice-muted">${label}</span><p>${text(item.note)}</p></article>`;
  }).join('');
  root.innerHTML = `<div class="practice-page">
    ${link('成长中心', 'growth', { symbol: 'arrow-left', style: 'back' })}
    ${pageHeader('练习复盘', `${scene.title} · ${session.difficulty} · ${dateLabel(session.endedAt || session.startedAt)}`)}
    <section class="practice-feature practice-feature--report"><span class="practice-feature-icon">${icon('leaf', 24)}</span><div><h2>本次练习</h2><p>${text(report.summary)}</p></div></section>
    <div class="practice-columns">${panel('做得好的地方', list(report.strengths, '继续练习，收集更多可观察的回应。'))}${panel('可以继续练习的地方', issues || '<p class="practice-muted">本次没有足够依据标记具体问题。</p>')}</div>
    <div class="practice-columns">${panel('典型回答分析', examples || '<p class="practice-muted">本次没有可引用的回答。</p>')}${panel('错过的交流机会', list(report.missed, '本次没有记录到明确错过的机会。'))}</div>
    ${panel('本次展示的沟通能力', `<div class="practice-dimensions">${dimensionRows}</div>`)}
    <div class="practice-columns">${panel('带走的沟通技巧', list(report.techniques))}${panel('下一次训练目标', `<p>${text(report.nextGoal)}</p>${link('去专项练习', report.issues?.[0]?.skill ? `drill/${segment(report.issues[0].skill)}` : 'drill', { symbol: 'arrow-right', style: 'soft' })}`)}</div>
    <details class="practice-card practice-panel"><summary>回看完整对话</summary><div class="practice-report-log">${messageMarkup(session.messages, scene.person)}</div></details>
  </div>`;
}

function answerForm(id, label, submitText, placeholder) {
  return `<form class="practice-answer" novalidate>
    <label for="${id}">${text(label)}</label>
    <textarea id="${id}" name="content" rows="4" maxlength="2000" placeholder="${text(placeholder)}" required></textarea>
    <div class="practice-answer-action"><button class="practice-button practice-button--primary" type="submit">${icon('sparkles', 17)}<span>${text(submitText)}</span></button></div>
    ${notice()}
  </form>`;
}

async function renderExpression(root, route, ctx) {
  const { expressions } = await api('/api/exercises');
  if (!ctx.active()) return;
  if (!expressions.length) {
    root.innerHTML = `<div class="practice-page">${pageHeader('表达训练', '这里会显示可以练习的表达题。')}${link('返回首页', 'home', { symbol: 'arrow-left' })}</div>`;
    return;
  }
  const exercise = expressions.find((item) => item.id === route.id) || expressions[0];
  const draft = createDraft(`expression:${exercise.id}`);
  const options = expressions.map((item) => `<option value="${text(item.id)}" ${item.id === exercise.id ? 'selected' : ''}>${text(item.title)}</option>`).join('');
  root.innerHTML = `<div class="practice-page">
    <div class="practice-title-row">${pageHeader('表达训练', '比较同一意思的不同说法，再改写成你会用的表达。')}<label class="practice-select-label">选择练习<select id="practice-expression-choice">${options}</select></label></div>
    <section class="practice-feature"><span class="practice-feature-icon">${icon('pen', 24)}</span><div><h2>${text(exercise.title)}</h2><p>${text(exercise.scenario)}</p><blockquote>${text(exercise.original)}</blockquote></div></section>
    <section class="practice-style-section" aria-labelledby="practice-style-title"><h2 id="practice-style-title">表达风格对比</h2><div class="practice-style-grid">
      ${(exercise.variants || []).map((item) => `<article class="practice-card practice-variant"><span class="practice-tag">${text(item.style)}</span><blockquote>${text(item.text)}</blockquote>
        <dl class="practice-meta-list"><div><dt>适用场景</dt><dd>${text(item.suitable)}</dd></div><div><dt>优点</dt><dd>${text(item.pros)}</dd></div><div><dt>需要留意</dt><dd>${text(item.cons)}</dd></div></dl>
      </article>`).join('')}
    </div></section>
    ${panel('动手改写', `${modelNotice(ctx.config)}${answerForm('practice-expression-answer', '你的说法', '获取点评', '保留你想表达的意思，试着换一种说法…')}<section class="practice-result" aria-label="改写点评" aria-live="polite" hidden></section>`)}
  </div>`;
  root.querySelector('#practice-expression-choice').addEventListener('change', (event) => ctx.navigate(`expression/${segment(event.target.value)}`));
  const form = root.querySelector('.practice-answer');
  const input = form.elements.content;
  const submit = form.querySelector('[type="submit"]');
  const feedback = form.querySelector('.practice-notice');
  const resultPanel = root.querySelector('.practice-result');
  let pending = false;
  function sync() {
    input.readOnly = pending;
    submit.disabled = pending || !draft.value.trim();
  }
  bindDraft(input, draft, sync);
  bindEnter(input);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const answer = draft.value.trim();
    if (!answer || pending) return;
    pending = true;
    sync();
    resultPanel.hidden = true;
    setMessage(feedback, '正在阅读你的改写…');
    try {
      const { result } = await api(`/api/expressions/${segment(exercise.id)}`, 'POST', { answer });
      setMessage(feedback, '');
      resultPanel.innerHTML = `<h3>${icon('sparkles', 18)} 改写点评</h3><p>${text(result.feedback)}</p><p><strong>做得好的地方</strong> ${text(result.strength)}</p><p><strong>可以再试</strong> ${text(result.nextTry)}</p>`;
      resultPanel.hidden = false;
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      pending = false;
      sync();
    }
  });
  sync();
}

const coachTopics = [
  '和别人聊天时，我经常不知道怎么延伸话题。',
  '我想礼貌拒绝一个邀请，该怎么表达？',
  '我想更好地回应朋友的情绪。',
];

async function renderCoach(root, route, ctx) {
  let { messages } = await api('/api/coach');
  if (!ctx.active()) return;
  const draft = createDraft('coach');
  root.innerHTML = `<div class="practice-page practice-chat-page practice-coach">
    ${pageHeader('AI 沟通教练', '聊聊你遇到的沟通难题，或请教练根据练习记录给你一个下一步建议。')}
    <section class="practice-chat practice-card" aria-label="教练咨询">
      <header class="practice-character">${avatar('Muse')}<div><h2>Muse 教练</h2><p>个性化沟通指导</p></div></header>
      <div class="practice-chat-log" role="log" aria-label="咨询记录" aria-live="polite" tabindex="0"><div class="practice-message-list"></div></div>
      <footer class="practice-chat-footer">${modelNotice(ctx.config)}${notice()}${composer('practice-coach-input', '你的问题', '你想聊什么？')}</footer>
    </section>
  </div>`;
  const log = root.querySelector('.practice-chat-log');
  const messageList = root.querySelector('.practice-message-list');
  const form = root.querySelector('.practice-composer');
  const input = form.elements.content;
  const send = form.querySelector('[type="submit"]');
  const feedback = root.querySelector('.practice-notice');
  let pending = false;
  function sync() {
    input.readOnly = pending;
    send.disabled = pending || !draft.value.trim();
  }
  function showMessages(optimistic = '') {
    const visible = optimistic ? [...messages, { role: 'user', content: optimistic }] : messages;
    messageList.innerHTML = visible.length
      ? messageMarkup(visible, 'Muse 教练') + (optimistic ? loading('教练正在思考…') : '')
      : `<div class="practice-coach-welcome"><span class="practice-feature-icon">${icon('message', 24)}</span><h3>最近有什么沟通难题？</h3><div class="practice-row">${coachTopics.map((topic, index) => button(topic, 'coach-topic', { style: 'outline', extra: `data-index="${index}"` })).join('')}</div></div>`;
    log.scrollTop = log.scrollHeight;
  }
  messageList.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-action="coach-topic"]');
    if (!choice || pending) return;
    input.value = coachTopics[Number(choice.dataset.index)];
    draft.set(input.value);
    sync();
    input.focus();
  });
  bindDraft(input, draft, sync);
  bindEnter(input);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    const payload = draft.submit();
    if (!payload) return;
    pending = true;
    sync();
    setMessage(feedback, '');
    showMessages(payload.content);
    try {
      ({ messages } = await api('/api/coach', 'POST', payload));
      if (draft.clear(payload)) input.value = '';
      if (!ctx.active() && location.hash === '#coach') ctx.navigate('coach');
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      pending = false;
      showMessages();
      sync();
    }
  });
  showMessages();
  sync();
}

const stageNames = { 2: '带提示练习', 1: '少量提示', 0: '独立练习' };

async function renderDrill(root, route, ctx) {
  const defaultSkill = Object.keys(skills)[0];
  const growth = route.id && skills[route.id] ? null : await api('/api/growth');
  const skill = route.id && skills[route.id] ? route.id : (growth?.recommendedSkill || defaultSkill);
  const path = `/api/drills/${segment(skill)}`;
  const initial = await api(path);
  if (!ctx.active()) return;
  root.innerHTML = `<div class="practice-page">
    <div class="practice-title-row">${pageHeader('专项训练', '在不同情景里反复练习同一项能力，熟悉后逐步减少提示。')}<label class="practice-select-label">训练能力<select id="practice-drill-skill">${Object.entries(skills).map(([id, label]) => `<option value="${text(id)}" ${id === skill ? 'selected' : ''}>${text(label)}</option>`).join('')}</select></label></div>
    <div class="practice-drill-space"></div>
  </div>`;
  const space = root.querySelector('.practice-drill-space');
  root.querySelector('#practice-drill-skill').addEventListener('change', (event) => ctx.navigate(`drill/${segment(event.target.value)}`));

  function display({ exercise, hintLevel, progress }) {
    if (!exercise) {
      space.innerHTML = panel('暂无练习', '<p class="practice-muted">请选择另一项能力。</p>');
      return;
    }
    const draft = createDraft(`drill:${skill}:${exercise.id}`);
    const hints = (exercise.hints || []).slice(0, hintLevel);
    space.innerHTML = `<section class="practice-feature practice-feature--drill"><span class="practice-feature-icon">${icon('target', 24)}</span><div>
      <div class="practice-row"><span class="practice-tag">${text(skillName(skill))}</span><span class="practice-tag">${text(stageNames[hintLevel])}</span></div>
      <h2>${text(exercise.title)}</h2><p>${text(exercise.scenario)}</p><blockquote>${text(exercise.line)}</blockquote>
      <p class="practice-muted" data-drill-progress>已尝试 ${text(progress.attempts)} 次 · 已通过 ${text(progress.passed)} 次</p>
    </div></section>
    ${hints.length ? panel('思考提示', list(hints), 'practice-drill-hints') : ''}
    ${panel('练习回复', `${modelNotice(ctx.config)}${answerForm('practice-drill-answer', '你的回应', '检查这次回应', '根据情景，写下你会怎么回应…')}<section class="practice-result" aria-label="专项练习反馈" aria-live="polite" hidden></section>`)}
  `;
    const form = space.querySelector('.practice-answer');
    const input = form.elements.content;
    const submit = form.querySelector('[type="submit"]');
    const feedback = form.querySelector('.practice-notice');
    const resultPanel = space.querySelector('.practice-result');
    const progressLabel = space.querySelector('[data-drill-progress]');
    let pending = false;
    let passed = false;
    let lastAnswer = '';
    function sync() {
      input.readOnly = pending || passed;
      const answer = draft.value.trim();
      submit.disabled = pending || passed || !answer || answer === lastAnswer;
    }
    bindDraft(input, draft, sync);
    bindEnter(input);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const payload = draft.submit();
      if (!payload) return;
      pending = true;
      sync();
      setMessage(feedback, '正在分析你的回应…');
      try {
        const { result } = await api(path, 'POST', { exerciseId: exercise.id, answer: payload.content, requestId: payload.requestId });
        lastAnswer = payload.content;
        passed = result.passed;
        if (passed) draft.clear();
        setMessage(feedback, '');
        progressLabel.textContent = `已尝试 ${result.progress.attempts} 次 · 已通过 ${result.progress.passed} 次`;
        resultPanel.innerHTML = `<h3>${icon(passed ? 'check' : 'light', 18)} ${passed ? '练习通过' : '再试一次'}</h3><p>${text(result.feedback)}</p>${result.hint ? `<p><strong>思考提示</strong> ${text(result.hint)}</p>` : ''}
          ${passed ? button('换一个情景', 'next-drill', { symbol: 'arrow-right', style: 'primary' }) : button('修改回应', 'revise-drill', { symbol: 'edit', style: 'soft' })}`;
        resultPanel.hidden = false;
      } catch (error) {
        setMessage(feedback, errorText(error), true);
      } finally {
        pending = false;
        sync();
      }
    });
    resultPanel.addEventListener('click', async (event) => {
      const control = event.target.closest('[data-action]');
      if (control?.dataset.action === 'revise-drill') input.focus();
      if (control?.dataset.action !== 'next-drill') return;
      control.disabled = true;
      try {
        const next = await api(path);
        if (ctx.active()) display(next);
      } catch (error) {
        control.disabled = false;
        setMessage(feedback, errorText(error), true);
      }
    });
    sync();
  }
  display(initial);
}

function stat(symbol, value, label) {
  return `<article class="practice-card practice-stat"><span class="practice-feature-icon">${icon(symbol, 20)}</span><strong>${text(value)}</strong><span>${text(label)}</span></article>`;
}

function trendHistory(history) {
  const recent = (history || []).filter((item) => Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 4).slice(-7);
  if (!recent.length) return '<p class="practice-muted">完成练习后显示观察趋势。</p>';
  const timeline = recent.map((item) => {
    const label = `${dateLabel(item.createdAt)} ${ratings[item.rating - 1]}`;
    return `<li title="${text(label)}" aria-label="${text(label)}" class="practice-trend-value practice-trend-value--${item.rating}"></li>`;
  }).join('');
  return `<div class="practice-trend"><ol aria-label="能力变化，从早到近">${timeline}</ol><span>最近 ${recent.length} 次观察</span></div>`;
}

async function renderGrowth(root, route, ctx) {
  const growth = await api('/api/growth');
  if (!ctx.active()) return;
  const skillCards = (growth.skills || []).map(({ skill, level, history }) => `<article class="practice-card practice-skill-card"><div class="practice-row"><h3>${text(skillName(skill))}</h3><span class="practice-tag">${text(level)}</span></div>${trendHistory(history)}</article>`).join('');
  const issueCards = (growth.issues || []).map((item) => `<article class="practice-insight"><div class="practice-row"><span class="practice-tag">${text(skillName(item.skill))}</span><span class="practice-muted">观察到 ${text(item.count)} 次</span></div><h3>${text(item.issue)}</h3><p>${text(item.evidence)}</p><p><strong>下一次可以试试</strong> ${text(item.advice)}</p>${link('针对性练习', `drill/${segment(item.skill)}`, { symbol: 'arrow-right', style: 'soft' })}</article>`).join('');
  const records = (growth.sessions || []).map((session) => {
    const completed = session.status === 'completed';
    const label = completed ? '查看复盘' : '继续练习';
    return `<article class="practice-history-item"><div><h3>${text(session.scene.title)}</h3><p>${text(dateLabel(session.endedAt || session.startedAt))} · ${text(session.difficulty)}${completed ? '' : ` · ${session.status === 'paused' ? '已暂停' : '进行中'}`}</p></div>${link(label, `${completed ? 'report' : 'chat'}/${segment(session.id)}`, { symbol: 'arrow-right', style: 'outline' })}</article>`;
  }).join('');
  const recommended = growth.recommendedSkill;
  root.innerHTML = `<div class="practice-page">
    ${pageHeader('成长中心', '回看练习记录，了解哪些沟通方式越来越熟悉。')}
    <div class="practice-stats">${stat('calendar', growth.dailyCount, '今日完成')}${stat('clock', `${growth.totalMinutes} 分钟`, '累计练习')}${stat('check', growth.completedCount, '完成的场景')}</div>
    ${recommended ? `<section class="practice-feature practice-growth-recommend"><span class="practice-feature-icon">${icon('target', 24)}</span><div><h2>推荐练习 · ${text(skillName(recommended))}</h2><p>换一个情景，把这项能力再练一次。</p></div>${link('开始专项训练', `drill/${segment(recommended)}`, { symbol: 'arrow-right', style: 'primary' })}</section>` : ''}
    <section class="practice-style-section" aria-labelledby="practice-skill-title"><h2 id="practice-skill-title">能力变化</h2><div class="practice-skill-grid">${skillCards}</div></section>
    ${panel('个人沟通问题档案', issueCards || '<p class="practice-muted">完成复盘后，系统会汇总有对话依据的问题和案例。</p>')}
    ${panel('训练记录', records || `<p class="practice-muted">还没有练习记录。</p>${link('选择一个情景', 'library', { symbol: 'arrow-right', style: 'soft' })}`)}
  </div>`;
}

function clearPracticeDrafts() {
  const storage = draftStorage();
  try {
    for (let index = (storage?.length || 0) - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key?.startsWith(draftPrefix)) storage.removeItem(key);
    }
  } catch { /* Storage is optional. */ }
}

async function renderSettings(root, route, ctx) {
  const { preferences } = await api('/api/preferences');
  if (!ctx.active()) return;
  const mode = ctx.config?.mode;
  const modelStatus = { live: '真实模型已配置', demo: '本地演示模式', unconfigured: '等待服务端配置' }[mode] || '等待服务端配置';
  const modelPanel = `<div class="practice-row"><span class="practice-tag">${modelStatus}</span>${ctx.config?.model ? `<span class="practice-muted">${text(ctx.config.model)}</span>` : ''}</div>
    <p>模型供应商、模型名称与密钥由服务端的 <code>AI_BASE_URL</code>、<code>AI_MODEL</code>、<code>AI_API_KEY</code> 设置。更新服务端配置后重启服务。</p>`;
  const prefs = `<form class="practice-settings-form"><label class="practice-select-label" for="practice-name">你的称呼<input id="practice-name" name="name" maxlength="32" value="${text(preferences.name)}" placeholder="输入你喜欢的称呼"></label>
    <label class="practice-select-label" for="practice-difficulty">默认难度<select id="practice-difficulty" name="difficulty">${difficultyOptions.map((item) => `<option ${item === preferences.difficulty ? 'selected' : ''}>${text(item)}</option>`).join('')}</select></label>
    <div><button class="practice-button practice-button--primary" type="submit">${icon('check', 17)}<span>保存偏好</span></button></div>${notice()}</form>`;
  const dataPanel = `<p>导出当前访客的练习记录和偏好，或删除该访客的数据。</p><div class="practice-row">${button('导出 JSON', 'export', { symbol: 'download', style: 'outline' })}${button('删除练习数据', 'ask-delete', { symbol: 'trash', style: 'danger', extra: 'aria-expanded="false" aria-controls="practice-delete-confirm"' })}</div>
    <div class="practice-confirm" id="practice-delete-confirm" hidden><p>这会删除该访客的对话、复盘、自定义场景、收藏和偏好。删除后无法恢复。</p><div class="practice-row">${button('取消', 'cancel-delete', { style: 'outline' })}${button('确认删除', 'delete', { style: 'danger' })}</div></div>${notice('practice-data-notice')}`;
  root.innerHTML = `<div class="practice-page">${pageHeader('设置', '管理练习偏好、模型接入和个人数据。')}${panel('练习偏好', prefs)}${panel('模型配置', modelPanel)}${panel('数据管理', dataPanel)}</div>`;
  const form = root.querySelector('.practice-settings-form');
  const save = form.querySelector('[type="submit"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    const feedback = form.querySelector('.practice-notice');
    setMessage(feedback, '');
    try {
      const { preferences: saved } = await api('/api/preferences', 'PUT', { name: form.elements.name.value.trim(), difficulty: form.elements.difficulty.value });
      form.elements.name.value = saved.name;
      await ctx.refreshPreferences();
      setMessage(feedback, '练习偏好已保存。');
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      save.disabled = false;
    }
  });

  const feedback = root.querySelector('.practice-data-notice');
  const exporter = root.querySelector('[data-action="export"]');
  const ask = root.querySelector('[data-action="ask-delete"]');
  const confirmation = root.querySelector('.practice-confirm');
  const cancel = root.querySelector('[data-action="cancel-delete"]');
  const deleteButton = root.querySelector('[data-action="delete"]');
  exporter.addEventListener('click', async () => {
    exporter.disabled = true;
    setMessage(feedback, '');
    try {
      const records = await api('/api/export');
      if (!ctx.active()) return;
      const json = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(json);
      const download = document.createElement('a');
      download.href = url;
      download.download = `muse-talk-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(feedback, '数据导出已开始。');
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      exporter.disabled = false;
    }
  });
  ask.addEventListener('click', () => {
    confirmation.hidden = false;
    ask.setAttribute('aria-expanded', 'true');
    cancel.focus();
  });
  cancel.addEventListener('click', () => {
    confirmation.hidden = true;
    ask.setAttribute('aria-expanded', 'false');
    ask.focus();
  });
  deleteButton.addEventListener('click', async () => {
    ask.disabled = cancel.disabled = deleteButton.disabled = exporter.disabled = save.disabled = true;
    setMessage(feedback, '正在删除练习数据…');
    try {
      await api('/api/data', 'DELETE');
      clearPracticeDrafts();
      await ctx.refreshPreferences();
      if (ctx.active()) {
        ctx.toast('练习数据已删除。');
        ctx.navigate('home');
      }
    } catch (error) {
      setMessage(feedback, errorText(error), true);
    } finally {
      ask.disabled = cancel.disabled = deleteButton.disabled = exporter.disabled = save.disabled = false;
    }
  });
}

const pages = {
  chat: renderChat,
  report: renderReport,
  expression: renderExpression,
  coach: renderCoach,
  drill: renderDrill,
  growth: renderGrowth,
  settings: renderSettings,
};

export async function renderPractice(root, route, ctx) {
  root.innerHTML = `<div class="practice-page">${loading('正在加载…')}</div>`;
  try {
    await pages[route.page](root, route, ctx);
  } catch (error) {
    if (!ctx.active()) return;
    root.innerHTML = `<div class="practice-page"><section class="practice-card practice-panel" role="alert"><h1>加载失败</h1><p>${text(errorText(error))}</p><div class="practice-row">${button('重新加载', 'reload', { style: 'primary' })}${link('返回首页', 'home', { style: 'outline' })}</div></section></div>`;
    root.querySelector('[data-action="reload"]').addEventListener('click', () => renderPractice(root, route, ctx));
  }
}

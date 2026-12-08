import { api, categories, difficultyOptions, esc, icon, skills, dateLabel } from './ui.js';

const app = document.querySelector('#app');
const nav = [
  ['home', '首页', 'home'], ['library', '情景库', 'grid'], ['expression', '表达训练', 'pen'],
  ['drill', '专项训练', 'target'], ['coach', 'AI 教练', 'message'], ['growth', '成长中心', 'chart'],
];
const mobileNav = ['home', 'library', 'expression', 'coach'];
let config = { mode: 'unknown', model: '' };
let preferences = { difficulty: '初级', name: '' };
let renderIndex = 0;
let toastTimer;

function navigate(path) {
  if (location.hash === `#${path}`) return render();
  location.hash = path;
}

function toast(message) {
  const target = document.querySelector('#toast');
  clearTimeout(toastTimer);
  target.textContent = message;
  target.hidden = false;
  toastTimer = setTimeout(() => { target.hidden = true; }, 3900);
}

async function refreshPreferences() {
  ({ preferences } = await api('/api/preferences'));
  const profileName = document.querySelector('.profile-name');
  const profileAvatar = document.querySelector('.profile-avatar');
  if (profileName) profileName.textContent = preferences.name || '我的练习空间';
  if (profileAvatar) profileAvatar.textContent = preferences.name?.slice(0, 1) || 'M';
  return preferences;
}

function navLink([id, label, symbol], current) {
  return `<a class="nav-item${id === current ? ' selected' : ''}" href="#${id}"${id === current ? ' aria-current="page"' : ''}>${icon(symbol, 19)}<span>${label}</span></a>`;
}

function shell(route) {
  const current = ['chat', 'report'].includes(route.page) ? 'library' : route.page;
  const settings = ['settings', '设置', 'settings'];
  const more = ['growth', '我的', 'chart'];
  return `<div class="shell">
  <aside class="sidebar" aria-label="侧边栏">
    <a href="#home" class="brand"><span class="brand-mark" aria-hidden="true">✦</span><span>Muse<span class="brand-talk"> Talk</span></span></a>
    <p class="nav-caption">练习空间</p>
    <nav class="desktop-nav" aria-label="主导航">${nav.map((item) => navLink(item, current)).join('')}</nav>
    <div class="sidebar-foot">${navLink(settings, current)}<a href="#settings" class="profile"><span class="profile-avatar">${esc(preferences.name?.slice(0, 1) || 'M')}</span><span><strong class="profile-name">${esc(preferences.name || '我的练习空间')}</strong><small>个人偏好与数据</small></span>${icon('chevron', 15)}</a></div>
  </aside>
  <div class="workspace">
    <header class="topbar">
      <a href="#home" class="brand mobile-brand"><span class="brand-mark" aria-hidden="true">✦</span><span>Muse<span class="brand-talk"> Talk</span></span></a>
      <div class="breadcrumb">练习空间 ${icon('chevron', 13)} <strong>${esc(({chat:'对话训练',report:'练习复盘',settings:'设置'})[route.page] || nav.find(([id]) => id === route.page)?.[1] || '首页')}</strong></div>
      <a href="#settings" class="mode-link" title="查看模型配置"><i class="mode-dot ${config.mode}"></i>${({live:'AI 已配置',demo:'演示模式',unconfigured:'配置 AI',unknown:'设置'})[config.mode] || '设置'}</a>
    </header>
    <main id="main" class="main page-${route.page}" aria-busy="true"><p class="loading" role="status">正在加载…</p></main>
  </div>
  <nav class="mobile-nav" aria-label="手机导航">${nav.filter(([id]) => mobileNav.includes(id)).map((item) => navLink(item, current)).join('')}${navLink(more, ['settings','drill'].includes(current) ? 'growth' : current)}</nav>
  </div>`;
}

function heading(title, description, action = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function badge(text, extra = '') {
  return `<span class="badge ${extra}">${esc(text)}</span>`;
}

function sceneCard(scene, favorites, showSave = false) {
  const category = categories[scene.category] || { icon: 'message', color: 'lilac' };
  const saved = favorites.includes(scene.id);
  return `<article class="scene-card"><div class="scene-card-top"><span class="tile ${category.color}">${icon(scene.id === 'coffee' ? 'coffee' : category.icon, 21)}</span>${showSave ? `<button type="button" class="icon-button favorite ${saved ? 'saved' : ''}" data-save="${esc(scene.id)}" aria-label="${saved ? '取消收藏' : '收藏'} ${esc(scene.title)}" aria-pressed="${saved}">${icon('heart', 19)}</button>` : badge(scene.difficulty)}</div>
    <div class="scene-category">${esc(scene.category)}</div><h3>${esc(scene.title)}</h3><p>${esc(scene.description || scene.background)}</p>
    <div class="scene-card-foot">${showSave ? badge(scene.difficulty) : `<span>${esc(skills[scene.skills?.[0]] || '情景模拟')}</span>`}<button type="button" class="scene-open" data-scene="${esc(scene.id)}" aria-label="练习 ${esc(scene.title)}">${showSave ? '开始练习' : ''}${icon('arrow-right', 17)}</button></div></article>`;
}

function heroArt() {
  return `<div class="hero-art" aria-hidden="true">
    <div class="hero-orbit orbit-a"></div><div class="hero-orbit orbit-b"></div><div class="hero-orb orb-a"></div><div class="hero-orb orb-b"></div>
    <span class="hero-star star-a">✦</span><span class="hero-star star-b">✧</span><span class="hero-star star-c">✦</span><span class="hero-star star-d">✧</span>
    <div class="art-message art-back"><span></span><span></span><span></span></div>
    <div class="art-message art-front">${icon('sparkles', 49)}</div>
  </div>`;
}

async function home(root, ctx) {
  const [catalog, growth] = await Promise.all([api('/api/scenes'), api('/api/growth')]);
  if (!ctx.active()) return;
  const { scenes, favorites } = catalog;
  const featured = scenes.find(({id}) => id === 'coffee') || scenes[0];
  const featuredIds = ['coffee','quiet','decline'];
  const selected = [...new Set([...featuredIds.map((id) => scenes.find((scene) => scene.id === id)).filter(Boolean), ...scenes])].slice(0, 3);
  const pending = growth.sessions?.find((session) => session.status !== 'completed');
  const focus = growth.recommendedSkill || 'topic';
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(new Date());
  root.innerHTML = `<div class="home-greeting"><div class="greeting-date">${icon('calendar', 15)} ${esc(dateLabel(new Date()))} · ${esc(weekday)}</div>${heading(preferences.name ? `你好，${esc(preferences.name)}` : '今天，想练习怎样的对话？', '从一次轻松的练习开始，慢慢找到自己的表达方式。')}</div>
    <section class="hero" aria-labelledby="hero-title">${heroArt()}<div class="hero-content"><span class="hero-label">${icon('sparkles', 16)} 今日推荐</span><h2 id="hero-title">${esc(featured?.title || '来练习一次自然对话')}</h2><p>${esc(featured?.description || '选择一个情景，开始你的对话练习。')}</p><div class="hero-actions">${featured ? `<button class="btn primary" data-scene="${esc(featured.id)}">开始对话 ${icon('arrow-right', 17)}</button>` : '<a class="btn primary" href="#library">打开情景库</a>'}${featured ? `<span>${icon('clock', 15)} 约 5 分钟</span>` : ''}</div></div></section>
    <div class="home-lower"><div class="home-training"><section aria-labelledby="scenes-title"><div class="section-head"><div><h2 id="scenes-title">快速练习</h2><p>挑一个贴近生活的情景，开口试试看。</p></div><a class="text-link" href="#library">全部情景 ${icon('arrow-right', 16)}</a></div><div class="home-scenes">${selected.map((scene) => sceneCard(scene, favorites)).join('')}</div></section>
    <section class="home-shortcuts" aria-label="更多练习">${[["expression","pen","表达训练","试着换种说法","peach"],[`drill/${focus}`,"target","专项训练",`练习${skills[focus] || '沟通技巧'}`,"mint"],["coach","message","AI 教练","聊聊真实的沟通困扰","blue"]].map(([href,symbol,title,sub,color]) => `<a href="#${esc(href)}" class="shortcut"><span class="tile ${color}">${icon(symbol, 19)}</span><span><strong>${title}</strong><small>${sub}</small></span>${icon('chevron', 16)}</a>`).join('')}</section></div>
    <section class="growth-preview" aria-labelledby="growth-title"><div class="section-head"><div><h2 id="growth-title">成长概况</h2><p>记录每一次小小的进步。</p></div><a class="text-link" href="#growth" aria-label="查看成长中心">${icon('arrow-right', 17)}</a></div><div class="growth-card"><div class="metrics">${[["flame",growth.dailyCount,'今日练习','次'],["clock",growth.totalMinutes,'累计训练','分钟'],["check",growth.completedCount,'完成场景','个']].map(([symbol,value,label,unit]) => `<div class="metric"><span class="metric-icon">${icon(symbol, 17)}</span><span>${label}</span><strong>${esc(value ?? 0)} <small>${unit}</small></strong></div>`).join('')}</div><a class="growth-next" href="#${pending ? `chat/${esc(pending.id)}` : `drill/${esc(focus)}`}"><span class="tile lilac">${icon(pending ? 'message' : 'leaf', 18)}</span><span><strong>${pending ? '继续上次练习' : '试试一项专项练习'}</strong><small>${esc(pending?.scene?.title || skills[focus] || '从话题延伸开始')}</small></span>${icon('chevron', 16)}</a></div></section></div>`;
  root.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-scene]');
    if (trigger) openScene(scenes.find((scene) => scene.id === trigger.dataset.scene), trigger);
  });
}

function modal(title, body, trigger) {
  const dialog = document.createElement('dialog');
  dialog.className = 'app-dialog';
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="icon-button" data-close aria-label="关闭">${icon('x')}</button></div>${body}`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => { dialog.remove(); trigger?.focus(); });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.showModal();
  return dialog;
}

function difficultySelect(selected, any = false) {
  return `${any ? '<option value="">全部难度</option>' : ''}${difficultyOptions.map((difficulty) => `<option${selected === difficulty ? ' selected' : ''}>${difficulty}</option>`).join('')}`;
}

function openScene(scene, trigger) {
  if (!scene) return;
  const dialog = modal(esc(scene.title), `<p class="dialog-lead">${esc(scene.background || scene.description)}</p><dl class="scene-details"><dt>对话对象</dt><dd>${esc(scene.person)} · ${esc(scene.personality)}</dd><dt>人物关系</dt><dd>${esc(scene.relationship)}</dd><dt>沟通目标</dt><dd>${esc(scene.goal)}</dd><dt>本次任务</dt><dd>${esc(scene.task)}</dd></dl><form class="scene-start"><label for="scene-difficulty">练习难度 <small>建议${esc(scene.difficulty)}</small></label><select id="scene-difficulty" name="difficulty">${difficultySelect(preferences.difficulty || scene.difficulty)}</select><p class="form-error" role="alert" hidden></p><button class="btn primary" type="submit">进入对话 ${icon('arrow-right', 17)}</button></form>`, trigger);
  const form = dialog.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const { session } = await api('/api/sessions', 'POST', { sceneId: scene.id, difficulty: form.elements.difficulty.value });
      dialog.close();
      navigate(`chat/${session.id}`);
    } catch (error) {
      const alert = form.querySelector('.form-error');
      alert.hidden = false;
      alert.textContent = error.message;
    } finally { button.disabled = false; }
  });
}

function createScene(trigger, onCreate) {
  const model = [
    ['title','场景名称',80,true], ['person','人物名称',60,false], ['personality','人物性格',160,false], ['relationship','人物关系',160,false],
    ['background','场景背景',500,false], ['goal','沟通目标',240,false], ['task','对话任务',300,false], ['opening','对方的开场白',600,true],
  ];
  const dialog = modal('创建自定义场景', `<form class="custom-form"><label>场景分类<select name="category">${Object.keys(categories).map((item) => `<option>${esc(item)}</option>`).join('')}</select></label><label>难度<select name="difficulty">${difficultySelect(preferences.difficulty)}</select></label>${model.map(([name,label,max,required]) => `<label${max >= 300 ? ' class="field-wide"' : ''}>${label}${required ? ' *' : ''}${max >= 300 ? `<textarea name="${name}" maxlength="${max}" rows="2"${required ? ' required' : ''}></textarea>` : `<input name="${name}" maxlength="${max}"${required ? ' required' : ''}>`}</label>`).join('')}<p class="form-error field-wide" role="alert" hidden></p><button class="btn primary field-wide" type="submit">保存场景 ${icon('check', 17)}</button></form>`, trigger);
  dialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button');
    submit.disabled = true;
    try {
      const payload = Object.fromEntries([...new FormData(form)].filter(([, value]) => value.trim()));
      const { scene } = await api('/api/scenes', 'POST', payload);
      dialog.close();
      onCreate(scene);
      toast('已保存自定义场景');
    } catch (error) {
      const alert = form.querySelector('.form-error');
      alert.hidden = false;
      alert.textContent = error.message;
    } finally { submit.disabled = false; }
  });
}

async function library(root, ctx) {
  const catalog = await api('/api/scenes');
  if (!ctx.active()) return;
  let category = '';
  let favoritesOnly = false;
  root.innerHTML = `${heading('情景库', '探索不同人物和场合，找到想练习的对话。', `<button type="button" class="btn primary" data-create>${icon('plus', 17)} 自定义场景</button>`)}
    <div class="library-filters"><label class="search-field">${icon('search', 19)}<input id="search" type="search" aria-label="搜索场景" placeholder="搜索场景、人物或沟通目标"></label><select id="difficulty-filter" aria-label="筛选难度">${difficultySelect('', true)}</select><button type="button" class="btn secondary" data-favorites aria-pressed="false">${icon('heart', 18)} 收藏</button></div>
    <div class="category-tabs" aria-label="场景分类"><button class="active" type="button" data-category="" aria-pressed="true">全部</button>${Object.keys(categories).map((item) => `<button type="button" data-category="${esc(item)}" aria-pressed="false">${esc(item)}</button>`).join('')}</div><p class="result-count" aria-live="polite"></p><div class="scene-grid"></div>`;
  const search = root.querySelector('#search');
  const difficulty = root.querySelector('#difficulty-filter');
  const grid = root.querySelector('.scene-grid');
  const update = () => {
    const q = search.value.trim().toLocaleLowerCase();
    const results = catalog.scenes.filter((scene) => (!category || scene.category === category) && (!difficulty.value || scene.difficulty === difficulty.value) && (!favoritesOnly || catalog.favorites.includes(scene.id)) && (!q || [scene.title, scene.description, scene.person, scene.goal, scene.background].some((text) => String(text || '').toLocaleLowerCase().includes(q))));
    root.querySelector('.result-count').textContent = `${results.length} 个情景`;
    grid.innerHTML = results.map((scene) => sceneCard(scene, catalog.favorites, true)).join('') || '<p class="empty-state">当前筛选条件下没有场景。</p>';
  };
  search.addEventListener('input', update);
  difficulty.addEventListener('change', update);
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-category')) {
      category = button.dataset.category;
      root.querySelectorAll('[data-category]').forEach((item) => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-pressed', String(item === button));
      });
      update();
    } else if (button.hasAttribute('data-favorites')) {
      favoritesOnly = !favoritesOnly;
      button.setAttribute('aria-pressed', String(favoritesOnly));
      update();
    } else if (button.hasAttribute('data-create')) {
      createScene(button, (scene) => {
        catalog.scenes.unshift(scene);
        search.value = scene.title;
        difficulty.value = '';
        if (favoritesOnly) root.querySelector('[data-favorites]').click();
        root.querySelector('[data-category=""]').click();
      });
    } else if (button.dataset.scene) {
      openScene(catalog.scenes.find((scene) => scene.id === button.dataset.scene), button);
    } else if (button.dataset.save) {
      const sceneId = button.dataset.save;
      const saved = button.getAttribute('aria-pressed') !== 'true';
      root.querySelectorAll('[data-save]').forEach((item) => { item.disabled = true; });
      try {
        ({ favorites: catalog.favorites } = await api(`/api/favorites/${encodeURIComponent(sceneId)}`, 'PUT', { saved }));
        if (!ctx.active()) return;
        update();
        (Array.from(grid.querySelectorAll('[data-save]')).find((item) => item.dataset.save === sceneId) || root.querySelector('[data-favorites]'))?.focus();
        toast(saved ? '已收藏场景' : '已取消收藏');
      } catch (error) { toast(error.message); }
      finally { root.querySelectorAll('[data-save]').forEach((item) => { item.disabled = false; }); }
    }
  });
  update();
}

async function render() {
  const index = ++renderIndex;
  const [name, id] = location.hash.slice(1).split('/');
  const pages = ['home', 'library', 'chat', 'report', 'expression', 'coach', 'drill', 'growth', 'settings'];
  const route = { page: pages.includes(name) ? name : 'home', id: id || '' };
  app.innerHTML = shell(route);
  const root = document.querySelector('#main');
  const ctx = { config, preferences, navigate, toast, refreshPreferences, active: () => index === renderIndex };
  window.scrollTo(0, 0);
  try {
    if (route.page === 'home') await home(root, ctx);
    else if (route.page === 'library') await library(root, ctx);
    else {
      const { renderPractice } = await import('./practice.js');
      if (ctx.active()) await renderPractice(root, route, ctx);
    }
  } catch (error) {
    if (!ctx.active()) return;
    root.innerHTML = `<section class="empty-state"><h1>页面暂时无法打开</h1><p>${esc(error.message)}</p><button class="btn primary" type="button">重试</button></section>`;
    root.querySelector('button').addEventListener('click', boot);
  } finally {
    if (ctx.active()) root.setAttribute('aria-busy', 'false');
  }
}

async function boot() {
  try {
    // Initialize the anonymous cookie once before issuing requests in parallel.
    config = await api('/api/config');
    await refreshPreferences();
  } catch { config = { mode: 'unknown', model: '' }; }
  await render();
}

window.addEventListener('hashchange', render);
boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

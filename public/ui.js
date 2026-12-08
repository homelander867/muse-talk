export const skills = {
  topic: '话题延伸', listen: '倾听与回应', emotion: '情绪理解', natural: '自然表达',
  humor: '幽默与互动', logic: '沟通逻辑', boundary: '社交边界', adapt: '临场应变',
};

export const categories = {
  '职场沟通': { icon: 'work', color: 'lilac' }, '校园生活': { icon: 'school', color: 'blue' },
  '异性交流与恋爱': { icon: 'heart', color: 'rose' }, '朋友与日常社交': { icon: 'users', color: 'mint' },
  '家庭沟通': { icon: 'home', color: 'peach' }, '陌生人与公共场合': { icon: 'globe', color: 'blue' },
  '高情商与复杂沟通': { icon: 'message', color: 'rose' }, '特殊沟通能力': { icon: 'light', color: 'lilac' },
};

export const difficultyOptions = ['初级', '中级', '高级'];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

export function el(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

export async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      cache: 'no-store',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('暂时无法连接，请检查网络后重试。');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error || '暂时无法完成，请稍后重试。');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(date);
}

const paths = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  pen: '<path d="m13.5 6.5 4 4M4 20l4.5-1L20 7.5 16.5 4 5 15.5 4 20Z"/><path d="M12 20h8"/>',
  message: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-3A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h.01m3.5 0h.01m3.5 0h.01" stroke-width="2.6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  chart: '<path d="M4 4v16h16M8 15l4-4 3 2 5-6"/><path d="M17 7h3v3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.1a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  sparkles: '<path d="M10 2c.9 5.1 2.9 7.1 8 8-5.1.9-7.1 2.9-8 8-.9-5.1-2.9-7.1-8-8 5.1-.9 7.1-2.9 8-8Z"/><path d="M19 14v7m-3.5-3.5h7M19 2v4m-2-2h4"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>', 'arrow-left': '<path d="M20 12H5m6-6-6 6 6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>', book: '<path d="M3 5h5a4 4 0 0 1 4 4v11a4 4 0 0 0-4-4H3zm18 0h-5a4 4 0 0 0-4 4v11a4 4 0 0 1 4-4h5z"/>',
  heart: '<path d="M20.4 5.6a4.4 4.4 0 0 0-6.2 0L12 7.8 9.8 5.6a4.4 4.4 0 0 0-6.2 6.2l2.2 2.2L12 20l6.2-6 2.2-2.2a4.4 4.4 0 0 0 0-6.2Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>', plus: '<path d="M12 5v14m-7-7h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-3-1-4-3-6 0 3-2 3-2 3 1-4-1-7-4-10 1 5-5 8-5 13 0 4 3 7 7 7Z"/>',
  leaf: '<path d="M20 4c-9 0-16 4-16 10a5 5 0 0 0 5 5c6 0 11-7 11-15ZM4 20c4-5 6-6 11-9"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  send: '<path d="m3 4 18 8-18 8 3-8-3-8Zm3 8h15"/>', pause: '<path d="M9 5H6v14h3zm9 0h-3v14h3z"/>', play: '<path d="m8 5 12 7-12 7z"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Zm13 1h1a2.5 2.5 0 0 1 0 5h-1M7 3v3m4-3v3m4-3v3M3 22h17"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2"/>',
  work: '<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M9 7V4h6v3M3 12c5 4 13 4 18 0m-9 0v4"/>',
  school: '<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v6a11 11 0 0 0 12 0v-6m4-2v7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>',
  light: '<path d="M9 18h6m-5 3h4M9 15a6 6 0 1 1 6 0v1H9Z"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/>',
  shield: '<path d="m12 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-1 .4-1 1.2-1 2.2m0 3h.01"/>',
  star: '<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>',
};

paths.edit = paths.pen;

export function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.sparkles}</svg>`;
}

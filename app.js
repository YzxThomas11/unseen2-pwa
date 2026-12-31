const DB_NAME = 'unseen2_pwa_db';
const DB_VERSION = 1;
const STORE_DECKS = 'decks';
const STORE_NOTES = 'notes';
const STORE_KV = 'kv';
const TTL_MS = 12 * 3600 * 1000;

const PREF_KEY_BYOK = 'unseen2_pwa_byok';
const PREF_KEY_THEME = 'unseen2_pwa_theme';

const TAG_TEMPLATES = {
  '求助': '【问题背景】\n\n【已尝试思路】\n\n【希望得到的帮助】\n',
  '心得分享': '【课程或知识点】\n\n【核心收获】\n\n【避坑建议】\n',
  '有趣轶事': '【发生场景】\n\n【事情经过】\n'
};

const state = {
  activeTab: 0,
  deckFilter: 'all',
  tagFilter: '全部',
  decks: [],
  sandboxDecks: [],
  notes: [],
  reader: {
    deck: null,
    isSandbox: false,
    pageIndex: 0,
    chromeVisible: true,
    scale: 1,
    offsetX: 0,
    offsetY: 0
  },
  byok: loadByok(),
  theme: localStorage.getItem(PREF_KEY_THEME) || 'system',
  hasCustomBg: false
};

// -------------------- IndexedDB --------------------

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DECKS)) db.createObjectStore(STORE_DECKS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_NOTES)) db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// -------------------- 工具函数 --------------------

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

let toastTimer = null;
function showToast(msg, duration = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('is-hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('is-hidden'), duration);
}

function loadByok() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY_BYOK) || '{}');
    return {
      baseUrl: (raw.baseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, ''),
      model: (raw.model || 'deepseek-chat').trim(),
      apiKey: (raw.apiKey || '').trim()
    };
  } catch {
    return { baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: '' };
  }
}

function saveByok(next) {
  state.byok = {
    baseUrl: (next.baseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, ''),
    model: (next.model || 'deepseek-chat').trim() || 'deepseek-chat',
    apiKey: (next.apiKey || '').trim()
  };
  localStorage.setItem(PREF_KEY_BYOK, JSON.stringify(state.byok));
  updateSettingsLabels();
}

// -------------------- 主题与自定义背景 --------------------

function applyTheme() {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveDark = state.theme === 'dark' || (state.theme === 'system' && prefersDark);
  document.documentElement.setAttribute('data-theme', effectiveDark ? 'dark' : 'light');
  const meta = $('metaThemeColor');
  if (meta) meta.setAttribute('content', effectiveDark ? '#0D0D0F' : '#F5F5F7');
  updateSettingsLabels();
}

async function restoreCustomBackground() {
  const dataUrl = await idbGet(STORE_KV, 'custom_bg');
  const layer = $('customBgLayer');
  const scrim = $('customBgScrim');
  if (dataUrl) {
    layer.style.backgroundImage = `url(${dataUrl})`;
    layer.classList.add('has-image');
    scrim.classList.add('has-image');
    state.hasCustomBg = true;
  } else {
    layer.style.backgroundImage = '';
    layer.classList.remove('has-image');
    scrim.classList.remove('has-image');
    state.hasCustomBg = false;
  }
  updateSettingsLabels();
}

function updateSettingsLabels() {
  $('byokStatusValue').textContent = state.byok.apiKey ? state.byok.model : '未配置';
  const themeMap = { system: '跟随系统', light: '白天模式', dark: '黑夜模式' };
  $('themeStatusValue').textContent = themeMap[state.theme] || '跟随系统';
  $('bgStatusValue').textContent = state.hasCustomBg ? '已启用' : '默认';
}

async function updateStorageUsage() {
  const totalBytes = state.decks.reduce((sum, deck) => {
    const pagesSize = (deck.pages || []).reduce((pSum, p) => pSum + (p.imageUrl ? p.imageUrl.length : 0), 0);
    return sum + pagesSize;
  }, 0);
  $('storageValue').textContent = formatBytes(totalBytes);
}

// -------------------- 沙盒演示课件生成 --------------------

function renderSlideDataUrl(heading, bodyLines, index, total, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 16);

  ctx.fillStyle = '#111113';
  ctx.font = 'bold 52px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(heading, 90, 190);

  ctx.fillStyle = '#52525B';
  ctx.font = '32px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  bodyLines.forEach((line, i) => {
    ctx.fillText(line, 90, 300 + i * 58);
  });

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '24px -apple-system, "PingFang SC", monospace';
  ctx.fillText(`Unseen 2 演示课件`, 90, 628);
  ctx.fillText(`${index} / ${total}`, 1110, 628);

  return canvas.toDataURL('image/png');
}

function buildSandboxDecks() {
  const makeDeck = (id, title, pages, accent) => ({
    id,
    title,
    savedAt: Date.now(),
    pinned: true,
    pages: pages.map((p, i) => ({
      id: `${id}_p${i + 1}`,
      textHint: `${p.heading}\n${p.lines.join('\n')}`,
      imageUrl: renderSlideDataUrl(p.heading, p.lines, i + 1, pages.length, accent)
    }))
  });

  return [
    makeDeck(
      'sandbox_ds',
      '数据结构 二叉树与遍历',
      [
        { heading: '二叉树核心概念', lines: ['度不超过 2 的有序树', '满二叉树与完全二叉树的区别', '第 k 层最多有 2^(k-1) 个节点'] },
        { heading: '三种经典遍历顺序', lines: ['前序遍历：根 -> 左 -> 右', '中序遍历：左 -> 根 -> 右', '后序遍历：左 -> 右 -> 根'] },
        { heading: '随堂选择题练习', lines: ['题目：10 个节点的完全二叉树，叶子节点数为？', 'A. 4     B. 5     C. 6     D. 7', '提示：可点击下方 AI 助手体验一键速查'] }
      ],
      '#2563EB'
    ),
    makeDeck(
      'sandbox_os',
      '操作系统 进程调度与死锁',
      [
        { heading: '进程与线程', lines: ['进程是资源分配的基本单位', '线程是 CPU 调度的基本单位', '同一进程内的线程共享地址空间'] },
        { heading: '死锁四个必要条件', lines: ['互斥条件', '请求与保持条件', '不可剥夺条件与循环等待条件'] }
      ],
      '#0284C7'
    ),
    makeDeck(
      'sandbox_guide',
      'Unseen 2 免签名使用指南',
      [
        { heading: '永久免 7 天续期', lines: ['在 iPhone Safari 打开本页', '点击底部分享图标，选择「添加到主屏幕」', '即可全屏独立运行并支持离线缓存'] },
        { heading: 'BYOK 直连 AI', lines: ['前往「设置 -> BYOK 密钥配置」', '填入 DeepSeek 或 OpenAI 兼容 API Key', '密钥仅存本机，不经过任何中转服务器'] }
      ],
      '#CA8A04'
    )
  ];
}

// -------------------- 讲义管理与导入 --------------------

async function loadDecks() {
  const all = await idbGetAll(STORE_DECKS);
  const now = Date.now();
  const kept = [];
  for (const deck of all) {
    if (!deck.pinned && now - deck.savedAt > TTL_MS) {
      await idbDelete(STORE_DECKS, deck.id);
    } else {
      kept.push(deck);
    }
  }
  kept.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  state.decks = kept;
  renderDecks();
  updateStorageUsage();
}

function renderDeckRow(deck, isSandbox = false) {
  const firstThumb = deck.pages?.[0]?.imageUrl || '';
  const remainMs = Math.max(0, TTL_MS - (Date.now() - (deck.savedAt || Date.now())));
  const ratio = deck.pinned ? 100 : Math.max(4, Math.round((remainMs / TTL_MS) * 100));
  const leftHours = Math.floor(remainMs / 3600000);
  const leftMins = Math.floor((remainMs % 3600000) / 60000);
  const statusText = isSandbox
    ? `${deck.pages.length} 页`
    : deck.pinned
      ? `${deck.pages.length} 页 常驻保存`
      : `${deck.pages.length} 页 剩余 ${leftHours} 小时 ${leftMins} 分钟`;

  const row = document.createElement('div');
  row.className = 'deck-row';
  row.innerHTML = `
    <img class="deck-thumb" src="${firstThumb}" alt="" />
    <div class="deck-meta">
      <div class="deck-name">${escapeHtml(deck.title)}</div>
      <div class="deck-sub tabular">${escapeHtml(statusText)}</div>
      ${!isSandbox && !deck.pinned ? `<div class="ttl-track"><div class="ttl-fill" style="width:${ratio}%"></div></div>` : ''}
    </div>
    <svg class="chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
  `;
  row.addEventListener('click', () => openReader(deck, isSandbox));
  return row;
}

function renderDecks() {
  // 最近打开
  const recentSection = $('recentDeckSection');
  const recentList = $('recentDeckList');
  recentList.innerHTML = '';
  if (state.decks.length > 0) {
    recentSection.classList.remove('is-hidden');
    recentList.appendChild(renderDeckRow(state.decks[0], false));
  } else {
    recentSection.classList.add('is-hidden');
  }

  // 内置演示
  const sandboxList = $('sandboxDeckList');
  sandboxList.innerHTML = '';
  state.sandboxDecks.forEach((d, idx) => {
    if (idx > 0) sandboxList.appendChild(makeDivider());
    sandboxList.appendChild(renderDeckRow(d, true));
  });

  // 讲义库
  const archiveList = $('archiveDeckList');
  archiveList.innerHTML = '';
  const filtered = state.decks.filter((d) => {
    if (state.deckFilter === 'pinned') return Boolean(d.pinned);
    if (state.deckFilter === 'temp') return !d.pinned;
    return true;
  });
  if (filtered.length === 0) {
    archiveList.innerHTML = '<div class="empty-state">暂无讲义，点击右上角导入 PDF 或图片</div>';
  } else {
    filtered.forEach((d, idx) => {
      if (idx > 0) archiveList.appendChild(makeDivider());
      archiveList.appendChild(renderDeckRow(d, false));
    });
  }
}

function makeDivider() {
  const el = document.createElement('div');
  el.className = 'list-divider';
  return el;
}

async function ensurePdfJsLoaded() {
  if (window.pdfjsLib) return window.pdfjsLib;
  const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174';
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${cdn}/pdf.min.js`;
    script.onload = resolve;
    script.onerror = () => reject(new Error('无法加载 PDF 解析器，请检查网络或改用图片导入'));
    document.head.appendChild(script);
  });
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = `${cdn}/pdf.worker.min.js`;
  return window.pdfjsLib;
}

async function handleImportFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const pdfFile = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  try {
    if (pdfFile) {
      showToast('正在解析 PDF 课件...');
      const pdfjs = await ensurePdfJsLoaded();
      const buffer = await pdfFile.arrayBuffer();
      const doc = await pdfjs.getDocument({ data: buffer }).promise;
      const count = Math.min(doc.numPages, 60);
      const pages = [];

      for (let i = 1; i <= count; i++) {
        const page = await doc.getPage(i);
        const vp0 = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1280 / Math.max(vp0.width, 1));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;

        let textHint = '';
        try {
          const textContent = await page.getTextContent();
          textHint = textContent.items.map((item) => item.str).join(' ').trim();
        } catch {
          textHint = '';
        }

        pages.push({
          id: `p_${i}`,
          imageUrl: canvas.toDataURL('image/jpeg', 0.84),
          textHint
        });
      }

      const deck = {
        id: `deck_${Date.now()}`,
        title: pdfFile.name.replace(/\.pdf$/i, ''),
        savedAt: Date.now(),
        pinned: true,
        pages
      };
      await idbPut(STORE_DECKS, deck);
      await loadDecks();
      showToast(`已导入 ${pages.length} 页`);
      openReader(deck, false);
    } else {
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        showToast('请选择 PDF 或图片文件');
        return;
      }
      showToast('正在生成讲义...');
      const pages = await Promise.all(
        imageFiles.map((file, idx) => readFileAsDataUrl(file).then((url) => ({
          id: `img_${idx + 1}`,
          imageUrl: url,
          textHint: ''
        })))
      );
      const baseName = imageFiles[0].name.replace(/\.[^.]+$/, '') || '图片讲义';
      const deck = {
        id: `deck_${Date.now()}`,
        title: imageFiles.length > 1 ? `${baseName} 等 ${imageFiles.length} 页` : baseName,
        savedAt: Date.now(),
        pinned: true,
        pages
      };
      await idbPut(STORE_DECKS, deck);
      await loadDecks();
      showToast(`已导入 ${pages.length} 页`);
      openReader(deck, false);
    }
  } catch (err) {
    showToast(err.message || '导入失败', 3200);
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// -------------------- 笔记社区 --------------------

async function loadNotes() {
  let list = await idbGetAll(STORE_NOTES);
  if (list.length === 0) {
    const seed = {
      id: 'seed_note_1',
      title: '欢迎使用 Unseen 2 网页版',
      content: '这里是本地学习笔记区，支持分类标签、写作模板、私密标记、点赞与追评。\n数据仅保存在当前设备浏览器中，断网也能正常读写。',
      tag: '心得分享',
      visibility: 'public',
      likes: 2,
      likedByMe: false,
      views: 8,
      createdAt: Date.now(),
      replies: [
        { id: 'r_seed', content: 'Safari 添加到主屏幕后即可全屏使用，永久不用 7 天续期。', createdAt: Date.now() }
      ]
    };
    await idbPut(STORE_NOTES, seed);
    list = [seed];
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  state.notes = list;
  renderNotes();
}

function renderNotes() {
  const feed = $('noteFeed');
  feed.innerHTML = '';
  const items = state.tagFilter === '全部'
    ? state.notes
    : state.notes.filter((n) => n.tag === state.tagFilter);

  if (items.length === 0) {
    feed.innerHTML = '<div class="empty-state">该分类下暂无笔记</div>';
    return;
  }

  items.forEach((note) => {
    const card = document.createElement('article');
    card.className = 'note-card';
    card.innerHTML = `
      <div class="note-card-head">
        <div class="note-title">${escapeHtml(note.title)}</div>
        <span class="tag-outline" data-tag="${escapeHtml(note.tag)}">${escapeHtml(note.tag)}</span>
        ${note.visibility === 'private' ? '<span class="tag-outline" data-tag="私密">私密</span>' : ''}
      </div>
      <p class="note-excerpt">${escapeHtml(note.content)}</p>
      <div class="note-foot tabular">
        <span>${formatTime(note.createdAt)}</span>
        <span>浏览 ${note.views || 1}</span>
        <span>回复 ${(note.replies || []).length}</span>
        <span class="note-foot-spacer"></span>
        <button type="button" class="note-like-btn ${note.likedByMe ? 'is-liked' : ''}">${note.likedByMe ? '已赞' : '赞'} ${note.likes || 0}</button>
      </div>
    `;
    card.querySelector('.note-like-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      note.likedByMe = !note.likedByMe;
      note.likes = Math.max(0, (note.likes || 0) + (note.likedByMe ? 1 : -1));
      await idbPut(STORE_NOTES, note);
      renderNotes();
    });
    card.addEventListener('click', () => openNoteDetail(note));
    feed.appendChild(card);
  });
}

// -------------------- 抽屉系统 --------------------

function openSheet(title, buildFn) {
  $('sheetTitle').textContent = title;
  const body = $('sheetBody');
  body.innerHTML = '';
  buildFn(body);
  $('sheetBackdrop').classList.remove('is-hidden');
}

function closeSheet() {
  $('sheetBackdrop').classList.add('is-hidden');
}

function openNewNoteSheet() {
  openSheet('新建笔记', (body) => {
    let selectedTag = '求助';
    let visibility = 'public';

    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '12px';
    wrap.innerHTML = `
      <div>
        <label class="field-label" for="noteTitleInput">标题</label>
        <input class="field-input" id="noteTitleInput" placeholder="简明概括这条笔记" />
      </div>
      <div>
        <div class="field-label">分类标签</div>
        <div class="filter-strip" style="padding-bottom:0" id="sheetTagRow">
          <button type="button" class="filter-chip is-selected" data-t="求助">求助</button>
          <button type="button" class="filter-chip" data-t="心得分享">心得分享</button>
          <button type="button" class="filter-chip" data-t="有趣轶事">有趣轶事</button>
        </div>
      </div>
      <div>
        <div class="field-label">可见性标记</div>
        <div class="filter-strip" style="padding-bottom:0" id="sheetVisRow">
          <button type="button" class="filter-chip is-selected" data-v="public">公开</button>
          <button type="button" class="filter-chip" data-v="private">私密</button>
        </div>
      </div>
      <div>
        <label class="field-label" for="noteBodyInput">正文</label>
        <textarea class="field-textarea" id="noteBodyInput" rows="6">${escapeHtml(TAG_TEMPLATES[selectedTag])}</textarea>
      </div>
      <button type="button" class="btn-primary" id="saveNoteBtn">保存笔记</button>
    `;
    body.appendChild(wrap);

    const textarea = wrap.querySelector('#noteBodyInput');
    wrap.querySelectorAll('#sheetTagRow .filter-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('#sheetTagRow .filter-chip').forEach((b) => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        selectedTag = btn.dataset.t;
        textarea.value = TAG_TEMPLATES[selectedTag] || '';
      });
    });

    wrap.querySelectorAll('#sheetVisRow .filter-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('#sheetVisRow .filter-chip').forEach((b) => b.classList.remove('is-selected'));
        btn.classList.add('is-selected');
        visibility = btn.dataset.v;
      });
    });

    wrap.querySelector('#saveNoteBtn').addEventListener('click', async () => {
      const title = wrap.querySelector('#noteTitleInput').value.trim();
      const content = textarea.value.trim();
      if (!title || !content) {
        showToast('请填写标题和正文');
        return;
      }
      const note = {
        id: `note_${Date.now()}`,
        title,
        content,
        tag: selectedTag,
        visibility,
        likes: 0,
        likedByMe: false,
        views: 1,
        createdAt: Date.now(),
        replies: []
      };
      await idbPut(STORE_NOTES, note);
      await loadNotes();
      closeSheet();
      showToast('已保存');
    });
  });
}

async function openNoteDetail(note) {
  note.views = (note.views || 0) + 1;
  await idbPut(STORE_NOTES, note);
  renderNotes();

  openSheet('笔记详情', (body) => {
    const head = document.createElement('div');
    head.className = 'note-card-head';
    head.innerHTML = `
      <div class="note-title" style="white-space:normal;font-size:17px">${escapeHtml(note.title)}</div>
      <span class="tag-outline" data-tag="${escapeHtml(note.tag)}">${escapeHtml(note.tag)}</span>
    `;
    const content = document.createElement('div');
    content.className = 'ai-result-box';
    content.textContent = note.content;

    const replyTitle = document.createElement('div');
    replyTitle.className = 'group-label';
    replyTitle.style.paddingLeft = '2px';
    replyTitle.textContent = `追评 (${(note.replies || []).length})`;

    const replyList = document.createElement('div');
    replyList.style.display = 'flex';
    replyList.style.flexDirection = 'column';
    replyList.style.gap = '8px';
    (note.replies || []).forEach((r) => {
      const item = document.createElement('div');
      item.className = 'reply-item';
      item.innerHTML = `<div class="reply-meta tabular">${formatTime(r.createdAt)}</div><div>${escapeHtml(r.content)}</div>`;
      replyList.appendChild(item);
    });

    const replyInput = document.createElement('textarea');
    replyInput.className = 'field-textarea';
    replyInput.rows = 3;
    replyInput.placeholder = '追加一条想法或解答...';

    const btnRow = document.createElement('div');
    btnRow.className = 'btn-row';
    const addBtn = document.createElement('button');
    addBtn.className = 'btn-primary';
    addBtn.textContent = '追加回复';
    addBtn.addEventListener('click', async () => {
      const text = replyInput.value.trim();
      if (!text) return;
      note.replies = [...(note.replies || []), { id: `r_${Date.now()}`, content: text, createdAt: Date.now() }];
      await idbPut(STORE_NOTES, note);
      renderNotes();
      openNoteDetail(note);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger';
    delBtn.style.flex = '0 0 auto';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', async () => {
      await idbDelete(STORE_NOTES, note.id);
      await loadNotes();
      closeSheet();
      showToast('已删除');
    });

    btnRow.appendChild(addBtn);
    btnRow.appendChild(delBtn);

    body.append(head, content, replyTitle, replyList, replyInput, btnRow);
  });
}

function openByokSheet() {
  openSheet('BYOK 密钥配置', (body) => {
    body.innerHTML = `
      <div>
        <label class="field-label" for="byokBaseInput">API Base URL</label>
        <input class="field-input" id="byokBaseInput" value="${escapeHtml(state.byok.baseUrl)}" placeholder="https://api.deepseek.com" />
      </div>
      <div>
        <label class="field-label" for="byokModelInput">模型名称</label>
        <input class="field-input" id="byokModelInput" value="${escapeHtml(state.byok.model)}" placeholder="deepseek-chat" />
      </div>
      <div>
        <label class="field-label" for="byokKeyInput">API Key（仅存本机）</label>
        <input class="field-input" id="byokKeyInput" type="password" value="${escapeHtml(state.byok.apiKey)}" placeholder="填入自己的密钥" />
      </div>
      <div class="btn-row">
        <button type="button" class="btn-secondary" id="testByokBtn">测试连接</button>
        <button type="button" class="btn-primary" id="saveByokBtn">保存</button>
      </div>
      <div id="byokTestResult" class="ai-result-box is-hidden"></div>
    `;

    const getDraft = () => ({
      baseUrl: body.querySelector('#byokBaseInput').value,
      model: body.querySelector('#byokModelInput').value,
      apiKey: body.querySelector('#byokKeyInput').value
    });

    body.querySelector('#saveByokBtn').addEventListener('click', () => {
      saveByok(getDraft());
      closeSheet();
      showToast('已保存');
    });

    body.querySelector('#testByokBtn').addEventListener('click', async () => {
      saveByok(getDraft());
      const box = body.querySelector('#byokTestResult');
      box.classList.remove('is-hidden');
      box.textContent = '正在测试直连...';
      try {
        const res = await callByokAi('请仅回复“连接正常”四个字。', 'answer', '');
        box.textContent = `连接成功：${res}`;
      } catch (err) {
        box.textContent = `连接失败：${err.message}`;
      }
    });
  });
}

function openThemeSheet() {
  openSheet('主题模式', (body) => {
    const options = [
      { id: 'system', label: '跟随系统' },
      { id: 'light', label: '白天模式' },
      { id: 'dark', label: '黑夜模式' }
    ];
    const list = document.createElement('div');
    list.className = 'surface-list';
    options.forEach((opt, i) => {
      if (i > 0) list.appendChild(makeDivider());
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'list-row';
      row.innerHTML = `<span class="row-title">${opt.label}</span><span class="row-value">${state.theme === opt.id ? '当前' : ''}</span>`;
      row.addEventListener('click', () => {
        state.theme = opt.id;
        localStorage.setItem(PREF_KEY_THEME, opt.id);
        applyTheme();
        closeSheet();
      });
      list.appendChild(row);
    });
    body.appendChild(list);

    if (state.hasCustomBg) {
      const clearBg = document.createElement('button');
      clearBg.type = 'button';
      clearBg.className = 'btn-danger';
      clearBg.textContent = '清除自定义背景图';
      clearBg.addEventListener('click', async () => {
        await idbDelete(STORE_KV, 'custom_bg');
        await restoreCustomBackground();
        closeSheet();
        showToast('已恢复默认背景');
      });
      body.appendChild(clearBg);
    }
  });
}

function openInstallGuideSheet() {
  openSheet('添加到主屏幕', (body) => {
    body.innerHTML = `
      <ol class="guide-steps">
        <li>使用 iPhone 自带的 <strong>Safari</strong> 打开部署后的 HTTPS 地址。</li>
        <li>点击底部工具栏的<strong>「分享」</strong>图标。</li>
        <li>向下滑动并选择<strong>「添加到主屏幕」</strong>，点击右上角「添加」。</li>
        <li>以后直接从桌面图标启动，即享全屏独立窗口与离线缓存，<strong>无需每 7 天续期</strong>。</li>
      </ol>
      <p class="group-footnote" style="margin:0">提示：将本文件夹部署到 GitHub Pages、Cloudflare Pages 或你现有腾讯云服务器的 HTTPS 站点即可获得永久访问链接。</p>
    `;
  });
}

// -------------------- BYOK AI 请求 --------------------

async function callByokAi(pageText, mode, userPrompt) {
  if (!state.byok.apiKey) {
    throw new Error('请先在「设置 -> BYOK 密钥配置」填入 API Key');
  }
  if (!state.byok.baseUrl.startsWith('https://')) {
    throw new Error('API Base URL 必须以 https:// 开头');
  }
  const endpoint = state.byok.baseUrl.endsWith('/chat/completions')
    ? state.byok.baseUrl
    : `${state.byok.baseUrl}/v1/chat/completions`;

  const systemPrompt = mode === 'quiz_only'
    ? '你是高校课堂解题助手。请识别文本中的全部选择题，逐题直接给出题号、正确选项与简短依据。'
    : '你是高校课堂学习助手。若内容是题目，请给出答案与推导；若是概念或讲义，请精炼总结重点。';

  const parts = [];
  if (pageText) parts.push(`【本页课件内容】\n${pageText}`);
  if (userPrompt) parts.push(`【我的问题】\n${userPrompt}`);
  if (parts.length === 0) throw new Error('本页暂无可提取文字，请输入你的问题后点击确定');

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.byok.apiKey}`
    },
    body: JSON.stringify({
      model: state.byok.model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: parts.join('\n\n') }
      ]
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `HTTP ${resp.status}`);
  }
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('模型返回为空');
  return content;
}

function openAiSheet() {
  const { deck, pageIndex } = state.reader;
  if (!deck) return;
  const page = deck.pages[pageIndex];

  openSheet(`第 ${pageIndex + 1} 页 AI 助手`, (body) => {
    body.innerHTML = `
      <img class="ai-preview" src="${page.imageUrl}" alt="本页预览" />
      <div>
        <label class="field-label" for="aiQuestionInput">针对本页课件提问</label>
        <textarea class="field-textarea" id="aiQuestionInput" rows="3" placeholder="输入你想问的问题或要求..."></textarea>
      </div>
      <div class="btn-row">
        <button type="button" class="btn-primary" id="aiConfirmBtn">确定</button>
        <button type="button" class="btn-secondary" id="aiQuizOnlyBtn">仅搜索选择题</button>
      </div>
      <div id="aiResultArea" class="ai-result-box is-hidden"></div>
      <button type="button" class="btn-secondary is-hidden" id="aiCopyBtn">复制回答</button>
    `;

    const resultArea = body.querySelector('#aiResultArea');
    const copyBtn = body.querySelector('#aiCopyBtn');
    const run = async (mode, customPrompt) => {
      resultArea.classList.remove('is-hidden');
      copyBtn.classList.add('is-hidden');
      resultArea.textContent = mode === 'quiz_only' ? '正在检索本页选择题答案...' : '正在请求模型...';
      try {
        const answer = await callByokAi(page.textHint || '', mode, customPrompt);
        resultArea.textContent = answer;
        copyBtn.classList.remove('is-hidden');
      } catch (err) {
        resultArea.textContent = err.message;
      }
    };

    body.querySelector('#aiConfirmBtn').addEventListener('click', () => {
      run('answer', body.querySelector('#aiQuestionInput').value.trim());
    });
    body.querySelector('#aiQuizOnlyBtn').addEventListener('click', () => {
      run('quiz_only', '');
    });
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(resultArea.textContent || '');
      showToast('已复制');
    });
  });
}

function openGridSheet() {
  const { deck, pageIndex } = state.reader;
  if (!deck) return;
  openSheet(`讲义目录 (${deck.pages.length})`, (body) => {
    const grid = document.createElement('div');
    grid.className = 'grid-pages';
    deck.pages.forEach((p, idx) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `grid-cell ${idx === pageIndex ? 'is-current' : ''}`;
      cell.innerHTML = `<img src="${p.imageUrl}" alt="第 ${idx + 1} 页" /><span class="tabular">${idx + 1}</span>`;
      cell.addEventListener('click', () => {
        setReaderPage(idx);
        closeSheet();
      });
      grid.appendChild(cell);
    });
    body.appendChild(grid);
  });
}

// -------------------- 阅读器与手势缩放 --------------------

function openReader(deck, isSandbox = false) {
  state.reader.deck = deck;
  state.reader.isSandbox = isSandbox;
  state.reader.pageIndex = 0;
  state.reader.chromeVisible = true;
  resetReaderTransform();
  $('readerOverlay').classList.remove('is-hidden');
  updateReaderChrome();
  setReaderPage(0);
}

function closeReader() {
  $('readerOverlay').classList.add('is-hidden');
  state.reader.deck = null;
}

function setReaderPage(index) {
  const deck = state.reader.deck;
  if (!deck || deck.pages.length === 0) return;
  const clamped = Math.max(0, Math.min(deck.pages.length - 1, index));
  state.reader.pageIndex = clamped;
  resetReaderTransform();
  $('readerTitle').textContent = deck.title;
  $('readerCounter').textContent = `${clamped + 1} / ${deck.pages.length}`;
  $('readerImage').src = deck.pages[clamped].imageUrl;
  const slider = $('readerSlider');
  slider.max = String(deck.pages.length - 1);
  slider.value = String(clamped);
  const pinBtn = $('pinToggleBtn');
  if (state.reader.isSandbox) {
    pinBtn.style.visibility = 'hidden';
  } else {
    pinBtn.style.visibility = 'visible';
    pinBtn.textContent = deck.pinned ? '已常驻' : '设为常驻';
  }
}

function updateReaderChrome() {
  const hidden = !state.reader.chromeVisible;
  $('readerTopBar').classList.toggle('is-dimmed', hidden);
  $('readerBottomBar').classList.toggle('is-dimmed', hidden);
}

function resetReaderTransform() {
  state.reader.scale = 1;
  state.reader.offsetX = 0;
  state.reader.offsetY = 0;
  applyReaderTransform();
}

function applyReaderTransform() {
  const { scale, offsetX, offsetY } = state.reader;
  $('readerImage').style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
}

function bindReaderGestures() {
  const stage = $('readerStage');
  let startX = 0;
  let startY = 0;
  let startDist = 0;
  let startScale = 1;
  let lastTapTime = 0;
  let moved = false;

  const touchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  stage.addEventListener('touchstart', (e) => {
    moved = false;
    if (e.touches.length === 2) {
      startDist = touchDist(e.touches[0], e.touches[1]);
      startScale = state.reader.scale;
    } else if (e.touches.length === 1) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    moved = true;
    if (e.touches.length === 2 && startDist > 0) {
      const next = Math.max(1, Math.min(4, startScale * (touchDist(e.touches[0], e.touches[1]) / startDist)));
      state.reader.scale = next;
      if (next === 1) {
        state.reader.offsetX = 0;
        state.reader.offsetY = 0;
      }
      applyReaderTransform();
    } else if (e.touches.length === 1 && state.reader.scale > 1.05) {
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      state.reader.offsetX += dx;
      state.reader.offsetY += dy;
      applyReaderTransform();
    }
  }, { passive: true });

  stage.addEventListener('touchend', (e) => {
    if (e.touches.length === 0 && e.changedTouches.length === 1) {
      const dx = e.changedTouches[0].clientX - startX;
      if (state.reader.scale <= 1.05 && Math.abs(dx) > 56 && moved) {
        setReaderPage(state.reader.pageIndex + (dx < 0 ? 1 : -1));
        return;
      }
      if (!moved) {
        const now = Date.now();
        if (now - lastTapTime < 260) {
          state.reader.scale = state.reader.scale > 1.1 ? 1 : 2.2;
          state.reader.offsetX = 0;
          state.reader.offsetY = 0;
          applyReaderTransform();
        } else {
          state.reader.chromeVisible = !state.reader.chromeVisible;
          updateReaderChrome();
        }
        lastTapTime = now;
      }
    }
  });

  // 桌面端点击显隐
  stage.addEventListener('click', (e) => {
    if (e.detail === 1 && !('ontouchstart' in window)) {
      state.reader.chromeVisible = !state.reader.chromeVisible;
      updateReaderChrome();
    }
  });
}

// -------------------- 导航与初始化 --------------------

function switchTab(index) {
  state.activeTab = index;
  document.querySelectorAll('.tab-page').forEach((el) => {
    el.classList.toggle('is-active', Number(el.dataset.tab) === index);
  });
  document.querySelectorAll('.tab-item').forEach((el) => {
    el.classList.toggle('is-active', Number(el.dataset.nav) === index);
  });
  $('mainScroll').scrollTop = 0;
}

function bindEvents() {
  document.querySelectorAll('.tab-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(Number(btn.dataset.nav)));
  });

  const triggerImport = () => $('deckFileInput').click();
  $('deskImportBtn').addEventListener('click', triggerImport);
  $('primaryImportPdfBtn').addEventListener('click', triggerImport);
  $('archiveImportBtn').addEventListener('click', triggerImport);
  $('deckFileInput').addEventListener('change', (e) => {
    handleImportFiles(e.target.files);
    e.target.value = '';
  });

  document.querySelectorAll('[data-deck-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-deck-filter]').forEach((c) => c.classList.remove('is-selected'));
      chip.classList.add('is-selected');
      state.deckFilter = chip.dataset.deckFilter;
      renderDecks();
    });
  });

  document.querySelectorAll('[data-tag-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-tag-filter]').forEach((c) => c.classList.remove('is-selected'));
      chip.classList.add('is-selected');
      state.tagFilter = chip.dataset.tagFilter;
      renderNotes();
    });
  });

  $('newPostBtn').addEventListener('click', openNewNoteSheet);
  $('openByokRow').addEventListener('click', openByokSheet);
  $('openThemeRow').addEventListener('click', openThemeSheet);
  $('openInstallGuideRow').addEventListener('click', openInstallGuideSheet);

  $('pickBgRow').addEventListener('click', () => $('bgFileInput').click());
  $('bgFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    await idbPut(STORE_KV, dataUrl, 'custom_bg');
    await restoreCustomBackground();
    showToast('背景已更新');
    e.target.value = '';
  });

  $('clearTempCacheRow').addEventListener('click', async () => {
    const tempDecks = state.decks.filter((d) => !d.pinned);
    for (const d of tempDecks) await idbDelete(STORE_DECKS, d.id);
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== 'unseen2-pwa-v1').map((k) => caches.delete(k)));
    }
    await loadDecks();
    showToast(tempDecks.length ? `已清理 ${tempDecks.length} 套临时讲义` : '当前无临时缓存');
  });

  // 阅读器按钮
  $('readerCloseBtn').addEventListener('click', closeReader);
  $('prevPageBtn').addEventListener('click', () => setReaderPage(state.reader.pageIndex - 1));
  $('nextPageBtn').addEventListener('click', () => setReaderPage(state.reader.pageIndex + 1));
  $('readerSlider').addEventListener('input', (e) => setReaderPage(Number(e.target.value)));
  $('openGridBtn').addEventListener('click', openGridSheet);
  $('openAiBtn').addEventListener('click', openAiSheet);
  $('pinToggleBtn').addEventListener('click', async () => {
    const deck = state.reader.deck;
    if (!deck || state.reader.isSandbox) return;
    deck.pinned = !deck.pinned;
    deck.savedAt = Date.now();
    await idbPut(STORE_DECKS, deck);
    await loadDecks();
    setReaderPage(state.reader.pageIndex);
    showToast(deck.pinned ? '已设为常驻保存' : '已改为 12 小时临时缓存');
  });

  $('sheetCancelBtn').addEventListener('click', closeSheet);
  $('sheetBackdrop').addEventListener('click', (e) => {
    if (e.target === $('sheetBackdrop')) closeSheet();
  });

  window.addEventListener('keydown', (e) => {
    if (!state.reader.deck) return;
    if (e.key === 'ArrowLeft') setReaderPage(state.reader.pageIndex - 1);
    if (e.key === 'ArrowRight') setReaderPage(state.reader.pageIndex + 1);
    if (e.key === 'Escape') closeReader();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.theme === 'system') applyTheme();
  });

  bindReaderGestures();
}

async function init() {
  applyTheme();
  await restoreCustomBackground();
  state.sandboxDecks = buildSandboxDecks();
  bindEvents();
  await loadDecks();
  await loadNotes();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();

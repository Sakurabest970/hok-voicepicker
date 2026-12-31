// ==UserScript==
// @name         王者荣耀语音下载脚本
// @namespace    https://pvp.qq.com/ip/voice.html
// @version      1.3.1
// @updateURL    https://cdn.jsdelivr.net/gh/Sakurabest970/hok-voicepicker@main/HoK-voicepicker.js
// @downloadURL  https://cdn.jsdelivr.net/gh/Sakurabest970/hok-voicepicker@main/HoK-voicepicker.js
// @description  官方语音站下载
// @match        https://pvp.qq.com/ip/voice.html*
// @match        https://pvp.qq.com/ip/m/voice.html*
// @match        https://pvp.qq.com/ip/ingame/voice.html*
// @match        https://pvp.qq.com/web201605/voice.html*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @connect      game.gtimg.cn
// @connect      pvp.qq.com
// ==/UserScript==

(function () {
  'use strict';

  const CONCURRENCY = 4;

  /* ============ 0. 桌面版页面在手机 UA 下伪装，避免被跳转 ============ */
  (function forceDesktop() {
    const isMobilePage = /\/ip\/(m|ingame)\//.test(location.pathname);
    const isTouch = /Android|webOS|iPhone|iPad|iPod|BlackBerry|OpenHarmony/i.test(navigator.userAgent || '');
    if (isMobilePage || !isTouch) return;
    try {
      const fakeUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
      Object.defineProperty(navigator, 'userAgent', { get: () => fakeUA, configurable: true });
      Object.defineProperty(navigator, 'platform', { get: () => 'Win32', configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0, configurable: true });
    } catch (e) {}
  })();

  /* ============ 1. 状态 ============ */
  const picked = new Map();   // url -> meta
  let heroMap = null;         // id -> 英雄名
  let picking = false;        // 选择模式
  let fmtFilter = 'all';      // all | wav | mp3

  /* ============ 2. 样式 ============ */
  const CSS = `
    a.dinfo-voice-item{position:relative}
    body.wz-picking a.dinfo-voice-item{cursor:pointer}
    body.wz-picking a.dinfo-voice-item[data-wz-picked]{
      outline:2px solid #f5d98b;outline-offset:-2px;
      background:rgba(245,217,139,.14)!important;
    }
    body.wz-picking a.dinfo-voice-item[data-wz-picked]::after{
      content:'✓';position:absolute;right:4px;top:50%;transform:translateY(-50%);
      width:18px;height:18px;line-height:18px;text-align:center;border-radius:50%;
      background:#f5d98b;color:#1a1206;font-size:12px;font-weight:700;z-index:2;
    }

    #wz-fab{
      position:fixed;z-index:2147483000;width:48px;height:48px;border-radius:50%;
      background:rgba(20,16,10,.92);border:1px solid #c9a86a;color:#f5d98b;
      display:flex;align-items:center;justify-content:center;flex-direction:column;
      font:12px/1 system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5);
      backdrop-filter:blur(6px);user-select:none;touch-action:none;cursor:grab;
      transition:opacity .2s;
    }
    #wz-fab.idle{opacity:.55}
    #wz-fab .n{font-size:15px;font-weight:700}
    #wz-fab .t{font-size:9px;opacity:.8;margin-top:2px}

    #wz-panel{
      position:fixed;z-index:2147483000;right:10px;bottom:70px;width:min(300px,94vw);
      max-height:72vh;overflow:hidden;
      background:rgba(20,16,10,.95);border:1px solid #c9a86a;border-radius:12px;
      padding:10px;color:#f0e6d2;font:13px/1.5 system-ui,-apple-system,sans-serif;
      box-shadow:0 8px 28px rgba(0,0,0,.55);backdrop-filter:blur(8px);
      display:none;flex-direction:column;gap:7px;
    }
    #wz-panel.show{display:flex}
    #wz-panel .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    #wz-panel b{color:#f5d98b}
    #wz-panel button,#wz-panel select{
      background:#2a2114;color:#f0e6d2;border:1px solid #6b5630;border-radius:6px;
      padding:6px 9px;font-size:12px;cursor:pointer;flex:1 1 auto;
    }
    #wz-panel button:hover{background:#3a2e1b}
    #wz-panel button:disabled{opacity:.4;cursor:not-allowed}
    #wz-panel select{flex:0 0 auto}
    #wz-panel .prog{color:#c9a86a;font-size:12px}
    #wz-panel .hint{color:#9c8f78;font-size:11px}

    /* 已选清单 */
    #wz-list-wrap{
      overflow-y:auto;max-height:38vh;border-top:1px solid #4a3c22;
      border-bottom:1px solid #4a3c22;padding:4px 0;margin-top:2px;
    }
    #wz-list-wrap::-webkit-scrollbar{width:6px}
    #wz-list-wrap::-webkit-scrollbar-thumb{background:#6b5630;border-radius:3px}
    .wz-item{display:flex;gap:6px;align-items:flex-start;padding:5px 4px;border-radius:5px}
    .wz-item:hover{background:rgba(201,168,106,.12)}
    .wz-item .idx{flex:0 0 auto;min-width:18px;text-align:center;color:#c9a86a;font-size:11px;padding-top:1px}
    .wz-item .txt{flex:1 1 auto;min-width:0}
    .wz-item .line{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f0e6d2}
    .wz-item .meta{font-size:10px;color:#9c8f78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .wz-item .fmt{font-size:10px;padding:0 3px;border:1px solid currentColor;border-radius:3px;margin-left:4px}
    .wz-item .fmt.wav{color:#7fd67f}
    .wz-item .fmt.mp3{color:#e0b464}
    .wz-item .del{
      flex:0 0 auto;width:20px;height:20px;line-height:16px;text-align:center;padding:0;
      background:transparent;border:1px solid #6b5630;border-radius:50%;color:#c9a86a;
      font-size:13px;cursor:pointer;flex:0 0 20px;
    }
    .wz-item .del:hover{background:#6b3a2a;color:#fff}
    #wz-empty{color:#9c8f78;font-size:11px;text-align:center;padding:10px 0}

    /* 开关 */
    .wz-sw{display:inline-flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
    .wz-sw input{display:none}
    .wz-sw .track{width:38px;height:20px;border-radius:10px;background:#3a2e1b;
      border:1px solid #6b5630;position:relative;transition:background .2s}
    .wz-sw .track::after{content:'';position:absolute;left:2px;top:2px;width:14px;height:14px;
      border-radius:50%;background:#c9a86a;transition:transform .2s}
    .wz-sw input:checked + .track{background:#6b5630}
    .wz-sw input:checked + .track::after{transform:translateX(18px);background:#f5d98b}
  `;

  /* ============ 3. 工具 ============ */
  function absUrl(u) {
    if (!u) return '';
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('/')) return 'https://game.gtimg.cn' + u;
    return u;
  }
  function sanitize(s, limit = 60) {
    return (s || '').replace(/[\\/:*?"<>|\r\n\t]/g, '_').trim().slice(0, limit) || '未命名';
  }
  function extOf(url) {
    const m = url.split('?')[0].match(/\.[a-z0-9]+$/i);
    return m ? m[0].toLowerCase() : '.mp3';
  }

  /* ============ 4. 元数据 ============ */
  function fetchJson(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 20000,
        onload: (r) => {
          if (r.status >= 200 && r.status < 300) {
            try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(e); }
          } else reject(new Error('HTTP ' + r.status));
        },
        onerror: () => reject(new Error('net')),
        ontimeout: () => reject(new Error('timeout')),
      });
    });
  }

  async function loadHeroMap() {
    if (heroMap) return heroMap;
    try {
      const data = await fetchJson('https://pvp.qq.com/zlkdatasys/yuzhouzhan/list/heroList.json');
      const rows = data.yzzyxs_4880 || [];
      const m = {};
      rows.forEach((h) => {
        const id = String(h.yzzyxi_2602 || '').trim();
        if (id) m[id] = (h.yzzyxm_4588 || '').trim();
      });
      heroMap = m;
    } catch (e) {
      heroMap = {};
    }
    return heroMap;
  }

  function heroIdOf(a) {
    const block = a.closest('.block-voice-list');
    if (block && block.dataset.id) return block.dataset.id;
    const s1 = document.querySelector('.brl-item--selected[data-id]');
    if (s1) return s1.dataset.id;
    const s2 = document.querySelector('.swiper-slide-active[data-id]');
    if (s2) return s2.dataset.id;
    return '';
  }

  function metaFromDom(a) {
    const hid = heroIdOf(a);
    const block = a.closest('.block-voice-list') || document;

    let hero = '';
    if (heroMap && hid && heroMap[hid]) hero = heroMap[hid];
    if (!hero) {
      const sel = document.querySelector(`.btn-select-hero[data-id="${hid}"]`);
      if (sel) hero = (sel.dataset.hname || sel.textContent || '').trim();
    }
    if (!hero) {
      const t = (block.querySelector('.bvl-left .font-title-cn') || {}).textContent || '';
      const parts = t.trim().split('-');
      if (parts.length >= 2) hero = parts[parts.length - 1].trim();
    }
    if (!hero) hero = hid ? ('英雄' + hid) : '未知英雄';

    let skin = '';
    const skinSel = block.querySelector('.role-skin-item--selected span');
    if (skinSel) skin = skinSel.textContent.trim();
    if (!skin) {
      const t = (block.querySelector('.bvl-left .font-title-cn') || {}).textContent || '';
      const parts = t.trim().split('-');
      if (parts.length >= 2) skin = parts[0].trim();
    }
    if (!skin) skin = '默认';

    return { hero, skin, heroId: hid };
  }

  /* ============ 5. 扫描 ============ */
  function scan() {
    const list = document.querySelectorAll('a.dinfo-voice-item');
    if (!list.length) return;

    const base = metaFromDom(list[0]);
    let tag = '';
    let idx = 0;

    list.forEach((a) => {
      const prev = a.previousElementSibling;
      if (prev && prev.classList.contains('voice-tag')) {
        const sp = prev.querySelector('span');
        if (sp) tag = sp.textContent.trim();
        idx = 0;
      }
      idx++;

      const url = absUrl(a.getAttribute('data-mp3'));
      if (!url) return;
      const line = ((a.querySelector('span') || {}).textContent || '').trim();
      const fmt = extOf(url) === '.wav' ? 'wav' : 'mp3';

      a.__wzMeta = { url, hero: base.hero, skin: base.skin, heroId: base.heroId, tag, line, idx, fmt };

      if (picking && picked.has(url)) {
        a.setAttribute('data-wz-picked', '1');
      } else {
        a.removeAttribute('data-wz-picked');
      }
    });
  }

  /* ============ 6. 选择模式点击拦截 ============ */
  document.addEventListener('click', (ev) => {
    if (!picking) return;
    const a = ev.target && ev.target.closest ? ev.target.closest('a.dinfo-voice-item') : null;
    if (!a) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    toggleItem(a);
  }, true);

  function toggleItem(a) {
    const m = a.__wzMeta;
    if (!m) return;
    if (picked.has(m.url)) {
      picked.delete(m.url);
      a.removeAttribute('data-wz-picked');
    } else {
      picked.set(m.url, m);
      a.setAttribute('data-wz-picked', '1');
    }
    refreshUI();
  }

  /* ============ 7. 悬浮球 + 面板 ============ */
  let fab, panel, cntEl, progEl, btnZip, btnClear, btnAll, btnList, btnInvert, modeSw, selFmt, listWrap;

  function buildUI() {
    fab = document.createElement('div');
    fab.id = 'wz-fab';
    fab.innerHTML = `<span class="n">0</span><span class="t">已选</span>`;
    document.body.appendChild(fab);

    panel = document.createElement('div');
    panel.id = 'wz-panel';
    panel.innerHTML = `
      <div class="row">
        <label class="wz-sw">
          <input type="checkbox" id="wz-mode">
          <span class="track"></span>
          <span>选择模式</span>
        </label>
        <span class="hint" id="wz-hint">关闭时页面保持原样</span>
      </div>
      <div class="row">
        <select id="wz-fmt" title="格式筛选">
          <option value="all">全部格式</option>
          <option value="wav">仅 WAV（无损）</option>
          <option value="mp3">仅 MP3</option>
        </select>
        <span>已选 <b id="wz-cnt">0</b> 条</span>
      </div>
      <div class="row">
        <button id="wz-all">全选当前英雄</button>
        <button id="wz-invert">反选</button>
      </div>
      <div class="row">
        <button id="wz-zip">下载 ZIP</button>
        <button id="wz-list">导出清单</button>
      </div>
      <div id="wz-list-wrap"></div>
      <div class="row">
        <button id="wz-clear">一键清空</button>
      </div>
      <div class="prog" id="wz-prog"></div>
    `;
    document.body.appendChild(panel);

    cntEl = panel.querySelector('#wz-cnt');
    progEl = panel.querySelector('#wz-prog');
    btnZip = panel.querySelector('#wz-zip');
    btnClear = panel.querySelector('#wz-clear');
    btnAll = panel.querySelector('#wz-all');
    btnList = panel.querySelector('#wz-list');
    btnInvert = panel.querySelector('#wz-invert');
    modeSw = panel.querySelector('#wz-mode');
    selFmt = panel.querySelector('#wz-fmt');
    listWrap = panel.querySelector('#wz-list-wrap');

    modeSw.addEventListener('change', () => setPicking(modeSw.checked));
    selFmt.addEventListener('change', () => { fmtFilter = selFmt.value; });
    btnAll.addEventListener('click', selectAllInView);
    btnInvert.addEventListener('click', invertInView);
    btnClear.addEventListener('click', clearAll);
    btnZip.addEventListener('click', downloadZip);
    btnList.addEventListener('click', exportList);

    placeFab(window.innerWidth - 58, window.innerHeight - 120);
    makeDraggable();
    refreshUI();
  }

  function placeFab(x, y) {
    const w = 48;
    x = Math.max(4, Math.min(window.innerWidth - w - 4, x));
    y = Math.max(4, Math.min(window.innerHeight - w - 4, y));
    fab.style.left = x + 'px';
    fab.style.top = y + 'px';
    fab.style.right = 'auto';
    fab.style.bottom = 'auto';
    panel.style.left = 'auto';
    panel.style.right = '10px';
    panel.style.top = 'auto';
    panel.style.bottom = '10px';
  }

  function makeDraggable() {
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, dragging = false;

    const down = (e) => {
      const t = e.touches ? e.touches[0] : e;
      dragging = true; moved = false;
      sx = t.clientX; sy = t.clientY;
      ox = fab.offsetLeft; oy = fab.offsetTop;
      fab.style.transition = 'none';
    };
    const move = (e) => {
      if (!dragging) return;
      const t = e.touches ? e.touches[0] : e;
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
      placeFab(ox + dx, oy + dy);
      e.preventDefault();
    };
    const up = () => {
      if (!dragging) return;
      dragging = false;
      fab.style.transition = '';
      if (!moved) {
        togglePanel();
      } else {
        const snapLeft = fab.offsetLeft < window.innerWidth / 2;
        const nx = snapLeft ? 6 : window.innerWidth - 54;
        fab.style.transition = 'left .18s ease';
        placeFab(nx, fab.offsetTop);
        setTimeout(() => { fab.style.transition = ''; }, 220);
      }
    };

    fab.addEventListener('mousedown', down);
    fab.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('mousemove', move);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('mouseup', up);
    window.addEventListener('touchend', up);

    window.addEventListener('resize', () => {
      placeFab(fab.offsetLeft, fab.offsetTop);
    });
  }

  function togglePanel() {
    const show = !panel.classList.contains('show');
    panel.classList.toggle('show', show);
    fab.classList.toggle('idle', !show);
  }

  function setPicking(on) {
    picking = on;
    document.body.classList.toggle('wz-picking', on);
    panel.querySelector('#wz-hint').textContent = on ? '点击语音条标记 / 取消' : '关闭时页面保持原样';
    if (on) {
      scan();
      document.querySelectorAll('a.dinfo-voice-item').forEach((a) => {
        if (a.__wzMeta && picked.has(a.__wzMeta.url)) a.setAttribute('data-wz-picked', '1');
      });
    } else {
      document.querySelectorAll('a.dinfo-voice-item[data-wz-picked]').forEach((a) => {
        a.removeAttribute('data-wz-picked');
      });
    }
    refreshUI();
  }

  function selectAllInView() {
    if (!picking) { modeSw.checked = true; setPicking(true); }
    document.querySelectorAll('a.dinfo-voice-item').forEach((a) => {
      const m = a.__wzMeta;
      if (!m) return;
      if (fmtFilter !== 'all' && m.fmt !== fmtFilter) return;
      if (!picked.has(m.url)) {
        picked.set(m.url, m);
        a.setAttribute('data-wz-picked', '1');
      }
    });
    refreshUI();
  }

  function invertInView() {
    if (!picking) { modeSw.checked = true; setPicking(true); }
    document.querySelectorAll('a.dinfo-voice-item').forEach((a) => {
      const m = a.__wzMeta;
      if (!m) return;
      if (fmtFilter !== 'all' && m.fmt !== fmtFilter) return;
      if (picked.has(m.url)) {
        picked.delete(m.url);
        a.removeAttribute('data-wz-picked');
      } else {
        picked.set(m.url, m);
        a.setAttribute('data-wz-picked', '1');
      }
    });
    refreshUI();
  }

  function clearAll() {
    picked.clear();
    document.querySelectorAll('a.dinfo-voice-item[data-wz-picked]').forEach((a) => {
      a.removeAttribute('data-wz-picked');
    });
    refreshUI();
  }

  function removeOne(url) {
    if (!picked.has(url)) return;
    picked.delete(url);
    document.querySelectorAll('a.dinfo-voice-item[data-wz-picked]').forEach((a) => {
      if (a.__wzMeta && a.__wzMeta.url === url) a.removeAttribute('data-wz-picked');
    });
    refreshUI();
  }

  function refreshUI() {
    if (!cntEl) return;
    cntEl.textContent = String(picked.size);
    fab.querySelector('.n').textContent = String(picked.size);
    btnZip.disabled = picked.size === 0;
    btnList.disabled = picked.size === 0;
    btnClear.disabled = picked.size === 0;
    renderList();
  }

  function renderList() {
    if (!listWrap) return;
    if (picked.size === 0) {
      listWrap.innerHTML = `<div id="wz-empty">还没有选中的语音</div>`;
      return;
    }
    const items = [...picked.values()];
    const frag = document.createDocumentFragment();
    items.forEach((m, i) => {
      const row = document.createElement('div');
      row.className = 'wz-item';

      const idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = String(i + 1);

      const txt = document.createElement('div');
      txt.className = 'txt';

      const line = document.createElement('div');
      line.className = 'line';
      line.textContent = m.line || '（无台词）';
      line.title = `${m.hero} · ${m.skin} · ${m.tag}`;

      const meta = document.createElement('div');
      meta.className = 'meta';
      const fmt = document.createElement('span');
      fmt.className = 'fmt ' + (m.fmt || 'mp3');
      fmt.textContent = m.fmt || 'mp3';
      meta.append(document.createTextNode(`${m.hero} · ${m.skin} · ${m.tag || '未分类'}`), fmt);

      txt.append(line, meta);

      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = '×';
      del.title = '从已选清单移除';
      del.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeOne(m.url);
      });

      row.append(idx, txt, del);
      frag.appendChild(row);
    });
    listWrap.innerHTML = '';
    listWrap.appendChild(frag);
  }

  /* ============ 8. 下载 ============ */
  function fetchBinary(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET', url, responseType: 'arraybuffer', timeout: 60000,
        onload: (r) => {
          if (r.status >= 200 && r.status < 300) resolve(new Uint8Array(r.response));
          else reject(new Error('HTTP ' + r.status));
        },
        onerror: () => reject(new Error('网络错误')),
        ontimeout: () => reject(new Error('超时')),
      });
    });
  }

  function fileName(meta) {
    const idx = String(meta.idx || 0).padStart(3, '0');
    const ext = extOf(meta.url);
    return `${sanitize(meta.hero, 20)}/${sanitize(meta.skin, 24)}/${idx}_${sanitize(meta.tag, 20)}_${sanitize(meta.line, 50)}${ext}`;
  }

  async function downloadZip() {
    if (!picked.size) return;
    btnZip.disabled = true;
    progEl.textContent = '准备中…';

    const items = [...picked.values()];
    const files = [];
    let done = 0, fail = 0;

    const queue = items.slice();
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        const meta = queue.shift();
        try {
          const data = await fetchBinary(meta.url);
          files.push({ name: fileName(meta), data });
        } catch (e) {
          fail++;
          console.warn('[wz] 下载失败', meta.url, e);
        }
        done++;
        progEl.textContent = `${done}/${items.length}` + (fail ? `（失败 ${fail}）` : '');
      }
    });
    await Promise.all(workers);

    if (!files.length) {
      progEl.textContent = '全部失败';
      btnZip.disabled = false;
      return;
    }

    progEl.textContent = '打包中…';
    saveBlob(buildZip(files), `王者荣耀语音_${new Date().toISOString().slice(0, 10)}.zip`);
    progEl.textContent = `完成 ${files.length} 条` + (fail ? `，失败 ${fail}` : '');
    btnZip.disabled = false;
  }

  function exportList() {
    const lines = [...picked.values()].map(
      (m) => `${m.hero}\t${m.skin}\t${m.tag}\t${m.line}\t${m.fmt}\t${m.url}`
    );
    const text = '英雄\t皮肤\t分类\t台词\t格式\t音频地址\n' + lines.join('\n');
    saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), '语音清单.tsv');
  }

  function saveBlob(blob, name) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 3000);
  }

  /* ============ 9. 无压缩 ZIP ============ */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(d) {
    const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time, date };
  }

  function buildZip(files) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const { time, date } = dosDateTime(new Date());

    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const size = data.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint16(10, time, true);
      dv.setUint16(12, date, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, size, true);
      dv.setUint32(22, size, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      chunks.push(lh, data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      central.push(ch);

      offset += lh.length + data.length;
    }

    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...chunks, ...central, eocd], { type: 'application/zip' });
  }

  /* ============ 10. 启动 ============ */
  function boot() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    buildUI();

    loadHeroMap().then(() => {
      scan();
      let timer = null;
      const obs = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(scan, 150);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

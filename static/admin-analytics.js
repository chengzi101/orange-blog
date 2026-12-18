(() => {
  'use strict';
  const byId = id => document.getElementById('an-' + id);
  const root = document.getElementById('admin-content');
  let data = JSON.parse(document.getElementById('analytics-data').textContent);
  const dates = byId('dates'), refresh = byId('refresh'), message = byId('message');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const format = new Intl.NumberFormat('zh-CN');
  const number = n => format.format(n);
  const pct = (value, total) => total ? (100 * value / total).toFixed(1) + '%' : '0%';
  const palette = ['var(--uv)', 'var(--pv)', 'var(--mint)', 'var(--purple)'];
  const visible = new Set(['uv', 'pv']);
  const cursor = byId('cursor'), hour = byId('hour');
  const peak = values => values.indexOf(Math.max(...values));
  const pad = n => String(n).padStart(2, '0');
  const shortDate = day => day.slice(5).replace('-', '/');
  const periodName = () => data.period === 'custom' ? '所选时段' : '近 ' + data.period + ' 天';
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function setNumber(node, value) {
    const from = Number(node.dataset.value || 0);
    node.dataset.value = value;
    cancelAnimationFrame(node.frame);
    if (motion.matches || from === value) {
      node.textContent = number(value);
      return;
    }
    const start = performance.now();
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 350));
      node.textContent = number(Math.round(value + (from - value) * (1 - t) ** 3));
      if (t < 1) node.frame = requestAnimationFrame(step);
    }
    node.frame = requestAnimationFrame(step);
  }

  function metrics() {
    for (const tile of root.querySelectorAll('article[data-group]')) {
      const {key, group} = tile.dataset;
      const value = data[group][key];
      const old = (group === 'current' ? data.yesterday : data.previous)[key];
      const diff = value - old;
      const badge = tile.querySelector('.an-change b');
      if (group === 'selected') tile.querySelector('[data-label]').textContent =
        periodName() + (key === 'uv' ? '访客' : '浏览');
      setNumber(tile.querySelector('[data-number]'), value);
      badge.dataset.direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      badge.textContent = !diff ? '持平' : !old ? '+' + number(value) :
        (diff > 0 ? '↑ ' : '↓ ') + pct(Math.abs(diff), old);
      badge.title = '对比值 ' + number(old);
    }
    byId('average').textContent = data.selected.uv ? (data.selected.pv / data.selected.uv).toFixed(2) + ' 页' : '—';
  }

  function track(width, color) {
    const bar = el('span', null, 'an-track'), fill = el('i');
    fill.style.width = width;
    fill.style.background = color;
    bar.append(fill);
    return bar;
  }

  function breakdown() {
    const list = byId('articles');
    list.replaceChildren();
    const scope = data.rank === '1' ? '今日' : '近 ' + data.rank + ' 天';
    list.setAttribute('aria-label', scope + '文章浏览量前五名');
    data.articles.forEach((post, i) => {
      const row = el('li'), link = el('a'), text = el('div');
      link.href = post.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = post.title + ' · ' + scope + '浏览 ' + number(post.views) + ' 次';
      text.append(el('span', post.title, 'an-title'), track(pct(post.views, data.articles[0].views), palette[0]));
      link.append(el('b', i + 1, 'an-index'), text, el('b', number(post.views)));
      row.append(link);
      list.append(row);
    });
    const total = data.selected.pv;
    byId('sources').replaceChildren();
    ['搜索引擎', '外部链接', '无来源记录'].forEach((name, i) => {
      const row = el('div', null, 'an-source'), text = el('div');
      const n = data.sources[name];
      text.append(name, el('b', number(n)), el('span', pct(n, total)));
      row.append(text, track(pct(n, total), palette[i]));
      byId('sources').append(row);
    });
    const ring = byId('ring'), segments = [];
    let sum = 0;
    byId('devices').replaceChildren();
    ['电脑', '手机', '平板', '未知设备'].forEach((name, i) => {
      const n = data.devices[name];
      if (!n && i === 3) return;
      const row = el('div', null, 'an-device'), dot = el('i');
      dot.style.background = palette[i];
      row.append(dot, name, el('b', pct(n, total)));
      row.title = name + ' · ' + number(n) + ' 次';
      byId('devices').append(row);
      if (n) segments.push(palette[i] + ' ' + 100 * sum / total + '% ' + 100 * (sum + n) / total + '%');
      sum += n;
    });
    ring.style.background = total ? 'conic-gradient(' + segments.join(',') + ')' : 'var(--line)';
    ring.firstElementChild.replaceChildren(el('b', number(total)), '次浏览');
  }

  // SVG coordinates are in CSS pixels. Only computed numbers enter the markup.
  function scale(max) {
    const unit = 10 ** Math.floor(Math.log10(Math.max(1, max / 4)));
    return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(n => Math.ceil(n * unit)).find(n => 4 * n >= max);
  }
  function text(x, y, value, anchor = 'middle', bold = false) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + anchor + '"' +
      (bold ? ' font-weight="650" fill="var(--text)"' : '') + '>' + value + '</text>';
  }
  function point(key, x, y, r) {
    const shape = key === 'uv' ? 'circle cx="' + x + '" cy="' + y + '" r="' + r :
      'rect rx="2" x="' + (x-r) + '" y="' + (y-r) + '" width="' + r*2 + '" height="' + r*2;
    return '<' + shape + '" fill="var(--' + key + ')" stroke="var(--surface)" stroke-width="1.5"/>';
  }

  function drawTrend() {
    const box = byId('plot'), svg = box.querySelector('svg'), rows = data.days;
    const w = box.clientWidth, h = box.clientHeight, bottom = h - 30;
    const step = scale(Math.max(...rows.map(row => Math.max(...Array.from(visible, key => row[key])))));
    const left = 15 + number(step * 4).length * 7, right = w - 22;
    const x = i => rows.length === 1 ? (left + right) / 2 : left + (right-left) * i / (rows.length-1);
    const y = n => bottom - (bottom - 27) * n / (4 * step);
    let html = '';
    for (let i = 0; i <= 4; i++) {
      const rowY = y(i * step);
      html += '<path d="M' + left + ' ' + rowY + 'H' + right + '" stroke="var(--line)" stroke-dasharray="4 4"/>';
      html += text(left - 10, rowY + 4, number(i * step), 'end');
    }
    const stride = Math.max(1, Math.ceil(42 * (rows.length-1) / Math.max(1, right-left)));
    const count = Math.min(10, Math.max(rows.length === 1 ? 1 : 2, Math.floor((rows.length-1) / stride) + 1));
    for (let tick = 0; tick < count; tick++) {
      const i = Math.round((rows.length-1) * tick / Math.max(1, count-1));
      html += text(x(i), h - 6, shortDate(rows[i].day));
    }
    const labels = [];
    for (const key of ['pv', 'uv']) {
      if (!visible.has(key)) continue;
      const values = rows.map(row => row[key]);
      const pts = values.map((v, i) => x(i) + ',' + y(v)).join(' ');
      const color = 'var(--' + key + ')';
      html += '<defs><linearGradient id="an-' + key + '" x2="0" y2="1"><stop stop-color="' + color + '" stop-opacity=".14"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>';
      html += '<polygon points="' + x(0) + ',' + bottom + ' ' + pts + ' ' + x(rows.length-1) + ',' + bottom + '" fill="url(#an-' + key + ')"/>';
      html += '<polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round"/>';
      const p = peak(values);
      if (rows.length <= 12) values.forEach((n, i) => { html += point(key, x(i), y(n), 4); });
      if (values[p]) {
        const labelY = y(values[p]) - 12;
        const near = (key === 'uv' && visible.has('pv') && y(values[p]) - y(rows[p].pv) < 24) || labels.some(l => Math.abs(l.x - x(p)) < 48 && Math.abs(l.y - labelY) < 18);
        labels.push({x:x(p), y:near ? labelY + 34 : labelY, value:number(values[p]), mark:point(key,x(p),y(values[p]),4.5)});
      }
    }
    for (const l of labels) html += l.mark + text(Math.min(l.x,w-6-l.value.length*4),l.y,l.value,'middle',true);
    svg.innerHTML = html + '<g id="an-marker"></g>';
    bindPosition(cursor, left, right);
    cursor.oninput = () => {
      const i = cursor.valueAsNumber, row = rows[i];
      byId('marker').innerHTML = '<path d="M' + x(i) + ' 22V' + bottom + '" stroke="var(--muted)" stroke-dasharray="3 4" opacity=".55"/>' +
        Array.from(visible, key => point(key, x(i), y(row[key]), 5)).join('');
      cursor.setAttribute('aria-valuetext', row.day + '，访客 ' + row.uv + ' 人，浏览 ' + row.pv + ' 次');
      const uv = el('div'), pv = el('div');
      uv.append('访客',el('b',number(row.uv)),'人');
      pv.append('浏览',el('b',number(row.pv)),'次');
      const day = data.period === 'custom' ? row.day : shortDate(row.day);
      byId('detail').replaceChildren(el('time',day),uv,pv);
    };
    cursor.oninput();
  }

  function bindPosition(input, first, last) {
    function move(e) {
      const offset = e.clientX - input.getBoundingClientRect().left;
      const index = Math.round((offset - first) / (last - first) * Number(input.max));
      const previous = input.value;
      input.value = index;
      if (input.value !== previous) input.oninput();
    }
    input.onpointerdown = e => {
      e.preventDefault();
      input.focus({preventScroll:true});
      input.setPointerCapture(e.pointerId);
      move(e);
    };
    input.onpointermove = e => { if (e.pointerType === 'mouse' || input.hasPointerCapture(e.pointerId)) move(e); };
  }

  function drawHours() {
    const box = byId('hourly'), svg = box.querySelector('svg');
    const step = box.clientWidth / 24, high = Math.max(...data.hours);
    const bottom = box.clientHeight - 26;
    let html = '';
    data.hours.forEach((value, i) => {
      const height = value / (high || 1) * (bottom - 21);
      html += '<rect x="' + (i + .15) * step + '" y="' + (bottom-height) + '" width="' + step*.7 + '" height="' + height + '" rx="2.5" fill="var(--uv)"/>';
      if (i % 6 === 0 || i === 23) html += text(Math.min(box.clientWidth-9,Math.max(9,(i+.5)*step)),bottom+19,pad(i));
    });
    svg.innerHTML = html + '<path d="M0 ' + bottom + 'h' + box.clientWidth + '" stroke="var(--line)"/><g id="an-hour-mark"></g>';
    bindPosition(hour,step/2,step*23.5);
    hour.oninput = () => {
      const i = hour.valueAsNumber, n = data.hours[i];
      svg.querySelectorAll('rect').forEach((bar,j) => bar.setAttribute('opacity',i === j ? 1 : .5));
      byId('hour-mark').innerHTML = text(Math.max(17, Math.min(box.clientWidth-17,(i+.5)*step)), bottom - n/(high||1)*(bottom-21) - 7, number(n),'middle',true);
      const label = pad(i) + ':00 – ' + pad(i) + ':59';
      const views = number(n) + ' 次浏览';
      byId('hour-detail').replaceChildren(el('span', label), el('b', views));
      hour.setAttribute('aria-valuetext', label + '，' + views);
    };
    hour.oninput();
  }

  function render(changed = false) {
    byId('time').textContent = data.updated;
    byId('range').textContent = data.start === data.end ? data.start :
      data.period === 'custom' || data.start.slice(0,4) !== data.end.slice(0,4) ?
        data.start + ' – ' + data.end : shortDate(data.start) + ' – ' + shortDate(data.end);
    for (const group of ['period','rank']) {
      for (const btn of byId(group).children) btn.setAttribute('aria-pressed', btn.value === data[group]);
    }
    for (const key of ['start','end']) dates.elements[key].max = data.today;
    if (changed || dates.hidden) {
      dates.elements.start.value = data.start;
      dates.elements.end.value = data.end;
      dates.hidden = data.period !== 'custom';
    }
    cursor.max = data.days.length - 1;
    if (changed) cursor.value = cursor.max;
    if (changed || !hour.matches(':focus,:hover')) hour.value = peak(data.hours);
    metrics();
    const focused = byId('articles').querySelector('a:focus')?.href;
    breakdown();
    if (focused) Array.from(byId('articles').querySelectorAll('a')).find(a => a.href === focused)?.focus({preventScroll:true});
    drawTrend();
    drawHours();
    if (changed && !motion.matches) {
      for (const box of root.querySelectorAll('.an-box')) box.animate([{opacity:.55},{opacity:1}], {duration:240});
    }
  }

  function params() {
    const query = new URLSearchParams({period:data.period,rank:data.rank});
    if (data.period === 'custom') {
      query.set('start', data.start);
      query.set('end', data.end);
    }
    return query;
  }
  let controller, expired = false;
  async function update(query = params(), automatic = false) {
    if (expired || (automatic && (controller || document.hidden))) return;
    controller?.abort();
    const request = new AbortController();
    controller = request;
    refresh.setAttribute('aria-busy','true');
    const timeout = setTimeout(() => request.abort(), 15000);
    try {
      const response = await fetch(root.dataset.endpoint + '?' + query, {
        signal:request.signal, cache:'no-store', credentials:'same-origin', headers:{Accept:'application/json'}
      });
      if (controller !== request) return;
      if (response.redirected || response.status === 401 || response.status === 403) {
        expired = true;
        const link = el('a','重新登录');
        link.href = '/admin/login';
        message.replaceChildren('登录已过期，',link);
        message.hidden = false;
        return;
      }
      if (response.status === 400) {
        const error = await response.json();
        if (controller === request) {
          message.textContent = error.message;
          message.hidden = false;
        }
        return;
      }
      if (!response.ok) throw new Error();
      const next = await response.json();
      if (controller !== request) return;
      const changed = next.period !== data.period || next.start !== data.start || next.end !== data.end;
      data = next;
      render(changed);
      message.hidden = true;
      if (!automatic) history.replaceState(null, '', '?view=analytics&' + params());
    } catch {
      if (controller === request) {
        message.textContent = '更新失败，已保留上次数据。请稍后刷新。';
        message.hidden = false;
      }
    } finally {
      clearTimeout(timeout);
      if (controller === request) {
        controller = null;
        refresh.removeAttribute('aria-busy');
      }
    }
  }

  byId('legend').onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (visible.has(btn.value)) {
      if (visible.size === 1) return;
      visible.delete(btn.value);
    } else visible.add(btn.value);
    btn.setAttribute('aria-pressed',visible.has(btn.value));
    drawTrend();
  };
  byId('period').onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.value === 'custom') {
      if (controller) {
        controller.abort();
        controller = null;
        refresh.removeAttribute('aria-busy');
      }
      dates.hidden = false;
      dates.elements.start.focus();
    } else {
      dates.hidden = true;
      update(new URLSearchParams({period:btn.value,rank:data.rank}));
    }
  };
  dates.onsubmit = e => {
    e.preventDefault();
    update(new URLSearchParams({period:'custom',rank:data.rank,start:dates.elements.start.value,end:dates.elements.end.value}));
  };
  byId('rank').onclick = e => {
    const btn = e.target.closest('button');
    if (btn) {
      const query = params();
      query.set('rank',btn.value);
      update(query);
    }
  };
  refresh.onclick = () => update();
  render(true);
  const resize = new ResizeObserver(() => { drawTrend(); drawHours(); });
  resize.observe(byId('plot'));
  resize.observe(byId('hourly'));
  setInterval(() => update(params(),true), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(params(),true); });
  window.addEventListener('pageshow', e => { if (e.persisted) update(params(),true); });
})();

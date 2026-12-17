(() => {
  const root = document.querySelector('.vd');
  if (!root) return;

  // A 16px sprite uses the public visitor code as a stable local seed.
  const palettes = [
    ['#ffebcd','#e88a3a','#a65927'], ['#e1eafb','#6e92d5','#3a579c'],
    ['#dbf3e9','#4fae96','#277760'], ['#fbe0e6','#ea8298','#ac4a69'],
    ['#eae4fe','#9882d7','#6451a3'], ['#f7edc8','#d3a137','#9d6b22'],
    ['#d9eff7','#51aaca','#27718e'], ['#f3e6de','#b98a70','#805541']
  ];
  function drawAvatar(canvas) {
    let seed = 0;
    for (const c of canvas.dataset.seed) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
    const ctx = canvas.getContext('2d');
    const [bg, fur, shade] = palettes[seed % palettes.length];
    const cream = '#fff7df', ink = '#302f42';
    function rect(x,y,w,h,color) {
      ctx.fillStyle = color;
      ctx.fillRect(x,y,w,h);
    }
    rect(0,0,16,16,bg);
    const kind = (seed >> 4) & 3;
    for (const x of [3,10]) {
      if (kind === 0) { // cat
        rect(x,3,3,4,shade);
        rect(x === 3 ? x : x+2,2,1,1,shade);
        rect(x+1,4,1,2,'#ffb9a3');
      } else if (kind === 1) {
        rect(x,2,3,5,shade);
        rect(x+1,1,1,5,fur);
        rect(x+1,3,1,3,'#ffc5af');
      } else if (kind === 2) {
        rect(x-1,4,5,2,shade);
        rect(x,3,3,4,shade);
        rect(x,4,3,2,fur);
      } else {
        rect(x+1,3,1,4,shade);
        rect(x,2,3,2,fur);
      }
    }
    rect(4,5,8,9,fur);
    rect(3,6,10,7,fur);
    rect(2,7,12,5,fur);
    rect(4,13,8,1,shade);
    if (seed & 256) rect(7,5,2,2,cream);
    rect(4,10,8,2,cream);
    rect(5,12,6,1,cream);
    for (const x of [5,10]) {
      rect(x,8,1,2,ink);
      rect(x===5 ? 3 : 11,10,2,1,'#ffab98');
    }
    rect(7,10,2,1,ink);
    if (seed & 1024) rect(7,11,2,1,'#fd8878');
  }

  function browserIcon(canvas) {
    const name = canvas.dataset.browser;
    const ctx = canvas.getContext('2d');
    const circle = (radius, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(16,16,radius,0,2*Math.PI);
      ctx.fill();
    };
    if (name === 'Chrome') {
      ['#e34c42','#f5bc38','#2da56b'].forEach((color,i) => {
        const a = (i*2/3 - 5/6)*Math.PI;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(16,16);
        ctx.arc(16,16,15,a,a+Math.PI*2/3+0.04);
        ctx.fill();
      });
      circle(8,'white'); circle(6,'#4285ec');
    } else if (name === 'Safari') {
      circle(15,'#32a9ef'); circle(12,'#2186e7');
      ctx.fillStyle = '#fff';
      ctx.fill(new Path2D('M5 27L13 13L27 5L19 19Z'));
      ctx.fillStyle = '#ff544b';
      ctx.fill(new Path2D('M13 13L27 5L19 19Z'));
    } else if (name === 'Edge') {
      const grad = ctx.createLinearGradient(3,26,26,4);
      grad.addColorStop(0,'#1765be'); grad.addColorStop(.45,'#1599ea'); grad.addColorStop(1,'#26d18d');
      ctx.fillStyle = grad;
      ctx.fill(new Path2D('M1 17C1 -5 31 -4 31 15Q31 20 25 20H15C20 13 8 9 5 15Z'));
      ctx.fillStyle = '#116cbb';
      ctx.fill(new Path2D('M29 24C15 42 -8 23 6 14Q10 10 15 13C5 21 19 27 29 24'));
    } else if (name === 'Firefox') {
      circle(15,'#ff8436'); circle(9,'#8549d6'); circle(5,'#543b9c');
    } else if (name === 'Opera') {
      circle(15,'#eb3748'); ctx.clearRect(10,7,12,18);
    } else canvas.hidden = true;
  }

  const chinaDay = ms => new Date(ms + 8*3600000).toISOString().slice(0,10);
  function updateTimes() {
    const now = Date.now();
    root.querySelectorAll('.vd-recent').forEach(el => {
      const stamp = Date.parse(el.dateTime);
      if (!Number.isFinite(stamp)) return;
      const minutes = Math.max(0, Math.floor((now-stamp)/60000));
      const day = chinaDay(stamp);
      const days = (Date.parse(chinaDay(now))-Date.parse(day))/86400000;
      el.dataset.status = minutes < 5 ? 'active' : minutes < 30 ? 'recent' : 'past';
      el.textContent = minutes < 1 ? '刚刚' : minutes < 60 ? minutes+' 分钟前'
        : days === 0 ? Math.floor(minutes/60)+' 小时前'
        : days === 1 ? '昨天 '+el.title.slice(-5)
        : days < 7 ? days+' 天前'
        : day.slice(0,4) === chinaDay(now).slice(0,4) ? Number(day.slice(5,7))+' 月 '+Number(day.slice(8))+' 日'
        : day.replaceAll('-', '.');
    });
  }
  root.querySelectorAll('[data-seed]').forEach(drawAvatar);
  root.querySelectorAll('[data-browser]').forEach(browserIcon);
  updateTimes();
  setInterval(updateTimes,15000);

  const form = root.querySelector('.vd-bar');
  const dates = form.querySelector('.vd-dates');
  const custom = form.querySelector('[data-custom]');
  custom.addEventListener('click', () => {
    dates.disabled = dates.hidden = false;
    custom.setAttribute('aria-expanded','true');
    form.elements.period.value = 'custom';
    form.querySelector('[aria-current]')?.removeAttribute('aria-current');
    form.elements.start.focus();
  });
  form.elements.sort.addEventListener('change', () => form.requestSubmit());
  form.addEventListener('input', () => form.elements.end.setCustomValidity(''));
  form.addEventListener('submit', event => {
    const {start,end} = form.elements;
    if (!dates.disabled && start.value > end.value) {
      event.preventDefault();
      end.setCustomValidity('结束日期应晚于或等于开始日期');
      end.reportValidity();
    }
  });
  form.addEventListener('formdata', e => {
    for (const [key,value] of [...e.formData]) if (!value) e.formData.delete(key);
  });
  const popups = root.querySelectorAll('.vd-pop');
  document.addEventListener('click', e => {
    popups.forEach(p => { if (!p.contains(e.target)) p.open=false; });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') popups.forEach(p => {
      if (p.open) { p.open=false; p.querySelector('summary').focus(); }
    });
  });

  const drawer = root.querySelector('.vd-drawer');
  const body = drawer.querySelector('.vd-body');
  let controller;
  async function load(url, more) {
    controller?.abort();
    controller = new AbortController();
    const {signal} = controller;
    if (more) {
      more.disabled = true;
      more.textContent = '加载中…';
    } else {
      body.textContent = '正在加载访问记录…';
      drawer.showModal();
      drawer.scrollTop = 0;
    }
    try {
      const res = await fetch(url,{signal,cache:'no-store'});
      if (res.redirected || !res.ok) throw new Error();
      const fragment = document.createElement('template');
      fragment.innerHTML = await res.text();
      if (signal.aborted) return;
      if (more) {
        const lastDay = [...body.querySelectorAll('[data-day]')].at(-1);
        const firstDay = fragment.content.querySelector('[data-day]');
        if (firstDay && firstDay.dataset.day === lastDay?.dataset.day) firstDay.remove();
        more.replaceWith(fragment.content);
      } else {
        body.replaceChildren(fragment.content);
        body.querySelectorAll('[data-seed]').forEach(drawAvatar);
        updateTimes();
      }
    } catch (err) {
      if (signal.aborted) return;
      if (more) {
        more.disabled = false;
        more.textContent = '加载失败，点击重试';
      } else body.textContent = '无法加载访客详情，请刷新页面后重试。';
    }
  }
  root.addEventListener('click', event => {
    const row = event.target.closest('.vd-row');
    if (row && !event.target.closest('a')) load(row.dataset.detail);
    const more = event.target.closest('[data-more]');
    if (more) load(more.dataset.more, more);
  });
  drawer.querySelector('[data-close]').addEventListener('click', () => drawer.close());
  drawer.addEventListener('click', e => {
    if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left) drawer.close();
  });
  drawer.addEventListener('close', () => controller?.abort());
})();

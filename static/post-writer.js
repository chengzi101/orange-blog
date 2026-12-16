(() => {
  const writer = document.querySelector('.writer');
  if (!writer) return;
  const find = selector => writer.querySelector(selector);
  const form = find('form');
  const source = find('[data-content]');
  const format = find('[data-content-format]');
  const status = form.elements.namedItem('status');
  const title = find('[data-title]');
  const outline = find('[data-outline]');
  const rail = find('.writer-rail');
  const toggle = find('[data-panel-toggle]');
  const focus = find('[data-focus-mode]');
  const draft = find('.editor-draft-panel');
  const mode = find('.editor-image-mode');
  // A non-interactive underlay marks section lines while the browser still
  // handles IME, selection, paste and undo in the original textarea.
  const marks = document.createElement('div');
  marks.className = 'writer-marks';
  marks.setAttribute('aria-hidden','true');
  source.before(marks);
  const narrow = matchMedia('(max-width: 1119px)');
  const menu = find('[data-nav-toggle]');
  const navigation = document.querySelector('.admin-header');
  function showMenu(open) {
    menu.setAttribute('aria-expanded',String(open));
    navigation.classList.toggle('writer-menu-open',open);
  }
  menu.addEventListener('click',()=>showMenu(!navigation.classList.contains('writer-menu-open')));
  if (mode) find('[data-mode-slot]').append(mode);
  if (draft) {
    const recovery = draft.querySelector('[data-draft-recovery]');
    // Keep recovery visible above the paper even on phones and in focus mode.
    draft.querySelector('[data-draft-download]').textContent = '下载备份';
    form.insertBefore(draft, find('.writer-grid'));
    draft.classList.add('writer-backup');
    if (recovery) recovery.querySelector('select').setAttribute('aria-label', '选择本机草稿');
  }
  function selectTab(name) {
    for (const button of rail.querySelectorAll('[data-tab]')) {
      const selected = button.dataset.tab === name;
      button.setAttribute('aria-pressed', String(selected));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
    }
    rail.scrollTop = 0;
  }
  rail.querySelectorAll('[data-tab]').forEach(button =>
    button.addEventListener('click', () => selectTab(button.dataset.tab)));
  selectTab('outline');
  function showPanel(open) {
    toggle.setAttribute('aria-expanded', String(open));
    rail.classList.toggle('is-open', open);
  }
  toggle.addEventListener('click', () => showPanel(!rail.classList.contains('is-open')));
  narrow.addEventListener('change', () => showPanel(false));
  document.addEventListener('pointerdown', e => {
    if (!rail.contains(e.target) && !toggle.contains(e.target)) showPanel(false);
    if (!navigation.contains(e.target) && !menu.contains(e.target)) showMenu(false);
  });
  function setFocusMode(enabled) {
    document.body.classList.toggle('writer-focus', enabled);
    focus.setAttribute('aria-pressed', String(enabled));
    focus.querySelector('span').textContent = enabled ? '退出专注' : '专注';
    focus.title = enabled ? '退出专注' : '专注写作';
    focus.setAttribute('aria-label', focus.title);
    showPanel(false);
  }
  focus.addEventListener('click', () => setFocusMode(!document.body.classList.contains('writer-focus')));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return;
    if (navigation.classList.contains('writer-menu-open')) { showMenu(false); menu.focus(); }
    else if (rail.classList.contains('is-open')) { showPanel(false); toggle.focus(); }
    else if (document.body.classList.contains('writer-focus')) setFocusMode(false);
  });
  form.addEventListener('invalid', e => {
    if (rail.contains(e.target)) { showPanel(true); selectTab('settings'); }
  }, true);
  title.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); activeText().focus(); }
  });
  title.addEventListener('input', () => {
    if (/[\r\n]/.test(title.value)) title.value = title.value.replace(/[\r\n]+/g, ' ');
  });

  function activeText() {
    if (!source.hidden) return source;
    const pieces = [...writer.querySelectorAll('.editor-image-text')];
    return pieces.find(node => source.selectionStart >= node._start && source.selectionStart <= node._end) || pieces[0];
  }
  // The image editor maintains the canonical Markdown selection on source.
  function jump(offset) {
    showPanel(false);
    source.setSelectionRange(offset, offset);
    const node = activeText();
    const local = Math.max(0, offset - (node._start || 0));
    node.focus({preventScroll:true});
    node.setSelectionRange(local, local);
    const mirror = document.createElement('div');
    const style = getComputedStyle(node);
    for (const key of ['font','lineHeight','letterSpacing','wordSpacing','whiteSpace','wordBreak','overflowWrap','tabSize','padding']) {
      mirror.style[key] = style[key];
    }
    Object.assign(mirror.style, {position:'absolute', visibility:'hidden', top:'0', width:node.clientWidth+'px', boxSizing:'border-box'});
    mirror.textContent = node.value.slice(0, local) + '\u200b';
    writer.append(mirror);
    const y = mirror.offsetHeight - parseFloat(style.lineHeight) - parseFloat(style.paddingBottom);
    mirror.remove();
    if (node.scrollHeight > node.clientHeight + 1) node.scrollTop = Math.max(0, y - 60);
    const top = node.getBoundingClientRect().top + window.scrollY + y - node.scrollTop;
    window.scrollTo({top:Math.max(0,top - find('.writer-bar').offsetHeight - find('.writer-tools').offsetHeight - 32),behavior:'instant'});
    highlight();
  }

  function parseOutline() {
    const heads = [], numbered = [];
    const latex = format.value === 'latex';
    let start = 0, fence = '', boundary = true;
    for (const line of source.value.split('\n')) {
      const offset = start;
      start += line.length + 1;
      if (latex) {
        const match = /^\s*\\((?:sub){0,2}section)\*?\{([^}]+)\}/.exec(line);
        if (match) heads.push({offset,title:match[2],depth:(match[1].length-7)/3});
        continue;
      }
      const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line);
      if (fence) {
        if (marker && marker[1].startsWith(fence) && !line.slice(marker[0].length).trim()) { fence=''; boundary=true; }
        continue;
      }
      if (marker) { fence = marker[1]; continue; }
      const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (h) heads.push({offset,title:h[2],depth:Math.max(0,h[1].length-2)});
      else if (boundary && line.trim()) numbered.push({offset,line});
      boundary = !line.trim() || !!h;
    }
    return heads.concat(window.orangeNumberedSections(numbered)).sort((a,b)=>a.offset-b.offset);
  }
  let items = [], signature = '';
  function paintSections() {
    marks.replaceChildren();
    if (source.hidden || format.value === 'latex' || !items.length ||
        find('[data-image-source]')?.getAttribute('aria-pressed') === 'true') return;
    const text = source.value;
    let start = 0;
    for (const item of items) {
      const end = text.indexOf('\n',item.offset);
      const mark = document.createElement('span');
      marks.append(text.slice(start,item.offset));
      start = end < 0 ? text.length : end;
      mark.textContent = text.slice(item.offset,start);
      marks.append(mark);
    }
  }
  mode?.addEventListener('click',paintSections);
  function highlight() {
    highlightIndex(items.findLastIndex(item=>item.offset <= source.selectionStart));
  }
  function highlightIndex(current) {
    [...outline.children].forEach((button,i) => {
      if (i === Math.max(0,current)) button.setAttribute('aria-current','location');
      else button.removeAttribute('aria-current');
    });
  }
  let scrollFrame;
  window.addEventListener('scroll',()=>{
    if (!marks.childElementCount || scrollFrame) return;
    scrollFrame = requestAnimationFrame(()=>{
      scrollFrame = 0;
      const edge = find('.writer-tools').getBoundingClientRect().bottom + 56;
      const last = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      highlightIndex(last ? items.length-1 : [...marks.children].findLastIndex(el=>el.getBoundingClientRect().top <= edge));
    });
  },{passive:true});
  function refresh() {
    items = parseOutline();
    paintSections();
    const next = JSON.stringify(items.map(({title,index,depth})=>[title,index,depth]));
    if (signature !== next) {
      signature = next;
      outline.replaceChildren();
      items.forEach((item,i)=>{
        const button = document.createElement('button');
        button.type='button';
        button.style.paddingLeft = (10+Math.min(item.depth || 0,3)*12)+'px';
        const number = document.createElement('span');
        number.textContent = String(i+1).padStart(2,'0');
        button.append(number,document.createTextNode(item.title));
        button.addEventListener('click',()=>jump(items[i].offset));
        outline.append(button);
      });
    }
    highlight();
    find('[data-outline-hint]').hidden = !!items.length;
    find('[data-outline-hint]').textContent = format.value==='latex' ? '添加章节命令后会在这里显示。' : '用 H2 插入章节，或另起一段写「1.标题」。';
    find('[data-status-label]').textContent = status.value==='published' ? '保存后公开' : '仅存草稿';
    find('.save-button').textContent = status.value === 'published' ? '保存并公开' : '保存草稿';
    find('.editor-code-tools').hidden = format.value==='latex';
  }
  source.addEventListener('input', refresh);
  format.addEventListener('change', refresh);
  status.addEventListener('change', refresh);
  source.addEventListener('selectionchange', highlight);
  source.addEventListener('select', highlight);
  form.addEventListener('orange-draft-restored',refresh);
  // Edit the visible textarea so its native undo history includes toolbar
  // actions, even when the canonical Markdown is split around inline images.
  function replaceSelection(node, start, end, insert, left, right) {
    node.focus({preventScroll:true});
    node.setSelectionRange(start,end);
    const before = node.value;
    // insertText creates a browser undo step and fires the existing input
    // handlers for syncing the source, outline and recoverable draft.
    if (!document.execCommand('insertText',false,insert) && node.value === before) {
      node.setRangeText(insert,start,end,'end');
      node.dispatchEvent(new Event('input',{bubbles:true}));
    }
    node.setSelectionRange(start+left,start+right);
    if (node !== source) {
      source.setSelectionRange(node._start+start+left,node._start+start+right);
    }
  }
  // Delegate to the form: image mode recreates its textareas while editing.
  form.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing ||
        event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const node = event.target;
    if (node !== source && !node.matches('textarea.editor-image-text')) return;
    event.preventDefault();
    const pad = '    ';
    const start = node.selectionStart, end = node.selectionEnd;
    if (start === end) {
      replaceSelection(node, start, end, pad, pad.length, pad.length);
      return;
    }
    // Keep selected text intact and indent each touched line once.
    const first = start ? node.value.lastIndexOf('\n', start - 1) + 1 : 0;
    const last = node.value[end - 1] === '\n' ? end - 1 : end;
    const block = pad + node.value.slice(first, last).split('\n').join('\n' + pad);
    replaceSelection(node, first, last, block, start - first + pad.length, block.length + end - last);
  });
  for (const button of writer.querySelectorAll('[data-mark],[data-insert-code]')) {
    button.addEventListener('click',()=>{
      const node=activeText();
      const from=node.selectionStart, to=node.selectionEnd;
      const selected=node.value.slice(from,to);
      const kind=button.dataset.mark || 'code';
      const lineStart=from ? node.value.lastIndexOf('\n',from-1)+1 : 0;
      const start=kind==='bold' || kind==='code' || selected ? from : lineStart;
      let end=to, insert, left, right;
      if (kind==='code') {
        const prefix='\n\n```cpp\n', inner=selected || '// 在这里输入代码';
        insert=prefix+inner+'\n```\n\n'; left=prefix.length; right=left+inner.length;
      } else if (kind==='bold') {
        const inner=selected || '加粗文字';
        insert='**'+inner+'**'; left=2; right=left+inner.length;
      } else {
        const prefix={heading:'## ',quote:'> ',list:'- '}[kind];
        if (!selected) {
          end=node.value.indexOf('\n',from);
          if (end<0) end=node.value.length;
        }
        const inner=node.value.slice(start,end) || {heading:'章节标题',quote:'引用内容',list:'列表项'}[kind];
        if (kind==='heading' && !selected && items.some(item=>item.offset===start+(node._start || 0))) {
          node.focus({preventScroll:true});
          node.setSelectionRange(start,end);
          return;
        }
        const before=start>lineStart ? '\n\n' : '';
        insert=before+inner.split('\n').map(line=>prefix+line.trimStart()).join('\n');
        left=before.length+prefix.length; right=insert.length;
        if (end<node.value.length && node.value[end]!=='\n') insert+='\n\n';
      }
      replaceSelection(node,start,end,insert,left,right);
    });
  }
  // Resize text fragments when the document width changes (including focus mode).
  const resize = () => {
    const nodes = [...writer.querySelectorAll('.editor-image-text')];
    if (!CSS.supports('field-sizing','content')) nodes.push(source,title);
    for (const node of nodes) if (!node.hidden) {
      node.style.height='auto';
      node.style.height=node.scrollHeight+2+'px';
    }
  };
  let width=0;
  new ResizeObserver(([entry])=>{
    if (entry.contentRect.width!==width) { width=entry.contentRect.width; resize(); }
  }).observe(find('.writer-document'));
  if (!CSS.supports('field-sizing','content')) {
    form.addEventListener('input',resize);
    mode?.addEventListener('click',resize);
    format.addEventListener('change',resize);
  }
  refresh();
})();

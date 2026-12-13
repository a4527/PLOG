const cellEditor = (() => {
  const dialog = document.getElementById('cellEditor');
  const body = document.getElementById('cellEditorBody');
  const message = document.getElementById('cellEditorMessage');
  const kstDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});
  const kstTime = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const monthFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', year:'numeric', month:'long'});
  let anchorBox;
  const colors = [['neutral','회색'],['blue','파랑'],['green','초록'],['purple','보라'],['red','빨강'],['amber','주황'],['pink','분홍']];

  function button(text, action, className = '') {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.className = className;
    element.addEventListener('click', action);
    return element;
  }

  function open(anchor, title, content) {
    document.getElementById('cellEditorTitle').textContent = title;
    body.replaceChildren(content);
    message.textContent = '';
    if (!dialog.open) dialog.showModal();
    anchorBox = anchor.getBoundingClientRect();
    position();
  }

  function position() {
    if (!dialog.open || !anchorBox) return;
    dialog.style.left = Math.max(8, Math.min(anchorBox.left, innerWidth - dialog.offsetWidth - 8))+'px';
    dialog.style.top = Math.max(8, Math.min(anchorBox.bottom + 5, innerHeight - dialog.offsetHeight - 8))+'px';
  }

  new ResizeObserver(position).observe(dialog);
  window.addEventListener('resize', position);

  async function save(action, close = true) {
    if (dialog.dataset.saving) return;
    dialog.dataset.saving = 'true';
    dialog.setAttribute('aria-busy','true');
    message.textContent = '';
    try {
      await action();
      if (close) dialog.close();
    } catch (error) {
      message.textContent = error.message === '400' ? '입력한 값을 확인해 주세요.' : '저장하지 못했습니다. 다시 시도해 주세요.';
    } finally {
      delete dialog.dataset.saving;
      dialog.removeAttribute('aria-busy');
    }
  }

  document.getElementById('closeCellEditor').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) body.replaceChildren();
  });

  function tags({anchor, label, field, value, values, select, setColor}) {
    const content = document.createElement('div');
    const search = document.createElement('input');
    search.type = 'search';
    search.autocomplete = 'off';
    search.maxLength = 160;
    search.placeholder = '옵션 검색 또는 만들기';
    search.setAttribute('aria-label','옵션 검색 또는 만들기');
    const list = document.createElement('ul');
    list.className = 'tag-menu';
    const form = document.createElement('form');
    form.className = 'tag-create';
    form.hidden = true;
    const palette = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = '태그 색상';
    palette.append(legend);
    for (const [color, name] of colors) {
      const swatch = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'color';
      radio.value = color;
      radio.checked = color === 'neutral';
      swatch.append(radio, jobOptions.chip(name));
      swatch.lastChild.dataset.tone = color;
      palette.append(swatch);
    }
    const submit = document.createElement('button');
    submit.textContent = '옵션 저장';
    form.append(palette, submit);
    let editing = '';

    function showColors(name) {
      editing = name;
      form.hidden = false;
      const chosen = form.elements.namedItem('color');
      chosen.value = jobOptions.tone(name, field);
      submit.textContent = jobOptions.values(field,values).includes(name) || name === value ? '색상 저장' : '옵션 만들고 선택';
      palette.querySelector('input:checked')?.focus();
    }

    function render() {
      const query = search.value.trim();
      const options = jobOptions.values(field, values);
      if (value && !options.includes(value)) options.push(value);
      list.replaceChildren();
      for (const name of options.filter(name => name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))) {
        const item = document.createElement('li');
        const pick = button('', () => save(() => select(name)), 'tag-choice');
        pick.append(jobOptions.chip(name,field));
        pick.setAttribute('aria-pressed',String(name === value));
        const color = button('색상', () => showColors(name), 'tag-color');
        color.setAttribute('aria-label',name+' 색상 변경');
        item.append(pick, color);
        list.append(item);
      }
      if (query && !options.includes(query)) {
        const item = document.createElement('li');
        item.append(button('+ 옵션 만들기 · '+query, () => showColors(query), 'tag-choice'));
        list.append(item);
      }
    }
    search.addEventListener('input', () => {
      form.hidden = true;
      render();
    });
    search.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        list.querySelector('button')?.focus();
      }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const create = !jobOptions.values(field,values).includes(editing) && editing !== value;
      save(async () => {
        await setColor(editing, form.elements.namedItem('color').value);
        if (create) await select(editing);
        else {
          form.hidden = true;
          render();
          search.focus();
        }
      }, create);
    });
    content.append(search, list, form);
    if (value) content.append(button('선택 지우기', () => save(() => select(null)), 'tag-clear'));
    render();
    open(anchor, label, content);
    search.focus();
  }

  function deadline({anchor, job, select, automatic}) {
    const content = document.createElement('div');
    const today = kstDay.format(new Date());
    const day = document.createElement('input');
    day.type = 'date';
    day.required = true;
    day.min = '0001-01-01';
    day.max = '9999-12-31';
    day.setAttribute('aria-label','마감 날짜');
    const instant = job.deadlineAt ? new Date(job.deadlineAt) : null;
    day.value = instant ? kstDay.format(instant) : job.deadlineDate ?? '';
    let month = (day.value || today).slice(0, 7);
    const time = document.createElement('input');
    time.type = 'time';
    time.value = instant ? kstTime.format(instant) : '';
    time.setAttribute('aria-label','마감 시각 (KST)');
    const timeToggle = document.createElement('input');
    timeToggle.type = 'checkbox';
    timeToggle.checked = Boolean(instant);
    const timeLabel = document.createElement('label');
    timeLabel.append(timeToggle, '시간 포함 (KST)');
    time.hidden = !timeToggle.checked;
    timeToggle.addEventListener('change', () => {
      time.hidden = !timeToggle.checked;
      time.required = timeToggle.checked;
    });
    time.required = timeToggle.checked;
    const monthLabel = document.createElement('strong');
    monthLabel.setAttribute('aria-live','polite');
    const grid = document.createElement('div');
    grid.className = 'deadline-grid';
    const controls = document.createElement('div');
    controls.className = 'deadline-controls';
    const go = offset => {
      const date = new Date(month+'-01T00:00:00Z');
      date.setUTCMonth(date.getUTCMonth() + offset);
      if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return;
      month = date.toISOString().slice(0,7);
      render();
    };
    const previous = button('‹', () => go(-1));
    previous.setAttribute('aria-label','이전 달');
    const next = button('›', () => go(1));
    next.setAttribute('aria-label','다음 달');
    controls.append(monthLabel, button('오늘', () => {
      month = today.slice(0,7);
      day.value = today;
      render();
      grid.querySelector('[aria-pressed="true"]')?.focus();
    }), previous, next);

    function render() {
      const first = new Date(month+'-01T00:00:00Z');
      monthLabel.textContent = monthFormat.format(first);
      const last = new Date(first);
      last.setUTCMonth(last.getUTCMonth()+1,0);
      grid.replaceChildren();
      for (const title of ['일','월','화','수','목','금','토']) {
        const weekday = document.createElement('span');
        weekday.textContent = title;
        grid.append(weekday);
      }
      for (let index = 0; index < first.getUTCDay(); index++) grid.append(document.createElement('span'));
      for (let date = 1; date <= last.getUTCDate(); date++) {
        const value = month+'-'+String(date).padStart(2,'0');
        const cell = button(String(date), () => {
          day.value = value;
          render();
          grid.querySelector('[aria-pressed="true"]')?.focus();
        });
        cell.setAttribute('aria-label', value);
        cell.setAttribute('aria-pressed', String(day.value === value));
        if (value === today) cell.setAttribute('aria-current','date');
        grid.append(cell);
      }
    }
    day.addEventListener('change', () => {
      if (day.value && day.validity.valid) month = day.value.slice(0,7);
      render();
    });
    const form = document.createElement('form');
    form.className = 'deadline-editor-form';
    const footer = document.createElement('div');
    footer.className = 'deadline-controls';
    const submit = document.createElement('button');
    submit.textContent = '마감일 저장';
    footer.append(submit, button('날짜 지우기', () => save(() => select(null))));
    if (job.deadlineManual) footer.append(button('자동값 사용', () => save(automatic)));
    form.append(day, controls, grid, timeLabel, time, footer);
    form.addEventListener('submit', event => {
      event.preventDefault();
      save(() => select(timeToggle.checked ? {date:null, at:day.value+'T'+time.value+':00+09:00'}
        : {date:day.value, at:null}));
    });
    render();
    content.append(form);
    open(anchor, '마감일 편집', content);
    day.focus();
  }

  return {tags, deadline, close:() => { if (dialog.open) dialog.close(); }};
})();

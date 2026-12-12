{
  const el = id => document.getElementById(id);
  const jobId = new URLSearchParams(location.search).get('job');
  const fromJob = jobId && /^[1-9]\d{0,18}$/.test(jobId);
  const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' });
  const kstTime = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  let data;

  function feedback(text, error = false) {
    el('message').textContent = text;
    el('message').classList.toggle('error',error);
  }

  function signedIn(active) {
    el('manager').hidden = !active;
    el('logout').hidden = !active;
    el('signIn').hidden = active;
    if (!active) {
      data = undefined;
      for (const id of ['newApplication','applications','newStage','stages','calendar']) el(id).replaceChildren();
    }
  }

  async function api(path, method = 'GET', body) {
    const response = await fetch('/api/manage/'+path,{
      method,cache:'no-store',
      ...(body ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  function errorText(error) {
    return ({401:'로그인이 필요하거나 비밀번호가 올바르지 않습니다.',
      429:'잠시 후 다시 로그인해 주세요.',400:'입력한 날짜나 연결할 기록을 확인해 주세요.',
      404:'해당 기록을 찾을 수 없습니다.'})[error.message] ?? '관리 데이터를 처리하지 못했습니다.';
  }

  function field(name, title, type = 'text', value = '') {
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    input.name = name;
    if (type === 'textarea') {
      label.className = 'wide';
      input.rows = 3;
      input.maxLength = 120000;
    } else {
      input.type = type;
      if (type === 'text') input.maxLength = 160;
    }
    if (type === 'checkbox') input.checked = value === true;
    else input.value = value ?? '';
    label.append(input);
    return label;
  }

  function recordEditor(kind, current = null, fixedJob = null) {
    const application = kind === 'application';
    const dayKey = application ? 'applied_on' : 'scheduled_on';
    const timeKey = application ? 'applied_at' : 'scheduled_at';
    const instant = current?.[timeKey] ? new Date(current[timeKey]) : null;
    const form = document.createElement('form');
    if (!current && application && !fixedJob) {
      const company = field('company_name','기업명');
      company.firstElementChild.required = true;
      form.append(company);
    }
    if (!current && !application) {
      const label = document.createElement('label');
      label.textContent = '연결할 지원 기록';
      const select = document.createElement('select');
      select.name = 'application_id';
      select.append(new Option('독립 일정',''));
      for (const app of data.applications) {
        select.append(new Option([app.company, app.title].filter(Boolean).join(' · ') || '지원 기록 '+app.id, app.id));
      }
      label.append(select);
      form.append(label);
    }
    if (application) {
      form.append(field('status','지원 상태','text',current?.status),
        field('stage_label','진행 단계','text',current?.stage_label),
        field('interested','관심 공고','checkbox',current?.interested));
    } else {
      const name = field('name','단계·일정 이름','text',current?.name);
      name.firstElementChild.required = true;
      form.append(name,field('result','결과','text',current?.result),field('completed','완료','checkbox',current?.completed));
    }
    const attached = current?.attachment_count;
    if (attached) {
      const hint = document.createElement('p');
      hint.className = 'muted wide';
      hint.textContent = '기존 Notion 첨부 '+attached+'개가 기록에 연결되어 있습니다.';
      form.append(hint);
    }
    form.append(field('recordDate','날짜 (KST)','date',instant ? kstDay.format(instant) : current?.[dayKey]),
      field('recordTime','시각 (선택)','time',instant ? kstTime.format(instant) : ''),
      field('notes','개인 메모','textarea',current?.notes));
    const button = document.createElement('button');
    button.textContent = current ? '변경 저장' : (application ? '지원 기록 추가' : '전형·일정 추가');
    form.append(button);
    const before = new Map([...form.elements].filter(input=>input.name)
      .map(input=>[input.name,input.type==='checkbox' ? input.checked : input.value]));

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const fields = form.elements;
      const changed = input => !current || before.get(input.name) !== (input.type==='checkbox' ? input.checked : input.value);
      const changes = {};
      for (const input of fields) {
        if (!input.name || ['recordDate','recordTime'].includes(input.name) || !changed(input)) continue;
        if (!current && input.value === '') continue;
        changes[input.name] = input.type==='checkbox' ? input.checked : input.value || null;
      }
      if (fixedJob && !current) changes.job_id = fixedJob;
      if (changed(fields.recordDate) || changed(fields.recordTime)) {
        const day = fields.recordDate.value;
        const time = fields.recordTime.value;
        if (time && !day) {
          feedback('시각을 입력하려면 날짜가 필요합니다.',true);
          return;
        }
        changes[dayKey] = time ? null : day || null;
        changes[timeKey] = time ? day+'T'+time+':00+09:00' : null;
      }
      if (!Object.keys(changes).length) return;
      button.disabled = true;
      try {
        await api('records',current ? 'PATCH' : 'POST',{kind,id:current?.id,changes});
        feedback('저장했습니다.');
        await load();
      } catch(error) {
        if (error.message === '401') signedIn(false);
        feedback(errorText(error),true);
      } finally {
        button.disabled = false;
      }
    });
    return form;
  }

  function editorList(id, kind, records) {
    const element = el(id);
    element.replaceChildren();
    for (const record of records) {
      const panel = document.createElement('details');
      panel.id = kind+'-'+record.id;
      const title = document.createElement('summary');
      title.textContent = kind==='application'
        ? [record.company,record.title,record.status].filter(Boolean).join(' · ') || '지원 기록 '+record.id
        : [record.name,record.result,record.completed ? '완료' : ''].filter(Boolean).join(' · ');
      panel.append(title,recordEditor(kind,record));
      element.append(panel);
    }
  }

  function renderCalendar() {
    const list = el('calendar');
    list.replaceChildren();
    if (!data) return;
    const today = kstDay.format(new Date());
    const recent = el('calendarScope').value==='upcoming';
    const kinds = {deadline:'공고 마감',applied:'지원',stage:'전형·일정'};
    for (const entry of data.calendar) {
      if (recent && entry.event_date < today) continue;
      const item = document.createElement('li');
      const time = entry.event_at ? ' '+kstTime.format(new Date(entry.event_at)) : '';
      item.textContent = entry.event_date+time+' · '+kinds[entry.kind]+' · '+entry.name;
      if (entry.kind==='stage') {
        const open = document.createElement('a');
        open.href = '#stage-'+entry.event_id;
        open.textContent = ' 편집';
        open.addEventListener('click',()=>{ el('stage-'+entry.event_id).open = true; });
        item.append(open);
      }
      list.append(item);
    }
    if (!list.children.length) {
      const empty = document.createElement('li');
      empty.textContent='표시할 일정이 없습니다.';
      list.append(empty);
    }
  }

  let pendingJob = fromJob ? jobId : null;
  async function load() {
    data = await api('records');
    signedIn(true);
    const alreadyLinked = pendingJob && data.applications.some(record=>record.job_id===pendingJob);
    el('newApplication').replaceChildren(recordEditor('application',null,alreadyLinked ? null : pendingJob));
    editorList('applications','application',data.applications);
    if (pendingJob) {
      const record = data.applications.find(item=>item.job_id===pendingJob);
      if (record) {
        el('application-'+record.id).open = true;
        pendingJob = null;
      } else {
        const linked = document.createElement('p');
        linked.textContent='선택한 채용공고에 지원 기록을 추가합니다.';
        el('newApplication').prepend(linked);
      }
    }
    el('newStage').replaceChildren(recordEditor('stage'));
    editorList('stages','stage',data.stages);
    renderCalendar();
  }

  el('calendarScope').addEventListener('change',renderCalendar);
  el('login').addEventListener('submit',async event=>{
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await api('session','POST',{password:form.elements.password.value});
      form.reset();
      feedback('');
      await load();
    } catch(error) {
      feedback(errorText(error),true);
    } finally {
      button.disabled = false;
    }
  });
  el('logout').addEventListener('click',async ()=>{
    try {
      await api('session','DELETE');
      signedIn(false);
      feedback('로그아웃했습니다.');
    } catch(error) {
      feedback(errorText(error),true);
    }
  });
  api('session').then(record=>record.authenticated ? load() : signedIn(false))
    .catch(error=>{ signedIn(false); feedback(errorText(error),true); });
}

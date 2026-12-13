{
  const el = id => document.getElementById(id);
  const jobId = new URLSearchParams(location.search).get('job');
  const fromJob = jobId && /^[1-9]\d{0,18}$/.test(jobId);
  const kstDay = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' });
  const kstTime = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Seoul', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  const boardStatuses = jobOptions.statuses;
  const publicViews = ['all', 'open', 'closed'];
  const editor = el('editor');
  const monthFormat = new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', year:'numeric', month:'long'});
  let month = kstDay.format(new Date()).slice(0, 7);
  let view = 'all';
  let data;
  let sessionRevision = 0;

  function feedback(text, error = false) {
    const message = editor.open ? el('editorMessage') : el('message');
    message.textContent = text;
    message.classList.toggle('error',error);
  }

  function showView() {
    const publicView = publicViews.includes(view);
    el('jobList').hidden = !publicView;
    el('manager').hidden = publicView || !data;
    el('privateHint').hidden = publicView || !!data;
    el('boardView').hidden = view !== 'board';
    el('scheduleView').hidden = !['calendar', 'timeline'].includes(view);
    if (!data && !publicView) el('signIn').hidden = false;
    document.querySelectorAll('[data-view]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    });
    if (data && !el('scheduleView').hidden) renderCalendar();
  }

  function signedOut() {
    sessionRevision++;
    data = undefined;
    el('workflowPanel').hidden = true;
    el('workflowPanel').open = false;
    el('workflowMetrics').replaceChildren();
    el('workflowMessage').textContent = '';
    cellEditor.close();
    jobOptions.custom = [];
    if (editor.open) editor.close();
    el('editorBody').replaceChildren();
    for (const id of ['applications','stages','calendar']) el(id).replaceChildren();
    el('logout').hidden = true;
    el('showLogin').hidden = false;
    document.dispatchEvent(new CustomEvent('applications-changed'));
    showView();
  }

  async function api(path, method = 'GET', body) {
    const response = await fetch('/api/manage/'+path,{
      method,cache:'no-store',
      ...(body ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  async function showWorkflow() {
    if (!data || !el('workflowPanel').open) return;
    const revision = sessionRevision;
    el('workflowMessage').textContent = '작업 현황을 불러오는 중…';
    try {
      const {enabled, summary, backlog, failures} = await api('workflow');
      if (revision !== sessionRevision) return;
      const metrics = el('workflowMetrics');
      metrics.replaceChildren();
      el('workflowMessage').textContent = !enabled ? '작업 복구 기능이 꺼져 있습니다.'
        : summary ? '' : '오늘 생성된 작업이 없습니다.';
      if (!enabled) return;
      const statuses = {pending:'대기', running:'진행 중', completed:'완료', partial_completed:'일부 완료'};
      const reasons = {lease_expired:'실행권 만료', source_unavailable:'원문 접근 실패', rate_limited:'요청 제한',
        timeout:'시간 초과', temporary_failure:'일시 오류', batch_rejected:'저장 검증에서 거절'};
      const progress = (done, total) => done+' / '+total+'건';
      const time = value => value ? new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}) : '—';
      const entries = summary ? [
        ['전체 상태', statuses[summary.status]], ['완료·제외', progress(summary.finished,summary.total)],
        ['검색 회차', progress(summary.searches_completed,summary.searches_total)],
        ['신규 후보', progress(summary.candidates_finished,summary.candidates_total)],
        ['기존 공고', progress(summary.existing_finished,summary.existing_total)],
        ['저장 결과', '신규 '+summary.inserted+'건 · 수정 '+summary.updated+'건'],
        ['재시도 대기', summary.retrying+'건'], ['처리 불가', summary.blocked+'건'],
        ['마지막 활동 (KST)', time(summary.last_activity_at)], ['다음 처리 가능 (KST)', time(summary.next_available_at)],
      ] : [];
      entries.push(['이전 날짜 작업', '미완료 '+backlog.unfinished+'건 · 처리 불가 '+backlog.blocked+'건']);
      for (const failure of failures) entries.push(['실패 원인', (reasons[failure.reason] ?? '처리 오류')+' '+failure.count+'건']);
      for (const [label,value] of entries) {
        const term = document.createElement('dt');
        const description = document.createElement('dd');
        term.textContent = label;
        description.textContent = value;
        metrics.append(term,description);
      }
    } catch {
      if (revision === sessionRevision) el('workflowMessage').textContent = '작업 현황을 불러오지 못했습니다.';
    }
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

  function recordEditor(kind, current = null, fixedJob = null, initialStatus = '') {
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
      for (const [key, label, options, initial] of [
        ['status', '지원 상태', boardStatuses, initialStatus],
        ['stage_label', '진행 단계', jobOptions.stages, ''],
      ]) {
        const wrapper = document.createElement('label');
        wrapper.textContent = label;
        const select = document.createElement('select');
        select.name = key;
        select.setAttribute('aria-label', label);
        const value = key === 'status' ? jobOptions.applicationStatus(current?.[key] ?? initial) : current?.[key];
        jobOptions.populate(select, jobOptions.values(key,options), value, key === 'status' ? '—' : undefined);
        wrapper.append(select);
        form.append(wrapper);
      }
      form.append(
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
        await load();
        if (editor.open) editor.close();
        feedback('저장했습니다.');
      } catch(error) {
        if (error.message === '401') signedOut();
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

  function openEditor(title, ...forms) {
    el('editorTitle').textContent = title;
    el('editorMessage').textContent = '';
    el('editorBody').replaceChildren(...forms);
    if (!editor.open) editor.showModal();
  }

  function editJob(job) {
    if (!data) return;
    const records = data.applications.filter(record => record.job_id === job.id);
    openEditor([job.company, job.title].filter(Boolean).join(' · ') || '지원 기록',
      ...(records.length ? records.map(record => recordEditor('application', record))
        : [recordEditor('application', null, job.id)]));
  }

  function editDocuments(job, applicationId = null) {
    if (!data) return;
    const records = applicationId
      ? data.applications.filter(record => record.id === applicationId)
      : data.applications.filter(record => record.job_id === job.id);
    const content = document.createElement('div');
    const description = document.createElement('p');
    description.className = 'muted';
    description.textContent = 'Google Drive에서 공유 범위가 제한된 파일 링크를 붙여 넣으세요.';
    content.append(description);
    const save = async (record, changes, button) => {
      button.disabled = true;
      try {
        const saved = await api('records', record ? 'PATCH' : 'POST', {
          kind:'document', id:record?.id, changes:record ? changes : {...changes, job_id:job.id},
        });
        await load();
        if (editor.open && data) editDocuments(job, applicationId ?? (job.id ? null : saved.id));
        feedback(changes.remove ? '링크를 삭제했습니다.' : '링크를 저장했습니다.');
      } catch (error) {
        if (error.message === '401') signedOut();
        feedback(error.message === '400' ? '파일명과 Google Drive 링크를 확인해 주세요.' : errorText(error), true);
      } finally {
        button.disabled = false;
      }
    };
    for (const record of records.length ? records : [null]) {
      const group = document.createElement('div');
      if (records.length > 1) {
        const heading = document.createElement('h3');
        heading.textContent = [record.status, record.stage_label].filter(Boolean).join(' · ') || '지원 기록 '+record.id;
        group.append(heading);
      }
      for (const item of record?.submitted_documents ?? []) {
        const row = document.createElement('div');
        row.className = 'document-row';
        const link = jobOptions.documentLink(item);
        if (!link) continue;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '링크 삭제';
        remove.setAttribute('aria-label', item.name+' 링크 삭제');
        remove.addEventListener('click', () => save(record, {remove:item.id}, remove));
        row.append(link, remove);
        group.append(row);
      }
      const form = document.createElement('form');
      const name = field('documentName','파일명');
      const url = field('documentUrl','Google Drive 링크','url');
      name.firstElementChild.required = url.firstElementChild.required = true;
      url.firstElementChild.maxLength = 2048;
      const button = document.createElement('button');
      button.textContent = '링크 저장';
      form.append(name, url, button);
      form.addEventListener('submit', event => {
        event.preventDefault();
        save(record, {document:{name:form.elements.documentName.value, url:form.elements.documentUrl.value}}, button);
      });
      group.append(form);
      content.append(group);
    }
    openEditor('제출한 서류', content);
  }

  function renderBoard() {
    const board = el('applications');
    board.replaceChildren();
    const savedStatuses = data.applications.map(record => jobOptions.applicationStatus(record.status)).filter(Boolean);
    const statuses = new Set([...boardStatuses, ...savedStatuses]);
    for (const status of statuses) {
      const lane = document.createElement('div');
      lane.className = 'lane';
      const heading = document.createElement('h3');
      heading.append(jobOptions.chip(status,'status'));
      lane.dataset.tone = jobOptions.tone(status,'status');
      lane.append(heading);
      for (const record of data.applications) {
        if (record.status !== status) continue;
        const card = document.createElement('button');
        const title = [record.company, record.title].filter(Boolean).join(' · ') || '지원 기록 '+record.id;
        card.className = 'board-card';
        const name = document.createElement('strong');
        name.textContent = title;
        card.append(name);
        if (record.stage_label) card.append(jobOptions.chip(record.stage_label,'stage_label'));
        const date = record.applied_at ? kstDay.format(new Date(record.applied_at)) : record.applied_on;
        const attachmentCount = (record.attachment_count ?? 0) + (record.submitted_documents?.length ?? 0);
        if (date || attachmentCount) {
          const metadata = document.createElement('span');
          metadata.className = 'muted';
          metadata.textContent = [date, attachmentCount ? '첨부 '+attachmentCount+'개' : null].filter(Boolean).join(' · ');
          card.append(metadata);
        }
        card.addEventListener('click', () => {
          const documents = document.createElement('button');
          documents.type = 'button';
          documents.textContent = '제출한 서류 관리';
          documents.addEventListener('click', () => editDocuments({}, record.id));
          openEditor(title, recordEditor('application', record), documents);
        });
        lane.append(card);
      }
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'board-add';
      add.textContent = '+ 지원 기록';
      add.addEventListener('click', () => openEditor('지원 기록 추가', recordEditor('application', null, null, status)));
      lane.append(add);
      board.append(lane);
    }
  }

  function calendarEntry(entry) {
    const record = entry.kind === 'stage'
      ? data.stages.find(item => item.id === entry.event_id)
      : entry.kind === 'applied' ? data.applications.find(item => item.id === entry.event_id) : null;
    const event = document.createElement(record ? 'button' : 'span');
    event.className = 'event';
    event.dataset.kind = entry.kind;
    const kind = {deadline:'공고 마감', applied:'지원', stage:'전형·일정'}[entry.kind];
    const time = entry.event_at ? kstTime.format(new Date(entry.event_at)) : '';
    const title = entry.kind === 'applied'
      ? [record?.company, record?.title].filter(Boolean).join(' · ')
      : entry.name;
    event.textContent = [kind, time, title].filter(Boolean).join(' · ');
    if (record) {
      event.type = 'button';
      event.addEventListener('click', () => openEditor(entry.name, recordEditor(entry.kind === 'stage' ? 'stage' : 'application', record)));
    }
    return event;
  }

  function renderCalendar() {
    const container = el('calendar');
    container.replaceChildren();
    const first = new Date(month+'-01T00:00:00Z');
    const today = kstDay.format(new Date());
    el('monthLabel').textContent = monthFormat.format(first);
    el('scheduleTitle').textContent = view === 'timeline' ? '채용 타임라인' : '채용 일정';
    const byDay = new Map();
    for (const entry of data.calendar) {
      if (!entry.event_date?.startsWith(month)) continue;
      if (!byDay.has(entry.event_date)) byDay.set(entry.event_date, []);
      byDay.get(entry.event_date).push(entry);
    }
    for (const entries of byDay.values()) {
      entries.sort((left, right) => (left.event_at ? Date.parse(left.event_at) : 0) -
        (right.event_at ? Date.parse(right.event_at) : 0));
    }
    if (view === 'timeline') {
      if (!byDay.size) {
        container.textContent = '이 달에 표시할 일정이 없습니다.';
        return;
      }
      const list = document.createElement('ol');
      list.className = 'timeline';
      for (const [date, entries] of byDay) {
        const item = document.createElement('li');
        item.append(date, ...entries.map(calendarEntry));
        list.append(item);
      }
      container.append(list);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'month-grid';
    for (const label of ['일', '월', '화', '수', '목', '금', '토']) {
      const weekday = document.createElement('div');
      weekday.className = 'weekday';
      weekday.textContent = label;
      grid.append(weekday);
    }
    const blankDays = first.getUTCDay();
    const last = new Date(first);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const cells = Math.ceil((blankDays + last.getUTCDate()) / 7) * 7;
    for (let index = 0; index < cells; index++) {
      const day = index - blankDays + 1;
      const cell = document.createElement('div');
      cell.className = 'day';
      if (day >= 1 && day <= last.getUTCDate()) {
        const date = month+'-'+String(day).padStart(2, '0');
        cell.classList.toggle('today', date === today);
        const label = document.createElement('time');
        label.dateTime = date;
        label.textContent = day;
        cell.append(label, ...(byDay.get(date) ?? []).map(calendarEntry));
      }
      grid.append(cell);
    }
    container.append(grid);
  }

  let pendingJob = fromJob ? jobId : null;
  async function load() {
    const revision = sessionRevision;
    const records = await api('records');
    if (revision !== sessionRevision) return;
    data = records;
    jobOptions.custom = data.tagOptions ?? [];
    el('signIn').hidden = true;
    el('showLogin').hidden = true;
    el('logout').hidden = false;
    el('workflowPanel').hidden = false;
    void showWorkflow();
    document.dispatchEvent(new CustomEvent('applications-changed', {detail:data.applications}));
    renderBoard();
    editorList('stages', 'stage', data.stages);
    showView();
    if (pendingJob) {
      const job = data.applications.find(record => record.job_id === pendingJob);
      editJob({id:pendingJob, company:job?.company, title:job?.title});
      pendingJob = null;
    }
  }

  function moveMonth(offset) {
    const date = new Date(month+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + offset);
    month = date.toISOString().slice(0, 7);
    renderCalendar();
  }

  document.querySelector('.views').addEventListener('click', event => {
    const button = event.target.closest('[data-view]');
    if (!button) return;
    view = button.dataset.view;
    showView();
    document.dispatchEvent(new CustomEvent('workspace-view', {detail:view}));
  });
  document.addEventListener('edit-job', event => editJob(event.detail));
  document.addEventListener('edit-documents', event => editDocuments(event.detail));
  document.addEventListener('edit-workspace-cell', event => {
    if (!data) return;
    const {anchor, job, label, field, value, values, record} = event.detail;
    const applicationField = field === 'status' || field === 'stage_label';
    async function update(payload, method = 'PATCH') {
      try {
        await api('records', method, payload);
      } catch (error) {
        if (error.message === '401') {
          signedOut();
          feedback(errorText(error),true);
        }
        throw error;
      }
    }
    async function saveValue(value, automatic = false) {
      if (applicationField) {
        if (!record && value === null) return;
        const changes = {[field]:value};
        if (!record) changes.job_id = job.id;
        await update({kind:'application',id:record?.id,changes}, record ? 'PATCH' : 'POST');
      } else {
        await update({kind:'job-field',id:job.id,changes:automatic ? {field,automatic} : {field,value}});
        document.dispatchEvent(new CustomEvent('refresh-jobs'));
      }
      await load();
      feedback('저장했습니다.');
    }
    async function setColor(label, color) {
      await update({kind:'tag-option',changes:{field,label,color}});
      jobOptions.custom = [...jobOptions.custom.filter(item => item.field !== field || item.label !== label), {field,label,color}];
      document.dispatchEvent(new CustomEvent('applications-changed', {detail:data.applications}));
      renderBoard();
    }
    if (field === 'deadline') {
      cellEditor.deadline({anchor,job,select:saveValue,automatic:() => saveValue(null,true)});
    } else {
      cellEditor.tags({anchor,label,field,value,values,select:saveValue,setColor});
    }
  });
  el('workflowPanel').addEventListener('toggle',showWorkflow);
  el('refreshWorkflow').addEventListener('click',showWorkflow);
  el('editor').addEventListener('close', () => {
    if (!editor.open) el('editorBody').replaceChildren();
  });
  el('showLogin').addEventListener('click', () => {
    el('signIn').hidden = false;
    el('login').elements.password.focus();
  });
  el('addApplication').addEventListener('click', () => openEditor('지원 기록 추가', recordEditor('application')));
  el('addStage').addEventListener('click', () => openEditor('전형·일정 추가', recordEditor('stage')));
  el('previousMonth').addEventListener('click', () => moveMonth(-1));
  el('nextMonth').addEventListener('click', () => moveMonth(1));
  el('currentMonth').addEventListener('click', () => {
    month = kstDay.format(new Date()).slice(0, 7);
    renderCalendar();
  });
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
      signedOut();
      feedback('로그아웃했습니다.');
    } catch(error) {
      feedback(errorText(error),true);
    }
  });
  api('session').then(record => {
    if (record.authenticated) return load();
    signedOut();
    if (pendingJob) el('signIn').hidden = false;
  })
    .catch(error=>{ signedOut(); feedback(errorText(error),true); });
}

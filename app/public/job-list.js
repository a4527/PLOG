{
  const form = document.getElementById('jobFilters');
  const rows = document.getElementById('jobRows');
  const status = document.getElementById('jobCount');
  const error = document.getElementById('jobError');
  const previous = document.getElementById('previousJobs');
  const next = document.getElementById('nextJobs');
  const recruitmentLabels = { open: '모집 중', closed: '마감', unknown: '미확인' };
  const date = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  let page = 1;
  let request;
  let view = 'all';
  let latest;
  let applications;

  function cell(row, content, detail) {
    const main = document.createElement('span');
    main.textContent = content;
    row.insertCell().append(main);
    if (detail) {
      const meta = document.createElement('span');
      meta.className = 'job-meta';
      meta.textContent = detail;
      main.after(meta);
    }
    return main;
  }

  function sourceLink(raw) {
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
      const link = document.createElement('a');
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'source-url';
      link.textContent = url.host + url.pathname;
      link.title = url.href;
      return link;
    } catch {
      return null;
    }
  }

  function editCell(job, label, field, value, options, record) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cell-trigger';
    button.setAttribute('aria-label', [job.company, job.title, label].join(' '));
    button.setAttribute('aria-haspopup', 'dialog');
    button.append(jobOptions.chip(value || '—', field));
    if (field === 'deadline' && job.deadlineManual) {
      const manual = document.createElement('span');
      manual.className = 'job-meta';
      manual.textContent = '수동';
      button.append(manual);
    }
    button.addEventListener('click', () => document.dispatchEvent(new CustomEvent('edit-workspace-cell', {
      detail:{anchor:button, job, label, field, value, values:options, record},
    })));
    return button;
  }

  function renderJobs(data) {
    latest = data;
    rows.replaceChildren();
    const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
    for (const [name, values] of Object.entries(data.options ?? {})) {
      const select = form.elements.namedItem(name);
      if (select) jobOptions.populate(select, values, select.value, '전체');
    }
    for (const job of data.jobs) {
      const row = rows.insertRow();
      const records = applications?.filter(record => record.job_id === job.id);
      if (records) {
        for (const [key, label, options] of [
          ['status', '지원 상태', jobOptions.statuses],
          ['stage_label', '진행 단계', jobOptions.stages],
        ]) {
          const privateCell = row.insertCell();
          for (const record of records.length ? records : [null]) {
            const value = key === 'status' ? jobOptions.applicationStatus(record?.[key]) : record?.[key];
            privateCell.append(editCell(job,label,key,value,options,record));
          }
        }
      }
      const title = cell(row, job.title, job.company);
      title.className = 'job-title';
      if (records?.length) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'job-editor-link';
        open.textContent = job.title;
        open.setAttribute('aria-label', job.title+' 지원 기록 편집');
        open.addEventListener('click', () => document.dispatchEvent(new CustomEvent('edit-job', {detail:job})));
        title.replaceChildren(open);
      }
      for (const [field, label, value] of [
        ['experience','경력 조건',job.experience], ['method','채용 방식',job.recruitmentMethod], ['platform','채용플랫폼',job.platform],
      ]) {
        row.insertCell().append(records
          ? editCell(job,label,field,value,data.options?.[field] ?? [])
          : jobOptions.chip(value || '—',field));
      }
      const deadline = job.deadlineAt ? date.format(new Date(job.deadlineAt)) : (job.deadlineDate ?? '—');
      row.insertCell().append(records
        ? editCell(job,'마감일','deadline',deadline,[]) : document.createTextNode(deadline));
      row.insertCell().append(sourceLink(job.sourceUrl) ?? document.createTextNode('—'));
      const recruitment = cell(row, recruitmentLabels[job.status],
        job.verification === 'verified' ? '원문 검증' : '원문 미확인');
      recruitment.className = 'chip';
      recruitment.dataset.tone = jobOptions.tone(recruitment.textContent);
      if (records) {
        const documents = row.insertCell();
        documents.className = 'submitted-files';
        const count = records.reduce((total, record) => total + (record.attachment_count ?? 0), 0);
        for (const record of records) {
          for (const item of record.submitted_documents ?? []) {
            const link = jobOptions.documentLink(item);
            if (link) {
              link.className = 'source-url';
              documents.append(link);
            }
          }
        }
        if (count) {
          const imported = document.createElement('span');
          imported.className = 'job-meta';
          imported.textContent = '기존 첨부 '+count+'개';
          documents.append(imported);
        }
        const add = document.createElement('button');
        add.type = 'button';
        add.textContent = records.some(record => record.submitted_documents?.length) ? '링크 관리' : '+ 링크 추가';
        add.addEventListener('click', () => document.dispatchEvent(new CustomEvent('edit-documents', {detail:job})));
        documents.append(add);
      }
    }
    previous.disabled = data.page <= 1;
    next.disabled = data.page >= totalPages;
    status.textContent = data.total ? '공고 '+data.total+'건 · '+data.page+'/'+totalPages+' 페이지' : '조건에 맞는 공고가 없습니다.';
  }

  async function loadJobs(target) {
    request?.abort();
    const current = new AbortController();
    request = current;
    const params = new URLSearchParams(new FormData(form));
    params.set('page', target);
    params.set('status', view === 'open' && document.getElementById('jobConfirmed').checked
      ? 'active' : view === 'all' ? document.getElementById('jobStatus').value : view);
    previous.disabled = next.disabled = true;
    rows.setAttribute('aria-busy', 'true');
    error.hidden = true;
    status.textContent = '공고를 불러오는 중…';
    try {
      const response = await fetchWithRetry('/api/jobs?'+params, { cache:'no-store', signal:current.signal }, {
        onRetry: () => { status.textContent = '데이터베이스를 깨우는 중입니다. 잠시만 기다려 주세요…'; },
      });
      if (!response.ok) throw new Error('공고 목록을 불러오지 못했습니다.');
      const data = await response.json();
      if (current.signal.aborted) return;
      const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
      if (target > lastPage) {
        await loadJobs(lastPage);
        return;
      }
      page = data.page;
      renderJobs(data);
    } catch (problem) {
      if (current.signal.aborted) return;
      latest = undefined;
      rows.replaceChildren();
      status.textContent = '';
      error.textContent = problem.message;
      error.hidden = false;
    } finally {
      if (!current.signal.aborted) rows.removeAttribute('aria-busy');
    }
  }

  document.addEventListener('refresh-jobs', () => loadJobs(page));
  document.addEventListener('applications-changed', event => {
    applications = event.detail;
    document.querySelectorAll('.private-column').forEach(column => { column.hidden = !applications; });
    if (latest) renderJobs(latest);
    if (request && rows.getAttribute('aria-busy') === 'true') previous.disabled = next.disabled = true;
  });
  document.addEventListener('workspace-view', event => {
    if (!['all', 'open', 'closed'].includes(event.detail) || view === event.detail) return;
    view = event.detail;
    document.getElementById('statusFilter').hidden = view !== 'all';
    document.getElementById('confirmedFilter').hidden = view !== 'open';
    document.getElementById('jobsHeading').textContent = { all:'전체 공고', open:'진행 중 공고', closed:'종료 공고' }[view];
    loadJobs(1);
  });
  document.getElementById('jobConfirmed').addEventListener('change', () => loadJobs(1));
  form.addEventListener('submit', event => { event.preventDefault(); loadJobs(1); });
  for (const input of form.elements) {
    if (input.matches('select, input[type=date]')) input.addEventListener('change', () => loadJobs(1));
  }
  previous.addEventListener('click', () => loadJobs(page - 1));
  next.addEventListener('click', () => loadJobs(page + 1));
  document.getElementById('refresh').addEventListener('click', () => loadJobs(page));
  loadJobs(1);
}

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
      link.textContent = '원문 보기';
      return link;
    } catch {
      return null;
    }
  }

  function renderJobs(data) {
    latest = data;
    rows.replaceChildren();
    const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
    for (const job of data.jobs) {
      const row = rows.insertRow();
      cell(row, job.company);
      cell(row, job.title, job.role === job.title ? null : job.role).className = 'job-title';
      cell(row, job.experience ?? '미확인',
        job.entryEligible === true ? '신입 가능' : job.entryEligible === false ? '경력 전용' : '신입 지원 미확인');
      cell(row, recruitmentLabels[job.status], job.verification === 'verified' ? '원문 검증' : '원문 미확인');
      cell(row, job.deadlineAt ? date.format(new Date(job.deadlineAt)) : (job.deadlineDate ?? '미확인'));
      const source = row.insertCell();
      source.append(sourceLink(job.sourceUrl) ?? document.createTextNode('—'));
      if (job.platform) {
        const platform = document.createElement('span');
        platform.className = 'job-meta';
        platform.textContent = job.platform;
        source.append(platform);
      }
      if (applications) {
        const records = applications.filter(record => record.job_id === job.id);
        const personal = row.insertCell();
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = records.map(record => [record.status, record.stage_label].filter(Boolean).join(' · ') || '지원 기록').join(' / ') || '지원 기록 추가';
        button.addEventListener('click', () => document.dispatchEvent(new CustomEvent('edit-job', { detail: job })));
        personal.append(button);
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
      const response = await fetch('/api/jobs?'+params, { cache:'no-store', signal:current.signal });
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

  document.addEventListener('applications-changed', event => {
    applications = event.detail;
    document.getElementById('applicationColumn').hidden = !applications;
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
  form.querySelectorAll('select').forEach(select => select.addEventListener('change', () => loadJobs(1)));
  previous.addEventListener('click', () => loadJobs(page - 1));
  next.addEventListener('click', () => loadJobs(page + 1));
  document.getElementById('refresh').addEventListener('click', () => loadJobs(page));
  loadJobs(1);
}

const jobOptions = {
  statuses: ['준비 중', '지원 완료', '면접', '합격', '불합격'],
  stages: ['대기', '서류', '코테', '과제', '1차 면접', '2차 면접'],
  custom: [],
  values(field, fallback = []) {
    return [...new Set([...fallback, ...this.custom.filter(option => option.field === field).map(option => option.label)])];
  },
  documentLink(item) {
    try {
      const url = new URL(item.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !['drive.google.com', 'docs.google.com'].includes(url.hostname)) return null;
      const link = document.createElement('a');
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.name;
      return link;
    } catch {
      return null;
    }
  },
  applicationStatus(value) {
    const status = value?.trim();
    return status && !['미지원', '미지정'].includes(status) ? value : '';
  },
  tone(value, field) {
    const option = this.custom.find(item => item.field === field && item.label === value);
    if (option) return option.color;
    if (!value) return 'neutral';
    if (['준비 중', '원티드', '잡코리아', '링커리어'].includes(value) || value.startsWith('신입')) return 'blue';
    if (['지원 완료', '합격', '서류', '사람인', '잡플래닛', '모집 중', '2년 이상'].includes(value)) return 'green';
    if (['면접', '공채', '로켓펀치', '3년 이상', '1차 면접'].includes(value)) return 'purple';
    if (['불합격', '마감', '수시', '랠릿', '2차 면접'].includes(value)) return 'red';
    if (['기업 공식', '과제', '코테', '5년 이상', '선착순'].includes(value)) return 'amber';
    return 'neutral';
  },
  chip(value, field) {
    const element = document.createElement('span');
    element.className = 'chip';
    element.dataset.tone = this.tone(value, field);
    element.textContent = value;
    return element;
  },
  populate(select, values, current, emptyLabel = '미지정') {
    if (values === this.statuses) current = this.applicationStatus(current);
    select.replaceChildren(new Option(emptyLabel, ''));
    for (const value of new Set([...values, current])) {
      if (value) select.add(new Option(value, value));
    }
    select.value = current || '';
    select.dataset.tone = this.tone(current);
  },
};

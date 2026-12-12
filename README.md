# PLOG

매일의 준비가 다음의 기회가 되도록.

PLOG는 채용시장 분석 대시보드(`/`)와 채용공고 페이지(`/jobs`)를 제공합니다. 채용공고 페이지에서 로그인하면 지원 현황과 전형 일정을 함께 관리할 수 있습니다. Vercel Node.js 함수가 Neon PostgreSQL에서 데이터를 조회합니다.

앱 코드와 Vercel 설정은 [`app/`](app/)에, 저장소 문서와 검증 도구는 [`docs/`](docs/)와 [`scripts/`](scripts/)에 있습니다.

## 개발 환경

Node.js와 Python 3.11 이상이 필요합니다. 저장소 루트에서 의존성을 설치하고 검증을 실행합니다.

```sh
npm --prefix app ci
python3 scripts/verify.py --all
```

## 문서

- [설계와 서비스 아키텍처](docs/DESIGN.md)
- [대시보드·개인 관리·자동화 API](docs/design/API.md)
- [배포·Notion 이관·예약 작업 운영](docs/RUNBOOK.md)
- [진행 현황과 다음 작업](docs/PROGRESS.md)

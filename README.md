# PLOG

매일의 준비가 다음의 기회가 되도록.

PLOG는 채용공고와 채용시장 분석을 보여주는 HTML·Chart.js 대시보드입니다. Vercel Node.js 함수가 Neon PostgreSQL에서 데이터를 조회합니다.

## 배포 환경

1. Vercel 프로젝트에서 기존 **Other** 프레임워크 프리셋과 저장소 연결을 사용합니다.
2. 연결할 Neon 브랜치에 `db/001_initial.sql`, `db/002_management_sessions.sql`, `db/003_automation_round.sql`을 순서대로 적용합니다. 기존 Notion 데이터의 이관은 [시험 이관 기록](docs/migration-plan.md)을 따릅니다.
3. 해당 환경의 서버 변수 `DATABASE_URL`에 Neon의 조회 전용 pooled 주소를 설정합니다. 개인 관리에는 `MANAGEMENT_DATABASE_URL`과 `DASHBOARD_PASSWORD`, 공고 자동화에는 `AUTOMATION_DATABASE_URL`과 `AUTOMATION_API_KEY`를 사용합니다. Preview는 개발 브랜치와 별도 시크릿을 사용합니다.
4. 배포 후 `/api/health`의 200 응답과 대시보드의 공고 목록·분석 차트를 확인합니다.

## API

- `GET /api/dashboard?scope=all|active`는 검증 공고의 통계와 확보 건수를 반환합니다. 상단 전체 건수는 이관한 전체 공고를 포함합니다.
- `GET /api/jobs`는 기업명과 직무가 기록된 공고를 한 페이지에 15건씩 반환합니다. `q`, `status`, `verification`, `eligible`, `sort`, `page`를 지원합니다. 공고 출처와 공개 공고 필드만 반환합니다.
- `GET /api/health`는 DB와 요약 View를 확인합니다.
- `/manage`는 별도 브라우저 탭에서 관리자 로그인 후 지원·전형·일정을 조회하고 수정합니다.
- `/api/automation/*`의 배치 API는 [자동화 API 명세](docs/automation-api.md)를 따릅니다.

[서비스 아키텍처](docs/plog-architecture.svg) · [진행 상황](docs/progress.md)

# 운영 절차

## Vercel 배포

1. Vercel 프로젝트의 **Settings → Build and Deployment**에서 **Other** 프리셋을 유지하고 **Root Directory**를 `app`으로 설정합니다. 이 설정은 다음 배포부터 적용됩니다. [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build#root-directory)
2. 연결할 Neon 브랜치에 `app/db/001_initial.sql`, `app/db/002_management_sessions.sql`, `app/db/003_automation_round.sql`, `app/db/004_workspace_editors.sql`을 순서대로 적용합니다. 기존 Notion 데이터의 이관은 [Notion 데이터 이관](#notion-데이터-이관)을 따릅니다.
3. 해당 환경의 서버 변수 `DATABASE_URL`에 Neon의 조회 전용 pooled 주소를 설정합니다. 개인 관리에는 `MANAGEMENT_DATABASE_URL`과 `DASHBOARD_PASSWORD`, 공고 자동화에는 `AUTOMATION_DATABASE_URL`과 `AUTOMATION_API_KEY`를 사용합니다. Preview는 개발 브랜치와 별도 시크릿을 사용합니다.
4. 배포 후 `/api/health`의 200 응답과 대시보드의 공고 목록·분석 차트를 확인합니다.

기존 DB에는 편집 기능을 배포하기 전에 `004_workspace_editors.sql`만 먼저 적용합니다. 역할이 이미 생성되어 있으면 마이그레이션이 `plog_preview_manager` 또는 `plog_prod_manager`에 옵션·수동 값 테이블의 권한을 부여합니다. 역할을 나중에 만들었으면 같은 SQL을 다시 적용합니다. 배포 후 공개 공고 목록과 관리자 셀 편집을 확인합니다.

운영 프로젝트 `career-dashboard`는 `a4527/PLOG`의 `main`을 배포한다. 소스를 교체할 때는 운영 도메인을 유지하고 배포 커밋과 별칭을 대조한다. 대시보드, 공고 목록, 관리자 인증 경계, 자동화 인증과 Notion 임베드를 확인한다. [전환 진행 현황](PROGRESS.md#남은-작업)

## 로컬 시크릿

운영과 Preview 값은 각각 `.plog-private/.env.production.local`과 `.plog-private/.env.preview.local`에 보관한다. 필요한 로컬 Node 명령에만 해당 파일을 `--env-file`로 지정한다. Preview 파일은 관리자 비밀번호와 자동화 API 키를 담는다. 배포에서 읽을 값은 해당 환경의 Vercel 환경 변수에 설정한다.

## Notion 데이터 이관

초기 스키마는 `app/db/001_initial.sql`에 있다. `app/scripts/prepare-notion-import.mjs`가 스냅샷을 읽고 `app/db/import-notion.sql`의 입력을 채워 트랜잭션에서 순서대로 실행할 SQL 배열을 만든다. 출력은 개인 지원 정보와 본문을 포함하므로 비공개 파일로 관리한다.

```sh
node app/scripts/prepare-notion-import.mjs /private/snapshot.json /private/import-statements.json
```

스냅샷에는 원본 보기의 `jobs`, `applications`, `events`, `competencyBaseline`, `technologyBaseline` 행과 페이지 ID별 `bodies`를 담는다. SQL 배열은 전체를 한 트랜잭션에서 실행해야 한다. 마지막 문장이 공고, 지원, 일정, 관계, 일치 본문의 건수를 반환한다. Notion 페이지 ID 및 관계 키를 충돌 키로 사용해 재실행 시 기존 행을 보존한다.

시험 이관의 데이터 보존 기준과 검증 결과는 [2026-12-12 작업 기록](worklogs/2026-12-12.md#notion-시험-이관)에 있다.

## 예약 작업 연결

기존 작업 `맞춤 클라우드 채용 분석`은 Asia/Seoul 기준으로 실행된다. 새 연결을 검증할 때까지 기존 작업을 유지한다. [현재 검증 상태](PROGRESS.md#현재-상태)

기존 작업은 이미 승인된 PLOG 연결을 사용할 수 있을 때만 운영 공고 조회를 한 번 시도하고 결과를 보고한다. 저장 경로는 Preview에서 인증과 재전송까지 검증했다. [계약 검증 기록](worklogs/2026-12-12.md#예약-작업-자동화-계약-검증)

### 직접 연결 검증

1. 예약 실행에서 접근 가능한 HTTP 또는 MCP 도구를 확인한다. 도구의 시크릿 저장소에 별도의 Preview 자동화 토큰을 넣는다.
2. 기존 작업 변경 전에 검증 실행에서 Preview의 `GET /api/automation/jobs?limit=1`을 호출한다. Vercel 배포 보호와 자동화 Bearer 인증을 각각 통과해야 한다.
3. 서면으로 확인된 실제 공고를 대상으로 변경 없는 기존 필드를 전달하고, 처리 결과 및 같은 `runId` 재전송 결과를 확인한다. 예시 가짜 공고는 로컬 시험 DB에서만 사용한다.
4. 예약 실행 자체에서 결과를 확인한 후 [교체용 프롬프트](operations/gpt-scheduled-task-prompt.md)를 적용한다. 실제 호출 수단이 확인될 때까지 예전 작업을 유지한다.

### ChatGPT용 PLOG MCP

- ChatGPT에는 운영 주소의 `/mcp`를 Streamable HTTP와 OAuth로 연결한다. MCP는 공고 후보 조회, 배치 저장, 실행 결과 조회를 제공한다.
- OAuth 발급자는 공고·지원 데이터와 분리된 Neon Auth 프로젝트다. 배포에는 `PLOG_MCP_AUTH_ISSUER`, `PLOG_MCP_RESOURCE`, `PLOG_MCP_USER_ID`를 지정한다. 허용된 계정과 일치하는 OAuth 토큰만 공고 도구를 호출할 수 있다.
- 처음 연결할 때 `/auth/setup`에서 이메일 로그인으로 연결 ID를 확인한다. 운영자 등록 후 `/auth/setup`은 닫히고, OAuth 관리 화면에서 새 계정 생성을 끈다.
- `PLOG_MCP_WRITES_ENABLED=true`는 인증된 조회가 확인된 배포에 설정한다. 환경 변수 변경은 새 배포에 적용된다. 예약 작업은 인증된 쓰기 호출이 확인된 뒤 전환한다.

커스텀 GPT의 Actions는 별도의 GPT 실행 방식이다. ChatGPT 예약 작업 문서에는 GPTs가 지원되지 않는다고 명시돼 있다. [ChatGPT 예약 작업 문서](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt)

### 중계 경로

예약 실행에 인증 도구가 없으면 결과를 계약과 같은 JSON 파일로 출력한다. 로컬의 신뢰된 실행 환경에서 아래 중계 스크립트를 사용한다. 키는 운영 환경의 시크릿 저장소에서 읽고 프롬프트나 JSON에는 포함하지 않는다. Preview 보호에는 인가된 Vercel Trusted Sources 토큰을 별도 환경 변수로 전달할 수 있다.

```sh
node app/scripts/send-automation-batch.mjs /private/verified-jobs.json
```

필요한 환경 변수는 `PLOG_AUTOMATION_ORIGIN`과 `AUTOMATION_API_KEY`다. 보호된 Preview에서 Trusted Sources를 사용할 때는 `PLOG_VERCEL_TRUSTED_TOKEN`을 추가한다. HTTP 오류나 부분 실패 시 종료 코드가 0이 아니며 응답에서 실패한 인덱스를 확인할 수 있다.

# 운영 절차

## Neon 초기 설정

1. Neon에서 PLOG에 사용할 프로젝트와 DB를 만듭니다. 소유자 역할의 직접 연결에서 [DB SQL](../app/db/)의 `001_initial.sql`, `002_management_sessions.sql`, `003_automation_round.sql`, `004_workspace_editors.sql`, `005_automation_workflow.sql`을 번호순으로 적용합니다. 새 DB에서는 샘플 공고 없이 시작할 수 있습니다. 기존 Notion 기록을 가져오려면 [이관 절차](#notion-데이터-이관)를 따릅니다.
2. 같은 연결에서 [setup-roles.sql](../app/db/setup-roles.sql)을 실행해 `plog_prod_reader`, `plog_prod_manager`, `plog_prod_automation` 역할과 권한을 설정합니다. 연결 암호는 대화형 `psql`의 `\password <역할명>`으로 각각 지정합니다.
3. Neon의 **Connect**에서 해당 브랜치, DB, 역할을 하나씩 선택하고 **Pooling**을 켠 앱용 연결 문자열을 준비합니다. 아래 Vercel 환경 변수 표에 맞춰 역할별 주소를 입력합니다. [Neon 연결 방법](https://neon.com/docs/connect/connect-from-any-app)

Preview를 연결할 경우에는 별도 개발 브랜치와 별도 시크릿을 사용합니다. `plog_preview_*` 역할명을 사용한다면 적용 전에 역할 설정 SQL의 `plog_prod_*` 이름을 대응하는 `plog_preview_*` 이름으로 바꿉니다.

## Vercel 배포

1. Vercel에서 **New Project**를 선택하고 GitHub 포크를 가져옵니다. **Framework Preset**은 **Other**, **Root Directory**는 `app`, 운영 브랜치는 `main`으로 설정합니다. 빌드 명령은 [app/vercel.json](../app/vercel.json)의 `npm run build`를 사용합니다. [Vercel GitHub 연동](https://vercel.com/docs/git/vercel-for-github) · [빌드 설정](https://vercel.com/docs/builds/configure-a-build)
2. **Environment Variables**에 해당 환경 값을 등록합니다.

   | 변수 | 값 |
   | --- | --- |
   | `DATABASE_URL` | 공개 조회 역할의 pooled 연결 주소 |
   | `MANAGEMENT_DATABASE_URL` | 관리자 역할의 pooled 연결 주소 |
   | `DASHBOARD_PASSWORD` | `/jobs`의 관리자 비밀번호 |
   | `AUTOMATION_DATABASE_URL` | 공고 자동화 역할의 pooled 연결 주소 |
   | `AUTOMATION_API_KEY` | [HTTP 자동화](design/API.md#공고-자동화) 또는 JSON 중계에 쓸 Bearer 키 |

3. 배포 후 `/api/health`의 200 응답, 대시보드와 공고 목록, `/jobs`의 관리자 로그인을 확인합니다. 환경 변수 변경은 재배포로 반영합니다. [Vercel 환경 변수 관리](https://vercel.com/docs/environment-variables/managing-environment-variables)

기존 DB 업데이트에서는 아직 적용하지 않은 번호가 붙은 SQL을 새 앱 배포 전에 적용합니다. 역할이 이미 생성되어 있으면 `004_workspace_editors.sql`이 `plog_preview_manager` 또는 `plog_prod_manager`에 옵션·수동 값 테이블 권한을 부여합니다. 역할을 나중에 만들었으면 [역할 설정](#neon-초기-설정)을 따릅니다.

운영 프로젝트 `career-dashboard`는 `a4527/PLOG`의 `main`을 배포합니다. 소스를 교체할 때는 기존 운영 도메인을 유지하고 배포 커밋과 도메인 별칭을 대조합니다. 분석 차트, 관리자 인증, 자동화 인증과 Notion 임베드를 확인합니다. [전환 진행 현황](PROGRESS.md#다음-세션-시작점)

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

1. 아래 [ChatGPT용 PLOG MCP](#chatgpt용-plog-mcp)를 설정한 후, 일반 ChatGPT 대화에서 PLOG 앱의 공고 조회를 한 번 실행합니다.
2. [새 설치용 프롬프트](operations/gpt-scheduled-task-prompt.md#새-설치용-템플릿)를 복사해 실행 시간, 시간대, 지역, 직무를 바꾸고 예약 작업을 생성합니다. 예약 작업에서 PLOG 도구를 사용할 수 있는지 첫 실행으로 확인합니다.
3. 기존 공고가 있으면 공고 ID만 담은 배치로 변경 없음 1건을 확인할 수 있습니다. 빈 DB라면 이 확인을 건너뛰고 원문을 검증한 첫 실제 배치의 결과를 재조회합니다. 예약 실행 결과에 기록된 `runId`를 PLOG 저장 결과와 대조합니다.
4. 커스텀 앱 연결이나 예약 실행 도구를 사용할 수 없는 계정·워크스페이스에서는 [JSON 중계](#중계-경로)를 사용합니다. [ChatGPT 커스텀 MCP 앱 연결](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) · [ChatGPT 예약 작업](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt)

기존 운영 작업은 `맞춤 클라우드 채용 분석`이며 Asia/Seoul 기준으로 실행됩니다. 기존 연결을 유지보수할 때는 [현재 검증 상태](PROGRESS.md#현재-상태)와 [운영용 프롬프트](operations/gpt-scheduled-task-prompt.md)를 확인합니다.

### 중단 복구 모드

1. 개발 DB에 [005_automation_workflow.sql](../app/db/005_automation_workflow.sql)을 적용합니다. 마이그레이션이 자동화 역할에 큐 접근 권한을, 관리자에게는 집계 뷰 조회 권한만 부여합니다.
2. `PLOG_WORKFLOW_ENABLED=true`로 개발 배포를 다시 만들고 ChatGPT 앱의 도구 목록을 새로고침합니다. 기존 `PLOG_MCP_WRITES_ENABLED` 설정도 사용합니다. 예약 모드로 전환하기 전에 개발 연결에서 후보 기록, 실행권 만료 후 복구, 저장 결과 재조회를 확인합니다.
3. 운영에는 DB 마이그레이션을 먼저 적용합니다. 새 배포에서 관리자 현황과 MCP 도구를 확인한 뒤 기존 예약 한 개의 프롬프트를 [복구 모드 템플릿](operations/gpt-scheduled-task-prompt.md#중단-복구-모드)으로 바꿉니다. 예약은 Asia/Seoul 기준 시간별 실행을 사용합니다. PLOG 운영에서는 08:50~21:50에 매시간 50분에 실행하고 검색 회차는 08:00·13:00·19:00에 열립니다. 19시 이후 처리할 다음 실행도 확보합니다.
4. 일시 중지할 때는 예약을 멈추거나 플래그를 끄고 재배포합니다. 작업 이력은 유지됩니다. 처리 불가 건과 이전 날짜 미완료 건은 로그인 후 채용공고의 **공고 수집 작업 현황**에서 확인합니다.

### 증분 수집 전환

- 기존 `005_automation_workflow.sql`이 적용된 환경에서 별도 DB 마이그레이션이나 유료 서비스를 추가하지 않는다. 검증된 PR을 병합하고 운영 배포와 MCP 응답을 확인한 뒤 동일한 예약의 프롬프트만 교체한다.
- 첫 `claim_job_task`는 과거 검색 회차/일일 재검증 및 확인된 중복 후보를 `skipped`로 정리한다. 살아 있는 실행권은 취소하지 않는다. 과거 오류와 사유는 결과에 남는다. 실질적으로 접근할 수 없는 신규 후보는 `blocked`에 남고 7일 이상 지난 뒤 검색에서 재발견되면 재시도할 수 있다.
- `v_jobs`의 마감일에 따른 표시 상태를 사용하므로 기존 공고에 매일 쓰지 않는다. 마감일 전 조기 종료, 연장은 자동으로 보장하지 않는다. 마감일 없는 검증 공고는 상태와 마감만 주 1회 확인한다.
- 전환 검증: 상태 초기화와 검색 회차 3개, 신규 후보 중복 제외, 기존 고정 마감 공고의 재검증 미생성, 과거 미완료/처리 불가 건수, 공개 대시보드의 DB 집계를 전후 대조한다. 다른 모집 회차의 플랫폼 공고 ID를 합치지 않는다.

### Preview HTTP API 검증

1. Preview 자동화 API 키와 Vercel 배포 보호에 필요한 인증을 실행 도구의 시크릿 저장소에 설정한다.
2. Preview의 `GET /api/automation/jobs?limit=1`로 공고 ID를 가져온다. Vercel 배포 보호와 자동화 Bearer 인증을 각각 통과해야 한다.
3. 해당 ID만 포함한 항목 한 건을 `POST /api/automation/jobs/upsert`로 보내고 `GET /api/automation/runs/{runId}`로 변경 없음 1건을 확인한다. 같은 요청을 같은 `runId`로 재전송해 집계가 일치하는지 확인한다. 예시 공고는 로컬 시험 DB에서만 사용한다.

### ChatGPT용 PLOG MCP

1. 앱 DB와 분리된 Neon 프로젝트에서 **Neon Auth**를 활성화합니다. Vercel 운영 origin을 신뢰 도메인에 추가하고 이메일 매직 링크를 켭니다. OAuth Provider를 켜고 로그인 페이지를 `<운영 주소>/auth/sign-in`, 동의 페이지를 `<운영 주소>/auth/consent`, 보호 리소스를 `<운영 주소>/mcp`로 설정합니다. ChatGPT의 앱 설정에서 Client ID Metadata Documents(CIMD)를 사용한다면 Neon OAuth Provider에서도 해당 기능을 허용합니다. [Neon OAuth Provider CLI 문서](https://neon.com/docs/cli/neon-auth) · [ChatGPT MCP의 OAuth 등록 방식](https://developers.openai.com/plugins/build/auth)
2. Vercel의 운영 환경에 `PLOG_MCP_AUTH_ISSUER`에는 Neon Auth 발급자 URL을 끝 슬래시 없이, `PLOG_MCP_RESOURCE`에는 보호 리소스와 동일한 전체 `/mcp` URL을 설정합니다. 이 단계에서는 `PLOG_MCP_USER_ID`를 비워 두고 재배포합니다.
3. `<운영 주소>/auth/setup`에서 사용할 이메일로 로그인해 연결 ID를 확인합니다. Vercel에 그 값을 `PLOG_MCP_USER_ID`로 등록하고 재배포합니다. 연결 ID가 설정되면 초기 설정 페이지가 닫힙니다. 운영자 계정 설정이 끝나면 Neon Auth에서 새 계정 생성을 끕니다.
4. ChatGPT 웹의 **워크스페이스 설정 → 앱**에서 커스텀 MCP 앱을 만듭니다. 커스텀 MCP의 쓰기 지원은 Business 및 Enterprise/Edu 워크스페이스 설정과 권한을 확인합니다. 앱 이름을 **PLOG**, 전송 방식을 **Streamable HTTP**, 서버 URL을 운영 주소의 `/mcp`, 인증을 **OAuth**로 설정합니다. 앱을 연결하고 방금 등록한 계정으로 로그인·동의합니다. 앱 생성·게시 가능 여부는 워크스페이스 설정에 따릅니다.
5. ChatGPT의 일반 대화에서 연결한 앱의 `list_jobs`를 호출하고, 조회가 확인되면 운영의 `PLOG_MCP_WRITES_ENABLED=true`를 설정한 후 재배포합니다. `upsert_job_batch`로 저장한 결과는 `get_job_batch_result`로 다시 확인합니다. [MCP 도구 계약](design/API.md#chatgpt용-mcp)

### 중계 경로

예약 실행에 인증 도구가 없으면 결과를 계약과 같은 JSON 파일로 출력한다. 로컬의 신뢰된 실행 환경에서 아래 중계 스크립트를 사용한다. 키는 운영 환경의 시크릿 저장소에서 읽고 프롬프트나 JSON에는 포함하지 않는다. Preview 보호에는 인가된 Vercel Trusted Sources 토큰을 별도 환경 변수로 전달할 수 있다.

```sh
node app/scripts/send-automation-batch.mjs /private/verified-jobs.json
```

필요한 환경 변수는 `PLOG_AUTOMATION_ORIGIN`과 `AUTOMATION_API_KEY`다. 보호된 Preview에서 Trusted Sources를 사용할 때는 `PLOG_VERCEL_TRUSTED_TOKEN`을 추가한다. HTTP 오류나 부분 실패 시 종료 코드가 0이 아니며 응답에서 실패한 인덱스를 확인할 수 있다.


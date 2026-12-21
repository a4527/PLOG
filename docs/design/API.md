# API

## 대시보드와 개인 관리

- `GET /api/dashboard?scope=all|active`는 검증 공고의 통계와 확보 건수를 반환합니다. 상단 전체 건수는 이관한 전체 공고를 포함합니다.
- `GET /api/jobs`는 기업명과 직무가 기록된 공고를 한 페이지에 15건씩 반환합니다. `q`, `status`, `verification`, `eligible`, `sort`, `page`를 지원합니다. 열 필터는 `experience`, `method`, `platform`으로 표시값의 일치 여부를, `deadline`으로 한국시간 기준 마감 날짜(`YYYY-MM-DD`)를 조회합니다. 응답의 `options`는 페이지 나누기 전의 경력 조건·채용 방식·대표 플랫폼 선택지를 제공합니다. 공고 출처와 공개 공고 필드만 반환합니다.
- `GET /api/health`는 DB와 요약 View를 확인합니다.
- `/jobs`에서 관리자 로그인 후 지원·전형·일정을 조회하고 수정합니다. 기존 `/manage` 주소는 `/jobs`로 이동합니다.
- `/api/manage/session`은 세션 확인(`GET`), 로그인(`POST`), 로그아웃(`DELETE`)을 처리합니다.
- `/api/manage/records`는 관리자 세션을 확인한 뒤 지원·전형 기록을 조회(`GET`), 생성(`POST`), 수정(`PATCH`)합니다. 세션이 없으면 401을 반환합니다.

- 지원 응답의 `submitted_documents`는 관리자에게만 내려가는 Google Drive 링크 목록입니다. `kind: "document"`의 `POST`는 `changes.job_id`와 `changes.document: {name, url}`을 받습니다. `PATCH`는 지원 기록 `id`와 함께 `changes.document`를 저장하거나 `changes.remove`의 링크 ID를 삭제합니다. 같은 지원 기록에 같은 URL을 다시 저장하면 이름을 갱신합니다.

- 관리자 응답의 `tagOptions`를 사용해 태그의 이름과 색상을 표시합니다. `PATCH /api/manage/records`에서 `kind: "tag-option"`은 `changes: {field, label, color}`로 옵션을 저장하고, `kind: "job-field"`는 공고 `id`와 `changes: {field, value}`로 공고의 표시값을 수정합니다.
- 마감일 편집의 `field`는 `deadline`입니다. `value: {date, at}`에서는 날짜와 시각 중 하나만 값이 있으며, `value: null`은 날짜 지우기, `automatic: true`는 수집한 마감일로 복귀를 의미합니다. 공개 목록의 `deadlineManual`은 수동 적용 여부입니다.

## 공고 자동화

HTTP 자동화 API에는 `Authorization: Bearer <AUTOMATION_API_KEY>`를 사용한다. HTTP API와 [MCP](#chatgpt용-mcp)는 공고·분류·출처와 수신 이력에만 접근하는 자동화 DB 역할을 공유한다.

| 메서드·경로 | 동작 |
|---|---|
| `GET /api/automation/jobs` | 재검증 후보를 ID 순으로 반환한다. `status`, `verifiedBefore`, `after`, `limit`을 지원한다. 다음 페이지는 `nextCursor`를 `after`로 보낸다. |
| `POST /api/automation/jobs/upsert` | 최대 50건을 처리한다. 성공과 부분 실패는 200, 전건 실패는 422, 동일 실행 ID에 다른 요청은 409다. |
| `POST /api/automation/jobs/close-expired` | 한국시간 기준 마감된 공고를 처리하고 건수를 반환한다. 날짜만 있는 공고는 그날 종료 뒤에 처리한다. |
| `GET /api/automation/runs/{runId}` | 해당 실행에 기록된 요약 및 항목별 오류를 반환한다. 기록이 없으면 404를 반환한다. |

등록 시 기업명·제목·유효한 HTTP(S) 출처가 필요하다. 수정은 `jobId` 또는 일치하는 출처를 사용한다. 같은 출처가 여러 행과 일치하면 확인된 `jobId`가 필요하다. 별도 모집 회차를 알고 있는 경우 `recruitmentRound`를 사용한다. 정확한 마감 시각은 UTC 오프셋을 포함하고, 날짜만 확인한 경우에는 `YYYY-MM-DD`를 보낸다. 원문 검증 상태를 `verified`로 보낼 때 적어도 한 출처의 `verifiedAt`이 필요하다.

부분 수정에서 누락·NULL·빈 배열은 기존 값을 유지한다. 추가 태그를 합치며 같은 역량은 필수 > 우대 > 기타를 유지한다. 기존 검증 시각보다 오래된 증거가 포함된 수정은 `unchanged`로 반환한다. 배치 수신 단계에서 거절된 항목은 개별 롤백한다.

네트워크 오류로 결과를 받지 못했으면 같은 `runId`로 상태를 먼저 조회한다. 기록이 없으면 같은 요청을 다시 보낸다. 처리된 배치에서 실패 항목을 수정했으면 해당 항목만 새 `runId`로 보낸다.

### 예시

아래는 계약 설명용 데이터다. 테스트는 로컬 시험 DB에서만 실행한다.

```json
{
  "schemaVersion": "1.0",
  "runId": "contract-example-20270115",
  "jobs": [
    {
      "companyName": "예시 기업",
      "title": "Cloud Engineer",
      "roleName": "Cloud Engineer",
      "experienceType": "entry",
      "entryEligible": true,
      "deadline": "2027-01-15",
      "recruitmentStatus": "open",
      "verificationStatus": "verified",
      "sources": [
        {
          "platform": "기업 공식",
          "externalId": "example-001",
          "url": "https://example.invalid/job/001",
          "verifiedAt": "2027-01-01T09:00:00+09:00"
        }
      ]
    }
  ]
}
```

부분 성공 결과 예시는 다음과 같다.

```json
{
  "success": true,
  "status": "partial",
  "runId": "batch-20270115-01",
  "summary": { "received": 2, "inserted": 1, "updated": 0, "unchanged": 0, "rejected": 1 },
  "errors": [
    { "index": 1, "code": "INVALID_JOB", "message": "공고 필드 또는 URL 형식을 확인해 주세요." }
  ]
}
```

[HTTP API의 OpenAPI 스키마](automation-openapi.yaml) · [예약 작업 연결 절차](../RUNBOOK.md#예약-작업-연결)

## ChatGPT용 MCP

`/mcp`는 세션 없는 Streamable HTTP의 `POST` 요청을 받는다. `GET /.well-known/oauth-protected-resource/mcp`는 리소스 URL, Neon Auth 발급자, OAuth 범위(`openid`, `offline_access`)를 공개한다. 연결 화면은 `/auth/sign-in`과 `/auth/consent`에서 제공한다.

도구 호출에는 OAuth Bearer 액세스 토큰을 보낸다. Vercel 함수는 발급자의 공개 키로 EdDSA 서명을 검증하고, 발급자·`/mcp` 리소스·허용 계정·만료·`openid` 범위를 확인한다. 인증 실패는 401을 반환한다.

| 도구 | 입력과 결과 |
|---|---|
| `list_jobs` | HTTP 목록과 같은 필터를 받는다. `limit`은 문자열로 전달하고, 반환된 `nextCursor`를 다음 `after`에 넣는다. |
| `upsert_job_batch` | `schemaVersion: "1.0"`, `runId`, 공고 1~50건을 받는다. MCP 입력 검증은 배치 전체와 각 공고 필드의 형식을 검사한다. 저장 단계의 결과는 HTTP 배치와 같은 `summary`와 `errors`를 반환한다. 쓰기 기능이 꺼져 있거나 같은 실행 ID에 다른 요청이 들어오면 도구 오류를 반환한다. |
| `get_job_batch_result` | `runId`로 저장된 배치 결과를 반환한다. 기록이 없으면 도구 오류를 반환한다. |


### 예약 작업 복구 도구

`PLOG_WORKFLOW_ENABLED=true`에서 기존 OAuth 경로로 제공한다. 편집에는 기존 MCP 쓰기 설정도 필요하다.

| 도구 | 입력과 결과 |
| --- | --- |
| `get_daily_run_status` | 입력 없이 당일 상태와 이전 날짜 미완료 집계를 조회한다. |
| `claim_job_task` | 입력 없이 당일 검색 회차를 보장하고 중복·정책 변경 작업을 정리한 뒤 검색, 신규 후보, 마감일 미확인 공고의 주간 상태 확인 순으로 실행 가능한 작업 하나를 반환한다. 작업이 없으면 `task: null`이다. |
| `checkpoint_job_task` | `taskId`, `leaseToken`, `checkpoint`를 받는다. `search`는 검증된 출처와 다른 작업에 없는 후보 URL만 기록한다. 응답에 `added`, `duplicates` 건수가 추가된다. `finish_search`는 마지막 후보와 근거를 저장하고 검색을 끝낸다. `retry`는 오류 코드와 재시도를 기록하고 `skip`은 제외 사유와 근거를 기록한다. `prepare`는 검증된 공고 한 건과 백엔드 발급 `runId`를 고정한다. `existing`의 `targetKey: status:<jobId>`는 jobId, recruitmentStatus, deadline, verificationStatus, sources만 허용한다. |
| `persist_job_task` | `taskId`와 `leaseToken`으로 고정 요청을 저장한다. 작업 처리와 기존 `ingestion_runs` 결과가 한 트랜잭션에 기록된다. 응답을 놓치면 `get_job_batch_result`를 사용한다. |

관리자 전용 `GET /api/manage/workflow`는 당일 진행 건수, 이전 날짜 미완료 건수와 실패 사유별 집계를 반환한다. 후보 URL이나 배치 본문은 포함하지 않는다.


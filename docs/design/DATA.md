# 데이터 모델

정확한 테이블, 제약, 조회용 뷰는 [SQL 마이그레이션](../../app/db/)을 기준으로 한다.

## 저장소

| 데이터 | 주요 테이블과 용도 |
| --- | --- |
| 채용공고 | `companies`, `job_postings`, `job_sources`에 기업, 공고, 원문 출처를 저장한다. 역량과 기술은 공고별 태그로 연결한다. |
| 개인 관리 | `applications`, `application_stages`, `stage_application_links`에 지원 기록, 전형 일정과 관계를 저장한다. 제출 서류는 지원 기록의 JSON 메타데이터에 `submitted_documents`로 파일명과 Drive 링크를 보관한다. |
| 관리자 인증 | `management_sessions`, `management_login_windows`에 세션과 로그인 시도 정보를 저장한다. |
| 자동화 실행 | `ingestion_runs`에 `runId`별 요청 해시와 처리 결과를 보관한다. [자동화 API 계약](API.md#공고-자동화) |
| 셀 편집 | `workspace_tag_options`에 열별 태그 색을, `job_manual_values`에 공개 공고의 수동 표시값을 보관한다. |
| 수집 복구 | `daily_runs`에 KST 날짜를, `job_tasks`에 예약 시각·중복 키·실행권·고정 저장 요청과 결과를 저장한다. |

## 접근 패턴

- 증분 수집에서는 기존 `job_tasks` 스키마를 유지한다. `existing`의 `status:<jobId>` 키는 마감일 미확인 공고의 주간 상태 확인이다. 과거 검색·재검증과 확인된 중복 후보는 `skipped`로 기록하되 기존 오류·고정 요청과 결과를 보존한다. 실제 실패 중인 유일한 신규 후보는 삭제하지 않는다.

- 마감일·경력 조건·채용 방식·플랫폼의 수동 값은 수집 원본과 분리한다. 마감일은 목록·지원 가능 집계·일정이 같은 적용값을 사용하고, 자동화 조회는 수집 원본 날짜를 제공한다. 수동 마감일이 있는 공고는 자동 만료 마감에서 제외한다.
- 수집 작업은 공고 자동화 역할만 변경한다. 관리자 역할은 `v_daily_workflow`, `v_workflow_backlog`, `v_workflow_failures` 집계만 조회하며 공개 조회 역할에는 권한을 주지 않는다.
- 공개 조회 역할은 공고 목록과 통계에 필요한 데이터만 읽는다. 공개 집계에는 `v_job_summary` 등 SQL 뷰를 사용한다.
- 관리자 역할은 지원·일정·세션을 관리한다. HTTP API와 MCP는 공고·분류·출처와 수신 이력에 접근하는 자동화 역할을 공유한다. 같은 DB에 연결한 두 인터페이스의 `runId`는 같은 실행 이력을 가리킨다. 공고 변경과 배치 결과는 같은 트랜잭션에서 커밋한다.
- ChatGPT 연결에 필요한 OAuth 계정과 승인 상태는 별도 Neon Auth 프로젝트에서 관리한다. PLOG 관리 화면 세션은 앱 DB의 `management_sessions`를 사용한다.
- Notion 이관은 원본 페이지 ID와 관계 키를 사용한다. 같은 URL을 공유하거나 기업명이 누락된 기존 공고는 이관 기록에 따라 보존했다. [이관 절차](../RUNBOOK.md#notion-데이터-이관) · [검증 기록](../worklogs/2026-12-12.md#notion-시험-이관)


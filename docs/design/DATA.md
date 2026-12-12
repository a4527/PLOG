# 데이터 모델

정확한 테이블, 제약, 조회용 뷰는 [SQL 마이그레이션](../../app/db/)을 기준으로 한다.

## 저장소

| 데이터 | 주요 테이블과 용도 |
| --- | --- |
| 채용공고 | `companies`, `job_postings`, `job_sources`에 기업, 공고, 원문 출처를 저장한다. 역량과 기술은 공고별 태그로 연결한다. |
| 개인 관리 | `applications`, `application_stages`, `stage_application_links`에 지원 기록, 전형 일정과 관계를 저장한다. 제출 서류는 지원 기록의 JSON 메타데이터에 `submitted_documents`로 파일명과 Drive 링크를 보관한다. |
| 관리자 인증 | `management_sessions`, `management_login_windows`에 세션과 로그인 시도 정보를 저장한다. |
| 자동화 실행 | `ingestion_runs`에 배치 처리 이력을 기록한다. 키와 처리 규칙은 [자동화 API 계약](API.md#공고-자동화)을 따른다. |

## 접근 패턴

- 공개 조회 역할은 공고 목록과 통계에 필요한 데이터만 읽는다. 공개 집계에는 `v_job_summary` 등 SQL 뷰를 사용한다.
- 관리자 역할은 지원·일정·세션을 관리한다. 자동화 역할은 공고·분류·출처와 수신 이력을 처리한다.
- Notion 이관은 원본 페이지 ID와 관계 키를 사용한다. 같은 URL을 공유하거나 기업명이 누락된 기존 공고는 이관 기록에 따라 보존했다. [이관 절차](../RUNBOOK.md#notion-데이터-이관) · [검증 기록](../worklogs/2026-12-12.md#notion-시험-이관)

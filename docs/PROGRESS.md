# PLOG 진행 현황

2026-12-21 기준

## 다음 세션 시작점

- 신규 공고 중심 증분 수집 변경을 작성했다. 운영 배포, 예약 프롬프트 전환, 첫 claim의 큐 정리 및 대시보드 대조는 확인 후 운영 기록에 남긴다. [전환 절차](RUNBOOK.md#증분-수집-전환)

- 예약 작업 복구 모드를 운영에 활성화했다. 14:50 KST 첫 회차는 ChatGPT에서 복구 도구 네 개를 볼 수 없어 종료했다. 앱 도구 새로고침 후 일반 ChatGPT 대화의 `get_daily_run_status` 응답을 운영 Neon과 대조했다. 12월 13일 전환일의 기존 배치와 복구 기록은 따로 대조한다. 12월 14일은 08:50 KST 이후 당일 작업과 3개 검색 회차의 생성, 저녁 회차 이후 완료 상태와 저장 결과를 확인한다. [활성화 절차](RUNBOOK.md#중단-복구-모드)

1. 운영 관리자 역할 `plog_prod_manager`의 `applications.legacy_properties` 열에 필요한 INSERT·UPDATE 권한을 승인 후 보완한다. 로그인 후 공고 한 건의 제출 서류 링크를 추가·재조회·삭제해 운영에서 확인한다. 권한 기준은 [초기 역할 설정](RUNBOOK.md#neon-초기-설정)에 있다.
2. 다른 계정의 Vercel 프로젝트와 OAuth 연결이 필요한 경우 신규 설치 안내 절차를 재검증한다. Neon 역할 설정은 로컬 PostgreSQL에서 검증했다.
3. DB가 절전된 뒤 운영 `/`와 `/jobs`를 열어 "데이터베이스를 깨우는 중입니다" 안내 뒤 데이터가 표시되는지 확인한다. [문제 해결 기록](TROUBLESHOOTING.md#오랜만에-접속하면-대시보드공고-목록을-불러오지-못한다)
4. Notion의 기존 대시보드 임베드와 운영 로그인 후 태그·마감 편집을 확인한다. 기존 Notion DB 정리는 운영 데이터·통계 대조와 사용자 승인 이후 진행한다.

## 현재 상태

| 영역 | 상태 |
|---|---|
| GitHub | `origin/main`에 예약 복구 커밋 `b60d9a0`, cold start 재시도 `2dceb2d`, API 문서 보완 `d89a3ff`와 남은 문서 정리를 반영했다. |
| Neon 개발 | `plog-migration-dev`에서 공고 열 필터를 조회했고, 운영 배포 전 `004_workspace_editors.sql`과 `005_automation_workflow.sql`을 각각 롤백되는 트랜잭션으로 시험했다. |
| Neon 운영 | `production`에 `004_workspace_editors.sql`과 `005_automation_workflow.sql`을 적용했다. 작업 데이터는 자동화 역할이 갱신하고 관리자 역할은 집계 뷰를 읽는다. |
| Vercel 운영 | `career-dashboard`가 `b60d9a0`을 복구 플래그를 켠 상태로 재배포했다. 이후 `main` 푸시로 cold start 재시도 스크립트가 운영에서 제공되는 것을 확인했다. 공개 공고 API의 200 응답과 비로그인 작업 현황 API의 401 응답을 확인했다. [운영 URL](https://career-dashboard-five-psi.vercel.app/) |
| GPT 예약 작업 | 기존 맞춤 클라우드 채용 분석 예약 한 개에 복구 프롬프트를 적용했다. 08:50~21:50 KST 매시간 실행하며 백엔드는 08:00·13:00·19:00 검색 회차를 관리한다. |
| Git 훅 | 이 저장소는 `.githooks`를 사용한다. 이번 커밋·푸시에서 Gitleaks 검사가 실행됐다. |

[12월 13일 작업·검증 기록](worklogs/2026-12-13.md) · [이관 기록](worklogs/2026-12-12.md) · [서비스 설계](DESIGN.md)


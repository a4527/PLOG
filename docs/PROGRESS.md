# PLOG 진행 현황

2026-12-13 기준

## 다음 세션 시작점

- 예약 작업 복구 구현은 개발 앱에서 마이그레이션, MCP 도구 노출, 실제 예약 재실행을 확인한 후 운영에 적용한다. [활성화 절차](RUNBOOK.md#중단-복구-모드)

1. 운영 관리자 역할 `plog_prod_manager`의 `applications.legacy_properties` 열에 필요한 INSERT·UPDATE 권한을 승인 후 보완한다. 로그인 후 공고 한 건의 제출 서류 링크를 추가·재조회·삭제해 운영에서 확인한다. 권한 기준은 [초기 역할 설정](RUNBOOK.md#neon-초기-설정)에 있다.
2. 신규 설치 안내 커밋 `72ebc6a`와 작업 마무리 문서를 검토해 반영한다. Neon 역할 설정은 로컬 PostgreSQL에서 검증했고, 별도 계정의 새 Vercel 프로젝트와 OAuth 연결은 미검증 상태다.
3. Notion의 기존 대시보드 임베드와 운영 로그인 후 태그·마감 편집을 확인한다. 기존 Notion DB 정리는 운영 데이터·통계 대조와 사용자 승인 이후 진행한다.

## 현재 상태

| 영역 | 상태 |
|---|---|
| GitHub | `origin/main` 최신 확인 커밋은 `2fd4538`이다. 문서 커밋 `72ebc6a`는 로컬 `docs/self-hosting-readme`에 있다. |
| Neon 개발 | `plog-migration-dev`에서 공고 열 필터를 조회했고, 운영 배포 전 `004_workspace_editors.sql`을 롤백되는 트랜잭션으로 시험했다. |
| Neon 운영 | `production`에 `004_workspace_editors.sql`을 적용했다. 관리자만 새 편집 테이블에 쓸 수 있음을 확인했다. |
| Vercel 운영 | `career-dashboard`가 `2fd4538`을 배포했다. 대시보드와 별도 채용공고 페이지, 색상 태그·마감일 편집 코드, 공개 API의 200 응답과 비로그인 관리 API의 401 응답을 확인했다. [운영 URL](https://career-dashboard-five-psi.vercel.app/) |
| GPT 예약 작업 | 전환 이후 12월 12일 19:03 KST에 검증 배치 변경 없음 1건과 실제 공고 등록 1건이 운영 Neon에 기록된 것을 확인했다. 첫 검증 이후의 전체 예약 실행을 대조하지는 않았다. |
| Git 훅 | 이 저장소는 `.githooks`를 사용한다. 이번 커밋·푸시에서 Gitleaks 검사가 실행됐다. |

[12월 13일 작업·검증 기록](worklogs/2026-12-13.md) · [이관 기록](worklogs/2026-12-12.md) · [서비스 설계](DESIGN.md)

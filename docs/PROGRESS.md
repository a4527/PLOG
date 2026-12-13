# PLOG 진행 현황

2026-12-12 기준

## 다음 세션 시작점

- 운영 관리자 역할의 `applications.legacy_properties` 쓰기 권한을 확인했다. 현재 해당 열의 INSERT·UPDATE 권한이 없어 Drive 링크 저장 경로를 운영에서 확인하기 전에 권한을 보완해야 한다. 참고 SQL은 [초기 역할 설정](RUNBOOK.md#neon-초기-설정)에 있다.

- `feature/recruitment-table-controls`의 열 필터·개인 상태 선택·지원 보드 개편을 검토한다.

- 채용공고 화면 개편은 `feature/recruitment-workspace`에서 검증한다. 운영 배포 후 공개 목록과 세션 기반 지원·일정 보기를 확인한다.
- Vercel 운영 배포는 `a4527/PLOG`의 `main`에서 빌드하며 기존 운영 URL을 유지한다.
- 다음 작업은 Notion 임베드 표시와 운영 데이터·통계 대조, Preview의 인증된 예약 실행 검증이다.

- `feature/submitted-document-links`의 제출한 서류 링크 저장을 검토한다. 운영 DB 마이그레이션 없이 기존 관리자 API를 확장한다.

- 태그·마감일 편집을 검토한다. 운영 반영은 `004_workspace_editors.sql` 적용과 앱 배포를 순서대로 진행한다.

## 현재 상태

| 영역 | 상태 |
|---|---|
| GitHub | [PR #1](https://github.com/a4527/PLOG/pull/1)에서 앱을 `app/`으로 옮기고 하네스와 문서를 적용했다. CI와 Gitleaks를 통과해 `main`에 병합했다. |
| Neon 개발 | `plog-migration-dev` (`br-icy-hall-biyz1qbq`)에서 이관, 권한 분리, 기능을 검증했다. |
| Neon 운영 | `production` (`br-dawn-thunder-bi4dna8a`)에 초기 스키마, 최신 Notion 데이터, 서비스별 DB 역할을 적용했다. |
| Vercel Preview | 기존 `career-dashboard` 프로젝트에 로컬 코드를 직접 업로드한 [Preview](https://career-dashboard-luhcd202g-cloud-career-dashboard.vercel.app/)에서 기능을 검증했다. |
| Vercel 운영 | 기존 `career-dashboard` 프로젝트에 `a4527/PLOG`의 `main`과 빌드 루트 `app`을 연결했다. [운영 URL](https://career-dashboard-five-psi.vercel.app/)에서 상태·조회·인증 API를 확인했다. |
| GPT 예약 작업 | 기존 `맞춤 클라우드 채용 분석`이 활성 상태다. 운영·Preview의 API 인증과 Preview 배치 재전송을 확인했다. 기존 예약 작업에는 읽기 전용 연결 점검을 추가했다. 예약 실행의 인증 연결과 PLOG 쓰기 전환은 남아 있다. |

이관과 기능 검증의 상세 결과는 [2026-12-12 작업 기록](worklogs/2026-12-12.md)에 있다.

## 남은 작업

1. 기존 URL을 사용하는 Notion 임베드의 표시와 관리자 로그인 후 개인 관리 화면을 확인한다.
2. 예약 실행에서 사용할 인증된 HTTP 또는 MCP 도구를 검증하고, 실제 요청과 응답 확인 후 기존 예약 작업을 교체한다. 직접 연결을 사용할 수 없는 경우의 JSON 중계 경로는 [예약 작업 연결 절차](RUNBOOK.md#예약-작업-연결)에 정리했다.
3. 운영 전환 이후 데이터·통계를 최종 대조하고, 기존 Notion DB 정리는 사용자 승인을 받아 진행한다.

# PLOG 진행 현황

2026-12-12 기준

## 다음 세션 시작점

- 진행 중인 작업은 Vercel 운영 전환과 예약 작업 연결 검증이다.
- 운영 전환은 Vercel GitHub App의 `a4527/PLOG` 접근 권한에서 막혀 있다.
- 다음 작업은 Git 연결 재시도와 Preview의 인증된 예약 실행 검증이다.

## 현재 상태

| 영역 | 상태 |
|---|---|
| GitHub | [a4527/PLOG](https://github.com/a4527/PLOG) `main`에 앱 소스 푸시 완료. 기준 커밋 `5bf7a3d`. |
| Neon 개발 | `plog-migration-dev` (`br-icy-hall-biyz1qbq`)에서 이관, 권한 분리, 기능을 검증했다. |
| Neon 운영 | `production` (`br-dawn-thunder-bi4dna8a`)에 초기 스키마, 최신 Notion 데이터, 서비스별 DB 역할을 적용했다. |
| Vercel Preview | 기존 `career-dashboard` 프로젝트에 로컬 코드를 직접 업로드한 [Preview](https://career-dashboard-luhcd202g-cloud-career-dashboard.vercel.app/)에서 기능을 검증했다. |
| Vercel 운영 | [기존 운영 URL](https://career-dashboard-five-psi.vercel.app/)은 기존 배포를 서비스 중이다. 새 `plog` 프로젝트 생성과 GitHub 연결 시도는 Vercel GitHub App의 저장소 접근 권한 오류로 중단됐다. |
| GPT 예약 작업 | 기존 `맞춤 클라우드 채용 분석`이 활성 상태다. 예약 실행 환경과 새 API에 인증 요청을 보내는 동작은 아직 확인되지 않았다. |

이관과 기능 검증의 상세 결과는 [2026-12-12 작업 기록](worklogs/2026-12-12.md)에 있다.

## 남은 작업

1. GitHub Vercel App에 `a4527/PLOG` 접근 권한을 추가한 뒤 `plog` 프로젝트의 Git 연결을 다시 시도한다.
2. 새 Vercel 프로젝트의 루트 디렉터리를 `app`으로 설정하고 운영 Neon 환경 변수를 설정한다. GitHub `main` 커밋으로 배포하고 빌드 소스, 운영 DB 연결, 대시보드·개인 관리·자동화 API를 확인한다. [배포 절차](RUNBOOK.md#vercel-배포)
3. 새 운영 URL로 Notion 임베드를 전환하고 표시를 확인한 뒤 기존 운영 배포를 종료한다.
4. 예약 실행에서 사용할 인증된 HTTP 또는 MCP 도구를 검증하고, 실제 요청과 응답 확인 후 기존 예약 작업을 교체한다. 직접 연결을 사용할 수 없는 경우의 JSON 중계 경로는 [예약 작업 연결 절차](RUNBOOK.md#예약-작업-연결)에 정리했다.
5. 운영 전환 이후 데이터·통계를 최종 대조하고, 기존 Notion DB 정리는 사용자 승인을 받아 진행한다.

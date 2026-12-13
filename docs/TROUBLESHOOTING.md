# 문제 해결 기록

## Vercel에서 GitHub 저장소 연결이 실패한다

- 새 `plog` 프로젝트를 설정할 때 Vercel GitHub App의 저장소 접근 권한 오류가 발생했다.
- GitHub App 설치 범위에 `a4527/PLOG`가 포함되어 있는지 확인한다. 권한을 추가한 뒤 Vercel에서 Git 연결을 다시 시도한다.
- 연결 후 배포 정보에서 저장소와 소스 커밋을 확인하고 [배포 후 검증](RUNBOOK.md#vercel-배포)을 수행한다. `a4527/PLOG`만 설치 범위에 추가한 후 기존 운영 프로젝트에 연결할 수 있었다. [운영 전환 기록](worklogs/2026-12-12.md#vercel-운영-소스-전환)

## 오랜만에 접속하면 대시보드·공고 목록을 불러오지 못한다

- 한동안 요청이 없다가 처음 열면 "채용시장 분석을 불러오지 못했습니다." 또는 "공고 목록을 불러오지 못했습니다."가 잠시 표시되고, 새로고침하면 정상으로 돌아온다.
- Neon이 절전 상태의 DB를 다시 켜는 동안(cold start) 연결이 [5초 제한](../app/lib/db.js)을 넘으면 API가 503을 반환한다. 운영 로그에서는 `Dashboard database query failed`로 확인할 수 있다.
- 화면은 [fetchWithRetry](../app/public/fetch-retry.js)로 5xx와 네트워크 오류만 1.5초, 3초 뒤 두 번 다시 요청한다. 4xx와 취소된 요청은 재시도하지 않는다.
- 재발 확인: DB가 절전된 뒤 `/`와 `/jobs`를 열어 "데이터베이스를 깨우는 중입니다" 안내 뒤에 데이터가 표시되는지 본다. 재시도 동작은 `npm --prefix app test`의 `fetch-retry` 테스트가 검증한다.

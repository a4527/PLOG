# 문제 해결 기록

## Vercel에서 GitHub 저장소 연결이 실패한다

- 새 `plog` 프로젝트를 설정할 때 Vercel GitHub App의 저장소 접근 권한 오류가 발생했다.
- GitHub App 설치 범위에 `a4527/PLOG`가 포함되어 있는지 확인한다. 권한을 추가한 뒤 Vercel에서 Git 연결을 다시 시도한다.
- 연결 후 배포 정보에서 저장소와 소스 커밋을 확인하고 [배포 후 검증](RUNBOOK.md#vercel-배포)을 수행한다. `a4527/PLOG`만 설치 범위에 추가한 후 기존 운영 프로젝트에 연결할 수 있었다. [운영 전환 기록](worklogs/2026-12-12.md#vercel-운영-소스-전환)

# PLOG 에이전트 안내

채용공고·채용시장 분석과 개인 지원·전형·일정을 관리하는 대시보드다. `app/` 아래에 Vercel 설정, 브라우저 화면(`public/`), Node.js 함수(`api/`), 서버 로직(`lib/`), Neon PostgreSQL 스키마(`db/`)가 있다.

이 파일은 Claude Code·Codex 등 모든 코딩 에이전트가 읽는 단일 기준이다. `<!-- harness:... -->` 구간은 project-harness가 관리하므로 그 밖에 적는다.

## 제품 불변식

어떤 작업에서도 깨지면 안 되는 조건이다. 충돌하는 요청을 받으면 구현하지 말고 먼저 알린다.

- 공개 대시보드와 공고 목록은 공개 공고 필드만 반환한다. 공개 조회·개인 관리·공고 자동화는 별도 DB 역할을 사용하며 개인 지원·전형·일정은 인증된 관리자에게만 노출한다.
- 공고 자동화는 같은 `runId`와 같은 요청을 멱등하게 처리하고, 부분 갱신과 배치 재처리에서 개인 지원 메모와 기존 확인 정보를 보존한다.
- 채용시장 분석의 집계는 원문 검증 공고를 기준으로 한다. 누적 확보 건수와 분석에 실제로 사용한 분모를 구분한다.

<!-- harness:begin verify -->
## 개발 환경과 검증

- 검증: `python3 scripts/verify.py`가 `origin/main` 대비 변경 경로에 맞는 검사를 골라 실행한다. `--list`는 실행 없이 명령만, `--all`은 전체를 돌린다. 검사 그룹은 `.harness/verify.toml`에 있고 CI도 같은 파일을 쓴다.
- 도구가 없어 건너뛴 그룹은 완료 근거로 쓰지 않는다. 실행하지 않은 검증은 실행하지 않았다고 보고한다.
<!-- harness:end verify -->

<!-- harness:begin workflow -->
## 작업 순서

1. **계획:** 영향받는 문서(아래 문서 지도)를 확인한다. 새 결정이 필요하면 결정 논의 규칙을 먼저 따른다.
2. **구현:** `main`에서 `type/kebab-case` 브랜치(`feature/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`)를 만들어 작업한다. `main`에 직접 커밋하지 않는다.
3. **검증:** `scripts/verify.py`를 통과시킨다.
4. **셀프 리뷰:** 커밋 전에 diff 전체를 제품 불변식과 대조하고, 빠진 테스트와 비밀값 노출을 확인한다.
5. **문서 동기화:** 아래 "변경과 함께 갱신할 문서" 표대로 같은 변경에서 갱신한다.
6. **커밋:** Conventional Commits(`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`)로, 하나의 검토 가능한 관심사마다 나눈다. PR은 템플릿의 범위·검증 결과를 채운다.
<!-- harness:end workflow -->

<!-- harness:begin docs -->
## 문서 지도

필요한 문서만 연다. 문서는 **답하는 질문**으로 나뉘며, 같은 내용을 여러 문서에 복사하지 않고 짧은 요약과 링크만 둔다.

| 질문 | 문서 |
| --- | --- |
| 프로젝트 소개·설치·실행 | [README.md](README.md) |
| 무엇이 언제 결정됐고 지금 유효한가 | [DECISIONS.md](docs/DECISIONS.md) |
| 구조·데이터 흐름·경계를 어떻게 구현하는가 | [DESIGN.md](docs/DESIGN.md) |
| 외부 API 요청·응답·오류 형식 | [API.md](docs/design/API.md) |
| 저장 모델·접근 패턴 | [DATA.md](docs/design/DATA.md) |
| 지금 어디까지 왔고 다음 세션은 어디서 시작하나 | [PROGRESS.md](docs/PROGRESS.md) |
| 그날 무엇을 어떤 조건으로 확인했나 | [worklogs/](docs/worklogs/) |
| 배포·운영 절차 | [RUNBOOK.md](docs/RUNBOOK.md) |
| 재발할 수 있는 문제의 진단·해결 | [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) |

### 변경과 함께 갱신할 문서

| 이런 변경이면 | 같은 PR에서 갱신 |
| --- | --- |
| 설치·실행 방법 | `README.md` |
| 검사 명령·검사 경로 | `.harness/verify.toml`(CI가 같은 파일을 쓴다) |
| 오래 유지될 선택과 그 이유 | `docs/DECISIONS.md` |
| 구조·데이터 흐름·외부 계약 | `docs/DESIGN.md`, `docs/design/API.md`, `docs/design/DATA.md` |
| 진행 상황 | `docs/PROGRESS.md`, 그날의 `docs/worklogs/YYYY-MM-DD.md` |
| 배포·운영 절차 | `docs/RUNBOOK.md`(절차는 이 파일 하나에만 둔다) |
| 브랜치·PR·CI 운영 | `AGENTS.md`, 필요하면 `.github/` |

- 코드와 문서가 충돌하면 실행 가능한 코드(스키마·Contract·테스트)를 기준으로 보고, 같은 변경에서 문서를 맞춘다. 단, 구현이 승인된 약속을 자동으로 대체하지는 않는다. 다르면 차이를 알린다.
- 링크·ID·상태값 같은 기계적 불일치는 `scripts/check_docs.py`가 잡는다. 사람과 에이전트는 내용의 불일치에 집중한다.
<!-- harness:end docs -->

<!-- harness:begin decisions -->
## 결정 논의 규칙

아키텍처·주요 기능·배포 방식·사용자 데이터처럼 영향이 큰 **새 결정**이나 기존 결정의 변경은 구현 전에 논의한다.

1. 관련된 기존 결정(`docs/DECISIONS.md`)과 근거를 확인한다.
2. 대안별 장단점과 비용·일정·사용자 경험·데이터·운영 영향을 구체적으로 제시한다.
3. 사용자와 이유까지 합의하고 **명시적 동의**를 받은 뒤에만 결정과 관련 문서·구현을 바꾼다.
4. 동의 전에는 충돌하지 않는 조사와 제안만 하고, 미확정안을 채택된 결정처럼 기록하지 않는다.

단순한 문구 정리나 기존 결정 안에서의 구현은 이 절차의 대상이 아니다. 최신 파일이라는 이유만으로 충돌을 덮어쓰지 않는다.
<!-- harness:end decisions -->

<!-- harness:begin records -->
## 기록 원칙

- 외부 자료는 관찰·추정·미확인을 구분하고 출처와 한계를 남긴다.
- 완료는 확인한 근거와 함께 표시한다. 측정 결과에는 조건과 한계를 남긴다.
<!-- harness:end records -->

<!-- harness:begin safety -->
## 위험한 작업

아래는 사용자의 명시적 요청 없이 실행하지 않는다.

- 강제 push(`git push --force`), `main` 브랜치 재작성, `git reset --hard`, `git clean -fdx`
- 홈·루트·저장소 전체를 지우는 `rm -rf`
- 실제 인프라·데이터 변경(`terraform apply/destroy`, 운영 DB 쓰기, 배포)
- `.env`·키·토큰 파일 읽기와 출력

커밋 전에는 스테이징된 파일과 diff를 확인한다. `.githooks/`가 main 직접 커밋, 대용량 파일, 민감 파일명, 비밀값(Gitleaks)을 막는다. 처음 clone하면 `git config --local core.hooksPath .githooks`와 `scripts/install_gitleaks.sh`를 실행한다. 검사 통과만으로 안전을 단정하지 말고 로그·출력의 비밀값 노출도 확인한다. **이 저장소는 공개다.**
<!-- harness:end safety -->

<!-- harness:begin progress -->
## 하루 마무리

그날 작업을 마칠 때 **그날 바뀐 파일과 직접 연결된 문서만** 대조한다(`wrapup` 스킬이 이 절차를 따른다).

1. 바뀐 파일을 "변경과 함께 갱신할 문서" 표에 대조해 빠진 문서 갱신이 없는지 본다.
2. `docs/PROGRESS.md`의 "다음 세션 시작점"을 갱신한다.
3. `docs/worklogs/YYYY-MM-DD.md`에 작업·검증 조건과 결과, 남은 불일치를 남긴다. 작업하지 않은 날에는 만들지 않는다.
<!-- harness:end progress -->

<!-- harness:begin ops -->
## 운영과 장애

- 배포·운영 절차는 `docs/RUNBOOK.md` 하나에만 둔다.
- 테스트 환경의 장애 실험과 실제 운영 장애를 구분해 기록한다.
- 재발할 수 있는 문제는 `docs/TROUBLESHOOTING.md`에 증상·원인·해결·재발 확인 방법으로 남긴다.
<!-- harness:end ops -->

## 환경 함정

- 로컬 환경별 시크릿과 Notion 백업은 Git에서 제외되는 `.plog-private/`에 둔다. [운영 절차](docs/RUNBOOK.md#로컬-시크릿)

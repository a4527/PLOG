# PLOG

PLOG는 **채용공고 수집, 채용시장 분석, 개인 지원 관리**를 한곳에서 하는 대시보드입니다. 처음 배포하면 빈 데이터베이스에서 시작합니다. 공고를 등록하면 대시보드에 반영되고, 관리자로 로그인하면 자신의 지원 기록을 연결할 수 있습니다.

| 화면 | 할 수 있는 일 |
| --- | --- |
| 대시보드 `/` | 원문 검증 공고의 직무, 기술, 요구 역량과 현재 지원 가능한 공고를 확인합니다. |
| 채용공고 `/jobs` | 공고를 검색하고 진행 중·종료 목록을 봅니다. 로그인하면 지원 현황 보드, 전형 일정, 마감일 편집, 제출 서류의 비공개 Google Drive 링크를 관리합니다. |

**운영 주소:** https://career-dashboard-five-psi.vercel.app/ (대시보드) · https://career-dashboard-five-psi.vercel.app/jobs (채용공고)

> **처음 열 때 몇 초 걸릴 수 있습니다.** Neon은 한동안 요청이 없으면 DB를 절전 상태로 둡니다(cold start). 오랜만의 첫 요청은 DB가 깨어나는 동안 실패할 수 있어서, 화면이 "데이터베이스를 깨우는 중입니다"를 표시하고 자동으로 두 번까지 다시 불러옵니다. 그래도 "채용시장 분석을 불러오지 못했습니다." 또는 "공고 목록을 불러오지 못했습니다."가 남아 있으면 잠시 뒤 새로고침해 주세요. 계속 실패하면 `/api/health`로 DB 연결을 확인합니다.

**GitHub → Vercel → Neon** 순으로 연결합니다. GitHub에 앱 코드를 두고, Vercel이 화면과 Node.js API를 운영하며, Neon에 공고와 개인 기록을 저장합니다. 공고 자동화를 켜면 **ChatGPT 예약 작업 → Vercel의 `/mcp` → Neon** 경로로 원문 검증 공고가 들어옵니다. 공개 조회, 개인 관리, 공고 자동화에는 각각 다른 DB 역할을 사용합니다. [설계와 접근 권한](docs/DESIGN.md)

## 내 계정에 배포하기

1. **GitHub**에서 이 저장소를 포크합니다. 앞으로 수정할 코드와 Vercel이 배포할 브랜치는 이 포크에서 관리합니다.
2. **Neon**에서 앱 DB를 만들고 초기 스키마와 조회·관리·자동화 역할을 설정합니다. 설정 SQL과 실행 순서는 [Neon 초기 설정](docs/RUNBOOK.md#neon-초기-설정)에 있습니다.
3. **Vercel**에서 GitHub 포크를 가져옵니다. 앱 루트는 `app`입니다. Neon 역할별 연결 주소와 관리자 비밀번호를 Vercel 환경 변수에 설정하고 배포합니다. [Vercel 프로젝트 설정과 환경 변수](docs/RUNBOOK.md#vercel-배포)
4. 배포 주소의 `/api/health`로 DB 연결을 확인합니다. `/`에서 대시보드를 열고 `/jobs`에서 관리자 비밀번호로 로그인합니다. 빈 DB에서는 공고와 통계가 비어 있는 것이 정상입니다.

공개 대시보드는 Notion의 임베드 블록에 배포 URL을 붙여 넣을 수 있습니다. 개인 관리가 열리는 `/jobs`는 Notion에 북마크로 두고 브라우저에서 엽니다.

## ChatGPT 예약 작업으로 공고 모으기

예약 수집은 선택 기능입니다. 직접 공고를 넣고 시작하려면 [배치 JSON 예시](docs/design/API.md#예시)에 확인한 공고를 채우고 [중계 스크립트](docs/RUNBOOK.md#중계-경로)로 보냅니다.

1. **별도 Neon Auth 프로젝트**에서 운영자 계정과 OAuth를 설정합니다. 앱 이름을 `PLOG`로 정하고, ChatGPT 웹의 **워크스페이스 설정 → 앱**에서 내 Vercel 주소의 `/mcp`를 커스텀 앱으로 연결합니다. 환경 변수와 로그인·동의 URL은 [MCP 연결 절차](docs/RUNBOOK.md#chatgpt용-plog-mcp)를 따릅니다.
2. 일반 ChatGPT 대화에 [새 설치용 예약 작업 프롬프트](docs/operations/gpt-scheduled-task-prompt.md#새-설치용-템플릿)를 붙여 넣습니다. 원하는 **실행 시간·시간대·지역·직무**를 정하고, 연결한 PLOG 앱을 사용할 수 있는 대화에서 먼저 공고 조회를 확인합니다.
3. 인증된 조회를 확인한 뒤 운영의 쓰기 기능을 켭니다. 첫 예약 실행에서는 결과 메시지의 `runId`와 등록·수정·변경 없음·거절 건수를 확인하고, `/jobs`에서 저장된 공고를 대조합니다. 예약 환경에서 커스텀 앱을 사용할 수 없으면 [JSON 중계 절차](docs/RUNBOOK.md#중계-경로)로 저장할 수 있습니다.

## 개발과 검증

Node.js LTS, Python 3.11 이상이 필요합니다. 저장소 루트에서 실행합니다.

```sh
npm --prefix app ci
git config --local core.hooksPath .githooks
scripts/install_gitleaks.sh
python3 scripts/verify.py --all
```

- [제품 기획서](docs/PRODUCT_PLAN.md)
- [설계와 서비스 아키텍처](docs/DESIGN.md)
- [대시보드·개인 관리·자동화 API](docs/design/API.md)
- [배포·Notion 이관·예약 작업 운영](docs/RUNBOOK.md)
- [진행 현황과 다음 작업](docs/PROGRESS.md)

# 예약 작업 연결

기존 활성 작업 `맞춤 클라우드 채용 분석`은 Asia/Seoul 기준으로 실행된다. 연결된 실행 환경을 확인할 수 없었고, 현재 작업의 API 인증 호출은 검증되지 않았다. 기존 예약 작업 설정은 계속 유지한다.

## 직접 연결 검증

1. 예약 실행에서 접근 가능한 HTTP 또는 MCP 도구를 확인한다. 도구의 시크릿 저장소에 별도의 Preview 자동화 토큰을 넣는다.
2. 기존 작업 변경 전에 검증 실행에서 Preview의 `GET /api/automation/jobs?limit=1`을 호출한다. Vercel 배포 보호와 자동화 Bearer 인증을 각각 통과해야 한다.
3. 서면으로 확인된 실제 공고를 대상으로 변경 없는 기존 필드를 전달하고, 처리 결과 및 같은 `runId` 재전송 결과를 확인한다. 예시 가짜 공고는 로컬 시험 DB에서만 사용한다.
4. 예약 실행 자체에서 결과를 확인한 후 [교체용 프롬프트](gpt-scheduled-task-prompt.md)를 적용한다. 실제 호출 수단이 확인될 때까지 예전 작업을 유지한다.

커스텀 GPT의 Actions는 별도의 GPT 실행 방식이다. ChatGPT 예약 작업 문서에는 GPTs가 지원되지 않는다고 명시돼 있다. [ChatGPT 예약 작업 문서](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt)

## 중계 경로

예약 실행에 인증 도구가 없으면 결과를 계약과 같은 JSON 파일로 출력한다. 로컬의 신뢰된 실행 환경에서 아래 중계 스크립트를 사용한다. 키는 운영 환경의 시크릿 저장소에서 읽고 프롬프트나 JSON에는 포함하지 않는다. Preview 보호에는 인가된 Vercel Trusted Sources 토큰을 별도 환경 변수로 전달할 수 있다.

```sh
node scripts/send-automation-batch.mjs /private/verified-jobs.json
```

필요한 환경 변수는 `PLOG_AUTOMATION_ORIGIN`과 `AUTOMATION_API_KEY`다. 보호된 Preview에서 Trusted Sources를 사용할 때는 `PLOG_VERCEL_TRUSTED_TOKEN`을 추가한다. HTTP 오류나 부분 실패 시 종료 코드가 0이 아니며 응답에서 실패한 인덱스를 확인할 수 있다.

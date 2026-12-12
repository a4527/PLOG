# PLOG 자동화 API

자동화 호출에는 `Authorization: Bearer <AUTOMATION_API_KEY>`를 사용한다. 자동화 DB 역할은 공고·분류·출처와 수신 이력만 읽거나 쓸 수 있다. 대시보드 조회와 관리자 세션에는 각각 별도 역할을 사용한다.

| 메서드·경로 | 동작 |
|---|---|
| `GET /api/automation/jobs` | 재검증 후보를 ID 순으로 반환한다. `status`, `verifiedBefore`, `after`, `limit`을 지원한다. 다음 페이지는 `nextCursor`를 `after`로 보낸다. |
| `POST /api/automation/jobs/upsert` | 최대 50건을 처리한다. 성공과 부분 실패는 200, 전건 실패는 422, 동일 실행 ID에 다른 요청은 409다. |
| `POST /api/automation/jobs/close-expired` | 한국시간 기준 마감된 공고를 처리하고 건수를 반환한다. 날짜만 있는 공고는 그날 종료 뒤에 처리한다. |
| `GET /api/automation/runs/{runId}` | 해당 실행에 기록된 요약 및 항목별 오류를 반환한다. |

등록 시 기업명·제목·유효한 HTTP(S) 출처가 필요하다. 수정은 `jobId` 또는 일치하는 출처를 사용한다. 같은 출처가 여러 행과 일치하면 확인된 `jobId`가 필요하다. 별도 모집 회차를 알고 있는 경우 `recruitmentRound`를 사용한다. 정확한 마감 시각은 UTC 오프셋을 포함하고, 날짜만 확인한 경우에는 `YYYY-MM-DD`를 보낸다. 원문 검증 상태를 `verified`로 보낼 때 적어도 한 출처의 `verifiedAt`이 필요하다.

부분 수정에서 누락·NULL·빈 배열은 기존 값을 유지한다. 추가 태그를 합치며 같은 역량은 필수 > 우대 > 기타를 유지한다. 기존 검증 시각보다 오래된 증거가 포함된 수정은 `unchanged`로 반환한다. 항목 검증 실패는 해당 항목만 롤백한다.

네트워크 오류로 결과를 받지 못했으면 같은 `runId`로 상태를 먼저 조회한다. 기록이 없으면 같은 요청을 다시 보낸다. 처리된 배치에서 실패 항목을 수정했으면 해당 항목만 새 `runId`로 보낸다.

## 예시

아래는 계약 설명용 데이터다. 테스트는 로컬 시험 DB에서만 실행한다.

```json
{
  "schemaVersion": "1.0",
  "runId": "contract-example-20270115",
  "jobs": [
    {
      "companyName": "예시 기업",
      "title": "Cloud Engineer",
      "roleName": "Cloud Engineer",
      "experienceType": "entry",
      "entryEligible": true,
      "deadline": "2027-01-15",
      "recruitmentStatus": "open",
      "verificationStatus": "verified",
      "sources": [
        {
          "platform": "기업 공식",
          "externalId": "example-001",
          "url": "https://example.invalid/job/001",
          "verifiedAt": "2027-01-01T09:00:00+09:00"
        }
      ]
    }
  ]
}
```

부분 성공 결과 예시는 다음과 같다.

```json
{
  "success": true,
  "status": "partial",
  "runId": "batch-20270115-01",
  "summary": { "received": 2, "inserted": 1, "updated": 0, "unchanged": 0, "rejected": 1 },
  "errors": [
    { "index": 1, "code": "INVALID_JOB", "message": "공고 필드 또는 URL 형식을 확인해 주세요." }
  ]
}
```

[OpenAPI 스키마](automation-openapi.yaml) · [예약 작업 연결 절차](automation-integration.md)

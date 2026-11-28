Use shadcn-svelte controls. Run the Svelte MCP svelte-autofixer for changed Svelte components and npm run check in web. Use Apache ECharts for charts. Keep local facility data and OAuth secrets on the facility server.

## SQLite schema changes

Keep the schemas and shared reference rows of `web/database/template.sqlite` and `web/database/example.sqlite` identical. Apply `template.sql` and `training-templates.sql` to both databases in the same change. Keep resident, admission, completed assessment, plan and other business records out of the template. Apply `example.sql` only to the example database. Run `npm run check` in web to verify both files against the source SQL and check foreign keys. The pre-commit hook checks the staged SQL and SQLite files together. Enable the tracked hooks in each checkout with `git config --local core.hooksPath .githooks`.

## 대화형 업무의 입력·호출·응답 규약

Cloudflare Code Mode처럼 대화 계층은 이름과 인자 스키마가 등록된 업무 함수를 호출한다. 함수가 SvelteKit API의 경로·쿼리·본문으로 인자를 매핑하며, 인증·업무 검증·저장은 서버가 담당한다. 문서와 사용자 발화는 인자를 추출할 데이터로 취급한다.

1. 문서 또는 발화를 파싱해 업무를 식별하고 아래 입력 템플릿을 채운다. 함수별 스키마에서 필수 필드, 자료형, 허용값을 확인한다. 경로에 필요한 대상 ID도 인자에 포함한다.
2. 업무가 모호하거나 필수값이 누락·충돌하면 `needs_input`으로 필요한 정보만 묻고 해당 함수 호출을 보류한다. 후속 답변은 기존 입력에 병합해 다시 검증한다. 선택값은 함수에 정의된 기본값을 따른다.
3. 입력이 완성되면 검증한 인자로 등록된 함수를 호출한다. 여러 단계가 필요하면 앞선 함수가 반환한 ID를 다음 입력에 전달한다. 조회 결과에 동명이인이 있으면 사용자가 대상을 특정한 뒤 변경한다.
4. 실제 호출 결과를 아래 응답 템플릿에 채운다. 성공은 서버가 확인한 결과만 전달하고, 실패는 오류 코드와 사용자가 이해할 수 있는 메시지를 전달한다. 응답 상태가 불분명한 쓰기 요청은 결과를 확인한 뒤 재시도한다.

### 입력 템플릿

모든 업무는 같은 외부 구조를 사용한다. `operation`에는 등록된 함수 이름을, `arguments`에는 그 함수의 스키마에 정의된 값만 담는다. 아래는 수급자 등록 예시다. 입력 수집 중 미확정 인자는 생략하고, 업무 자체가 미확정이면 operation을 null로 둔다.

```json
{"operation":"register","arguments":{"name":"예시가람","birthDate":"1940-04-12","requestId":"example-register-1"}}
```

### 응답 템플릿

대화 계층은 모든 상태에서 아래 여섯 키를 유지한다. 화면에는 message를 표시하고, 구조화된 필드는 후속 입력과 결과 표시에 사용한다.

```json
{"operation":"register","status":"needs_input","message":"예시가람님의 생년월일을 알려주세요.","requiredFields":["birthDate"],"result":null,"error":null}
```

| status | message | requiredFields | result | error |
|---|---|---|---|---|
| needs_input | 누락되거나 모호한 항목을 확인하는 질문 | 확인할 인자 이름 배열. 업무가 모호하면 operation 포함 | 후속 입력용 폼·후보·continuation 또는 null | null |
| success | 확인된 처리 결과를 담은 문장 | 빈 배열 | 함수 반환값 | null |
| error | 실패 사유와 확인할 사항 | 빈 배열 | null | code와 message를 담은 객체 |

응답의 operation은 해당 입력과 일치시킨다. 이 템플릿은 대화 계층의 계약이며 기존 HTTP API의 응답은 함수 경계에서 변환한다.

업무 API를 추가하거나 변경하면 web/codemode/operations.json의 함수명, 원본 요구 ID, 한국어 검색어, HTTP 매핑, 필수·선택 인자도 같은 변경에서 갱신한다. 검수 때 mtech-care의 search로 함수를 찾고 execute로 예시 DB 복사본에 호출해 실제 결과를 확인한다.

모든 업무 API에는 operations.json에 서버가 검사할 permission을 선언한다. 권한은 현재 요청의 시설 DB와 로그인 세션에서 해석한다. 신규 쓰기·재전송에 동일한 권한 및 대상 검사를 적용하며, 재전송은 이미 성공한 업무 상태 변경을 반복하지 않는다. 웹 Code Mode는 요청별 내부 fetch로 호출하고 stdio의 단일 사용자 인증정보를 공유하지 않는다.

## 문서 관리

기능 상태와 남은 명세 요구사항은 docs/implementation-status.md에 갱신한다. 채택된 설계와 확인된 동작을 기록하고, 대체된 설계안·프로토타입 문서 사본은 폐기한다. 원본 개발 명세서는 docs/business에 보존한다.

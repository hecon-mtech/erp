# 업무 채팅 처리 흐름과 도구 목록

## 질문에서 답변까지

### 실제 요청 경로

직원이 질문이나 폼을 보내는 공통 진입점은 `POST /api/chat`이다. `POST`는 HTTP 메서드이며 브라우저는 현재 접속한 시설 서버의 `/api/chat` 경로로 전송한다. 시연 환경의 실제 주소는 `http://127.0.0.1:5174/api/chat`이다. 기존 클라이언트의 `POST /api/meal-chat`도 같은 핸들러로 연결된다. 수급자 등록은 `register`, 생활실 배정은 `moveRoom`, 식사 비교는 `meal.compare`로 분기한다.

```text
직원 브라우저
  |
  v
POST /api/chat  [시설 서버]
  |
  +-- 자유 발화 해석이 필요함
  |   +--> POST https://api.openai.com/v1/responses
  |   +<-- 의도 분류, 도구 인자 또는 확인 질문
  |
  +-- 업무 실행 조건 충족
  |   +--> POST /api/code-mode/execute  [시설 서버 내부]
  |        +--> call({operation, arguments})
  |             +--> 카탈로그에서 operation의 HTTP 메서드와 경로 확인
  |                  +--> 업무 API에서 권한과 업무 규칙 검사
  |                       +--> 시설 SQLite 조회 또는 저장
  |   +<-- 업무 함수의 처리 결과
  |
  +--> 브라우저에 확인 질문 / 입력 폼 / 조회 결과 / 저장 결과 / 오류 표시
```

업무별로 달라지는 값은 **업무 함수명, 인자 스키마, 권한, HTTP 메서드·경로, 반환 데이터**다. 아래 업무 함수 목록에서 각 함수의 실제 호출 경로를 확인할 수 있다. 내부 호출에도 현재 직원의 세션이 적용된다. [업무 카탈로그](../web/codemode/operations.json) · [Code Mode 실행 핸들러](../web/src/routes/api/code-mode/execute/+server.ts)

### 질문과 후속 답변의 분기

```text
[접수] 직원 세션과 권한 확인
  |
  +-- 인증 실패 또는 이전 업무 권한 회수 --> 오류 표시 후 종료
  |
  +-- 폼 제출 / 확인 / 취소 / 후보 선택 등 화면에서 정해진 동작
  |   +-- 서버가 continuation으로 이 직원의 대기 상태 확인
  |       +-- 필요한 상태가 만료됐거나 동작이 맞지 않음 --> 다시 선택하도록 안내
  |       +-- 취소 --> 대기 상태 폐기
  |       +-- 필드 보완 --> 기존 인자에 병합 --> [검증]
  |       +-- 후보 선택 / 다음 페이지 --> 지원 업무의 조회 조건 갱신 --> [실행]
  |       +-- 등록 제출 / 저장 확인 --> 대기 중인 쓰기 요청으로 [실행]
  |
  +-- 자유 발화
      +-- 대기 중인 단일 값을 서버가 확정할 수 있음 --> 기존 업무에 적용 --> [검증]
      +-- 해석 필요 --> search(검색어) --> 직원 권한으로 후보 검색
          +-- 맞는 후보 없음 --> 검색어 보완 (최대 3회 검색)
          +-- 후보 확인 --> execute(후보 이름, 알고 있는 인자)
          +-- 목적 모호 --> 원하는 결과를 되물음 --> 후속 답변으로 [접수]
          +-- 새 업무 --> 허용된 후보에서 함수 선택 --> 인자 추출 --> [검증]
          +-- 계속 --> 앞선 대상과 조건에 새로 받은 값 병합 --> [검증]
          +-- 취소 --> 취소 결과 표시

[검증] 선택한 함수의 필수값, 자료형, 허용값, 대상 확인
  |
  +-- 값이 부족하거나 대상이 불분명 --> 필요한 값만 요청 --> [접수]
  +-- 조회 준비 완료 --> [실행]
  +-- 쓰기 준비 --> 등록 폼 또는 저장 미리보기 --> 직원 제출·확인·취소로 [접수]

[실행] Code Mode가 등록된 업무 API를 호출
  |
  +-- needs_input --> 추가 항목 또는 지원되는 대상 후보 제시 --> [접수]
  +-- error       --> 실패 사유 표시
  +-- success     --> 조회 데이터 또는 저장 결과로 답변 구성
                      +--> 문장, 표, 지원되는 그래프와 사용 도구 표시
                      +--> 후속 질문에서 쓸 조건·결과 참조를 세션에 보관
```

**목적이 모호하면 어떤 결과를 원하는지 묻는다.** 이 단계에서는 실행할 업무를 확정하지 않는다. **업무가 정해졌는데 인자가 빠졌으면 그 값만 받는다.** 직원은 대상과 조건을 처음부터 다시 입력할 필요 없이 대기 중인 작업을 이어간다.

### 모델이 관여하는 단계

현재 시연 설정은 `OPENAI_TEXT_MODEL=gpt-5.4-mini`다. 개발 서버는 자유 발화 해석 시 `web/.env`를 읽고 배포 서버는 프로세스 환경 변수를 사용한다. 값이 비어 있으면 `gpt-4.1-mini`를 사용한다. 모델 요청은 시설 서버에서 API 키와 `store: false`를 사용해 보낸다.

| 단계 | 입력과 처리 | 결과 |
|---|---|---|
| 의도 해석 | 모델이 최근 대화와 이전 업무 상태에서 검색어를 작성한다. 첫 요청의 도구는 search와 execute다. | 시설 서버가 권한이 있는 함수와 메뉴를 검색해 후보와 입력 계약을 반환한다. |
| 목적 확인 | 스트리밍 채팅에서 모델이 아직 결정되지 않은 결과물을 묻는 질문을 생성한다. | 브라우저가 생성된 문장을 조각 단위로 표시하고 직원의 답을 기다린다. |
| 인자 추출 | 모델이 검색 결과에서 함수를 골라 execute에 이름과 인자를 전달한다. 메뉴별 문항이 있는 업무는 해당 문항을 추가로 추출할 수 있다. | 서버가 근거와 자료형을 검증하고 확정된 이전 조건을 병합한다. |
| 실행과 표현 | 시설 서버가 검증된 인자로 업무 API를 호출하고 반환 데이터를 화면 형식으로 변환한다. | 조회값과 저장 결과는 해당 업무 API의 응답에서 가져온다. |

브라우저가 요청하는 NDJSON 스트림에서 `status`는 진행 상태, `delta`는 생성 중인 확인 질문의 텍스트, `result`는 폼이나 처리 결과를 담은 최종 응답이다. JSON 클라이언트는 단일 응답을 받는다. [브라우저 전송 코드](../web/src/lib/chat/MealChat.svelte) · [모델 호출 코드](../web/src/lib/server/workflow-assistant.ts) · [채팅 요청 핸들러](../web/src/routes/api/chat/+server.ts)

### 실제 시연 대화

1. 직원이 “예시가람 어르신의 11월 14일 점심은?”이라고 물었다. 대상·날짜·끼니는 정해졌고 원하는 결과가 열려 있어, 채팅은 계획·실제 섭취 기록·둘의 비교 중 무엇을 원하는지 물었다.
2. 직원이 “계획이랑 실제 식사 기록을 비교해 줘.”라고 답했다. 앞서 말한 대상·날짜·끼니를 이어받아 `compare_meal`에서 다음 업무 입력을 구성했다.

```json
{"operation":"meal.compare","arguments":{"groups":[{"residents":[{"name":"예시가람"}],"dates":{"mode":"dates","values":["2026-11-14"]},"meals":["lunch"]}],"view":"compare"}}
```

3. 서버가 조회한 계획과 제공 기록을 한 표로 표시했다. 다음은 시연 DB에서 대조한 값이다.

| 구분 | 시각 | 식사 형태 | 도움 | 섭취량 |
|---|---|---|---|---|
| 유효 계획 | 12:00 | 일반식 | 부분 도움 | — |
| 실제 제공 | 12:20 | 다진식 | 부분 도움 | 절반 |

## 대화 제어와 Code Mode 실행 도구

| 도구 | 역할 |
|---|---|
| 웹 채팅 `search` | 시설 서버에서 직원 권한으로 업무·메뉴 후보와 입력 필드를 찾는다. |
| 웹 채팅 `execute` | 마지막 검색에서 반환한 함수의 이름과 인자를 검증 경로에 전달한다. 쓰기는 직원 확인을 거친다. |
| `ask_staff` | 원하는 결과가 모호할 때 직원에게 확인 질문을 돌려준다. |
| `answer_pending` | 진행 중인 업무에서 방금 물은 필드에 직원 답변을 채운다. |
| `select_entire_scope` | 전체 범위를 지원하는 업무에서 직전에 물은 조건을 ‘전체’로 설정한다. |
| `cancel_task` | 진행 중인 입력을 취소한다. |
| `extract_menu_fields` | 선택한 PC 메뉴의 실제 문항과 직원이 말한 근거 문구를 연결한다. |
| `mtech-care` MCP의 `search` | 한국어 업무어 또는 함수명으로 카탈로그를 검색한다. |
| `mtech-care` MCP의 `execute` | 격리된 코드에서 `call({operation, arguments})`을 실행한다. 웹 채팅의 실행 진입점은 `POST /api/code-mode/execute`다. |

## 업무 함수 60개

‘채팅 도구’는 모델에 제공되는 이름이고 ‘업무 함수’는 Code Mode 입력의 `operation` 값이다. 로그인한 직원에게는 권한이 있는 후보만 제공한다. ‘필요 권한’은 카탈로그에 선언된 기본 권한이며 일부 업무는 추가 권한과 메뉴·대상 범위도 검사한다. 필수·선택 인자와 상세 규칙은 [함수 카탈로그](../web/codemode/operations.json), 원본 명세 번호와 검증 범위는 [구현 현황](implementation-status.md)에서 확인한다.

### 수급자 (6개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `register` | `care_register` | 수급자 신규 등록 이름 생년월일 | `POST /api/residents` | `admission.write` |
| `residents.list` | `list_residents` | 등록 수급자 명단 열람 또는 이름 검색 | `GET /api/residents` | `care.read` |
| `residents.get` | `care_residents_get` | 특정 날짜 당시 수급자 한 명의 상태 스냅샷 (그날 적용된 인정등급과 생활실) | `GET /api/residents/{residentId}` | `care.read` |
| `changeGrade` | `care_changeGrade` | 인정등급 변경 등록 유효기간 | `POST /api/residents/{residentId}/recognitions` | `admission.write` |
| `moveRoom` | `care_moveRoom` | 생활실 호실 이동 변경 배정 옮기기 | `POST /api/admissions/{admissionId}/rooms` | `admission.write` |
| `residents.history` | `care_residents_history` | 수급자별 여러 시점의 입퇴소·등급·생활실 변경 이력 전체 목록 | `GET /api/residents/{residentId}/history` | `care.read` |

### 입퇴소 (5개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `admit` | `care_admit` | 수급자 실제 입소 재입소 처리 | `POST /api/residents/{residentId}/admissions` | `admission.write` |
| `discharge` | `care_discharge` | 입소 건 실제 퇴소 처리 | `POST /api/admissions/{admissionId}/discharge` | `admission.write` |
| `admissions.monthlyStatistics` | `care_admissions_monthlyStatistics` | 연도별 월간 입소 건수, 퇴소 건수와 월말 재원 인원 | `GET /api/admission-statistics` | `care.read` |
| `admissions.get` | `care_admissions_get` | 입소 건 번호로 실제 입소 기록과 수급자 조회 | `GET /api/admissions/{admissionId}` | `care.read` |
| `admission.schedule` | `care_admission_schedule` | 입소·퇴소 예정 등록 및 취소 | `POST /api/admission-schedule` | `admission.write` |

### 평가양식 (3개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `forms.list` | `care_forms_list` | 평가도구 양식 목록 기초평가 욕구사정 결과평가 사례관리 후속평가 찾기 | `GET /api/assessment-templates` | `care.read` |
| `forms.get` | `care_forms_get` | 빈 평가 양식 번호(templateVersionId)의 설계 문항·필수 여부 열람 | `GET /api/assessment-templates/{templateVersionId}` | `care.read` |
| `forms.install` | `care_forms_install` | 시설이 승인한 평가 양식과 문항을 새 버전으로 등록·개정 | `POST /api/assessment-templates` | `forms.install` |

### 평가 (6개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `assessment.list` | `care_assessment_list` | 특정 입소 건에 이미 작성한 개별 평가들의 목록 | `GET /api/admissions/{admissionId}/assessments` | `care.read` |
| `assessment.create` | `care_assessment_create` | 기초평가 욕구사정 평가 초안 작성 시작 | `POST /api/admissions/{admissionId}/assessments` | `assessment.write` |
| `assessment.get` | `care_assessment_get` | 작성 중인 평가 번호(assessmentId)의 실제 응답과 아직 답하지 않은 문항 조회 | `GET /api/assessments/{assessmentId}` | `care.read` |
| `assessment.answer` | `care_assessment_answer` | 평가 응답 입력 저장 관찰 원점수 수정 | `PATCH /api/assessments/{assessmentId}` | `assessment.write` |
| `assessment.complete` | `care_assessment_complete` | 평가 작성 완료 확정 | `POST /api/assessments/{assessmentId}/complete` | `assessment.write` |
| `assessment.halfYearStatus` | `care_assessment_halfYearStatus` | 반기별 전체 기초평가 작성 현황 낙상 욕창 인지 욕구사정 결과평가 계획 설명 미작성 조회 | `GET /api/assessment-status` | `care.read` |

### 급여계획 (5개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `plan.create` | `care_plan_create` | 초기 변경 급여제공계획 초안 작성 새 버전 | `POST /api/admissions/{admissionId}/care-plans` | `plan.write` |
| `plan.get` | `care_plan_get` | 급여제공계획 원본 특정 버전 상세 조회 | `GET /api/care-plans/{planVersionId}` | `care.read` |
| `plan.edit` | `care_plan_edit` | 급여제공계획 서비스 계획 항목 도움 정도 초안 수정 저장 | `PATCH /api/care-plans/{planVersionId}` | `plan.write` |
| `plan.confirm` | `care_plan_confirm` | 급여제공계획 확정 적용 기간 검토 | `POST /api/care-plans/{planVersionId}/confirm` | `plan.confirm` |
| `plan.effective` | `care_plan_effective` | 기준일 당시 유효한 급여제공계획 과거 조회 | `GET /api/admissions/{admissionId}/care-plans/effective` | `care.read` |

### 식사 (7개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `meal.list` | `care_meal_list` | 식사 제공 원기록 목록 열람 (지정일 원장) | `GET /api/admissions/{admissionId}/meals` | `care.read` |
| `meal.record` | `care_meal_record` | 식사 제공 수행 기록 아침 점심 저녁 간식 섭취량 거부 미제공 입력 | `POST /api/admissions/{admissionId}/meals` | `meal.write` |
| `meal.compare` | `compare_meal` | 어르신이 무엇을 얼마나 드셨는지, 식사 여부·계획·실제 섭취량을 대상·기간·끼니별 조회 또는 비교 | `POST /api/meal-comparison` | `care.read` |
| `meal.batchOptions` | `care_meal_batchOptions` | 통합 입력 준비용 대상 수급자와 해당 끼니의 계획 조회 | `GET /api/meal-batch` | `care.read` |
| `meal.recordBatch` | `care_meal_recordBatch` | 선택한 여러 수급자의 끼니별 식사 실적 일괄 저장 | `POST /api/meal-batch` | `meal.write` |
| `meal.corrections` | `care_meal_corrections` | 식사 기록 한 건의 정정 전후값·변경 사유·수정 차수 조회 | `GET /api/meals/{mealId}/corrections` | `care.read` |
| `meal.correct` | `care_meal_correct` | 식사 실제값과 수행 직원을 사유와 함께 새 차수로 정정 | `POST /api/meals/{mealId}/corrections` | `care.correct` |

### 외출 (3개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `outing.depart` | `care_outing_depart` | 입소자의 외출·외박 출발 기록 | `POST /api/outings` | `outing.write` |
| `outing.return` | `care_outing_return` | 외출·외박 복귀 시각 기록 | `POST /api/outings/{outingId}/return` | `outing.write` |
| `outing.list` | `care_outing_list` | 해당 날짜와 겹치는 외출·외박 내역 조회 | `GET /api/outings` | `care.read` |

### 상담 (2개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `consultation.list` | `care_consultation_list` | 상담일 기준 수급자·보호자 상담 내용과 후속 조치 조회 | `GET /api/consultations` | `consultation.read` |
| `consultation.record` | `care_consultation_record` | 수급자 또는 보호자 상담 기록 작성 | `POST /api/consultations` | `consultation.write` |

### PC메뉴 (5개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `workspace.schema` | `care_workspace_schema` | 시설 PC 메뉴 찾기 및 선택한 업무의 입력 양식·필수 필드 조회 | `GET /api/pc-workspaces` | `workspace.access` |
| `workspace.list` | `care_workspace_list` | 원본 PC 메뉴별 날짜 범위의 기록·집계 결과 조회 | `GET /api/pc-workspaces/{menu}/records` | `workspace.access` |
| `workspace.record` | `care_workspace_record` | 원본 PC 메뉴에 검토한 업무 원기록 저장 | `POST /api/pc-workspaces/{menu}/records` | `workspace.access` |
| `workspace.correct` | `care_workspace_correct` | 요양·간호 원기록의 사유 있는 정정 | `POST /api/pc-workspaces/{menu}/records/{recordId}/corrections` | `care.correct` |
| `workspace.corrections` | `care_workspace_corrections` | 선택한 PC 원기록의 값이 어떻게 바뀌었는지 변경 내역과 차수 조회 | `GET /api/pc-workspaces/{menu}/records/{recordId}/corrections` | `workspace.access` |

### 입소서류 (3개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `admissionFiles.list` | `care_admissionFiles_list` | 수급자 문서·계약·외부 접수·확정 계획 설명 이력 | `GET /api/residents/{residentId}/files` | `admission.write` |
| `admissionFiles.create` | `care_admissionFiles_create` | 수급자별 신규 입소·계약·계획 설명·제출 증빙 문서 등록 | `POST /api/residents/{residentId}/files` | `admission.write` |
| `admissionFiles.advance` | `care_admissionFiles_advance` | 이미 등록된 입소 증빙 서류 번호의 진행 단계 변경·서명·접수 | `POST /api/admission-files/{fileId}/events` | `admission.write` |

### 시설현황 (1개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `facility.dashboard` | `care_facility_dashboard` | 시설 전체 현재 재원·시설 내 인원·외출 중 인원·방문객 수 집계 및 상세 | `GET /api/facility-dashboard` | `pc.family.read` |

### 제공기록검토 (7개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `review.day` | `care_review_day` | 하루 원기록·사실 기반 문장 초안과 변경 여부 조회 | `GET /api/care-review/day` | `care.read` |
| `review.confirmDay` | `care_review_confirmDay` | 수급자와 업무일로 지정한 당일 제공 기록의 검토 차수 확정 | `POST /api/care-review/day` | `day_review.write` |
| `review.month` | `care_review_month` | 월중 입소일별 미확인·변경 기록과 출력 차수 조회 | `GET /api/care-review/month` | `care.read` |
| `review.closeMonth` | `care_review_closeMonth` | 검토한 월간 시설용 기록 확정본 생성 | `POST /api/care-review/month` | `month_review.write` |
| `review.archive` | `care_review_archive` | 고정한 월간 출력본과 수령 증빙 조회 | `GET /api/care-review/archive` | `care.read` |
| `review.delivery` | `care_review_delivery` | 보관한 월간 출력본을 보호자가 수령·교부받은 증빙 기록 | `POST /api/care-review/archive` | `month_review.write` |
| `review.noteDraft` | `care_review_noteDraft` | 확인할 원기록의 관찰·조치·사유로 특이사항 초안 작성 | `GET /api/care-review/note` | `care.read` |

### 사례 (1개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `case.candidates` | `care_case_candidates` | 지정한 관찰 기간과 최소 반복 횟수로 식사 기록과 계획을 대조해 사례 후보 근거 조회 | `GET /api/case-candidates` | `pc.casework.read` |

### 자료이전 (3개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `migration.preview` | `care_migration_preview` | 반영 전 가져올 자료의 행별 유효성·오류를 검사하고 시험 이전 작업 생성 | `POST /api/resident-imports` | `pc.migration.write` |
| `migration.get` | `care_migration_get` | 자료 이전 작업 번호에 해당하는 기존 배치 대사 결과 조회 | `GET /api/resident-imports/{batchId}` | `pc.migration.read` |
| `migration.confirm` | `care_migration_confirm` | 이전 작업 번호(batchId)로 특정한 자료 이관 작업 확정 및 실제 반영 | `POST /api/resident-imports/{batchId}/confirm` | `pc.migration.write` |

### 보호자공유 (2개)

| 업무 함수 | 채팅 도구 | 수행 업무 | API | 필요 권한 |
|---|---|---|---|---|
| `family.shareIssue` | `care_family_shareIssue` | 보호자에게 온라인 열람을 허용하는 새 공개 링크 발급 | `POST /api/family-shares` | `pc.family.write` |
| `family.shareRevoke` | `care_family_shareRevoke` | 특정 보호자 문서 링크 즉시 회수 | `POST /api/family-shares/{shareId}/revoke` | `pc.family.write` |

### 수급자 사진 증빙

`evidence.profile({residentId})`은 이름·만 나이와 입소일·재원 기간을 프로필로 표시합니다. **등록 사진**을 펼치면 날짜·종류 목록을 조회하고 선택한 원본을 엽니다. “예시가람 증빙 촬영 QR 보여줘”는 `evidence.captureQr({residentId})`로 촬영 권한을 확인하고 채팅에 QR을 표시합니다.

“예시가람 증빙 보여줘”는 `evidence.photos({residentId})`로 등록 사진을 조회합니다. 채팅에서 한 장씩 열람하며 촬영일·종류와 실제 이미지에서 생성한 한두 문장의 설명을 표시합니다.

미리보기를 열면 시설 서버가 직원 권한으로 해당 원본을 읽고 OpenAI 비전 모델에 이미지를 전달합니다. 기본 모델은 `gpt-4.1-mini`이고 `OPENAI_VISION_MODEL`로 변경할 수 있습니다. 동일 이미지·모델의 설명은 서버 메모리에 최대 128개까지 재사용합니다. 1픽셀 PNG는 크기만 안내합니다.

# 업무 채팅 처리 흐름과 도구 목록

## 질문에서 답변까지

| 단계 | 처리 방식 |
|---|---|
| 1. 질문 접수 | 직원이 직접 입력하거나 예시 필을 눌러 문장을 채운 뒤 전송한다. 브라우저가 최근 대화 최대 16개 메시지와 이전 응답의 `continuation`을 `POST /api/meal-chat`에 전달한다. |
| 2. 권한과 문맥 확인 | 서버가 로그인 세션에서 직원 권한을 읽고 이전 업무의 접근 권한도 다시 확인한다. 세션에 묶인 토큰으로 진행 중인 업무, 이미 받은 조건, 이전 조회 결과의 식별자를 복원한다. |
| 3. 의도 해석 | 자유 발화는 허용된 업무 목록 안에서 새 요청·후속 답변·취소, 원하는 결과물, 명시한 조건을 해석한다. 결과물이 모호하면 무엇을 보려는지 되묻는다. 업무는 분명하고 필수값만 빠졌으면 해당 날짜·시각·선택값 등을 폼으로 받는다. |
| 4. 인자 구성 | 선택된 도구의 스키마에 맞춰 값을 추출하고 이전 조건과 병합한다. 날짜 범위와 대상별 조합을 보존한다. 동명이인이거나 비슷한 이름만 있으면 직원 선택을 받는다. |
| 5. 업무 실행 | 조회는 인자가 갖춰지면 Code Mode로 실행한다. 쓰기는 등록 폼 제출 또는 저장 미리보기의 직원 확인을 거친다. SvelteKit 업무 API가 권한과 업무 규칙을 검사하고 시설 SQLite에서 조회·저장한다. |
| 6. 답변 표시 | 브라우저는 NDJSON 스트림에서 처리 상태(`status`), 생성형 확인 질문 조각(`delta`), 최종 업무 응답(`result`)을 받는다. 최종 응답의 상태에 따라 입력 폼, 결과 문장·표·그래프, 오류를 표시한다. 사용 도구는 메시지 아래에 표시한다. JSON을 요청하는 클라이언트는 기존 단일 응답을 받는다. |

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
| `structure_intent` | 자유 발화의 목적·조건·대화 흐름을 구조화한다. |
| `ask_staff` | 원하는 결과가 모호할 때 직원에게 확인 질문을 돌려준다. |
| `answer_pending` | 진행 중인 업무에서 방금 물은 필드에 직원 답변을 채운다. |
| `select_entire_scope` | 전체 범위를 지원하는 업무에서 직전에 물은 조건을 ‘전체’로 설정한다. |
| `cancel_task` | 진행 중인 입력을 취소한다. |
| `extract_menu_fields` | 선택한 PC 메뉴의 실제 문항과 직원이 말한 근거 문구를 연결한다. |
| `mtech-care` MCP의 `search` | 한국어 업무어 또는 함수명으로 카탈로그를 검색한다. |
| `mtech-care` MCP의 `execute` | 격리된 코드에서 `call({operation, arguments})`을 실행한다. 웹 채팅의 실행 진입점은 `POST /api/code-mode/execute`다. |

## 업무 함수 59개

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

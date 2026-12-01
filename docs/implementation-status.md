# 요양시설 업무 기능 정의 및 구현 현황

## 수급자별 사진 증빙

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF01 · 1-1 연계 확장 | 수급자 정보와 입소 기간, 촬영 QR과 증빙 사진을 PC에서 조회하고 모바일로 등록 | 구현 · evidence.profile, QR 발급, 모바일 업로드, 직원 원본 조회 | 구현 · 프로필·촬영 QR·등록 증빙 미리보기와 AI 사진 설명을 요청별로 표시 | 실대화 QR 판독 및 모바일 대상 확인, 로컬 S3 대역 업로드·사진 대조. 실제 버킷 업로드 및 PC 원본 대조 확인 | 구현 · 발급 시 직원 권한 검사, QR 만료, 중복 등록 방지, 다른 수급자의 사진 열람 차단 |


**2026-11-28 기준 · 고용주 개발 명세서 v1.1**. PC 메뉴 112개와 별도 추가 기능 NEW-DASH가 원본 범위다. 직원 모바일 16개, 태블릿 11개, 보호자 12개는 동일 업무의 채널별 접점이다. [원본 명세서](business/) · [대화형 업무 개발 매뉴얼](conversational-development.md)

문서는 **구현된 업무 함수 → 아직 끝나지 않은 업무 흐름 → 원본 메뉴와 채널별 추적표** 순서다. 같은 기능이 API와 메뉴 양쪽에 나타나므로 행 수를 더해 진척률을 계산하지 않는다.

- **API 구현**은 실제 서버 경로가 있다는 뜻이다. **일부**는 완료에 필요한 하위 기능이 남았다는 뜻이다.
- **공통 연결**은 채팅에서 모델 도구로 선택할 수 있다는 뜻이다. 실제 모델로 대화를 끝까지 확인한 경우에는 테스트 열에 **실대화**를 별도로 표시했다.
- **자동**은 저장소 테스트에 해당 검증이 있다는 뜻이다. **미확인**은 개별 실행 근거를 확인하지 못했다는 뜻이며 **미실시**는 미구현 기능에 대한 검수 상태다.
- 마지막 열에는 이미 구현·검증한 예외와 앞으로 검수할 예외를 구분했다. 권한 훅이 공통으로 적용된다는 사실만으로 개별 업무의 예외 검수를 완료 처리하지 않는다.

PC 메뉴 112개 중 106개에 업무 화면이 연결돼 있다. 보류한 번호는 7-4, 7-5, 8-4, 10-1, 11-1, 11-6이다. 10-9의 문자 결과 수집도 보류한다. 조회 전용 메뉴는 원기록을 참조하며, 입력 메뉴는 해당 업무 문항·대상·일자를 검증해 저장한다.

기존 전용 메뉴 10개와 별도로 96개가 공통 업무 API를 사용한다. 66개 입력 메뉴는 PC 폼과 Code Mode로 같은 요청을 보낸 뒤 SQLite 결과를 확인했다. 조회 전용 30개는 원기록 저장 후 HTTP와 Code Mode의 응답 및 원기록 번호를 대조했다. [전체 메뉴 계약 테스트](../web/test/workspaces.py)

공통 API는 `GET /api/pc-workspaces`에서 계정별 허용 메뉴와 입력 문항을 제공한다. 표의 `record`와 `list`는 각 메뉴 번호의 `POST` 및 `GET /api/pc-workspaces/{menu}/records`에 해당한다. 일반 원기록은 `pc_record`에 저장하고, 요양·간호 정정은 `pc_record_revision`에 사유와 전후 값을 남긴다. 업무별 데이터 필드와 조회 원기록 관계는 [도메인 정의](../web/src/lib/pc/domains/)에 있다.

### PC 화면 검수

Chrome에서 독립 테스트 DB로 원본 메뉴 112개와 상세 경로 12개를 각각 1366px·390px 폭에서 직접 열었다. 보류 메뉴 6개는 보류 안내를 확인했다. 수급자 이력, 평가 작성, 식사·원기록 정정과 월간 보관본 출력에는 예시 레코드를 사용했다. 입소자 기본사항(1-1), 평가 현황(1-2), 상담(1-4)의 넓은 표는 표 안에서 스크롤하고, 별지 제16호는 작은 화면에서 지면 비율에 맞춰 축소한다.

PC 테마는 [공통 레이아웃](../web/src/routes/pc/+layout.svelte), 일반 상세 화면은 [DetailPage](../web/src/lib/pc/DetailPage.svelte), 공통 조회표의 스크롤은 [TableViewport](../web/src/lib/pc/TableViewport.svelte)에서 관리한다. [문서 대조 테스트](../web/test/pc-menu-documentation.test.mjs)가 메뉴 카탈로그의 번호와 제목을 아래 현황표와 대조한다.

## 1. 실제 호출할 수 있는 업무 함수

**실채팅 검수 · 2026-11-29** — 172개 예문을 각각 두 번 실행했다. 양회 통과 170개, 도구 변동 실패 1개, 처리·대조 실패 1개. [직전 11개 최초 오류와 전체 회차별 결과](staff-questions.md)

**실행 결과 · 2026-11-28** — 예시 SQLite 복사본과 프로덕션 빌드에서 59개 함수 모두 성공 응답과 결과를 확인했다. 59개 모두 권한 없는 직원에게 403을 반환했고, 쓰기 30개는 동일 요청 ID 재전송 시 최초 결과를 반환했다. 테스트 열의 ‘실대화’는 이전에 브라우저와 실제 모델로 별도 확인한 항목이다. [전체 함수 통합 테스트](../web/test/catalog-contract.py)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF01~CF11 | 메뉴 검색 후 입력 문항과 대상 종류, 조회 원기록 메뉴를 확인합니다. | 구현 · workspace.schema<br>GET /api/pc-workspaces | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| CF01~CF11 | 원본 PC 메뉴별 날짜 범위의 기록·집계 결과 조회 | 구현 · workspace.list<br>GET /api/pc-workspaces/{menu}/records | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| CF01~CF11 | 원본 PC 메뉴에 검토한 업무 원기록 저장 | 구현 · workspace.record<br>POST /api/pc-workspaces/{menu}/records | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| CF01 · 1-1 | 입소 건 번호로 수급자와 입소 시각·기준 시각 상태 조회 | 구현 · admissions.get<br>GET /api/admissions/{admissionId} | 공통 연결 | Code Mode 계약 테스트 | 입소 직전과 입소 시각 경계, 조회 권한 검사 |
| CF01 · 1-1 · BR-ADM-01~04 · BR-PLAN-05 | 수급자의 전체 실제 입퇴소·등급·생활실 이력 조회 | 구현 · residents.history<br>GET /api/residents/{residentId}/history | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| CF01 · 1-1 · BR-ADM-01~04 · BR-PLAN-05 | 수급자 문서·계약·외부 접수·확정 계획 설명 이력 | 구현 · admissionFiles.list<br>GET /api/residents/{residentId}/files | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| CF01 · 1-1 · BR-ADM-01~04 · BR-PLAN-05 | 입소 확인·보호자·계약·계획 설명·외부 제출 문서 생성 | 구현 · admissionFiles.create<br>POST /api/residents/{residentId}/files | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| CF01 · 1-1 · BR-ADM-01~04 · BR-PLAN-05 | 계약 설명 서명 확정, 계획 동의 또는 기관 제출 접수·반려 단계 처리 | 구현 · admissionFiles.advance<br>POST /api/admission-files/{fileId}/events | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| NEW-DASH | 기준일 입소·외출·방문객 현황 조회 | 구현 · facility.dashboard<br>GET /api/facility-dashboard | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 하루 원기록·사실 기반 문장 초안과 변경 여부 조회 | 구현 · review.day<br>GET /api/care-review/day | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 하루 원기록 검토 및 확인 차수 보존 | 구현 · review.confirmDay<br>POST /api/care-review/day | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 월중 입소일별 미확인·변경 기록과 출력 차수 조회 | 구현 · review.month<br>GET /api/care-review/month | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 검토한 월간 시설용 기록 확정본 생성 | 구현 · review.closeMonth<br>POST /api/care-review/month | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 고정한 월간 출력본과 수령 증빙 조회 | 구현 · review.archive<br>GET /api/care-review/archive | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-REC · BR-AI · BR-MON · BR-OUT | 월간 출력본 직접 수령 확인 기록 | 구현 · review.delivery<br>POST /api/care-review/archive | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-CASE-01~03 | 지정한 관찰 기간과 최소 반복 횟수로 식사 기록과 계획을 대조해 사례 후보 근거 조회 | 구현 · case.candidates<br>GET /api/case-candidates | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-INT-02 | 원본 키를 유지해 시설 자료 시험 이전·오류·예정 건수 대사 | 구현 · migration.preview<br>POST /api/resident-imports | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-INT-02 | 시설 자료 이전 배치의 행별 오류·원본 키 연결과 실제 건수 조회 | 구현 · migration.get<br>GET /api/resident-imports/{batchId} | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-INT-02 | 검토된 시설 자료 시험 이전 내역을 재검증하고 확정 | 구현 · migration.confirm<br>POST /api/resident-imports/{batchId}/confirm | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| NEW-DASH · BR-DASH | 입소·퇴소 예정 등록 및 취소 | 구현 · admission.schedule<br>POST /api/admission-schedule | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-COM-03 · BR-REC | 요양·간호 원기록의 사유 있는 정정 | 구현 · workspace.correct<br>POST /api/pc-workspaces/{menu}/records/{recordId}/corrections | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-COM-03 · BR-REC | 원기록 차수 및 이전·정정값, 기록자와 사유 조회 | 구현 · workspace.corrections<br>GET /api/pc-workspaces/{menu}/records/{recordId}/corrections | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-AI-01~02 | 확인할 원기록의 관찰·조치·사유로 특이사항 초안 작성 | 구현 · review.noteDraft<br>GET /api/care-review/note | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| BR-COM-01 · CF10 10-2/10-6 | 승인된 보호자 연결 및 확정 월간 문서의 제한 공개 링크 발급 | 구현 · family.shareIssue<br>POST /api/family-shares | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-COM-01 · CF10 10-6 | 특정 보호자 문서 링크 즉시 회수 | 구현 · family.shareRevoke<br>POST /api/family-shares/{shareId}/revoke | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| BR-PLAN-01~03 · D03 | 시설이 승인한 평가 양식과 문항을 새 버전으로 등록·개정 | 구현 · forms.install<br>POST /api/assessment-templates | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| CF02 · 2-1-1 · BR-REC-03 | 식사 실제 제공값·수행자 정정 및 이력 조회 | 구현 · meal.correct, meal.corrections<br>POST·GET /api/meals/{mealId}/corrections | 공통 연결 | 자동 · API·Code Mode | 원본 보존, 차수 충돌, 대리 사유와 권한 검사 |
| CF02 · 2-1-1 · BR-REC-01~03 | 끼니별 통합 입력 대상과 유효 식사 계획, 이미 작성한 실적 조회 | 구현 · meal.batchOptions<br>GET /api/meal-batch | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 |
| CF02 · 2-1-1 · BR-REC-01~03 | 선택한 여러 수급자의 끼니별 식사 실적 일괄 저장 | 구현 · meal.recordBatch<br>POST /api/meal-batch | 공통 연결 | 자동 · Code Mode | 점검 · 무권한 호출 거부 및 동일 요청 재전송 |
| CF01 · 1-4 | 수급자·보호자 상담 기록 작성 | 구현 · consultation.record · POST /api/consultations | 공통 연결 | PC·API·Code Mode 자동 | 점검 · 비인가 작성, 요청 재전송·내용 충돌, 대상 누락 |
| CF01 · 1-4 | 날짜별 상담 내역·작성 직원 조회 | 구현 · consultation.list · GET /api/consultations | 공통 연결 | PC·API·Code Mode 자동 | 점검 · 권한 없는 조회, 해당일 기록 없음 |
| CF01 · 1-5 | 외출·외박 출발 기록 | 구현 · outing.depart<br>POST /api/outings | 공통 연결 | 자동 · Code Mode | 점검 · 열린 외출과 퇴소 충돌 검사 |
| CF01 · 1-5 | 출발 건의 복귀 시각 기록 | 구현 · outing.return<br>POST /api/outings/{outingId}/return | 공통 연결 | 자동 · Code Mode | 점검 · 출발 전 복귀 차단 |
| CF01 · 1-9 | 조회 날짜에 걸치는 외출·외박 내역과 출력 | 구현 · outing.list<br>GET /api/outings | 공통 연결 | 자동 · Code Mode | 점검 · 날짜 경계와 익일 복귀 |
| CF01 · 1-10 | 월별 입퇴소 건수와 월말 재원 인원 조회 및 출력 | 구현 · admissions.monthlyStatistics<br>GET /api/admission-statistics | 공통 연결 | 자동 · Code Mode | 점검 · 재입소 건과 재원 인원 구분 |
| CF01 | 이름·생년월일로 수급자를 등록하고 생성 번호를 반환 | 구현 · `register`<br>`POST /api/residents` | 등록 폼 | 자동 · Code Mode / 실대화 | 점검 · 이름·생년월일 미입력, 취소. 동명이인 신규 등록 정책 검수 필요 |
| BR-DASH-03 | 기준 시각의 수급자 목록·입소 상태·생활실을 조회 | 구현 · `residents.list`<br>`GET /api/residents` | 목록 표시 | 자동 · Code Mode / 실대화 | 점검 · 직전 대상 제외 목록. 과거 집계와 화면 합계 대사 필요 |
| BR-DASH-03 | 수급자 한 명의 기준 시각 상태·생활실·등급을 조회 | 구현 · `residents.get`<br>`GET /api/residents/{residentId}` | 공통 연결 | 자동 · Code Mode | 점검 · 퇴소 직전·정각·재입소 시점 상태, 목록과 단건 결과 일치 |
| BR-ADM-02 | 등록한 수급자의 입소 일시를 기록해 입소 건을 생성 | 구현 · `admit`<br>`POST /api/residents/{residentId}/admissions` | 공통 연결·저장 확인 | 자동 · Code Mode / 실대화 | 점검 · 재입소 시 이전 입소 건과 다른 번호 부여. 기존 기간 중복 차단 구현 |
| BR-DASH-03 | 열린 입소 건에 실제 퇴소 시각을 저장 | 구현 · `discharge`<br>`POST /api/admissions/{admissionId}/discharge` | 대상·시각 확인 후 저장 | 자동 · Code Mode / 실대화 | 점검 · 수급자 번호와 입소 건 번호 충돌, 미입소, 날짜만 입력. 저장 시 기존 퇴소·이후 기록 재검사 |
| BR-ADM-01 | 인정등급과 적용 시작일·유효 종료일을 이력으로 저장 | 구현 · `changeGrade`<br>`POST /api/residents/{residentId}/recognitions` | 공통 연결 | 자동 · Code Mode | 점검 · 적용일과 만료 다음 날의 등급 조회. 기간 충돌 검사 구현 |
| BR-DASH-05 | 입소 건의 생활실과 이동 시각을 이력으로 저장 | 구현 · `moveRoom`<br>`POST /api/admissions/{admissionId}/rooms` | 공통 연결 | 자동 · Code Mode | 점검 · 이동 직전·정각 생활실 조회, 퇴소 정각 이동 거부 |
| BR-PLAN-01 | 평가 양식 버전 목록을 표시 | 구현 · `forms.list`<br>`GET /api/assessment-templates` | 공통 연결·순번 참조 | 자동 · Code Mode / 실대화 | 점검 · 화면 순서와 양식 ID 대응. 실사용 공식 양식 승인 필요 |
| BR-PLAN-02 | 양식 버전의 문항·필수값·작성 직종을 조회 | 구현 · `forms.get`<br>`GET /api/assessment-templates/{templateVersionId}` | 공통 연결 | 자동 · Code Mode | 구현 · 버전별 조회. 양식 개정 후 과거 문항 대조 필요 |
| BR-PLAN-03 | 입소 건별 평가를 유형별로 조회 | 구현 · `assessment.list`<br>`GET /api/admissions/{admissionId}/assessments` | 공통 연결 | 자동 · Code Mode | 점검 · 빈 목록과 유형별 작성 후 목록. 여러 입소 건 간 분리 추가 검수 |
| BR-PLAN-01 | 입소 건·양식 버전·평가일로 초안을 생성 | 구현 · `assessment.create`<br>`POST /api/admissions/{admissionId}/assessments` | 공통 연결·저장 확인 | 자동 · Code Mode / 실대화 | 점검 · 선택한 양식 유지, 입소 번호·평가일 누락 시 재질문 |
| BR-PLAN-03 | 평가 원응답·작성자·미작성 필수 문항을 조회 | 구현 · `assessment.get`<br>`GET /api/assessments/{assessmentId}` | 공통 연결 | 자동 · Code Mode | 점검 · 작성 전 누락 필수 문항 반환. 직종별 상세 화면 추가 검수 |
| BR-PLAN-02 | 문항별 답변과 원점수를 현재 수정 차수에 저장 | 구현 · `assessment.answer`<br>`PATCH /api/assessments/{assessmentId}` | 공통 연결·저장 확인 | 자동 · Code Mode | 점검 · 역할 회수 후 재전송 거부. 실제 양식별 점수 산식 미확정 |
| BR-PLAN-03 | 필수 응답을 검사하고 작성 완료 상태로 전환 | 구현 · `assessment.complete`<br>`POST /api/assessments/{assessmentId}/complete` | 공통 연결·저장 확인 | 자동 · Code Mode | 점검 · 필수 응답 누락 시 거부, 응답 후 완료. 운영 양식 검수 필요 |
| BR-PLAN-04 | 평가 근거·적용 기간을 연결해 계획 버전 초안 생성 | 구현 · `plan.create`<br>`POST /api/admissions/{admissionId}/care-plans` | 공통 연결·저장 확인 | 자동 · Code Mode | 점검 · 이전 버전을 연결한 후속 계획 생성. 시설별 예외 검토 필요 |
| BR-PLAN-05 | 계획 버전의 서비스 항목과 근거 평가를 조회 | 구현 · `plan.get`<br>`GET /api/care-plans/{planVersionId}` | 공통 연결 | 자동 · Code Mode | 점검 · 로그인 누락·조회 권한 |
| BR-PLAN-04 | 초안의 서비스·도움·주기·횟수·담당자·근거를 수정 | 구현 · `plan.edit`<br>`PATCH /api/care-plans/{planVersionId}` | 공통 연결·저장 확인 | 자동 · Code Mode | 구현 · 예상 수정 차수 검사. 동시 편집 충돌 UX 검수 필요 |
| BR-PLAN-05 | 권한 있는 직원이 기간을 검토한 계획을 확정 | 구현 · `plan.confirm`<br>`POST /api/care-plans/{planVersionId}/confirm` | 공통 연결·저장 확인 | 자동 · Code Mode | 점검 · 동시 세션 권한 분리, 권한 회수 후 재전송 거부 |
| BR-PLAN-05 | 입소 건·기준일로 그날 유효한 계획 버전을 조회 | 구현 · `plan.effective`<br>`GET /api/admissions/{admissionId}/care-plans/effective` | 공통 연결 | 자동 · Code Mode | 점검 · 후속 버전 종료 후 이전 버전 부활 방지 |
| CF01 · 1-2 · BR-PLAN-01~03 | 입소 건별 반기 평가·계획 상태, 최근 일자, 원본 경로를 조회 | 구현 · `assessment.halfYearStatus`<br>`GET /api/assessment-status` | 공통 연결 | 자동 · Code Mode | 점검 · 해당 반기의 완료 평가·확정 계획, 입소 전 반기의 빈 결과. 계획에 연결된 설명 원본 반영. 기산일 예외 현장 검수 필요 |
| 13~15절 BR-REC-01~04, BR-NOTE-01~03 | 입소 건·시설 날짜별 실제 식사 제공 사건을 조회 | 구현 · `meal.list`<br>`GET /api/admissions/{admissionId}/meals` | 공통 연결 | 자동 · Code Mode | 점검 · 자정 경계, 한 끼 복수 제공, 기록 당시 계획 버전 유지 |
| 13~15절 BR-REC-01~04, BR-NOTE-01~03 | 실제 식사 형태·도움·섭취 또는 미제공 사유를 기록 | 구현 · `meal.record`<br>`POST /api/admissions/{admissionId}/meals` | 공통 연결·저장 확인 | 자동 · Code Mode | 점검 · 재시도 중복 방지, 같은 키의 다른 내용 충돌, 미제공 사유 누락, 권한 부족 |
| BR-NOTE-01 · TC06 | 대상·날짜·끼니별 계획과 실제를 비교하고 섭취자를 조회 | 구현 · `meal.compare`<br>`POST /api/meal-comparison` | 재질문·이름 선택·표/그래프 | 자동 · Code Mode / 실대화 | 점검 · 서로 다른 조합, 오타·동명이인, 기록 없음, 전체 기간, 페이지 경계 |

식사 비교의 기존 단건 경로는 `GET /api/meal-comparison`이다. 표의 함수별 권한과 세부 인자는 [업무 카탈로그](../web/codemode/operations.json)에서 확인할 수 있다.

수정한 평가 응답·원점수와 변경 사유는 `assessment_answer_revision`에 저장한다. 완료본 정정은 `assessment_amendment`로 전후 평가를 연결한다. 하루 확인본과 월간 인쇄본은 `care_day_review` 및 `care_month_report`, 보호자 공개 승인과 실제 열람은 `family_document_share` 및 `family_document_view`에 보존한다.

**SQLite 원본** · 수급자와 입소 이력은 `resident / admission / recognition / room_assignment`, 평가는 `assessment_template_version / assessment_template_item / basic_assessment_category / assessment / assessment_answer`, 계획과 식사는 `care_plan_version / care_plan_item / care_plan_evidence / care_plan_meal / meal_record`에 저장한다. 직원·권한·세션은 `staff / staff_role / role_permission / session`, 쓰기 재전송 결과는 `command_receipt`를 사용한다. [스키마](../web/database/template.sql) · [공통 연습 양식](../web/database/training-templates.sql)

## 2. 업무 전반의 구현 범위와 남은 기능

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| BR-COM-01 · BR-TXN-01~02 | 직원 로그인·세션·업무 권한과 쓰기 재전송을 검사 | 구현 · 인증 경로·API 훅 | 직원 세션 적용 | 테스트 로그인 실대화·권한 자동 | 점검 · 401/403, 역할 회수, 재전송. Google 실계정·운영 콜백 미검증 |
| 프로젝트 확장 · BR-UI-01~02 연계 | 이전 조건·결과의 실제 ID를 이어받아 조회·작성·취소 | 구현 · POST /api/chat 및 /api/code-mode/execute | 공통 처리기·등록 폼·결과 표시 | 자동·실대화 | 점검 · 다른 세션 참조 거부, 취소 뒤 저장 차단, 순번과 ID 구별. 96개 메뉴 HTTP·Code Mode 계약 검증. 실제 모델로 6-2 점검 작성·확인 저장·재조회, 입소 날짜 보존 후 시각 입력·저장 전 확인, 현황 기준일에 “지금”으로 조회 검증. Chrome에서 날짜 폼의 오늘 버튼·입력 완료·현황 응답 검증 |
| 개발 기준 · BR-PLAN-01~02 연계 | template/example 스키마와 공통 평가 양식·문항 동기화 | 대상 아님 · DB 검사·훅 | 대상 아님 | 자동 · DB 쌍 검사 | 구현 · 공통 기준 데이터와 외래키 검사. 예시 업무 행은 example에 저장 |
| BR-ADM-01~04 · D02 | 단계별 서류·계약·보호자 설명·외부 접수 기록 | 구현 · admissionFiles 및 residents.history | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 제출·반려·재개정 검증. 기관별 제출 기한과 실제 외부 접수 검수 필요 |
| BR-PLAN-01~05 · D03 | 평가 문항 작성·계획 차수·설명과 통보 이력 | 구현 · assessment, plan, admissionFiles | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 필수 응답·원점수 정정 전후·양식 개정 후 과거 응답·증빙 단계 검증. 실제 승인 문항·산식과 기산일 D03 확인 필요 |
| NEW-DASH · BR-DASH-01~05 · BR-VIS-01~04 | 입퇴소 예정과 실적·외출·면회 현황과 상세 | 구현 · facility.dashboard 및 admission.schedule | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 기준시각·예약 취소·정원·동시 승인 검증 |
| BR-REC-01~05 · BR-NOTE-01~03 · D06 | 원기록·대리 입력·하루 확인·정정 이력 | 구현 · workspace 및 review | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 중복 요청·대리 권한·정정 전후 보존. 법적 전자서명·기관의 과거 입력 허용 기간은 미검수 |
| BR-AI-01~02 | 원기록 사실로 초안 생성·배치 제안·작성자 확인 | 구현 · review.noteDraft 및 review.confirmDay | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 원문 밖 모델 출력 배제·실패 시 직접 입력·초안과 확정값 보존 |
| BR-OUT-01~05 · BR-MON-01~04 · BR-RPT-01 | 월간 검토·확정본·직접 수령 이력·별지 제16호 인쇄 | 구현 · review 및 family.shareIssue | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 정정 전 보관본 재현·같은 사건 중복 방지·구간 분할. D01 공식 제출 및 실서식 필드 대조 필요 |
| BR-OPS-01~04 · 6-4 | 단위별 월간 캘린더·원기록 집계·제출·확정·정정 | 구현 · workspace 6-4 | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 원기록 변경 후 재검토·차수 이력 확인. 생활동별 집계는 현장 대사 필요 |
| BR-CASE-01~06 · 8-5 | 원기록 기반 사례 후보와 선정·회의·조치·후속 평가 | 구현 · case.candidates 및 workspace 8-5 | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 반복 기준·중복 선정·조치 단계 검증. 기관의 선정 기준 승인 필요 |
| BR-FEE-01~04 · D08 | 기간별 요금·변경 안내·청구 확정·수납 대사 | 구현 · workspace 7·9·10-2-1 | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 월중 단가 변경·과다 대사·환불 한도 검증. 감경·반올림 규칙 D08 검수 필요 |
| BR-ATT-01~02 · BR-INT-01~02 | 시험 이전·행 오류·건수 대사·확정·외부 수동 제출 증빙 | 구현 · migration 및 admissionFiles | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 키 충돌·중복 확정 검증. 근태·발송·결제 연동 보류, 첨부·서명 원본 이전 미검수 |
| BR-COM-01~03 · D09 | 시설별 SQLite·권한·대리 입력·보호자 공개 범위·회수 | 구현 · workspace 및 family.shareIssue/Revoke | 공통 연결 | 자동 · API/Code Mode 및 관련 업무 테스트 | 연결 해제 시 열람 차단·이전 본 보존. D09 보존 기한·복구 정책 미검수 |

## 원본 PC 메뉴 · CF01 입소자와 기초평가 (13개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF01 · 1-1 | 입소자 기본사항과 이용 이력 (기록·관리) | 구현 · 등록·입퇴소·등급·생활실·서류 이력 | 일부 · 등록 폼·이력 도구 | PC·HTTP·Code Mode 자동 | 과거 기준시각과 개정·외부 접수 증빙 검증 |
| CF01 · 1-1-1 | 입소 대기 대상과 진행 상태 (기록·관리) · 최초 대기 접수 번호, 진행 상태, 신청인·연락 방법 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 최초 접수 번호·수급자·단계 전이 |
| CF01 · 1-2 | 기초평가 작성 현황 조회 (조회·출력) | 구현 · 반기 현황과 원본 평가·설명 증빙 연결 | 일부 · 공통 연결 | PC·Code Mode 자동 | 미작성 및 실제 설명 증빙 구분 |
| CF01 · 1-3 | 위험도와 욕구 평가 기록 (기록·관리) | 구현 · 평가 생성·응답·완료와 계획 초안·확정 | 일부 · 공통 연결 | PC·API·Code Mode 자동 | 승인된 공식 문항·점수표 적용 검수 필요 |
| CF01 · 1-4 | 대상자 및 보호자 상담 (기록·관리) | 구현 · 수급자별 상담 내용·후속 조치 저장, 일자별 조회 | 공통 연결 | PC 저장·API·Code Mode 자동 | 점검 · 권한, 빈 날짜 결과, 중복 요청, 미등록 수급자 |
| CF01 · 1-5 | 외출과 외박의 시각 및 복귀 (기록·관리) | 구현 · 위 함수표 참조 | 공통 연결 | 자동 · PC·Code Mode | 열린 외출과 퇴소 충돌 검사 |
| CF01 · 1-6 | 가족 소식과 안내문 제공 (기록·관리) · 문서 종류, 문서명, 수령인 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 제공 상태·수령인·증빙 |
| CF01 · 1-7 | 건강검진과 인권 확인의 연간 현황 (기록·관리) · 확인 항목, 상태, 확인 결과·미실시 사유 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 연간 기본 범위와 선택 기간 유지. 대상별 검진·인권 확인의 미작성, 원기록 번호와 작성자 대사 |
| CF01 · 1-8 | 입소자 현황 집계 (조회·출력) | 구현 · 기준시각 수급자 상태 집계와 대시보드 | 일부 · 목록 채팅 | PC·API·Code Mode 자동 | 외출·퇴소와 실제 재원 구분 |
| CF01 · 1-9 | 외출과 외박 내역 조회 (조회·출력) | 구현 · 위 함수표 참조 | 공통 연결 | 자동 · PC·Code Mode | 날짜 경계와 익일 복귀 |
| CF01 · 1-10 | 월별 입소자 통계 (조회·출력) | 구현 · 위 함수표 참조 | 공통 연결 | 자동 · PC·Code Mode | 재입소 건과 재원 인원 구분 |
| CF01 · 1-11 | 관절과 욕창 상태의 변화 조회 (조회·출력) · 원기록 3-1, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF01 · 1-12 | 연계 문서의 제공 이력 조회 (조회·출력) · 원기록 1-6 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF02 요양 제공과 실적 조회 (14개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF02 · 2-1 | 하루 요양 수행 기록 (기록·관리) · 제공 시각, 서비스, 제공 상태 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 실제 횟수·대리 입력·사건 취소와 정정 |
| CF02 · 2-1-1 | 끼니별 식사 도움 통합 입력 (기록·관리) | 구현 · meal.batchOptions, meal.recordBatch, meal.record, meal.correct, meal.corrections | 작성·조회·비교 | PC 다중 입력·API·Code Mode 자동 / 비교 실대화 | 복수 수급자·계획 선택, 미선택 건 제외, 행 오류 전체 롤백·재전송 대조, 대리 입력·정정 차수 |
| CF02 · 2-1-2 | 요양 화면의 측정 및 투약 기록 연결 (기록·관리) · 원기록 3-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF02 · 2-1-3 | 요양 특이사항의 모아보기 (기록·관리) · 원기록 2-1, 2-1-1, 2-2, 2-4, 2-5 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF02 · 2-1-4 | 음식 선호 확인과 반영 (기록·관리) · 음식, 선호, 확인 경위 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF02 · 2-2 | 배설 집중 관찰 (기록·관리) · 관찰 시각, 배설 구분, 관찰 결과 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF02 · 2-3 | 목욕 일정과 실제 제공 (기록·관리) · 목욕 예정 기록 번호, 예정일, 예정 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 원 목욕 일정과 실제 제공 구분 |
| CF02 · 2-4 | 신체 제한의 사유와 조치 기록 (기록·관리) · 시작 시각, 해제일, 해제 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 해제 일자·시각 짝 검증 |
| CF02 · 2-5 | 요양과 식사 조치 및 화장실 내역 (기록·관리) · 조치 시각, 조치 구분, 조치 내용 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF02 · 2-6 | 목욕 실시 내역 조회 (조회·출력) · 원기록 2-3 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF02 · 2-7 | 체위변경 대상과 제공 조회 (조회·출력) · 원기록 2-1, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF02 · 2-8 | 집중 배설 관찰 집계 (조회·출력) · 원기록 2-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF02 · 2-9 | 급여 제공내역 출력 (기록·관리) · 원기록 2-1, 2-1-1, 2-2, 2-3, 2-4, 2-5 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 보관본 인쇄 별지 제16호. 서명·미확정 매핑 현장 검수 필요 |
| CF02 · 2-10 | 서비스별 제공량 집계 (조회·출력) · 원기록 2-1, 2-1-1, 2-2, 2-3, 2-4, 2-5 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF03 간호 기록과 관련 조회 (13개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF03 · 3-1 | 간호와 투약 및 진료 수행 기록 (기록·관리) · 실시 시각, 기록 구분, 제공 상태 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 측정·투약량 단위와 진료기관 검증 |
| CF03 · 3-1-1 | 간호 기록 통합 조회 및 작성 (조회·출력) · 원기록 3-1, 3-1-2, 3-1-3, 3-1-4, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-1-2 | 입소자 체중 이력 (기록·관리) · 측정 시각, 체중(kg), 측정 조건·특이사항 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 0 이하 체중 차단·정정 이력 |
| CF03 · 3-1-3 | 구강 확인과 조치 (기록·관리) · 확인 시각, 구강 상태, 시행 조치 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF03 · 3-1-4 | 응급 발생과 대응 기록 (기록·관리) · 발생 시각, 발견 당시 상태, 대응 내용 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF03 · 3-2 | 욕창 예방 활동 (기록·관리) · 시행 시각, 예방 활동, 부위 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF03 · 3-3 | 욕창 예방과 간호 내역 조회 (조회·출력) · 원기록 3-1, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-4 | 욕창 위험도 평가 상태 조회 (조회·출력) | 구현 · 욕창 평가 작성 상태·평가 원본 열기 | 일부 · 공통 현황 도구 | PC·Code Mode 자동 | 공식 평가 점수/위험도 판정 기준 D03 확인 필요 |
| CF03 · 3-5 | 배설 및 관 관리 내역 조회 (조회·출력) · 원기록 2-2, 3-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-6 | 간호 제공 실적 통합 조회 (조회·출력) · 원기록 3-1, 3-1-2, 3-1-3, 3-1-4, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-7 | 욕창 간호 실적 조회 (조회·출력) · 원기록 3-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-8 | 외부 진료와 계약의사 진료 조회 (조회·출력) · 원기록 3-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF03 · 3-9 | 약 제공 내역 조회 (조회·출력) · 원기록 3-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF04 재활 일정과 제공 실적 (4개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF04 · 4-1 | 재활 치료 실시 기록 (기록·관리) · 치료 항목, 시작 시각, 종료 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 일정과 실시자·실시 여부 구분 |
| CF04 · 4-2 | 재활 치료 일정 (기록·관리) · 계획 치료 항목, 시작 시각, 종료 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 동일 대상 일정 충돌·원일정 취소 |
| CF04 · 4-3 | 재활 치료 실적 조회 (조회·출력) · 원기록 4-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF04 · 4-4 | 재활 일정 조회 및 출력 (조회·출력) · 원기록 4-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF05 프로그램 운영과 참여 (13개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF05 · 5-1 | 프로그램 실시와 참여 기록 (기록·관리) · 프로그램명, 시작 시각, 종료 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-1-1 | 외부 진행자와 봉사자 명부 (기록·관리) · 이름, 구분, 소속 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-1-2 | 가족 및 지역 교류 활동 (기록·관리) · 활동명, 교류 대상, 참여 대상·단체 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-2 | 프로그램 일정 편성 (기록·관리) · 프로그램명, 시작 시각, 종료 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-3 | 참여자 그룹 배정 (기록·관리) · 그룹명, 변경 구분, 배정·해제 사유 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 그룹 변경 전후 이력 |
| CF05 · 5-4 | 프로그램 기본사항 (기록·관리) · 프로그램명, 목표, 대상 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-5 | 프로그램 의견과 개선 반영 (기록·관리) · 프로그램명, 접수 의견, 검토 결과 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-5-1 | 치매 프로그램 담당자의 수행 기록 (기록·관리) · 프로그램명, 담당 업무, 시작 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-6 | 프로그램 운영 계획 (기록·관리) · 프로그램명, 계획 종료일, 운영 목표 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF05 · 5-7 | 입소자별 참여 내역 조회 (조회·출력) · 원기록 5-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF05 · 5-8 | 프로그램 실시 일지 출력 (기록·관리) · 원기록 5-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 실시 일지 출력 화면에서 실제 참여·불참 사유와 원기록 번호·작성자 확인 |
| CF05 · 5-9 | 프로그램 그룹 변경 이력 조회 (조회·출력) · 원기록 5-3 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF05 · 5-10 | 입소자별 프로그램 일정 조회 (조회·출력) · 원기록 5-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF06 위생과 안전 및 운영일지 (5개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF06 · 6-1 | 주별 식단 계획 (기록·관리) · 끼니, 식단, 식사 형태 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 월요일~일요일 조회로 주말을 포함한 원식단 반영 확인 |
| CF06 · 6-2 | 매일의 점검 기록 (기록·관리) · 장소, 점검 항목, 결과 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF06 · 6-3 | 주기별 점검 일정과 결과 (기록·관리) · 장소, 점검 항목, 점검 주기 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF06 · 6-3-1 | 감염 발생과 관리 이력 (기록·관리) · 감염명 또는 의심 증상, 관리 상태, 조치 내용 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF06 · 6-4 | 캘린더와 날짜별 시설운영일지 (기록·관리) · 적용 단위, 일지 상태, 시설 업무·검토 내용 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 기관/단위 초안·제출·확정과 원기록 변경 후 재검토 |

## 원본 PC 메뉴 · CF07 이용자 청구와 수납 (11개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF07 · 7-1 | 보호자 청구서 작성과 확정 (기록·관리) · 청구 단계, 확정할 초안 번호, 청구 시작일 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 초안과 확정·대상자 일치 |
| CF07 · 7-2 | 입금과 청구의 대사 (기록·관리) · 거래 구분, 금액 (원), 거래 증빙 번호 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 부분 대사·이중 대사·환불 한도 |
| CF07 · 7-2-1 | 의료비 공제용 자료 (기록·관리) · 수납 대사 번호, 공제 자료 대상액 (원), 대상액 확인 근거 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 환불·기발급 공제액 차감 |
| CF07 · 7-3 | 미수 내역과 후속 관리 (기록·관리) · 확정 청구 번호, 미수 후속 조치, 후속 확인일 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 후속 조치 없는 미수 원금 포함 |
| CF07 · 7-4 | 자동이체 요청과 결과 확인 (처리·연동) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 사업주와 시설의 기존 자동이체 시스템 및 이용 계약을 확인한 뒤 출금 요청·결과 수신 API 결정 |
| CF07 · 7-5 | 간편결제 요청과 결과 확인 (처리·연동) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 사업주와 시설의 기존 간편결제 시스템 및 이용 계약을 확인한 뒤 결제·취소 API 결정 |
| CF07 · 7-6 | 보호자 청구 대장 출력 (조회·출력) · 원기록 7-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF07 · 7-7 | 입금 대장 조회 (조회·출력) · 원기록 7-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF07 · 7-8 | 수납 대장 조회 (조회·출력) · 원기록 7-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF07 · 7-9 | 수납과 환불 거래 조회 (조회·출력) · 원기록 7-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF07 · 7-10 | 부담금의 간이 산정 (기록·관리) · 산정 방식, 직접 입력 단가 (원), 직접 입력 일수 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 요금 기간별 산정. 운영 감면·외박·반올림 규칙 미확정 |

## 원본 PC 메뉴 · CF08 종사자와 기관 활동 (15개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF08 · 8-1 | 종사자 기본사항과 재직 이력 (기록·관리) · 소속, 직종, 재직 변동 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-1-1 | 선임 돌봄 담당자의 수행 일지 (기록·관리) · 선임 담당 업무, 시작 시각, 종료 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-2 | 직원 근무표 편성 (기록·관리) · 근무 구분, 시작 시각, 종료일 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 야간 근무·중복 일정 검사 |
| CF08 · 8-3 | 직원 연간 일정 (기록·관리) · 활동명, 종료일, 일정 구분 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 연도 경계를 가로지르는 일정의 기간 중첩 조회 확인 |
| CF08 · 8-4 | 출퇴근 결과와 실제 근무 (기록·관리) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 시설의 출퇴근 시스템과 근태 기록 연동 범위를 사업주와 협의 |
| CF08 · 8-5 | 사례회의와 조치 이력 (기록·관리) · 사례 식별명, 사례 단계, 근거 또는 선정 사유 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 후보·회의·반영·후속 평가 순서 |
| CF08 · 8-6 | 기관 및 보호자 회의 (기록·관리) · 회의 구분, 안건, 참석자 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-7 | 인권과 재난 및 구강 직무 임종 교육 (기록·관리) · 교육 구분, 활동명, 강사 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-7-1 | 돌봄 직원 보수교육 (기록·관리) · 활동명, 교육 기관, 이수 시간(분) | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-8 | 봉사 활동 기록 (기록·관리) · 봉사자 또는 단체, 활동명, 시작 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-9 | 검진과 근골격계 확인의 연간 현황 (기록·관리) · 확인 항목, 진행 상태, 확인 기관 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 연간 기본 범위와 선택 기간 유지. 등록 직원별 검진·근골격계 확인 미작성과 작성자 대사 |
| CF08 · 8-10 | 서비스 질 개선 활동 (기록·관리) · 활동명, 개선 과제, 목표 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF08 · 8-11 | 직원 현황 조회 (조회·출력) · 원기록 8-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |
| CF08 · 8-12 | 직원별 제공 실적 조회 (조회·출력) · 원기록 8-1-1, 5-5-1, 4-1, 5-1, 2-1, 2-1-1, 2-2, 2-5, 3-1, 3-1-2, 3-1-3, 3-1-4, 3-2 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 실제 수행자 기준. 기록에 이름이 없는 실적은 별도 확인 |
| CF08 · 8-13 | 연차와 유급휴일 내역 (기록·관리) · 휴가 구분, 종료일, 사용 일수 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |

## 원본 PC 메뉴 · CF09 기관의 기준 설정 (7개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF09 · 9-1 | 기관 기본사항 (기록·관리) · 장기요양기관 기호, 기관명, 주소 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF09 · 9-1-1 | 초기 기준 자료와 설정 (기록·관리) · 설정 항목, 설정값, 변경 근거 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF09 · 9-2 | 건물과 생활실 구성 (기록·관리) · 건물, 층, 생활실 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF09 · 9-3 | 적용 요금과 수가 기준 (기록·관리) · 요금 항목, 종류, 단가 (원) | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 단가 적용 기간과 변경 이력 |
| CF09 · 9-4 | 제품 이용료 결제와 기간 연장 (처리·연동) · 제품명, 외부 납부 확인액 (원), 외부 납부 확인 증빙 번호 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 증빙 중복·기간 겹침 차단, 기준일 이용기간 조회. 공급사 결제 실행·라이선스 반영 미연동 |
| CF09 · 9-5 | 영상장비 차량 비품 고충 특별침실 운영 (기록·관리) · 운영 구분, 대상, 처리 내용 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF09 · 9-6 | 연간 부담금 집계 (조회·출력) · 원기록 7-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 원기록 번호 대조. 기관 실자료 출력 검수 필요 |

## 원본 PC 메뉴 · CF10 안내와 가족 소통 (11개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF10 · 10-1 | 문자 전송과 결과 (처리·연동) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 시설의 문자 발송 서비스와 전송·결과 조회 API를 사업주와 협의 |
| CF10 · 10-2 | 제공내역 문서 안내와 이력 (처리·연동) · 제공내역 문서 번호·버전, 수령인, 제공 방식 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 문서 제공 이력 및 승인 공개. 문자 발송 제외 |
| CF10 · 10-2-1 | 수가와 비급여 변경 안내 (처리·연동) · 변경 항목, 변경 구분, 단위 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF10 · 10-3 | 가족의 문서 열람 이력 (기록·관리) · 제공내역 안내 번호, 열람한 보호자, 열람 확인 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 보호자 포털 실제 열람과 수동 증빙 구분 |
| CF10 · 10-4 | 기관 알림과 자료 게시 (기록·관리) · 제목, 게시 내용, 공개 대상 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |
| CF10 · 10-5 | 기관 홈페이지 연계 기능 (기록·관리) · 기관 홈페이지 HTTPS 주소, 연계 페이지명, 연계 상태 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 공개 승인 필드·스냅샷 및 철회 후 404 검증. 외부 사이트 배포 미연동 |
| CF10 · 10-6 | 보호자 계정과 앱 연결 (기록·관리) · 보호자 계정 식별자, 수급자와의 관계, 연결 상태 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 수급자·보호자 공개 범위와 승인 회수 |
| CF10 · 10-7 | 면회 예약과 상태 (기록·관리) · 예약·방문 상태, 최초 예약 또는 당일 방문 번호, 예정 시각 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 동시 정원·시간 변경·취소·실제 방문 구분 |
| CF10 · 10-8 | 야간 순회 확인 태그 (기록·관리) · 처리, 스캔 값·태그 식별자, 등록할 장소 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 등록·해제, 키 입력·QR 시험 영상 판독과 서버 위치·중복 검사. 현장 장비 기종 미검수 |
| CF10 · 10-9 | 채널별 안내 전송 이력 (처리·연동) · 원기록 10-2, 10-2-1 | 구현 · list | workspace.list | 원기록 반영·API·Code Mode 자동 | 직접 제공·변경 안내 원본. 문자 결과 수집 보류 |
| CF10 · 10-10 | 평가 근거와 준비 문서 출력 (기록·관리) · 출력 제목, 평가 항목, 근거 문서 번호·버전 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 유효 입력·동일 요청 재전송 확인. 기관 실자료 대사 미실시 |

## 원본 PC 메뉴 · CF11 종사자 보수 (6개)

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| CF11 · 11-1 | 월별 직원 보수 대장 (기록·관리) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 고용노동부 임금대장 양식 적용을 보류. 시설의 기존 급여 시스템·양식 및 연동 필요성을 사업주와 협의 |
| CF11 · 11-2 | 퇴직 적립 내역 (기록·관리) · 적립 대상 시작일, 적립 대상 종료일, 적립액 (원) | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 적립 근거와 기간 기록. 운영 정산 대사 필요 |
| CF11 · 11-3 | 종사자 보수 계약 (기록·관리) · 계약 단위, 계약 단가 (원), 계약 시작일 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 계약 기간 겹침 차단 |
| CF11 · 11-4 | 수당과 공제 기준 (기록·관리) · 수당·공제 항목, 구분, 계산 방법·단위 | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 수당·공제 적용 기간·산정식 기록 |
| CF11 · 11-5 | 인건비 비중 산정 자료 (기록·관리) · 집계 시작일, 집계 종료일, 인건비 합계 (원) | 구현 · record/list | workspace.record/list | PC 저장·API·Code Mode 자동 | 비중 계산 분모 검증 |
| CF11 · 11-6 | 직원 보수와 지급 명세 조회 (조회·출력) | 보류 · 이번 구현 제외 | 보류 | 미실시 | 고용노동부 임금명세서 양식 적용을 보류. 시설의 기존 급여 시스템·양식 및 연동 필요성을 사업주와 협의 |

## 채널 접점 · 직원 모바일

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| MOB01 · CF01 | 입소자 관리 | 일부 · 공용 수급자 API | 일부 · 직원 채팅 | 해당 기기 업무 검수 미실시 | 남음 · 대상 전환·터치 입력·저장 상태 현장 검수 |
| MOB02 · CF01 | 평가와 상담 | 일부 · 공용 평가 API | 일부 · 직원 채팅 | 해당 기기 업무 검수 미실시 | 남음 · 대상 전환·터치 입력·저장 상태 현장 검수 |
| MOB03 · CF02 | 요양 수행 | 일부 · 공용 식사 API | 일부 · 직원 채팅 | 해당 기기 업무 검수 미실시 | 남음 · 대상 전환·터치 입력·저장 상태 현장 검수 |
| MOB04 · CF03 | 간호 수행 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB05 · CF04 | 재활 수행 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB06 · CF05 | 프로그램 실시 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB07 · CF05 | 프로그램 콘텐츠 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB08 · CF06 | 일일 점검 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB09 · CF08 | 직원 관리 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB10 · 공통 | 전자서명 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB11 · CF09 | 차량 운행 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB12 · CF10 | 입소자 앨범 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB13 · CF10 | 보호자 상담 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB14 · CF09 | 비품 대장 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| MOB15 · CF08 | 출퇴근 | 보류 · 이번 구현 제외 | 보류 | 미실시 | PC 8-4와 함께 보류. 시설의 근태 시스템과 모바일 기록 방식을 사업주와 협의 |
| MOB16 · 공통 | 개인 설정 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |

## 채널 접점 · 직원 태블릿

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| TAB01 · CF02 | 신체활동 기록 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB02 · CF02 | 인지 관련 기록 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB03 · CF02 | 입소자별 식사 | 일부 · 공용 식사 API | 일부 · 직원 채팅 | 해당 기기 업무 검수 미실시 | 남음 · 대상 전환·터치 입력·저장 상태 현장 검수 |
| TAB04 · CF02 | 끼니별 식사 | 일부 · 공용 식사 API | 일부 · 직원 채팅 | 해당 기기 업무 검수 미실시 | 남음 · 대상 전환·터치 입력·저장 상태 현장 검수 |
| TAB05 · CF02 | 화장실 기록 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB06 · CF05 | 프로그램 실시 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB07 · CF02 | 배설 집중 관찰 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB08 · CF02 | 목욕 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB09 · CF02 | 체위변경 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB10 · 공통 | 당일 일정 처리 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |
| TAB11 · CF06 | 일일 점검 | 미구현 | 미구현 | 미실시 | 미점검 · 기기 전환과 입력·저장 상태 |

## 채널 접점 · 보호자

| 명세서랑 연결번호 | 세부 기능 정의 | API 구현 여부 | 대화 구현 여부 | 테스트 여부 | Edge Case 점검 및 구현 여부 |
|---|---|---|---|---|---|
| FAM01 · CF03 | 건강 확인 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM02 · CF10 | 앨범 열람 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM03 · CF06 | 식단 확인 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM04 · CF02 | 기록지 열람 | 일부 · 승인된 월간 제공일·식사 내역 공유 | 직원의 공유 발급·회수 연결 | 자동 · 승인 범위·만료·회수 | 보호자 전용 링크와 확인코드 검증. 전체 보호자 앱은 별도 범위 |
| FAM05 · CF04 | 재활 내역 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM06 · CF05 | 프로그램 일정 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM07 · CF07 | 급여비용 명세 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM08 · CF07 | 입금 내역 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM09 · CF10 | 가정 안내 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM10 · CF10 | 면회 예약 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM11 · CF10 | 기관 알림 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |
| FAM12 · CF10 | 상담 | 미구현 | 미구현 | 미실시 | 미점검 · 연결·승인된 수급자별 열람 범위 |

## 운영 기준 확정 항목

원본의 현장 확인 사항이다. 각 항목에 담당자가 확인한 서식·정책·연동 결과를 연결해 운영 완료 여부를 갱신한다.

- **D01** 확정된 공단 서식의 개정본·필드 매핑·서명·분할·인쇄 대조 (기록 검토 담당자)
- **D02** 입소 서류·계약·보호자 설명·각 외부 보고의 기한과 예외 (입소·행정 담당)
- **D03** 평가·계획 날짜 선후, 반기·30일의 기산·공휴일·예외 (평가 담당자)
- **D04** 기존 운영일지 전 항목·결재·현원 집계 기준과 생활동 단위 (운영일지 작성·검토 담당)
- **D05** 사례 후보 반복 기준·대상 제외·알림·급한 관찰의 전달 (복지·간호·요양 담당)
- **D06** 하루 기록 완료 권한, 과거 정정·마감·대리 입력·서명 (업무 책임자·기관 관리자)
- **D07** 근태 장비·공단·희망이음·발송·결제의 실제 연동 방식 (행정·업체·개발자)
- **D08** 수가·감경·비급여·직원 보수·환불의 실제 산정과 적용 규칙 (청구·회계·인사 담당)
- **D09** 데이터 이전·보유·파기·보호자 공개·운영·복구, 면회객 정보 보유 기준 (기관 정보 담당·개발자)
- **D10** 시설급여 외 다른 급여 유형·별도 상품·앱 패키징 범위 (제품 책임자·개발자)
- **D11** 입퇴소 집계시각·생활실 이력, 면회 운영시간·정원·장소·승인 기준 (입소·면회 담당자)
- **D12** 면회객 필수정보·방문 확인·미방문 처리·보호자 신청 권한 (면회 담당자·기관 관리자)
## 검증 근거

[권한·평가·식사 API 테스트](../web/test/authorization.py) · [대화 상태·결과 참조 테스트](../web/test/workflow-intent.test.mjs) · [퇴소 확인 테스트](../web/test/discharge-review.test.mjs) · [계획 이력 테스트](../web/test/plan-history.test.mjs). 실대화 표시는 테스트 계정과 예시 데이터로 확인한 범위다. 운영 Google 계정이나 시설 실데이터로 수행한 인수 검수는 별도다.


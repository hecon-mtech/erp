# MTech 요양시설 업무

[업무 채팅 처리 흐름과 도구 목록](docs/chat-tools.md)

web에 독립 SvelteKit 프로젝트를 둡니다. docs/business에는 고용주의 원본 개발 명세서를 보관합니다. 명세서는 로컬에 보관하며 기본 Git 추적 대상에서 제외합니다.

[원본 명세 기준 기능 구현 현황](docs/implementation-status.md)에서 구현된 DB·API·채팅과 메뉴별 남은 작업을 확인할 수 있습니다. 직원이 사용할 메뉴별 질문과 입력 예시는 [직원용 업무·질문 안내](docs/staff-questions.md)에 정리했습니다.

## 웹 실행

Node.js 24.22 이상과 npm이 있는 macOS·Linux에서 프로젝트 루트의 스크립트를 실행합니다.

```sh
./start-web-mtech.sh
```

[개발 서버](http://127.0.0.1:5173/)에서 **테스트 계정으로 로그인**을 선택합니다. 스크립트는 Node.js 버전, npm, 잠금 파일과 설치된 패키지 트리를 확인합니다. 의존성이 빠졌거나 잠금 버전과 다르면 `npm ci --include=dev`로 설치합니다. 터미널에서 Ctrl+C로 종료합니다.

식사 비교용 예시 기록이 필요한 시연은 `./start-web-mtech.sh --demo`로 실행하고 [시연 서버](http://127.0.0.1:5174/)에 접속합니다. 시연 중 저장한 내용은 서버 종료 시 임시 DB와 함께 삭제됩니다.

### 모바일 증빙 촬영 UI

서버에 저장소를 복사하고 `./start-mobile-mtech.sh`를 실행합니다. 이 스크립트는 `mobile/`의 잠금 파일로 의존성을 확인하고 프로덕션 빌드 후 모바일 서버만 실행합니다. Node.js 24.22 이상과 npm이 필요합니다. PC 앱, SQLite, 업무 채팅 키가 없어도 됩니다.

기본 포트는 5175입니다. PC의 **1-1 입소자 기본사항**에서 이름을 조회하거나 명단에서 이름을 선택하면 수급자 정보와 증빙 카드를 엽니다. 업무 채팅에서는 “예시가람의 증빙 촬영 QR을 보여줘”로 촬영 QR만 열 수 있습니다. “예시가람 프로필 보여줘”는 이름·만 나이와 입소 정보를 표시합니다. 카드에 표시한 재원 기간은 한국 날짜 기준 입소일과 마지막 날을 포함한 일수입니다.

PC의 `web/.env`에 모바일 HTTPS 주소 `MTECH_MOBILE_URL`, 시설 고유값 `MTECH_FACILITY_ID`를 설정합니다. PC와 모바일의 서버 환경에 동일한 `MTECH_CAPTURE_SECRET`(32자 이상)을 설정합니다.

- PC의 `evidence.profile`은 직원 세션을 검사하고 수급자 정보와 사진 목록을 제공합니다. 촬영 권한이 있는 직원에게 10분 동안 해당 수급자에게 사진을 등록할 수 있는 서명 QR을 발급합니다.
- 모바일의 `POST /api/capture`는 QR을 검증하고 JPEG·PNG를 S3에 직접 저장합니다. QR당 20장, 한 장당 8MB입니다. 객체 키에 시설·수급자·종류·촬영일이 포함됩니다. PC가 꺼져 있어도 발급된 QR의 유효시간 동안 등록됩니다.
- 프로필에서 **등록 사진**을 펼칠 때마다 S3 목록을 조회합니다. 사진을 선택하면 직원 세션으로 `GET /api/residents/{residentId}/evidence/{photoId}`를 호출해 원본을 읽습니다.
- 두 서버 모두 공식 JavaScript SDK를 사용합니다. 모바일 서비스에는 대상 버킷의 `s3:PutObject`, PC에는 시설 범위의 `s3:ListBucket`과 `s3:GetObject`가 필요합니다. 계정은 057654277804, 리전은 ap-northeast-2입니다. PC의 전용 프로필은 `MTECH_S3_PROFILE`로 지정합니다. AWS CLI 설치 없이 서버 환경의 SDK 자격 증명을 사용할 수 있습니다.
- `web/test/evidence.py`는 두 앱을 빌드한 뒤 별도 시설 DB와 로컬 S3 대역으로 QR 판독, 모바일 업로드, PC 원본 대조, 만료·권한·재전송을 검사합니다.

등록한 사진은 “예시가람 증빙 보여줘”처럼 채팅에서 조회합니다. 미리보기를 열면 서버가 해당 이미지를 OpenAI에 보내 한국어 설명을 생성합니다. 촬영 시 설명 입력은 필요하지 않습니다.

### 업무 채팅 키 설정

1. [OpenAI API 키 관리](https://platform.openai.com/api-keys)에서 사용할 프로젝트의 키를 생성합니다. 해당 프로젝트에 API 사용 한도와 모델 접근 권한이 있어야 합니다.
2. 프로젝트 루트에서 아래 명령으로 설정 파일을 준비합니다. 기존 파일이 있으면 그대로 사용합니다.

   ```sh
   (umask 077; test -f web/.env || cp web/.env.example web/.env)
   ```

3. 편집기로 `web/.env`를 열고 `OPENAI_API_KEY=` 뒤에 발급받은 값을 붙여 넣습니다. `OPENAI_TEXT_MODEL`에는 함수 호출을 지원하는 모델 ID를 입력합니다. 이 프로젝트의 실측 모델은 `gpt-5.4-mini`입니다. 실제 키는 Git에서 제외되는 `web/.env`에만 보관합니다.
4. 서버를 실행하고 테스트 계정으로 로그인한 뒤 업무 채팅에 “수급자 목록을 보여줘”를 입력해 확인합니다. 키를 나중에 설정해도 테스트 로그인과 PC 메뉴를 먼저 사용할 수 있습니다.

운영 Google 로그인에는 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `MTECH_STAFF_EMAILS`를 설정합니다. Google 웹 클라이언트에 실제 접속 도메인의 HTTPS 콜백 주소를 등록합니다. 로컬 OAuth를 사용할 때도 시작 주소의 호스트와 등록한 콜백 호스트를 일치시킵니다. 개발용 테스트 로그인에는 Google 설정이 필요하지 않습니다. 운영에서는 승인된 직원에게 8시간 세션을 발급합니다. 계정 제거 시 활성 세션 폐기는 후속 범위입니다. 코드와 빌드는 `web`에서 `npm run check`, `npm run build`로 검증합니다.

## 시설 데이터와 업무 API

직원 단말은 SvelteKit 시설 서비스에 접속하고 서버가 시설 SQLite를 엽니다. 현행 테이블과 업무별 HTTP 경로·검수 상태는 [기능 구현 현황](docs/implementation-status.md)에 정리했습니다. Code Mode 인자·권한은 [업무 카탈로그](web/codemode/operations.json)에서 확인합니다.

수급자 번호(residentId)와 입소 건 번호(admissionId)는 별도로 발급됩니다. 퇴소 확인 화면에는 실제 입소 건과 시설 시간대의 퇴소 일시를 표시합니다. 날짜만 입력하면 시각을 추가로 확인합니다.

## 평가와 급여제공계획 API

원본 12절 BR-PLAN-01~05에 대응합니다. 입소 건의 평가와 근거 응답, 계획 버전·항목·근거 평가를 연결합니다. 서버는 세션에서 작성자를 얻고, 평가 문항의 직종과 계획 확정 담당 권한을 확인합니다. 새 업무의 쓰기에는 requestId, 기존 초안 변경에는 expectedRevision이 필요합니다. 저장된 응답을 잃었으면 동일한 요청 ID와 본문을 재전송합니다.

| 업무 | HTTP API |
|---|---|
| 양식 목록·문항 | GET /api/assessment-templates · GET /api/assessment-templates/{templateVersionId} |
| 입소별 평가 조회·초안 생성 | GET 또는 POST /api/admissions/{admissionId}/assessments |
| 평가 원본·응답 수정·완료 | GET 또는 PATCH /api/assessments/{assessmentId} · POST /api/assessments/{assessmentId}/complete |
| 계획 버전 생성 | POST /api/admissions/{admissionId}/care-plans |
| 계획 버전 조회·초안 수정·확정 | GET 또는 PATCH /api/care-plans/{planVersionId} · POST /api/care-plans/{planVersionId}/confirm |
| 날짜별 확정 계획 | GET /api/admissions/{admissionId}/care-plans/effective?date=YYYY-MM-DD |

기간은 한국 시설 날짜 기준으로 양 끝을 포함합니다. 변경 시 이전 버전과 근거 평가를 지정합니다. 기간이 겹치거나 비면 검토 결과를 확인한 뒤 reviewPeriod로 승인합니다. 기준일 응답의 applicablePeriod는 후속 버전을 반영한 실제 적용 구간이며, plan은 당시 확정 원본과 그날 유효한 서비스 항목입니다. 과거 확정 원본의 종료일은 최초 입력값을 보존합니다.

web/database/template.sql은 공통 스키마, 두 SQLite 파일에는 동일한 평가 양식과 문항이 들어 있습니다. 두 파일 모두 template.sql과 training-templates.sql을 차례로 적용하고, example.sqlite에만 example.sql로 가상 업무 기록을 추가합니다. npm run check와 npm run build가 스키마 및 공통 기준정보의 일치를 검사합니다. 새 체크아웃에서 git config --local core.hooksPath .githooks를 실행하면 커밋 직전에도 스테이징한 SQL·DB를 같은 기준으로 검사합니다. 개발 서버는 연습용 평가 양식 일곱 개와 테스트 직원 역할을 사용합니다. 운영 적용 시 기관이 승인한 양식·문항 버전과 직원별 역할을 등록해야 합니다.

## 업무 Code Mode MCP

프로젝트 루트의 .codex/config.toml에 등록된 mtech-care는 web/codemode/server.mjs로 기동합니다. 로컬 개발 설정은 localhost 개발 서버의 테스트 로그인을 사용합니다. 배포 환경에서는 MTECH_URL과 로그인한 직원의 MTECH_SESSION을 실행 환경에서 전달합니다. 로컬 검색에는 서버 연결이 필요 없고 업무 실행은 SvelteKit 서버에 인증됩니다.

- search에 한국어 업무 키워드를 전달하면 함수명·원본 요구 ID·자료형·필수 인자·경로를 반환합니다. 함수 정의는 [업무 목록](web/codemode/operations.json)에 있습니다.
- execute는 격리된 QuickJS에서 JavaScript 함수 본문을 실행합니다. call에 operation과 arguments를 전달하고 return으로 결과를 반환합니다. 같은 실행에서 조회 결과의 ID를 다음 호출에 넘길 수 있습니다. 서로 다른 쓰기는 각각 새 requestId를 사용합니다.
- 각 call은 needs_input, success, error와 동일한 여섯 필드를 반환합니다. 조회 결과가 여러 명이면 대상을 확인하고, 다음 단계는 앞선 호출의 성공을 확인한 뒤 진행합니다.

예를 들어 search에서 ‘기준일 급여제공계획’을 찾은 뒤 예시 DB의 입소 건 1을 다음 코드로 조회합니다.

```js
return call({
  operation: "plan.effective",
  arguments: { admissionId: 1, date: "2026-11-15" }
});
```

## 반기별 기초평가 작성 현황 (명세 1-2)

직원 인증 후 `GET /api/assessment-status?year=2026&half=2`로 조회합니다. 선택 인자 residentId로 한 사람의 입소 이력만 볼 수 있습니다. Code Mode 함수는 assessment.halfYearStatus입니다.

한국 시간 기준 반기에 이용기간이 걸치는 입소 건마다 한 행을 반환합니다. 낙상·욕창·인지·욕구사정·결과평가는 평가일, 계획은 적용 시작일로 반기를 정합니다. 같은 항목에 여러 원본이 있으면 가장 최근 날짜와 ID의 상태·날짜·상세 API 경로를 반환합니다. 원본이 없으면 not_recorded입니다. 설명 상태는 해당 계획에 연결한 보호자 설명 원본에서 확인합니다. 개별 평가 양식은 연습용 관찰 문항이며 시설 승인 배점은 미포함입니다.

## 직원 계정 권한 (BR-COM-01)

한 시설 서버는 한 시설 SQLite를 엽니다. 로그인 세션·직원 역할·업무 대상은 이 연결에서 조회합니다. Google 로그인 허용 이메일은 계정 인증에 사용하며, 업무 접근에는 시설 DB의 역할 배정이 필요합니다. 기존 운영 직원도 이 기준을 적용합니다.

| 역할 | 기본 허용 업무 |
|---|---|
| viewer | 시설의 수급자·평가·계획·현황 조회 |
| admissions_clerk | 조회, 수급자 등록, 입퇴소·인정등급·생활실 변경 |
| care_worker | 조회, 담당 양식·문항의 평가 작성 및 완료 |
| assessor | 조회, 평가 작성 권한. 양식에 지정된 직종 역할도 배정해야 함 |
| plan_editor | 조회, 계획 초안 생성·수정 |
| plan_manager | 조회, 계획 초안 생성·수정·확정 |

한 직원의 여러 역할이 허용하는 행위는 합산됩니다. 기본 역할별 허용 업무는 template.sql의 role_permission에서 관리합니다. 시설 DB를 관리하는 운영자는 web에서 다음 명령으로 직원 역할을 관리합니다.

```sh
node database/staff-role.mjs list
node database/staff-role.mjs grant '<직원 ID>' viewer
node database/staff-role.mjs revoke '<직원 ID>' viewer
```

공통 서버 훅은 API 메서드와 라우트를 operations.json에 명시된 권한과 대조합니다. 미인증은 401, 등록되지 않은 업무와 권한 부족은 403입니다. 권한은 매 요청의 현재 역할로 판단합니다. 쓰기는 저장 트랜잭션 안에서 세션과 권한을 다시 확인하며, 이전 결과를 재전송할 때도 현재 문항 직종을 검증합니다. 로컬 테스트 계정은 최초 생성 때만 역할을 배정합니다.

직원 웹 세션에서 Code Mode를 실행할 때는 같은 출처의 `POST /api/code-mode/execute`에 JSON `{"code":"return call({operation:'residents.list',arguments:{}})"}`을 전송합니다. 내부 호출은 해당 HTTP 요청의 직원 세션을 사용합니다. 단독 stdio MCP는 실행 프로세스에 설정한 단일 세션을 사용합니다. 웹 실행 진입점은 인증된 세션을 확인하고 실제 데이터 접근 때 각 업무 API가 권한을 판단합니다.

검수는 web에서 `npm run build` 후 `python3 test/authorization.py`로 수행합니다. 예시 DB 복사본과 독립 직원 계정으로 직접 HTTP와 Code Mode의 조회·수정·확정·회수를 검사합니다.

## 하루 식사 제공 기록 (명세 13~15절)

직접 수행한 직원은 POST /api/admissions/{admissionId}/meals (meal.record)로 기록합니다. 역할 care_worker에 meal.write가 부여됩니다. GET /api/admissions/{admissionId}/meals?date=YYYY-MM-DD (meal.list)는 care.read 권한으로 한국 시설 날짜별 원본을 조회합니다.

meal은 breakfast, lunch, dinner, snack 중 하나이며 계획 항목의 meal.lunch 또는 lunch 같은 서비스 코드와 대응합니다. 서버가 occurredAt 시각의 입소 건·유효 계획·항목을 검증합니다. 같은 끼니의 후보가 여러 개면 planItemId를 지정합니다. 제공함(provided)은 실제 식사 형태·도움·섭취량이 필수이며, 섭취 없음(none), 거부(refused), 관찰하지 못함(unknown)을 구분합니다. 미제공(not_provided)·대상 아님(not_applicable)은 사유를 기록합니다. 추가로 관찰·조치와 변경 사유를 입력할 수 있습니다. actualDiet와 plannedDiet는 각각 실제값과 계획값입니다. 기존 계획에 식사 형태가 없으면 계획값은 null입니다.

같은 직원의 같은 requestId와 내용은 최초 결과를 반환합니다. 새 실제 제공은 새 요청 ID를 사용합니다. 미입력은 해당 원본이 없는 상태입니다. 조회 응답의 occurredAt과 recordedAt은 Unix 초 단위입니다. 대리 입력은 실제 수행자와 사유를 기록합니다. meal.correct와 meal.corrections로 정정 전후 값과 사유를 확인할 수 있으며 월간 검토에서 저장 시점의 발행본을 확인합니다.

## 교수님 시연용 식사 비교 채팅

web에서 `npm run dev:demo`를 실행한 뒤 http://127.0.0.1:5174/ 에서 테스트 계정으로 로그인합니다. 이 서버는 example.sqlite의 임시 복사본에 2026년 11월 14일 가상 점심 기록 한 건을 넣어 사용합니다. “예시 가람의 점심계획과 실제 계획을 비교해봐”라고 입력하면 날짜를 묻습니다. “2026년 11월 14일”이라고 답하면 계획 일반식과 실제 다진식·절반 섭취를 조회합니다. 연도를 생략한 월·일은 시설 시간대의 올해로 해석하고 결과에 연도를 표시합니다. “환자 하나 등록하자”라고 요청하면 이름·생년월일을 입력하는 등록 폼이 열립니다. 다른 등록 업무 함수도 카탈로그에서 채팅에 연결되며 브라우저 새로고침 시 대화가 초기화됩니다.

식사 채팅은 OpenAI Responses API로 직원 메시지와 최근 대화(최대 16개)를 해석합니다. web/.env에 OPENAI_API_KEY를 설정하고 OPENAI_TEXT_MODEL로 함수 호출 지원 모델을 선택합니다(기본 gpt-4.1-mini). 모델은 빠진 조건을 물어보거나 식사 비교를 요청합니다. 조회는 직원 세션의 Code Mode와 시설 DB에서 수행하며 원본 식사 행은 모델로 보내지 않습니다. 표와 제공 상태별 건수 그래프는 동일한 응답으로 Apache ECharts에서 그립니다. 화면 낭독기에서도 표의 텍스트 값을 읽을 수 있습니다.

새 대화형 업무의 설계, 입력·응답 계약, 후보 확인, 검수 순서는 [대화형 업무 기능 개발 매뉴얼](docs/conversational-development.md)을 따릅니다.

## PC 메뉴와 검수

직원 로그인 후 **PC 업무**에서 원본 메뉴를 검색한다. 96개 메뉴에 공통으로 적용되는 입력 항목과 권한은 `GET /api/pc-workspaces`에서 확인한다. 기록·조회는 `/api/pc-workspaces/{menu}/records`를 사용하며 Code Mode 이름은 `workspace.schema`, `workspace.record`, `workspace.list`다. 수급자 등록, 입퇴소, 평가, 식사, 대시보드, 월간 기록 등은 전용 함수도 제공한다. 원기록 저장 위치와 메뉴별 검증 범위는 [기능 현황표](docs/implementation-status.md)에 있다.

업무 영역별 역할은 `pc_nursing`, `pc_rehab`, `pc_billing` 등의 이름을 사용한다. 조회 역할은 해당 이름에 `_viewer`를 붙인다. 여러 영역의 원기록을 사용하는 보고서는 원기록에 필요한 조회 권한도 검사한다. 실제 직원은 필요한 역할을 시설 관리자가 부여한다. 개발용 테스트 계정은 PC 시연용 역할을 한 번 배정받는다.

`web`에서 `npm run check`와 `npm run build` 후 `python3 test/catalog-contract.py`를 실행하면 등록 함수 전체를, `python3 test/workspaces.py`를 실행하면 공통 PC 메뉴 전체를 독립 예시 DB에서 검수한다.

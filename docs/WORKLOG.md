# 작업 기록

## 2026-11-27 · R1 로컬 기반 구축

프로젝트 폴더는 `/Users/mac/Desktop/teum-booking-native`다. 시작 시 기획 문서만 있는 폴더였고, 이 경로에 로컬 Git `main` 저장소를 초기화했다. 원격 저장소, push, 외부 배포는 실행하지 않았다.

### 생성 및 수정 파일

- `docs/DESIGN.md`와 `docs/WORKLOG.md`를 추가해 디자인 방향, 색상·서체, 사진 출처, 구현 및 검증 결과를 기록했다.
- `AGENTS.md`, `README.md`, `docs/PROJECT_CONTEXT.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/USER_FLOW.md`, `docs/DECISIONS.md`, `prompts/01-bootstrap.md`에서 디자인 기준 참조와 R1 진행 상태를 갱신했다. PRD의 제품 요구사항과 기존 예약 규칙은 보존했다.
- `app/layout.tsx`, `app/page.tsx`, `app/globals.css`로 공통 레이아웃, 색상·타이포그래피와 모바일 대응 소개 화면을 구성했다.
- `app/setup/page.tsx`는 로컬 개발 상태와 Supabase 미연결을 안내한다. `app/api/health/route.ts`는 Node.js 런타임 확인용 JSON을 반환한다.
- `app/fonts/PretendardVariable.woff2`, `app/fonts/OFL.txt`, `public/images/salon-chair.jpg`를 앱에 포함했다. 소개 화면은 실제 샵 사진을 사용하며, 구현되지 않은 예약 화면은 표시하지 않는다. [에셋 출처](DESIGN.md#r1-에셋-출처)
- `package.json`, `package-lock.json`, `tsconfig.json`, `postcss.config.mjs`, `biome.json`, `next.config.ts`로 앱 의존성과 실행·빌드·타입·lint를 설정했다. 개발 화면의 Next.js 표시를 숨기고, 패키지에 포함된 문서의 경로를 기존 `AGENTS.md`에 기록했다.
- `.nvmrc`, `.env.example`, `.gitignore`로 검증한 Node 버전, 향후 사용할 공개 설정 이름, 환경변수 및 생성 파일 제외 규칙을 추가했다.

### 환경 및 패키지

- 최초 환경 확인 결과 macOS 26.6.2 arm64, Node.js 24.19.0 LTS, npm 11.17.0, Git 2.54.0(Apple Git-157)이었다. 공식 Node.js 24.22.3 arm64 아카이브를 내려받아 SHA-256을 검증하고 임시 경로에서 npm 11.19.1과 함께 사용했다. 기본 경로의 Node와 npm은 그대로다. [Node.js 릴리스](https://nodejs.org/en/blog/release/v24.22.3) · [Next.js 요구조건](https://nextjs.org/docs/app/getting-started/installation)
- `next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`은 App Router, React 화면 렌더링과 서버 API에 사용한다.
- `typescript@6.0.3`, `@types/node@24.19.4`, `@types/react@19.3.3`, `@types/react-dom@19.3.0`은 strict 타입 검사에 사용한다. TypeScript 6은 현재 도구의 호환 범위를 사용했다.
- `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`로 공통 스타일 토큰과 유틸리티를 처리한다.
- `@biomejs/biome@2.6.9`는 개발 도구로만 설치했다. Next.js 권장 규칙과 Tailwind CSS 구문을 검사한다. [Biome Next.js 규칙](https://biomejs.dev/linter/domains/#next)
- Pretendard는 공식 v1.3.9의 로컬 WOFF2를 사용한다. 글꼴 패키지나 별도 UI 라이브러리는 추가하지 않았다.

### 실행 명령 및 결과

- `sw_vers`, `uname -m`, `node -v`, `npm -v`, `git --version`으로 설치 환경을 확인했다. `npm view`로 안정 버전 및 피어 의존성을 확인했다.
- `git status --short --branch`는 처음에 저장소 없음으로 종료했다. `git init -b main`으로 초기화했다. `git remote -v`는 빈 결과였고, `git check-ignore`로 `.env.local`은 제외되고 `.env.example`은 추적 가능한지 확인했다.
- 최종 패키지 구성에서 `npm install`, `npm ci`, `npm ls --depth=0`이 성공했다. 설치 검사에서 알려진 취약점 0건이 표시됐다.
- `npm run typecheck`는 `next typegen`과 strict `tsc --noEmit`에 성공했다.
- `npm run lint`는 최종 실행에서 경고·오류 없이 끝났다.
- `npm run build`는 성공했다. `/`와 `/setup`은 정적 페이지, `/api/health`는 동적 라우트로 생성됐다.
- `npm run dev -- --hostname localhost`로 3000번, `npm start -- --hostname localhost --port 3001`로 3001번에서 실제 실행했다. Supabase 환경변수 없이 두 서버의 `/`, `/setup`, `/api/health`가 모두 HTTP 200을 반환했다. health의 응답 본문은 `{"status":"ok"}`, 형식은 JSON이었고 `Cache-Control: no-store`를 확인했다.
- 설치된 Chrome 159 헤드리스와 DevTools 프로토콜로 320·390·768·1440px에서 가로 넘침이 없고 사진과 글꼴이 로드되는지 확인했다. 소개 섹션 이동, 개발 상태 이동과 새로고침, 홈 복귀를 확인했고 브라우저 런타임 예외는 없었다. 1440px 소개와 390px 소개·개발 상태 화면의 캡처를 확인했다.

### 발견한 오류 및 조정

- 조회한 Fontsource의 Pretendard 패키지 이름이 npm에서 404를 반환했다. 공식 릴리스의 글꼴과 라이선스를 앱에 포함하도록 처리했다.
- ESLint 9 설치에서 지원 종료 경고가 발생했고 설치 시점의 React lint 플러그인은 ESLint 10을 피어 의존성으로 지원하지 않았다. ESLint 관련 항목을 제거하고 Biome으로 전환했다.
- 첫 lint는 CSS 선택자 우선순위 경고 두 건으로 실패했다. 기본 스타일과 상태 규칙 순서를 수정한 뒤 lint를 다시 통과했다.
- 첫 개발 실행에서 Next.js가 기존 `AGENTS.md`에 자동 안내를 붙였고 화면에 개발 표시가 나타났다. 문서 경로 안내를 기존 지침에 반영하고 `next.config.ts`에서 자동 삽입과 화면 표시를 끈 뒤 빌드와 브라우저 검증을 다시 수행했다.

### 로컬 확인 및 남은 범위

- [소개 페이지](http://localhost:3000/)에서 모바일 폭으로 줄인 뒤 ‘서비스 소개’를 눌러 섹션 이동을 확인한다.
- [개발 상태](http://localhost:3000/setup)에서 새로고침 후에도 Supabase 미연결과 사업자 인증·예약 준비 상태가 표시되는지 확인한다.
- [health API](http://localhost:3000/api/health)에서 HTTP 200과 `{"status":"ok"}`를 확인한다.
- R1에서 확인된 미해결 오류는 없다. 물리 휴대폰과 Safari는 확인하지 않았다. 이 단계에는 Supabase, 로그인, 예약, 결제, 알림이 포함되지 않아 연동 테스트를 실행하지 않았다.
- R1 실행에는 외부 계정이나 환경변수가 필요하지 않다. 기본 셸에서 다시 실행할 때는 README의 Node 버전으로 맞춘 뒤 `npm ci`와 `npm run dev`를 실행한다.

## 2026-11-27 · R2 데이터베이스 기반

### 변경 파일

- `supabase/migrations/20261127020000_r2_booking_foundation.sql`에 샵, 시술, 주간 영업·휴식, 계좌, 예약, 차단, 점유, 예약 이벤트 스키마와 RLS·명시적 권한을 추가했다.
- `supabase/verify/r2_booking_foundation.sql`에 허구 데이터로 anon·사업자 A/B·익명 Auth·service_role의 접근과 시간·참조 제약을 확인하는 SQL을 추가했다. 검증 데이터는 롤백한다.
- `lib/supabase/config.ts`, `lib/supabase/client.ts`, `lib/supabase/server.ts`에 기존 공개 환경변수와 설치된 Supabase SSR 클라이언트를 사용하는 설정을 추가했다. 서버는 요청 단위로 생성하고 Route Handler가 전달한 응답에 세션 쿠키와 캐시 헤더를 기록할 수 있다.
- `.env.example`, `.gitignore`, `README.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/R2_DATABASE.md`, `docs/WORKLOG.md`를 갱신했다. 홈페이지와 기존 라우트, `.env.local`, 패키지 및 lockfile은 수정하지 않았다.

### 핵심 설계

- 영구 로그인 사업자는 소유 샵만 읽는다. 예약·이벤트는 컬럼 단위 읽기 권한을 주며 anon은 테이블 접근을 차단한다. 앱 역할에 대한 직접 쓰기는 후속 RPC까지 닫아 둔다.
- 예약과 차단은 같은 15분 점유표와 `(shop_id, slot_start)` 기본키를 사용한다. 복합 외래 키는 다른 샵을 참조할 수 없게 한다. ISO 요일과 서울 기준 분으로 반복 일정을 표현하고 실제 시각은 `timestamptz`에 저장한다.
- 마이그레이션 파일에서는 Supabase CLI가 트랜잭션 경계를 관리하게 했다. 검증 스크립트에는 자체 롤백 경계를 두었다. [CLI 마이그레이션 절차](https://supabase.com/docs/guides/local-development/database-migrations)

### 실행한 검사

- `npm ls @supabase/ssr @supabase/supabase-js --depth=0`으로 기존 설치 버전 0.12.7과 2.119.2를 확인했다. 프로젝트 의존성은 추가하지 않았다.
- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`가 통과했다.
- 가짜 환경변수를 넣은 임시 Node 점검으로 미설정 처리, publishable key 허용, 비밀 키 및 자격 증명이 포함된 URL 거절, 오류 메시지에 입력값이 들어가지 않는 것을 확인했다. TypeScript 모듈을 Node에서 직접 읽는 점검에서만 모듈 유형 경고가 있었다.
- `npm pack`으로 받은 PostgreSQL 17.12 바이너리와 임시 경로에 설치한 `pg` 8.23.1로 로컬 검증을 수행했다. `initdb`와 `pg_ctl`로 Unix 소켓만 사용하는 별도 클러스터를 띄우고, Supabase 역할 기본 권한과 JWT 기반 `auth.uid()`, `auth.jwt()`를 재현했다.
- 새 클러스터에 마이그레이션을 트랜잭션으로 적용하고 검증 SQL을 실행했다. anon 접근 거절, A/B 소유 샵 읽기, 타 샵·민감 컬럼 및 직접 변경 차단, 서울 자정·연속 구간, 교차 테넌트 참조 거절과 허구 데이터 롤백을 확인했다.
- 두 연결로 동일 샵의 같은 슬롯에 온라인·수동 예약을 동시에 쓰는 별도 점검을 수행했다. 두 번째 세션이 잠금을 기다렸고 첫 세션 커밋 뒤 `23505`가 발생했다. 실패 세션을 롤백한 뒤 예약 1건·점유 3개·이벤트 1건만 남았다. 첫 시도에서 점검 코드의 시간 단위가 `5 seconds`여서 PostgreSQL 설정 오류가 발생했고, `5s`로 수정해 새 클러스터에서 다시 검증했다.
- `git check-ignore`로 `.env.local`과 Supabase CLI 임시 디렉터리 제외를 확인했다. 환경변수의 실제 값은 출력하지 않았다.

### 미검증 항목과 사용자 실행 순서

- Supabase CLI·Docker의 전체 스택과 실제 Supabase Auth/JWT, PostgREST, 로그인 세션 및 쿠키 갱신은 검증하지 않았다. 실제 원격 DB에는 접속하거나 SQL을 실행하지 않았다.
- 전체 점유 생성·해제를 보장하는 트랜잭션 RPC, 샵 잠금 순서, 멱등 결과 복구, 예약·결제·알림 동작은 후속 단계다. 이번 동시성 검증은 점유 기본키의 경쟁을 확인했다.
- 로컬 Supabase를 시작하고 마이그레이션 적용을 확인한 뒤 검증 SQL을 실행한다. 앱에서 로컬 클라이언트를 사용할 때만 같은 프로젝트의 공개 URL·publishable key를 `.env.local`의 기존 이름에 설정한다. [실행 순서](R2_DATABASE.md#적용-순서)

## 2026-11-27 · R3 사업자 이메일 인증

### R2 원격 개발 환경 기록

- 사용자 확인에 따르면 R2 마이그레이션과 검증 SQL은 원격 개발용 Supabase SQL Editor에서 정상 실행됐다. R3에서는 원격 DDL을 재실행하거나 스키마를 수정하지 않았다.
- SQL Editor에서 실행한 버전 `20261127020000`은 CLI의 `supabase_migrations.schema_migrations` 이력에 자동 기록되지 않는다. CLI로 관리할 때 원격 스키마와 이력을 대조한 뒤, 스키마가 일치하고 버전이 빠진 경우 적용 이력을 별도로 정리한다. 이번 작업에서 CLI 이력을 변경하지 않았다. [Supabase 마이그레이션 이력](https://supabase.com/docs/guides/deployment/database-migrations)

### 변경 파일과 동작

- `app/auth/`에 사업자 로그인·회원가입·인증 메일 재전송·비밀번호 재설정 요청·이메일 콜백·인증 확인·새 비밀번호·만료 링크 화면, 공통 폼과 Server Action을 추가했다.
- `lib/auth/`에 이메일·비밀번호 검증, 영구 이메일 사용자 판정과 일회용 이메일 링크 처리를 추가했다. 콜백은 허용된 인증 유형과 한 개의 토큰만 받고, 토큰 없이 고정 경로로 이동한다. 사용자 제출 전까지 Supabase OTP를 소비하지 않는다. 인증·복구의 임시 세션은 서버 요청 밖으로 저장하지 않는다.
- `lib/supabase/server.ts`, `proxy.ts`, `app/dashboard/page.tsx`에서 HttpOnly 기반 세션 갱신, 서버 사용자 검증, 비로그인 대시보드 차단과 로그아웃을 구현했다. 글꼴과 색상·간격은 기존 디자인 기준을 사용했다.
- `app/layout.tsx`, `app/globals.css`, `app/setup/page.tsx`에 인증 링크·화면 스타일과 현재 개발 상태를 반영했다. `next.config.ts`는 인증 응답의 공유 캐시를 제한하고 개발 콜백 요청을 Next.js 요청 로그에서 제외한다.
- `README.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/R2_DATABASE.md`, `docs/R3_AUTH.md`, `docs/WORKLOG.md`를 갱신했다. 기존 `.env.local`, 의존성, SQL 및 예약 데이터 스키마를 수정하지 않았다.

### 검사 결과

- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`를 통과했다. 기존 `.env.local`을 사용한 설정 형식 검사도 통과했다. 설정값은 출력하지 않았고 연결 검사로 취급하지 않았다.
- 기존 개발 서버가 실행 중이라 같은 디렉터리에 별도 Next 개발 서버를 띄우려던 시도는 개발 출력 잠금으로 중단됐다. 환경변수 파일을 포함하지 않는 임시 복사본을 만들고 `npm ci --offline`, 프로덕션 빌드와 `npm start`로 검증했다. 이 복사본의 Auth 주소는 루프백 모의 서버만 사용했다.
- 프로덕션 사본과 Chrome에서 회원가입·입력 불일치·인증 메일 재요청·미인증 로그인 거절·이메일 인증·로그인·SSR 갱신·새로고침·로그아웃·이전 비밀번호 거절 및 새 비밀번호 로그인을 확인했다.
- 대시보드 직접 접근 및 위조 세션 쿠키 차단, Origin 없는 요청과 외부 Origin의 가입 시도 거절, 중복·잘못된 콜백 파라미터 거절, 외부 리다이렉트 차단, 콜백 GET의 OTP 미소비와 재설정 토큰 재사용 거절을 확인했다. 콜백 응답의 no-store·no-referrer와 쿠키 HttpOnly·SameSite·프로덕션 Secure, 복구 세션 쿠키 미발급을 확인했다.
- Chrome의 320·360·768·1440px에서 인증 화면 또는 인증 흐름을 확인했다. 360px 로그인 화면을 시각 검토했고, 점검한 화면의 가로 넘침은 없었다.

### 미검증 및 사용자 확인

- 실제 원격 개발용 Supabase Auth와 인증 메일 수신, 실제 SMTP 및 실기기 브라우저는 미검증이다. 이번 작업에서 원격 Auth 계정을 생성하거나 메일을 발송하지 않았다.
- 원격 개발 프로젝트에서 Confirm email, Site URL, 가입 인증·재설정 이메일 템플릿을 설정하고 본인 테스트 주소로 가입부터 이메일 인증, 로그인, 새로고침, 로그아웃, 비밀번호 재설정을 확인한다. CLI를 사용할 때는 R2 수동 적용 이력도 대조한다. [R3 설정·검증 순서](R3_AUTH.md)

## 2026-11-27 · 실제 개발 환경 회원가입 연결 수정

- 원인은 `.env.local`의 `NEXT_PUBLIC_SUPABASE_URL`에 입력된 Supabase 관리 대시보드 주소였다. 그 주소로 보낸 가입 요청은 HTTP 405였고, SDK는 Auth JSON 응답으로 해석할 수 없었다. 로컬 Server Action의 HTTP 200은 반환한 폼 상태의 응답이었다. [Supabase 프로젝트 API 주소 안내](https://supabase.com/docs/guides/api/creating-routes)
- `.env.local`의 URL 한 항목을 같은 프로젝트의 API 주소로 바꿨다. 기존 publishable key는 유지했다. `lib/supabase/config.ts`에서 대시보드 주소와 호스팅 API의 서비스 하위 경로를 거절한다. `app/auth/actions.ts`의 실패 로그에는 SDK 오류 종류·코드·상태만 기록한다.
- 실제 원격 프로젝트의 Auth 설정 요청에서 HTTP 200과 이메일 가입 활성 상태를 확인했다. 개발 서버 환경변수 재로딩 후 기존 `/auth/signup` 폼으로 의도적으로 유효하지 않은 주소를 제출했다. Next.js Server Action 로그에서 실제 Auth의 `validation_failed`(HTTP 400)를 확인했다. 이 검증은 계정을 만들거나 메일을 보내지 않았다.
- 타입 검사, Biome, 프로덕션 빌드, URL 유효성 검사를 통과했다.
- 유효한 테스트 주소의 계정 생성과 Gmail 인증 메일 수신은 이번 점검에서 확인하지 않았다.

## 2026-11-27 · R4 사업자 설정

- 사용자가 실제 Supabase 환경에서 R3 가입·이메일 인증·로그인·세션 유지·로그아웃·접근 차단·비밀번호 재설정을 모두 확인했다.
- `app/dashboard/`에 공통 레이아웃과 샵 등록·수정, 시술 등록·수정·공개·비활성화, 주간 영업시간·휴무·휴식시간, 예약 정책·계좌 설정 화면을 추가했다. `lib/dashboard/`에서 R3 서버 인증을 재사용하고, 각 저장 요청도 사용자를 직접 검증한다. 첫 등록은 기존 스키마의 샵 이름과 공개 주소를 사용한다.
- `supabase/migrations/20261127040000_r4_shop_settings.sql`은 R2 테이블과 15분 점유 구조를 유지하고 설정 RPC 네 개만 제공한다. 모든 RPC는 인증된 이메일·샵 소유권을 확인하고, 검색 경로가 비어 있으며 실행은 명시적으로 허용된 `authenticated`에 한한다. 직접 테이블 쓰기 권한은 추가하지 않았다. 같은 샵의 작업을 직렬화하고 샵 정책·시술의 수정 버전을 검사한다.
- 영업·휴식 구간은 서울 기준으로 저장한다. 구간이 없는 요일은 휴무이며, 서로 맞닿는 구간과 자정 종료를 허용한다. 겹치는 구간이나 영업시간보다 넓은 휴식시간은 거절한다. 공개 예약금 시술에는 계좌와 예약금·취소 안내가 모두 필요하다.
- `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/BOOKING_RULES.md`, `docs/ROADMAP.md`, `docs/WORKLOG.md`에 R4 범위와 정책을 반영했다. 기존 홈페이지, R3 인증 파일, R2 SQL 및 환경변수는 수정하지 않았다. 프로젝트 패키지를 추가하지 않았다.

### 실행한 검증

- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`가 통과했다.
- Unix 소켓만 사용하는 별도 PostgreSQL 17.12에서 R2와 R4 마이그레이션을 적용했다. Supabase 역할과 JWT 함수를 재현하고 R2 회귀·R4 검증 SQL을 실행했다. 익명·미인증·타 사업자 접근, 직접 쓰기, 오래된 버전과 잘못된 시간·예약금 입력 거절, 정상 저장과 검증 데이터 롤백을 확인했다.
- 두 PostgreSQL 세션으로 최초 샵 등록을 경합시켜 한 샵만 남는지 확인했다. 예약금 시술 공개와 계좌 삭제를 경합시키면 삭제 요청이 샵 잠금을 기다렸다가 거절됐다.
- 로컬 모의 Auth/API를 실제 PostgreSQL에 연결한 프로덕션 사본과 Chrome에서 대시보드 접근 차단, 샵 등록·수정, 계좌·정책 저장, 시술 공개·비활성화, 영업시간·휴식·휴무 저장, 두 사업자의 설정 격리를 확인했다. 첫 브라우저 검증에서는 오류 뒤 공개 상태 선택이 초기화됐다. 폼 자동 초기화를 막고 재검증해 입력이 유지되는 것을 확인했다. 320·360·1440px에서 점검했고 360px 정책·영업시간 캡처를 확인했다.
- R4 원격 적용과 실제 Supabase Data API의 R4 호출은 수행하지 않았다. 원격 개발 환경에서는 R2 스키마와 CLI 이력을 먼저 대조한다. R4 마이그레이션을 한 트랜잭션으로 적용한 뒤, 별도 검증 SQL을 개발 DB에서 실행한다. SQL Editor를 사용한다면 마이그레이션을 `BEGIN`과 `COMMIT`으로 감싼다. 검증이 통과하면 `/dashboard`에서 설정 저장을 확인한다. [R4 마이그레이션](../supabase/migrations/20261127040000_r4_shop_settings.sql) · [R4 검증 SQL](../supabase/verify/r4_shop_settings.sql)

## 2026-11-27 · R5 고객 예약

- 사용자가 R4 원격 개발 DB 적용과 실제 사업자 설정 테스트를 완료했다고 확인했다.
- `app/book/`, `app/booking-confirmation/`, `app/api/booking/`, `lib/booking/`에 공개 시술·가용 시간 조회, 비회원 예약과 필수 동의, 예약 확인 및 고객 이체 신고를 추가했다. 대시보드에서 공개 링크를 열 수 있다. 취소, 입금 승인·금전 후속 처리 UI, 사업자 예약 관리, 정기 만료 작업, 결제·알림은 후속 범위다.
- `supabase/migrations/20261127050000_r5_customer_booking.sql`과 `supabase/verify/r5_customer_booking.sql`을 추가했다. 예약·점유·이벤트를 한 트랜잭션으로 기록하고, R4와 같은 샵 행 잠금 아래 시술·샵 버전과 시간·금액·계좌를 검증한다. 성공한 요청은 토큰·원본 요청 해시·재시도 키로 먼저 확인한다. 확인 페이지는 Authorization 헤더의 토큰을 검증해 전화번호 끝자리와 필요한 경우의 예약 당시 계좌만 반환한다.
- 가용 시간은 서울 기준 하루씩, 설정값과 90일 중 작은 범위로 조회한다. 시술과 준비시간의 모든 15분 슬롯에 영업·휴식·휴무·점유 조건을 적용한다. 기한이 지난 미신고 건은 가용 조회에서 제외하고 예약 생성 또는 확인 트랜잭션에서 만료·해제한다. 늦은 신고는 금전 확인 표시만 기록한다. 기한 내 신고는 사업자 확인 전까지 점유를 유지한다.
- 예약 RPC는 서버 전용 역할만 실행한다. 설정 화면의 신규 시술 저장은 같은 폼의 요청 키가 이미 처리됐다면 기존 시술을 반환하도록 보완했다. 기존 RLS와 직접 테이블 쓰기 제한은 유지했다.
- `.env.example`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/BOOKING_RULES.md`, `docs/ROADMAP.md`, `docs/WORKLOG.md`를 갱신했다. 추가 프로젝트 의존성은 없다.

### 실행한 검증

- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`를 통과했다.
- 별도 PostgreSQL 17.12 클러스터에서 R2·R4 회귀와 R5 SQL 검증을 실행했다. 공개 여부·타 샵 식별자·RPC 역할·정책/시술 버전, 잘못된 시간·휴무·휴식·차단·준비시간·90일 상한, 요청 제한, 예약금 상태, 해제·재예약·늦은 신고, 이벤트 쓰기 강제 실패 시 전체 롤백을 확인했다. 경쟁 검사와 고정 검증 토큰이 한 임시 DB에서 충돌한 경우에는 테스트 토큰의 범위를 구분하고 다시 검증했다.
- PostgreSQL 두 세션에서 같은 시간의 서로 다른 요청은 한 건만 남았고, 동일 요청의 동시 재전송은 기존 결과를 반환했다. R4 설정 저장을 기다리던 고객 요청은 오래된 정책 버전으로 거절됐다.
- Chrome 360px과 실제 PostgreSQL RPC를 호출하는 루프백 API 대역으로 검증했다. 최초 생성 커밋 직후 응답을 잃은 상황에서 새로고침 후 원본 요청으로 확정을 복구했다. 토큰 프래그먼트, 개인정보 마스킹, 입금 안내와 기한 내 신고, 외부 출처·초과 본문·누락 토큰 거절을 확인했다.

### 사용자가 수행할 작업

1. 원격 개발 DB의 R2·R4 스키마와 이력을 확인하고 [R5 마이그레이션](../supabase/migrations/20261127050000_r5_customer_booking.sql)을 한 트랜잭션으로 적용한다. SQL Editor에서는 전체 파일을 `BEGIN`과 `COMMIT`으로 감싼다.
2. [R5 검증 SQL](../supabase/verify/r5_customer_booking.sql)을 별도로 실행한다. 테스트 데이터와 실패 트리거는 롤백된다.
3. 기존 개발 `.env.local`에 같은 프로젝트의 `SUPABASE_SECRET_KEY`를 서버 전용으로 추가한 뒤 서버를 재시작한다. 리버스 프록시에서 요청 origin을 자동 판별할 수 없다면 `BOOKING_APP_ORIGIN`을 지정한다. IP 제한을 사용하려면 신뢰하는 단일 인입 프록시가 외부 입력을 덮어쓰는 IP 헤더 이름을 `BOOKING_TRUSTED_IP_HEADER`로 지정한다. 전체·샵별 제한은 이 설정과 관계없이 동작한다. [Supabase 서버 키 안내](https://supabase.com/docs/guides/getting-started/api-keys)
4. 사업자 대시보드에서 공개 예약 링크를 열고 가상 고객으로 시술·시간 선택, 두 예약금 분기, 확인 링크 재접속을 확인한다. 원격 SQL 적용, 호스팅 Supabase Data API와 실제 모바일 기기는 이번 작업에서 검증하지 않았다.

## 2026-11-27 · R6 사업자 예약 관리

- 사용자가 R5 원격 개발 DB 적용, 검증 SQL 및 실제 고객 예약 흐름을 완료했다고 확인했다.
- `app/dashboard/schedule/`과 `lib/dashboard/schedule.ts`에 서울 기준 일간 일정, 주간·월간 캘린더, 예약 목록·상세, 날짜·상태 필터, 수동 예약, 예약 시간 변경·취소·완료·노쇼, 시간 차단·해제를 추가했다. `app/dashboard/page.tsx`와 메뉴에 오늘의 예약과 상태별 요약을 연결했다.
- `supabase/migrations/20261127060000_r6_owner_schedule.sql`은 기존 점유표 위에 소유자 한정 RPC를 추가한다. 시간 변경은 예약·기존/새 점유·이벤트를 한 트랜잭션에서 갱신한다. 샵 행을 먼저 잠그고 예약 버전을 검사한다. 기존 스냅샷과 예약금 기한은 유지하며, 해제한 차단은 해제 시각을 보관한다. 취소·만료는 해당 예약의 점유만 해제한다.
- 수동 예약금 건은 입금 대기로 저장한다. 예약금이 설정된 예약을 취소하면 금전 후속 확인 필요로 기록하고 기존 입금 상태는 유지한다. 목록·상세 조회 시 만료된 미신고 예약을 정리한다. 예약금 승인·환불 관리·알림 발송은 후속 범위다.
- `docs/BOOKING_RULES.md`, `docs/ARCHITECTURE.md`, `docs/PRD.md`, `docs/ROADMAP.md`, `docs/WORKLOG.md`에 범위와 운영 규칙을 반영했다. 프로젝트 패키지와 환경변수는 추가하지 않았다.

### 실행한 검증

- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`를 통과했다. 첫 lint의 ARIA 속성과 문자열 스타일을 수정한 뒤 다시 검사했다.
- 별도 PostgreSQL 17.12에 R2·R4·R5·R6 마이그레이션을 적용하고 각 검증 SQL을 실행했다. R6는 수동/온라인 충돌, 차단 충돌·해제, 예약 이동 강제 이벤트 실패 후 전체 롤백, 취소 후 같은 시간 재예약과 옛 요청 재시도, 금전 후속 표시, 만료 정리, 허용·거절 상태 전환과 샵 격리를 확인했다. 검증 SQL의 상태 비교식 괄호를 보완하고 초기 데이터베이스에서 재검증했으며 모든 검증 데이터의 롤백을 확인했다.
- PostgreSQL 두 연결로 예약 두 건을 동시에 같은 시간으로 옮겼을 때 패배 요청의 기존 점유가 보존됨을 확인했다. 동일 예약에 상충하는 두 변경은 오래된 버전으로 거절됐고, R6 차단을 기다린 R5 온라인 예약도 거절됐다.
- Chrome 360px에서 실제 PostgreSQL RPC에 연결한 루프백 Auth/API 대역으로 일·주·월간 보기와 오늘 요약, 수동 등록, 충돌 뒤 시간 변경, 취소·재예약, 상태 필터, 차단 해제, 사업자 간 상세 차단을 확인했다. 월간 화면은 320·1440px에서도 가로 넘침이 없었다.

### 사용자 적용 및 미검증

1. R5가 적용된 개발 DB에 [R6 마이그레이션](../supabase/migrations/20261127060000_r6_owner_schedule.sql)을 한 트랜잭션으로 적용한다. SQL Editor를 사용한다면 전체 파일을 `BEGIN`과 `COMMIT`으로 감싼다.
2. 개발 DB에서 [R6 검증 SQL](../supabase/verify/r6_owner_schedule.sql)을 별도로 실행한다. 결과는 `R6 owner schedule checks passed`이며 테스트 데이터와 강제 실패 트리거는 롤백된다.
3. 사업자 계정으로 `/dashboard/schedule`에서 수동 예약, 이동, 취소, 차단·해제를 확인한다. 이번 작업에서 원격 DB에 SQL을 실행하지 않았으며 호스팅 Supabase Data API 및 실제 모바일 기기는 미검증이다.

## 2026-11-27 · R7 예약금 관리

- 사용자가 R6 원격 개발 DB 적용과 실제 사업자 예약 관리 테스트를 완료했다고 확인했다.
- `app/dashboard/deposits/`와 `lib/dashboard/deposits.ts`에 입금 대기·이체 신고·확인 완료·금전 후속·처리 기록 목록과 상세를 추가했다. 대시보드 요약, 예약 상세, 고객 확인 화면과 상태를 연결했다.
- `supabase/migrations/20261127070000_r7_deposits.sql`은 소유자 검증 뒤 샵 행과 예약 행을 순서대로 잠그고 예약 버전을 확인한다. 예약금과 실제 입금액이 일치하면 예약을 확정한다. 불일치는 금액·사유만 기록하며, 종료 예약의 수납과 환불 기록은 일정과 점유를 유지한다. 수동 환불 기록 누계는 확인한 입금액을 넘을 수 없고, 재전송은 기존 이벤트를 반환한다.
- 기한이 지난 미신고 건은 해당 예약의 점유만 해제한다. 신고된 예약은 자동으로 만료되지 않는다. 종료 예약의 첫 늦은 신고나 최초 실제 수납 확인은 금전 검토를 다시 열 수 있다. 자동 만료 배치 함수는 DB 마이그레이션 소유자로만 실행하도록 제한했다.
- 기존 예약 스냅샷과 상태 제약, RLS 및 직접 테이블 쓰기 제한을 유지했다. 자동 결제·송금·환불·알림을 연결하지 않았다. `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/BOOKING_RULES.md`, `docs/ROADMAP.md`, `docs/WORKLOG.md`를 갱신했다.

### 실행한 검증

- Node.js 24.22.3에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`가 통과했다.
- 별도 PostgreSQL 17.12에서 R2·R4·R5·R6 회귀와 R7 검증 SQL을 실행했다. 온라인·수동 승인, 같은 키 재시도와 변경 요청 거절, 실제 입금액 불일치, 이미 종료된 예약의 수납, 늦은 신고로 재검토 열기, 취소 후 수동 환불·금액 상한, 사업자 격리, Cron 권한 차단을 확인했다.
- PostgreSQL 두 세션에서 승인 먼저, 자동 만료 먼저, 승인 요청이 잠금 대기 중 기한을 넘긴 경우, 취소 먼저를 각각 검증했다. 만료 또는 취소가 먼저인 경우 예약이 다시 열리지 않았고, 먼저 승인된 예약은 점유가 유지됐다. 로컬에서 배치 함수를 실행해 잠긴 샵을 건너뛰는 것도 확인했다.
- Chrome 360px과 실제 PostgreSQL RPC를 호출하는 로컬 Auth/API 대역으로 수동 예약금 대기, 금액 차이 기록, 사업자 승인, 취소 후 수동 환불, 분류·대시보드 요약, 다른 사업자의 상세 차단을 확인했다. 320·1440px 예약금 목록에 가로 넘침이 없었다.

### 사용자 적용 및 미검증

1. R6가 적용된 개발 DB에 [R7 마이그레이션](../supabase/migrations/20261127070000_r7_deposits.sql)을 한 트랜잭션으로 적용한다. SQL Editor에서는 전체 파일을 `BEGIN`과 `COMMIT`으로 감싼다.
2. [R7 검증 SQL](../supabase/verify/r7_deposits.sql)을 별도로 실행한다. `R7 deposit checks passed`를 확인하고 사업자 메뉴의 예약금 목록에서 합성 데이터로 실제 API 경로를 점검한다.
3. [정기 만료 설정 안내](ARCHITECTURE.md#r7-정기-만료-설정)에 따라 Supabase Cron 작업을 등록하고 실행 이력을 확인한다. 이번 작업에서 원격 적용·실제 Supabase Cron 등록·실기기 검증을 수행하지 않았다.

## 2026-11-27 · R8 사업자 알림

- `supabase/migrations/20261127080000_r8_notifications.sql`과 `supabase/verify/r8_notifications.sql`을 추가했다. 예약 이벤트와 앱 알림·발송 작업을 같은 트랜잭션에 저장한다. 입금 확인 지연은 예약당 한 번, 당일 예약 안내는 서울 날짜와 예약 단위로 생성한다. 샵 소유권을 검증한 RPC만 알림·기기를 조회하거나 변경한다.
- `app/dashboard/notifications/`, 대시보드 메뉴, 인증 이동 경로에 알림 목록·개수·읽음 상태·기기 등록/해제·푸시 설정을 추가했다. `app/manifest.ts`, `public/notification-sw.js`, PWA 아이콘을 추가했다. 클릭 경로는 로그인 후에도 동일한 예약·예약금 상세를 열고, 타 사업자 알림은 열리지 않는다.
- `app/api/internal/notifications/`와 `lib/notifications/`에 VAPID 발송 워커를 구현했다. 기기별 유일성, 90초 lease, 최대 5회 재시도, 실패 기록, 404·410 구독 정리, 검증한 제공사 주소에 대한 TLS 연결을 적용했다. 푸시에는 알림 종류와 UUID만 담는다. `web-push@4.0.0`은 VAPID 서명과 표준 암호화에, `@types/web-push@3.6.4`는 타입 검사에 사용한다.
- `.env.example`, PRD, 아키텍처, 예약 규칙, 로드맵, [R8 운영 안내](R8_NOTIFICATIONS.md)를 갱신했다. 로드맵에는 사업자 알림을 R8로 배치하고 개발 배포 이후의 기존 순서를 유지했다.

### 실행한 검증

- Node.js 24.22.3 / npm 11.19.1에서 `npm run typecheck`, `npm run lint`(Biome), `npm run build`가 모두 통과했다.
- 격리된 PostgreSQL 17.12에 R2·R4~R8을 새로 적용했다. R2·R4~R7 검증 SQL과 R8 검증 SQL이 통과했다. 여섯 종류 생성, 예약 롤백 시 알림·작업 롤백, 중복 억제, 읽음 상태, 푸시 꺼짐 동안 생긴 작업의 발송 억제, 재시도·상한·구독 정리, 사업자·익명 권한을 확인했다. 두 서비스 역할 세션에서 동시 claim, lease 만료 후 회수, 지난 lease의 완료 요청 거절도 확인했다.
- Chrome 320·360·1440px에서 가로 넘침, 읽음 전환·개수, 기기 설정, 비로그인 클릭 후 상세 도착, 다른 사업자 접근 차단을 확인했다. 로컬 Auth/API 대역은 실제 PostgreSQL RPC를 호출했다. 매니페스트와 Service Worker는 브라우저에 로드했고 기기 구독 API는 모의했다. 내부 워커의 인증 거부·허용도 루프백에서 확인했다.
- 실제 `web-push` 라이브러리로 VAPID 헤더와 암호화 본문을 만들었다. 모의 DNS·HTTPS로 사설 주소 차단, 리다이렉트 미추적, 429 재시도, 410 만료 판단을 확인했다. 모의 Service Worker 이벤트로 개인정보가 표시되지 않고 클릭 경로가 앱 내부로 제한되는 것을 확인했다.
- PostgreSQL에서 변경 CTE를 함수 반환식에 직접 넣을 수 없어 최상위 CTE의 결과를 변수에 담도록 수정했다. 브라우저에서는 로그인 뒤 예약 상세가 열려도 주소가 중간 알림 경로로 남는 점을 발견해, 로그인 서버가 소유권을 확인한 뒤 상세 주소로 직접 이동하도록 수정하고 재검증했다.

### 미검증 및 사용자 적용

- 원격 DB에 SQL을 실행하거나 Cron을 등록하지 않았다. 호스팅 Supabase API, 실제 제공사 접수, iOS·Android 실기기 수신은 확인하지 않았다.
- R7 적용을 확인한 후 R8 마이그레이션과 검증 SQL을 순서대로 실행한다. SQL Editor로 적용하면 CLI 이력을 따로 관리한다. [R8 운영 안내](R8_NOTIFICATIONS.md)에 따라 VAPID·워커 환경변수와 Vault·Cron을 설정하고 실제 휴대폰에서 수신과 클릭을 확인한다.

## 2026-11-27 · R9 통합 검증과 HTTPS 배포 준비

- 사용자가 개발 DB의 R1~R8 적용과 주요 사용자 흐름을 확인했다고 보고했다. 이번 작업은 발표·제한 사용자 테스트용 배포 준비와 회귀 검증을 진행했다.
- `supabase/migrations/20261127090000_r9_deploy_hardening.sql`을 추가했다. 샵의 예약 창을 오늘 포함 90일로 제한하고, 초과한 기존 설정의 정책 버전을 올린다. 기존 시술 RPC는 수정에 사용하며 새 시술은 요청 키가 필요한 경로로 생성한다. 공개 API는 신뢰한 IP 요청 제한을 먼저 확인하고, 존재하는 샵을 UUID로 구분한다. 예약 확인과 입금 신고는 서로 다른 한도를 사용한다. 공개 주소가 바뀌어도 완료된 원래 예약 요청을 복구할 수 있다.
- `app/auth/email-link/`와 인증 서버 액션을 추가했다. 신규 이메일 템플릿은 토큰을 URL fragment로 전달한다. 서버에 전달한 뒤 사용자가 확인 또는 재설정을 제출할 때 OTP를 교환한다. 대시보드는 로그아웃 이후 히스토리에서 복원될 때 세션을 다시 확인한다. Service Worker는 페이지나 API 응답을 저장하지 않는다.
- 예약 정책의 90일 상한, 지연된 입금 확인 표시, 입금 합계와 1회 환불 기록의 한계를 화면에 반영했다. 알림 워커는 기존 최대 24건 배치를 병렬 처리해 제공사 응답이 느릴 때 Cron 요청과 lease에 소요되는 시간을 줄였다.
- 인증·권한·토큰·예약금·푸시 경계를 점검했다. 분산 허위 예약, 전화번호 소유 확인, 다건 수납·분할 환불 원장은 제한 사용자 테스트 후 결정할 항목으로 남겼다. 신규 패키지는 추가하지 않았다. [R9 배포 안내](R9_DEPLOYMENT.md)

### 실행한 검증

- Node.js 24.22.3 및 npm 11.19.1에서 `npm run typecheck`, `npm run lint`, `npm run build`가 통과했다. `npm audit`는 알려진 취약점 0건으로 응답했다. 격리된 로컬 빌드에서 합성 서버 비밀값이 브라우저 정적 번들에 포함되지 않음을 확인했다.
- PostgreSQL 17.12에서 R2·R4~R9를 순서대로 적용하고 해당 검증 SQL 전부와 픽스처 롤백을 확인했다. 200일 기존 값의 90일 변환과 revision 증가, 시술 생성 우회 경로 차단, 요청 키 재사용 검증, 이름이 바뀐 샵의 예약 복구, 한 IP가 제한된 뒤 다른 사용자와 API에 한도가 전가되지 않는지 확인했다. R4·R5 검증은 R9 전후 양쪽 스키마의 정상 진입점을 사용하도록 맞췄다.
- 기존 두 세션 테스트로 예약 생성 경쟁·동일 요청 재시도, 설정 변경·시간 변경·차단과 예약의 경합, 승인·취소·만료 경합, 알림 lease 회수 및 지난 lease 요청 거절을 검증했다.
- 로컬 HTTPS의 Chrome에서 가입·확인·로그인, 샵·정책·영업시간·시술 설정, 비회원 예약·입금 신고, 사업자 승인·이동·취소·수동 환불 기록, 알림 목록, 교차 사업자 차단, 로그아웃 후 뒤로 가기, 비밀번호 재설정을 연속으로 검증했다. 실제 PostgreSQL RPC를 호출하는 로컬 API와 합성 Auth를 사용했다. 320·360·1440px과 HTTP 오류 응답, 작업 실행 키 검사를 확인했다.
- Web Push 라이브러리의 VAPID 암호화 요청은 실행했고, 모의 DNS·HTTPS로 사설 주소와 리다이렉트 차단, 429·410 처리와 Service Worker 클릭 경로를 재검증했다.

### 미검증 및 사용자 적용

- 원격 DB에 R9 마이그레이션을 실행하거나 Render 서비스를 만들지 않았다. 호스팅 HTTPS, 실제 SMTP 메일, 신뢰 IP 헤더 덮어쓰기, 원격 Cron과 휴대폰 푸시 수신은 실제 데모 환경에서 확인해야 한다.
- [R9 배포 안내](R9_DEPLOYMENT.md)에 따라 데모 DB에 마이그레이션을 먼저 적용하고, SQL Editor로 적용한 버전의 CLI 이력을 스키마와 대조한다. Render 설정과 Supabase Site URL·이메일 템플릿·Cron을 맞춘 뒤 새 인증 메일과 합성 예약으로 배포 직후 흐름을 확인한다.

## 2026-12-11 · S3 AI 개발 하네스 개선

서비스 기능과 기술 구조는 바꾸지 않고 AI 협업 지침만 개선했다. 앞선 개발 환경 점검에서 `CLAUDE.md`가 없고 작업 절차가 AGENTS.md 한 곳에 몰려 있다는 점을 확인했고, ChatGPT·Codex·Claude Code가 같은 기준으로 일하도록 지침을 정리해 달라는 요청에 따랐다.

### 변경

- `AGENTS.md`: 기존 제품·기술·예약 불변 조건·권한·검증 규칙은 그대로 두고 다음을 추가했다. 요구사항 확인(Why·범위·제외 범위·완료 기준, 추천안 제시, 확정 사항과 가설 구분), 변경 관리(최소 변경, commit·push·배포·운영 DB·외부 설정 변경은 승인 후), 검증(Given–When–Then, 미실행 테스트를 통과로 보고 금지, 테스트 완화 금지), AI 협업(역할 분담, 중복 요청·동시 수정 금지, 핵심 로직 독립 검토), 기록과 자료(원본·과거 기록 보존), 상용화·공개 기준(비밀·개인정보, 라이선스, 허위 수치 금지, SEO·접근성, noindex는 접근 제어가 아님). 상세 절차는 AI_WORKFLOW.md로 연결했다.
- `CLAUDE.md`: AGENTS.md와 AI_WORKFLOW.md를 가리키는 최소 연결 문서로 새로 만들었다. 지침은 복제하지 않았다.
- `docs/AI_WORKFLOW.md`: 역할 분담, 8단계 작업 흐름, Interview-me·Grill-me의 목적과 적용 시점, 기록 원칙을 새로 작성했다. 별도 스킬 설치는 전제하지 않았다.

### 이유와 판단

- 규칙 중복을 피하려고 AGENTS.md에는 핵심만 두고 절차는 AI_WORKFLOW.md에 두었다. DECISIONS·WORKLOG의 역할은 그대로다.
- "승인 없이 commit·push·배포 금지"는 기존 "일상적인 가역 작업마다 승인을 요구하지 않는다"와 충돌하지 않도록 수정 방식 항목으로 추가했다. 파일 수정과 검증은 계속 승인 없이 이어서 한다.
- PROJECT_CONTEXT·README에 있는 "Cursor의 Codex가 기본 구현 도구" 서술은 과거 시점 기록이라 수정하지 않았다. 역할은 AI_WORKFLOW.md가 "작업에 따라 분담"으로 정의한다.

### 검증

- 코드·SQL·패키지·전역 설정·환경변수 파일은 수정하거나 열지 않았다. 변경은 문서 4개로 제한했다. 문서 변경이라 typecheck·lint·build·DB 테스트는 실행하지 않았다.

### 미해결

- README와 PROJECT_CONTEXT의 도구 분담 서술은 새 지침과 표현이 다르다. 허용 범위 밖이라 그대로 뒀다.
- 이번 변경은 commit하지 않았다. 사용자 승인 후 작업 단위로 commit한다.

## 2026-12-11 · S3-2 외부 AI 스킬 검토 및 설치

목적: 요구사항 정의와 설계 검토 품질을 높이기 위해 `interview-me`, `grill-me`를 프로젝트에 도입했다.

### 출처와 검토

- `interview-me`: https://github.com/addyosmani/agent-skills, 커밋 `57d90c8b288b6d87787e6451f24af6e095ef4488`(2026-12-11 기준 main), MIT. `skills/interview-me/SKILL.md` 한 파일.
- `grill-me`, `grilling`: https://github.com/mattpocock/skills, 커밋 `de544d8daf3a6da0c6e55fee8b0c136bef0b1b8e`(main), MIT. `skills/productivity/` 아래 SKILL.md와 `agents/openai.yaml`.
- `grill-me`는 본문이 "Call the Skill tool with grilling" 한 줄이라 `grilling`에 의존함을 확인했다. 그래서 `grilling`도 설치했다.
- 세 SKILL.md 전문을 읽었다. 셸 명령, 스크립트, 네트워크 요청, 파일 쓰기, 추가 설치 지시가 없다. 실행 파일도 없다. `grilling`이 사실 조회를 위해 하위 에이전트를 띄우라고 하는 것과, `interview-me`가 사용자가 확인할 때만 `docs/intent/`에 저장을 제안하는 것이 유일한 동작 지시다. `interview-me`는 이 저장소에 없는 다른 스킬(idea-refine 등)을 언급하지만 참조일 뿐 필수 의존이 아니다. 설치 프로그램은 실행하지 않았고 raw 파일을 해당 커밋에서 내려받아 그대로 복사했다.
- 기존 전역(`~/.agents/skills`, `~/.claude/skills`)에 같은 이름이나 유사 기능의 스킬은 없었다.

### 설치

- 원본: `.agents/skills/{interview-me,grill-me,grilling}/`. 원문 파일과 각 저장소의 MIT LICENSE 사본을 함께 두었다. 원문 수정 없음(`interview-me`는 `cmp`로 일치 확인).
- Claude Code용: `.claude/skills/<이름>` 심볼릭 링크(`../../.agents/skills/<이름>`). 원본 한 곳만 관리한다.
- 공식 문서 기준 확인: Codex는 저장소 루트의 `.agents/skills`를 읽고 심볼릭 링크를 따라간다. Claude Code의 프로젝트 스킬 경로는 `.claude/skills/<이름>/SKILL.md`다.
- 전역 설정, 전역 스킬, 소스코드, SQL, 패키지, MCP, 훅은 바꾸지 않았다.

### 사용 규칙

AGENTS.md에 스킬 사용 시점과 우선순위를 두 줄로 추가했고, AI_WORKFLOW.md에 설치 현황과 상세 규칙을 추가했다. 두 스킬의 질문 방식이 다르다(`interview-me`는 한 번에 하나, `grilling`은 독립 질문을 라운드로 묶음). 의존 질문은 순서대로, 독립 질문은 묶는다는 프로젝트 규칙으로 맞췄다.

### 검증

- 확인함: 설치 경로와 파일 구조, 스킬 이름, `grill-me`→`grilling` 의존, 심볼릭 링크 해석, 원문 일치.
- 미검증: Claude Code와 Codex에서 실제로 스킬이 목록에 나타나고 호출되는지는 실행해 보지 않았다. Claude Code가 심볼릭 링크로 연결한 프로젝트 스킬을 읽는지, Codex에서 `grill-me`의 "Skill tool 호출" 문구가 `grilling`으로 이어지는지도 미확인이다. 새 세션에서 `/grill-me`, `$grill-me`로 확인해야 하며, 링크가 인식되지 않으면 링크를 복사본으로 바꿔야 한다.
- `grill-me`는 자동 호출이 꺼져 있다(`disable-model-invocation: true`, `allow_implicit_invocation: false`). 직접 호출해야 한다.

## 2026-12-11 · S3-3 외부 AI 스킬 작동 검증

- Claude Code(사용자 확인): `/interview-me`는 정상 작동했다. `grill-me`는 인식됐고, `grilling` 간접 호출은 미검증이다. `/grilling` 직접 호출은 정상 작동했다.
- Codex(세션 확인): `$interview-me`는 정상 작동했다. `$grill-me`는 이 세션에 `Skill` 도구가 없어 `grilling` 간접 호출에 실패했다. `$grilling` 직접 호출은 정상 작동했다.
- 양쪽에서 작동을 확인한 직접 호출을 표준으로 정했다. Claude Code는 `/interview-me`와 `/grilling`, Codex는 `$interview-me`와 `$grilling`을 사용한다. `grill-me`를 포함한 스킬 원본과 Claude Code용 심볼릭 링크는 그대로 보존했다.

### 향후 테스트 개선 후보

중복 예약 방지 설계 검토에서 나온 미채택 아이디어다. 버그 확인이나 요구사항 확정으로 이어지지 않았으며, 이번 작업에서 아래 테스트를 구현하거나 실행하지 않았다.

- 활성 예약과 점유 슬롯 간 정합성 검사
- 준비시간 구간에서 충돌하는 동시 요청 검증
- 실패한 요청의 예약·점유·이벤트 롤백 검증

### 커밋 전 검토

- 신규 파일을 포함한 Git 변경 범위, MIT 라이선스와 저작권 고지, 비밀정보 포함 여부를 확인했다. 기존 스킬 호출 검증 결과를 기록했으며 재실행은 생략했다.

## 2026-12-11 · S4-3B 개발 프로젝트와 Knowledge Base 연계

- `../teum-knowledge`의 `AGENTS.md`, `MEMORY.md`, `notes/INDEX.md`를 추가 권한 없이 읽을 수 있음을 확인했다. 비공개 노트 본문은 복사하지 않았다.
- `AGENTS.md`와 `docs/AI_WORKFLOW.md`에 선택적 참조, 정보 충돌 보고, 지식 갱신 필요성 보고 절차를 추가했다. 서비스 요구사항은 개발 저장소의 최신 PRD와 실제 구현을 기준으로 확인한다.
- `README.md`와 `docs/PROJECT_CONTEXT.md`의 작업 분담을 현재 협업 절차에 맞췄다. 기존 제품 기준과 예약·보안 지침, 과거 작업 기록을 원본과 대조했다.
- Knowledge Base가 없는 임시 개발 복사본에서 `npm run typecheck`와 `npm run lint`가 통과했다. 서비스 코드와 실행 설정에서 Knowledge Base 의존 참조가 없음을 확인했다. DB 통합 테스트는 실행하지 않았다.

## 2026-12-11 · S5-3 격리된 Supabase 로컬 테스트 환경

- Node.js 24.22.3, npm 11.19.1, Docker Engine 29.10.1(`desktop-linux`)에서 확인했다. npm 안정 버전이자 공식 릴리스인 Supabase CLI 3.6.0을 개발 의존성으로 고정했다. 임시 폴더에서 `supabase init`을 실행하고 CLI가 생성한 JSONC를 TOML로 변환했다. [Supabase CLI 3.6.0](https://github.com/supabase/cli/releases/tag/v3.6.0)
- 최초 시작한 PostgreSQL 17.12(`supabase/postgres:17.12.0.006`)에 기존 마이그레이션 7개가 모두 적용됐다. `npm run db:reset`의 대상은 `local stack (127.0.0.1:54322)`로 표시됐으며, 초기화 후 DB 이력의 버전 7개를 파일명과 대조했다. 다른 작업 경로와 스택을 가리키는 환경변수를 주입해도 로컬 테스트 DB가 선택됐고, `--remote` 추가 인수는 CLI 실행 전에 거부했다.
- 기존 마이그레이션에는 별도 확장 설치문이 없다. Supabase 기본 확장과 PostgreSQL 내장 `gen_random_uuid()`를 사용한다. 로컬 이미지에서 `pgcrypto`가 설치된 상태를 확인했다. `pg_cron`은 이미지에 포함됐으며 설치나 R7 정기 작업 등록은 이번 단계에서 필요하지 않았다.
- 기존 verify 7개(R2, R4~R9)를 Docker DB 컨테이너에서 `psql -v ON_ERROR_STOP=1`로 실행했다. 모두 성공 메시지와 롤백을 확인했고, 테스트 종료 후 `auth.users`는 0건이었다. 루프백 주소의 API·DB·Studio·메일함 포트에서 TCP 접속을 확인했다.
- Codex 기본 샌드박스는 Docker 소켓 접속을 차단해 Docker 검증은 권한을 높여 실행했다. CLI 텔레메트리와 업데이트 확인은 로컬 명령의 환경에서 비활성화했다. Docker Desktop은 전용 브리지의 루프백 설정에도 게시 포트를 모든 호스트 인터페이스에 열었다. 실제 `docker ps`와 macOS 리스너를 확인한 뒤 실험용 네트워크를 삭제했고, 검증 후 스택을 종료했다.
- 사용자는 Docker Desktop을 켜고 신뢰할 수 있는 네트워크에서 `npm run db:start`, `npm run db:stop`, `npm run db:reset`을 사용한다. 중지 시 로컬 DB 볼륨은 보존한다. 시작·종료·초기화 방법과 접속 주소를 [README](../README.md#격리된-로컬-supabase-테스트-db)에 기록했다.
- `node --check scripts/local-supabase.mjs`, `npm run lint`, `git diff --check`가 통과했다. 원격 Supabase 접속·변경, 실제 데이터 복사, 기존 환경 파일 읽기·변경, 제품 코드와 기존 migration·verify 수정은 없었다. 앱 typecheck·build, 브라우저 로그인·메일 수신, 정기 만료 Cron 작업은 미실행이다.

### S5-3 커밋 전 검토

- 변경 파일 8개에서 비밀값, 실제 원격 DB 식별 정보, 개인 절대 경로를 발견하지 않았다. 초기화가 `--local --no-seed`에 고정되고 추가 인수를 CLI 실행 전에 거부하는 것을 확인했다. CLI는 임시 작업 디렉터리와 별도 상태 경로를 사용하며, 기존 프로젝트 연결 정보와 원격 대상 환경변수를 받지 않는다.
- 환경 파일을 제외한 임시 복사본에서 `npm run typecheck`를 통과했다. `npm run lint`와 `git diff --check`도 통과했다. Docker에서 해당 프로젝트의 실행 중인 컨테이너가 없음을 확인했다. 기존 SQL 검증은 반복하지 않았다.
- 공식 로컬 실행 안내의 전용 브리지 방식은 앞선 실측에서 Docker Desktop 29.10.1의 포트를 루프백으로 제한하지 못했다. CLI 3.6.0의 기존 `start` 경로에는 게시 주소를 직접 지정하는 옵션을 확인하지 못했다. Docker가 지원하는 명시적 루프백 게시를 적용하려면 실행 구성을 바꾸고 다시 검증해야 한다. 방화벽과 Docker 전역 설정은 변경하지 않았으며, 포트 제한이 해결될 때까지 커밋을 보류했다. [Supabase 로컬 실행 안내](https://supabase.com/docs/guides/local-development) · [Docker 포트 게시](https://docs.docker.com/engine/network/port-publishing/)

## 2026-12-11 · S5-3B 로컬 Supabase 포트 게시

- 설치 버전은 Docker Desktop 4.102.0과 Engine 29.10.1이다. Supabase CLI 3.6.0 소스에서 기존 `start`가 PostgreSQL·Kong·Studio·Mailpit에 호스트 IP 없는 `-p 호스트포트:컨테이너포트`를 생성함을 확인했다. `--network-id`는 Docker 네트워크 선택에 사용한다. [CLI 3.6.0 포트 인수 구현](https://github.com/supabase/cli/blob/v3.6.0/apps/cli/src/command-internal/db-bootstrap/docker-create-args.ts#L184-L187)
- 캐시 이미지로 임시 TCP 컨테이너만 실행했다. `host_binding_ipv4=127.0.0.1`인 동일 브리지에서 주소를 생략하면 Docker가 `0.0.0.0`과 `::`에 포트를 게시했고, macOS에서 Docker 백엔드가 와일드카드 주소를 열었다. 주소를 명시하면 각각 `127.0.0.1`과 `::1`에만 리스너가 생겼다. Moby의 Linux 브리지는 네트워크 기본 주소를 포트 매핑에 전달하지만, 이 환경에서는 Desktop의 macOS 포트 포워딩 결과에 그 값이 반영되지 않았다. Desktop 내부에서 값이 사라지는 구체적인 지점은 확인하지 못했다. [Moby 브리지 매핑](https://github.com/moby/moby/blob/docker-v29.10.1/daemon/libnetwork/drivers/bridge/bridge_linux.go#L1628) · [Docker Desktop 네트워킹](https://docs.docker.com/desktop/features/networking/)
- 현재 `start`·`stop`·`reset` 흐름을 유지하면서 적용할 프로젝트별 공식 옵션은 확인하지 못했다. Docker Compose의 명시적 게시나 Supabase의 실험적 `stack` 모드로 전환하면 실행 방식과 로컬 DB 상태 관리가 달라져 적용하지 않았다. [Docker 포트 게시](https://docs.docker.com/engine/network/port-publishing/) · [Supabase 런타임 안내](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes)
- Docker Desktop의 **Settings → Resources → Network → Port binding behavior → Localhost by default**가 이 스택에 맞는 전역 설정이다. 주소를 생략해 새로 게시하는 다른 컨테이너도 영향을 받는다. **Localhost only**는 명시적 LAN 게시도 제한하는 정책이다. 설정을 적용한 뒤 `npm run db:start`로 컨테이너를 새로 만들고 `docker --context desktop-linux ps --filter name=teum-booking-local-test`와 `lsof -nP -sTCP:LISTEN -iTCP:54321 -iTCP:54322 -iTCP:54323 -iTCP:54324`로 확인한다. 열린 주소는 `127.0.0.1` 또는 `::1`이어야 하며, 다른 LAN 기기에서 Mac의 비루프백 IPv4·IPv6 주소로 접속하면 두 주소 계열 모두 실패해야 한다. 검증 후 `npm run db:stop`으로 종료한다. [Docker Desktop 포트 바인딩 정책](https://docs.docker.com/desktop/enterprise/hardened-desktop/settings-management/settings-reference/#port-binding-behavior)
- 전역 설정이나 방화벽을 바꾸지 않아 설정 적용 후 Supabase 검증은 미실행이다. 임시 테스트 리소스를 정리했고, Supabase 컨테이너와 포트 54321~54324의 리스너가 없음을 확인했다. 기존 SQL 검증은 반복하지 않았다.

### S5-3B 최종 검증

- 사용자가 Docker Desktop의 **Localhost by default**를 적용한 뒤 `npm run db:start`로 새 컨테이너를 시작했다. `docker ps`, `docker inspect`, macOS `lsof`에서 API 54321, DB 54322, Studio 54323, 메일함 54324의 호스트 리스너가 `127.0.0.1`과 `::1`로 제한된 것을 확인했다. 나머지 서비스의 포트는 호스트에 게시되지 않았다. Supabase CLI는 여전히 모든 인터페이스에 열린다는 기본 안내를 출력하므로 실제 호스트 리스너를 기준으로 판정했다.
- Mac에서 네 포트 모두 IPv4·IPv6 루프백으로 TCP 접속이 성공했다. 같은 Mac의 비루프백 IPv4 주소에서는 접속이 거부됐고 비루프백 IPv6 주소에서는 시간이 초과됐다. 별도 LAN 기기의 접속은 미검증이다.
- Supabase 시작의 헬스체크를 통과했다. PostgreSQL 17.12에서 `select 1`이 성공했고, HTTP 루트 요청에는 API 404, Studio 307, 메일함 200이 응답했다. 기존 SQL 검증·타입 검사·린트는 반복하지 않았다. 검증 후 `npm run db:stop`을 실행했다.

## 2026-12-16 · S3-4 추가 AI 개발 도구 분석 및 1단계 도입

목적: 테스트 주도 개발, 디버깅, 변경 검토 절차를 보강하기 위해 공개 저장소 네 곳을 분석하고, 사용자가 승인한 1단계 구성만 도입했다.

### 출처와 검토

| 저장소 | 확인한 커밋 | 라이선스 | 이번 적용 |
| --- | --- | --- | --- |
| mattpocock/skills | `4cf254eb8ad1036500595515332f8b3030c25cce` | MIT | `tdd`, `diagnosing-bugs` |
| DietrichGebert/ponytail | `c01848810e995f356b91dfcf5d1d24fa8c5dda67` | MIT | `ponytail-review` |
| multica-ai/andrej-karpathy-skills | `2c606141936f1eeef17fa3043a72095b4765b9c2` | MIT 표기, LICENSE 파일 없음 | 원문 복사 없이 원칙 두 가지를 AGENTS.md에 작성 |
| affaan-m/ECC | `bf100d562a6643406a67a0ec3c63a6b68058112f` | MIT | 없음(2단계 후보) |

- 설치한 스킬의 원문 전체를 읽었다. 실행 파일은 `diagnosing-bugs/scripts/hitl-loop.template.sh` 하나이며, 사용자 입력을 받아 출력하고 네트워크를 사용하지 않는다.
- 외부 설치 프로그램과 스크립트는 실행하지 않았다. 해당 커밋의 파일만 내려받았다.
- 기존 `interview-me`, `grill-me`, `grilling`의 SKILL.md는 확인 시점의 공식본과 같아 변경하지 않았다.
- 선택과 제외 이유는 [DECISIONS.md](DECISIONS.md)에 기록했다.

### 변경

- `.agents/skills/{tdd,diagnosing-bugs,ponytail-review}/`에 원문과 LICENSE를 두고 `.claude/skills/`에 심볼릭 링크를 추가했다.
- `ponytail-review/agents/openai.yaml`은 원본에 없는 프로젝트 추가 파일이다. `.claude/settings.json`과 함께 이 스킬의 자동 호출을 막는다.
- AGENTS.md에 수정 원칙 두 가지를 추가했다. AI_WORKFLOW.md에는 사용 시점과 틈예약 우선 규칙을 추가했다. `tdd` 원문은 DB를 직접 조회하는 검증을 피하라고 하지만, 이 프로젝트의 예약·점유·이벤트 정합성은 직접 조회해 검증하도록 정했다.

### 검증

- 확인함: 원본 11개 파일의 SHA-256 일치, 기존 스킬 3개 변경 없음, 링크 해석, 설정 파일 형식, `npm run lint` 통과.
- 확인함: 설치 직후 Claude Code 세션의 스킬 목록에 `tdd`와 `diagnosing-bugs`가 나타났고 `ponytail-review`는 나타나지 않았다. 자동 호출 차단 설정과 일치한다.
- 미실행: TypeScript 변경이 없어 typecheck와 build는 실행하지 않았다. DB에는 접속하지 않았다.
- 미검증: 세 스킬의 실제 호출, Codex 인식과 자동 호출 차단, Cursor 자체 에이전트의 중복 표시, 우선 규칙의 실제 적용. 새 세션에서 사용자가 확인한다.

### S3-4B~E 실제 호출 검증

- Claude Code에서 `tdd`, `diagnosing-bugs`, `ponytail-review`의 본문이 로드됨을 확인했다. Codex에서도 세 스킬이 직접 로드됨을 사용자가 확인했다(Codex 결과는 사용자 보고이며 이 세션에서 직접 보지 않았다).
- 양쪽 모두 프로젝트 우선 규칙을 반영한 계획과 검토 기준을 보고했다. 시험한 내용은 준비시간 구간 동시 예약의 테스트 계획(`tdd`), 예약 취소 뒤 시간이 다시 열리지 않는 문제의 최초 진단 단계(`diagnosing-bugs`), 검토 기준 보고(`ponytail-review`)이며, 모두 계획·보고만 했다.
- Claude Code에서 `ponytail-review`는 모델의 Skill 호출이 `skillOverrides` 설정으로 거절됐고, 사용자가 직접 입력한 `/ponytail-review`는 로드에 성공했다.
- 미검증: Codex의 자동 호출 차단, Cursor 자체 에이전트의 중복 표시, 실제 테스트 구현과 실행, 내장 `/code-review`·`/security-review` 설명 유지.
- 이 검증 과정에서 서비스 코드, SQL, DB는 변경하지 않았고 DB에도 접속하지 않았다.

## 2026-12-16 · S3-4G ECC 스킬 두 개 도입

목적: S3-4A의 2단계 후보인 `intent-driven-development`와 `production-audit`을 프로젝트 단위로 도입했다.

### 출처와 재검토

- 출처: affaan-m/ECC `bf100d562a6643406a67a0ec3c63a6b68058112f`, MIT. 해당 커밋의 `SKILL.md` 두 개와 `LICENSE`만 내려받았다. 두 스킬 폴더에는 `SKILL.md` 한 파일뿐이다.
- 원문 전체를 읽었다. 스크립트, 훅, MCP, 설치 지시가 없고 다른 스킬에 의존하지 않는다. `production-audit`은 원문에서 로컬 근거만 쓰고 외부 서비스나 `npx` 실행을 하지 않도록 정하고 있다. 배포 URL 점검은 원문이 허용하므로 승인 뒤에만 하도록 우선 규칙을 추가했다.
- 두 스킬 모두 독립적으로 쓸 수 있어 보류한 스킬은 없다.

### 변경

- 신규: `.agents/skills/{intent-driven-development,production-audit}/`(SKILL.md, LICENSE, 프로젝트가 추가한 `agents/openai.yaml`), `.claude/skills/`의 링크 2개.
- 수정: `.claude/settings.json`에 두 스킬을 `user-invocable-only`로 추가하고 기존 `ponytail-review` 항목은 그대로 뒀다. `docs/AI_WORKFLOW.md`(작업 흐름 연결, 스킬 표, 우선 규칙), `docs/DECISIONS.md`, `docs/WORKLOG.md`.
- 변경 없음: AGENTS.md, 서비스 코드, SQL, 패키지, 환경변수, 전역 설정, Knowledge Base, 기존 스킬.

### 검증

- 확인함: 원문 SHA-256이 S3-4A 기록과 같고 설치본과도 일치한다. 라이선스 파일, 심볼릭 링크 해석, 설정 파일 형식, `agents/openai.yaml`의 자동 호출 차단 항목을 확인했다.
- 미확인: 두 스킬의 실제 호출과 우선 규칙의 적용, Claude Code·Codex·Cursor에서의 인식, Codex 자동 호출 차단.
- 이번 작업에서는 commit, push, 배포, DB 접속을 하지 않았다.

## 2026-12-16 · S3-4H ECC 스킬 두 개 작동 검증

목적: S3-4G에서 도입한 `intent-driven-development`와 `production-audit`의 실제 동작을 확인하고 도입을 마무리했다.

### 검증 결과

- 확인함(Claude Code): 두 스킬을 사용자가 직접 호출(`/intent-driven-development`, `/production-audit`)해 SKILL.md 본문이 로드됐다. 호출 전에는 `skillOverrides` 때문에 세션 스킬 목록에 없었고, 파일을 읽는 것만으로는 로드로 보지 않았다.
- 확인함(Codex): 두 SKILL.md를 직접 읽고 지침을 적용했다.
- 미검증: Codex의 자동 호출 차단 동작과 내부 호출 방식.
- 미실행: 실제 `production-audit` 감사, 가상 요구사항(준비시간에서만 겹치는 동시 예약)의 구현과 테스트. 이 작업에서 DB에 접속하지 않았다.

### 사례와 보완

- `/intent-driven-development`로 가상 요구사항을 정리할 때 Claude가 "준비시간 겹침을 허용할지"를 미확정 차단 결정(B1)으로 판단하고 사용자에게 물었다. 실제로는 [BOOKING_RULES.md](BOOKING_RULES.md)가 점유 구간을 `[시작, 시술 종료 + 준비시간)`으로 이미 확정하고 있었다. Claude는 PRD와 마이그레이션만 확인하고 BOOKING_RULES를 읽지 않았다.
- 사용자가 B1을 거절(점유로 보아 거절)로 확인했고, 새 정책이 아니라 기존 확정 사항이다.
- 보완: [AI_WORKFLOW.md](AI_WORKFLOW.md)에 PRD·BOOKING_RULES·DECISIONS에서 확정된 사항은 재질문하지 않고 문서 충돌과 실제 미확정 사항만 묻는다는 원칙을 추가했다. `production-audit` 점수는 참고용이며 최종 결과는 출시 차단/출시 전/출시 후로 구분한다고 명시했다.

### 변경 범위 검토

- 라이선스: 두 스킬의 LICENSE는 MIT(affaan-m/ECC)이며 내용이 서로 같다.
- 체크섬(설치본 SHA-256): `intent-driven-development/SKILL.md` `245c9dd85fea8c2af4edb7d5302afb7a8244d3c456af6b53599dbc4ee9a0c1fc`, `production-audit/SKILL.md` `3ab3dd8a364ee17566e9361f0ebed2aec3b3146ede44e1db0a72c5ceae1ca0a4`. S3-4G에서 원문과 일치를 확인했고, 이번에는 외부 접속 없이 설치본 해시만 기록했다.
- 링크·설정: `.claude/skills/`의 링크 2개는 `../../.agents/skills/`의 원본을 가리킨다. `agents/openai.yaml` 두 개는 `allow_implicit_invocation: false`이고, `.claude/settings.json`은 두 스킬을 `user-invocable-only`로 추가하면서 기존 항목을 유지했다.
- 변경 없음: AGENTS.md, 서비스 코드, SQL, 패키지, 환경변수, 전역 설정, Knowledge Base. `.env.local`은 열지 않았다.
- Knowledge Base 갱신 필요성: "확정 사항 재질문 금지" 사례를 학습 노트로 남길지 사용자가 판단한다.

## 2026-12-16 · S5-4 R1–R9 테스트 시나리오와 회귀 기준

- [TEST_PLAN](TEST_PLAN.md)에 검증 SQL 7개와 과거 실행 기록, 겹치는 검사, 누락된 판정, 공통 데이터와 자동화 순서를 연결했다. [인증·권한·설정](TEST_ACCESS.md) 19건, [예약·일정](TEST_BOOKING.md) 26건, [입금·알림·복구·운영](TEST_OPERATIONS.md) 26건이다. 위험에 따라 P0 46건, P1 22건, P2 3건으로 분류했다.
- 기존 R9·S5-3 SQL 통과 이력은 파일의 직접 검사 범위로 한정했다. 당시 다중 연결·브라우저 점검과 사용자 확인은 별도 증거다. 저장소에 반복 실행본이 없는 경합·응답 유실은 과거 보고만으로 새 기준을 충족했다고 보지 않았다.
- PRD·예약 규칙·구조·결정 기록과 구현을 대조했다. 10건 동시 생성은 IP 한도와 분리했고, 준비시간만 겹치는 10:30과 경계인 10:45, 개수는 맞지만 시각이 다른 슬롯을 구별했다. 입금 경합은 잠금 후 DB 시각과 버전, 거절 직후와 다음 정리 뒤의 차이를 반영했다.
- 문서 정적 검사에서 ID 71개 중복 0건, 필수 9열 누락 0건, 우선순위별 합계 일치, 테스트 문서와 이 항목의 상대 링크·앵커 오류 0건, 현재 통과 표기 0건을 확인했다. 기존 SQL 7개의 연결과 PRD §2·4·5의 핵심 흐름을 대조했고 `git diff --check`도 통과했다.
- 미확인 사항은 고객 취소와 완료·노쇼 정정 경로, 관리 화면 주기 갱신, 실기기·환경별 재검증이다. 이번 회차는 문서 검토만 수행해 71건 전부 미실행이다. DB 접속, SQL·제품 테스트, typecheck·lint·build, 설치, 환경·외부 서비스 변경, commit·push·배포는 하지 않았다.
- 다음 자동화 후보는 기존 SQL 일괄 실행과 슬롯 전체 대조·오류 주입, 실제 PostgreSQL 다중 세션 경합이다. 사용자 확인 시에는 WEB-07과 NET-03의 구현 차이 및 MOB-02의 기기별 증거를 구분한다. 새 사업 정책은 정하지 않았다. Knowledge Base는 수정하지 않았으며 다음 자동화 결과가 생기면 재현 절차 갱신을 검토한다.

### S5-4 독립 검토 (Claude Code)

- 검토 범위: TEST_PLAN·TEST_ACCESS·TEST_BOOKING·TEST_OPERATIONS와 위 S5-4 항목을 PRD §2·4·5, BOOKING_RULES §1–9, R4~R9 마이그레이션·verify SQL과 대조했다. DB 접속, 테스트·빌드 실행, 설치는 하지 않았다.
- 확인한 사실: 시나리오 ID 71개(중복 0), P0 46·P1 22·P2 3과 파일별 합계(19·26·26)가 본문과 일치한다. 9열 구조, 상대 링크 대상 파일과 WORKLOG 앵커가 모두 유효하다. 현재 열은 71건 모두 미실행이고 과거 열은 SQL 범위와 기록 R번호로 한정돼 통과 주장과 섞이지 않았다.
- SQL 대조: 요청 제한(생성 6·신고 12, 분당), 일정 조회 최대 42일, 알림 5회 한도·90초 lease·24시간 시한, 당일 알림 시각(`least(08:00, 시작−1시간)`), 오류 코드(r5_key·r5_revision·r6_stale·r7_stale·r7_key·r7_reason·r7_duplicate·r7_amount)와 수납·환불 규칙이 문서의 기대 결과와 일치한다.
- 수정 사항: 근거가 명확한 문서 오류가 없어 TEST 문서 4개와 S5-4 항목은 수정하지 않았다.
- 판단이 필요한 사항(새 정책은 만들지 않음): ① WEB-07(고객 취소)은 PRD 포함 범위지만 공개 API 작업이 catalog·slots·create·confirm·report뿐이라 구현이 없다. P0 46건에 포함돼 있어 실행 가능한 건수와 구분해 읽어야 한다. ② NET-03(주기 갱신)과 규칙 §5의 완료·노쇼 정정 감사도 구현 확인이 필요하다. ③ 종료 예약 수납 확인은 금액 상한이 없어 예약금 초과 수납(PAY-10의 6,500원)도 허용된다. 과입금 정책은 규칙 §4가 사유 기록만 정하므로 결정이 필요하다. ④ 마감 정확히 같은 순간의 고객 취소 허용 여부는 규칙에 없다.
- 이번 검토 후에도 71건 전부 미실행이다.

## 2026-12-16 · S5-5 PostgreSQL SQL 회귀 자동화

- [실행 안내](../README.md#sql-회귀-테스트)와 [판정 기준](TEST_PLAN.md#s5-5-단일-세션-sql-회귀)을 갱신했다. `package.json`의 `npm run test:db`가 [실행기](../scripts/test-db.mjs)에서 V2·V4~V9를 차례로 실행한다. [로컬 Docker 검사](../scripts/local-docker.mjs)를 기존 스택 명령과 공유한다. [V6](../supabase/verify/r6_owner_schedule.sql)에만 점유 대조를 보강했다. [결정 이유](DECISIONS.md#2026-12-16--s5-5-로컬-sql-회귀-실행-방식)
- Node 24.22.3, npm 11.19.1, 프로젝트 Supabase CLI 3.6.0. 시작 전 실행 컨테이너가 없었다. `npm run db:start`로 기존 로컬 볼륨을 사용했다. CLI의 전체 주소 바인딩 경고가 있어 `docker ps`와 `docker inspect`로 확인했다. 실제 게시된 54321~54324는 127.0.0.1과 ::1에 한정됐다. DB 이름표는 `teum-booking-local-test`, 컨테이너는 `supabase_db_teum-booking-local-test`, 내부 소켓에서 확인한 서버 버전은 17.12, 적용된 마이그레이션은 7개였다.
- `npm run test:db && npm run test:db` 두 번 모두 SQL 7개 성공·0개 실패·종료 0. 파일마다 별도 연결에서 ON_ERROR_STOP, ROLLBACK과 성공 문구를 확인했다. 기존 anon·인증 사업자 A/B·서버 역할 단언을 유지했다. [DATA-01](TEST_BOOKING.md#실패와-복구-뒤에도-원장을-대조한다)의 V6 두 시점에서 준비시간을 포함한 슬롯의 누락·여분은 각 0개였다.
- 임시 사본에서 V4 롤백 직전 0으로 나누기(22012), V6 비교 결과에서만 온라인 예약 준비 슬롯을 15분 늦추기(P0001, 누락 1·여분 1)를 주입했다. 두 파일의 실패 위치와 원인이 표시됐고 V9까지 실행해 성공 5·실패 2·종료 1이었다. 정상·실패 실행 뒤 별도 연결에서 시험 사용자, 샵, 예약, 차단, 점유, 예약 이벤트, 알림 작업·전달, 샵 한도 행이 모두 0건이었다.
- 허구 대상의 PGHOST·DATABASE_URL·SUPABASE_DB_URL·DOCKER_HOST·DOCKER_CONTEXT, 추가 인수 `--linked`·`--db-url`을 각각 거부했다(종료 1). Docker 응답 대역으로 SSH 컨텍스트·다른 프로젝트 라벨·0.0.0.0 게시를 각각 거부하고 exec를 호출하지 않음을 확인했다. 실제 원격 접속은 하지 않았다.
- `npm run db:stop`으로 이번 스택만 종료했다. Docker 볼륨 보존과 해당 프로젝트 실행 컨테이너 0개를 확인했다. 종료 후 `npm run test:db`는 대상 확인 단계에서 종료 1이었다. 자동 시작이나 초기화는 없었다.
- `npm run typecheck` 통과. Next.js 설정 로딩 시 환경 파일을 읽지 않도록 앱·라이브러리·타입 및 빌드 설정·설치된 의존성을 임시 디렉터리에 복사해 실행했다. `npm run lint`와 `git diff --check` 통과.
- 판정은 검증 SQL 7개의 직접 단언에 한정한다. 71개 전체 시나리오, S5-6 다중 세션 경합, 브라우저·실기기 및 빌드는 미실행이다. 재확인할 때는 [실행 안내](../README.md#sql-회귀-테스트)에 따라 각 파일의 ROLLBACK과 마지막 성공·실패 수를 본다. 제품 코드·마이그레이션·의존성은 변경하지 않았다. Knowledge Base는 수정하지 않았으며 재현 절차는 개발 저장소에 기록했다.

## 2026-12-16 · S5-5 독립 검토 (Claude Code)

- 검토 대상: 미커밋 변경 10개(README, DECISIONS, TEST_BOOKING, TEST_PLAN, WORKLOG, package.json, local-supabase.mjs, local-docker.mjs, test-db.mjs, V6 SQL). 구현은 Codex, 검토는 Claude Code가 맡았다. 정적 읽기 검토이며 SQL 7개와 DB 연결은 다시 실행하지 않았다(Codex가 연속 2회 검증했고 로컬 스택은 종료 상태).
- 확인됨, 문제 없음:
  - 원격 차단·대상 식별: Docker 컨텍스트가 `unix:///`일 때만 진행하고, 컨테이너 ID를 검사한 뒤 그 ID로 `exec`한다. 프로젝트 라벨, 실행 상태, 5432 게시 주소가 127.0.0.1·::1이고 포트가 54322인지 확인한다. 컨테이너 내부 소켓으로만 접속하며 호스트 DB 주소·비밀번호를 쓰지 않는다. DB·Docker 연결 환경변수와 추가 인수를 SQL 실행 전에 거부한다.
  - 오류 감지·종료 코드: `ON_ERROR_STOP`과 파일별 별도 연결을 쓴다. 비정상 종료, 롤백·성공 문구 누락, 출력 한도 초과도 실패로 처리하며, 하나라도 실패하면 종료 1이다. 오류 출력은 위치, SQLSTATE, SQL 소스의 고정 문구, 숫자만 보여 값·SQL 원문·Docker stderr·비밀값을 노출하지 않는다. `\restrict`로 psql 메타 명령을 막는다.
  - 격리·보존: 모든 파일이 BEGIN으로 시작해 ROLLBACK으로 끝나는지 실행 전에 확인하고 중간 COMMIT을 거부한다. 오류 시 연결 종료로 트랜잭션이 폐기된다. 고정 UUID 허구 데이터만 쓰며 기존 행에 대한 무조건 삭제·TRUNCATE·DDL은 없다. 비교 함수는 `pg_temp`에 둔다. 러너가 만드는 외부 리소스가 없어 정리 대상이 없다.
  - DATA-01 정확성: 두 시험 샵과 그 예약·차단 ID로 범위를 한정한다. 시술·준비시간이 15분 배수 CHECK이므로 `generate_series` 기대값이 마이그레이션의 점유 생성과 같은 슬롯 수다. 취소·만료 예약과 해제된 차단만 제외하며 완료·노쇼는 유지해 마이그레이션의 해제 경로와 일치한다. 양방향 `EXCEPT ALL`로 누락·여분을 모두 잡는다. 예약 종료·점유 끝 대조도 포함한다.
  - 기존 검증 완화 없음: V6 변경은 추가뿐이다(B 샵의 같은 시각 차단과 두 시점 대조). 기존 단언·ROLLBACK은 그대로다.
  - 기존 명령 보존: `db:start/stop/reset`은 같은 명령 매핑, 인수 거부, 격리 작업 디렉터리, 환경변수 정리, 시작 출력 숨김을 유지한다. 공유한 Docker 검사는 실패 시 예외 대신 안내 문구와 종료 1을 낸다.
- 관찰(수정하지 않음): ① 러너는 마이그레이션 7개 적용 여부를 직접 확인하지 않는다(누락 시 SQL 단언이 실패). ② 실행 중 SIGINT 시 컨테이너 내부 psql이 끝까지 돌 수 있으나 트랜잭션은 ROLLBACK 또는 연결 종료로 폐기된다.
- 실행한 검증: `node --check` 3개 통과, `npm run lint` 통과(124개 파일), `git diff --check` 통과. 변경 범위는 S5-5 파일 10개뿐이며 제품 코드·마이그레이션·외부 설정·Knowledge Base 변경은 없다. 71개 시나리오, 다중 세션 경합, 브라우저·실기기는 미실행이다.

## 2026-12-16 · S5-7 TypeScript 단위 테스트

- 구현 주체: Claude Code. S5-6(PG 동시성, Codex)과 독립적으로 `package.json`, `package-lock.json`, `vitest.config.mts`, `tests/`, 문서만 수정했다. S5-6 작업 중인 `scripts/`와 `supabase/verify/concurrency/`는 읽거나 고치지 않았다.
- 변경: Vitest 5.1.2 추가, `npm run test:unit`·`npm run test:unit:tz` 추가(`test:db`·`db:*` 유지). `tests/unit/` 18개 파일, `tests/support/`·`tests/stubs/`. 제품 코드(`app/`, `lib/`, `proxy.ts`)는 변경하지 않았다. SQL·마이그레이션·Docker·DB는 건드리지 않았다.
- 대상: 서울 날짜·범위, 공개 예약 API 입력, 인증 콜백·액션, 사업자 서버 액션 입력, 알림 워커·푸시 검증·응답 분류, 설정·버킷·클라이언트 요청. 범위와 한계는 [TEST_PLAN](TEST_PLAN.md#s5-7-typescript-단위-테스트).
- 결과(실제 실행): `npm run test:unit` 연속 2회 모두 18개 파일·703개 통과, 실패 0. `npm run test:unit:tz`로 `TZ=UTC`와 `TZ=Asia/Seoul` 각각 703개 통과. `npm run typecheck` 통과. `npm run build` 통과(실제 비밀값 없이 실행). `git diff --check` 통과. 변경한 파일 대상 `biome lint --error-on-warnings`는 통과했다.
- 테스트 유효성 확인: 제품 코드를 임시로 바꿔 시험했다(자정 경계 `<`→`<=`, 사설 대역 `10.0.0.0/8` 제거, 본문 한도 4096→8192, 비밀번호 최소 길이 12→11, 예약금 상한 `>`→`>=`). 각 변경에서 관련 테스트만 실패했고 즉시 원복했다.
- 시험 중 정정: 처음 쓴 테스트 기대 네 건이 틀렸고(제품 결함 아님) 고쳤다. 카탈로그 요청에도 토큰이 있으면 해시가 전달되는 현행 동작을 기대에 반영했고, 배열 응답 확인 방식을 바로잡았다. 나머지 두 건은 다음과 같다. `Headers`가 헤더 값의 앞뒤 공백을 제거하므로 "Bearer 뒤 공백" 케이스는 검증할 수 없어 삭제했다. 시작 시각 `T24:00:00+09:00`은 JavaScript `Date.parse`가 다음 날 0시로 해석해 API의 형태 검사를 통과한다. 이후 시간 판정은 DB가 하므로 제품 버그로 보지 않고 이 케이스는 `25:00`으로 바꿨다(보고 사항: 아래).
- 발견 사항: 사업 규칙·보안 동작 변경이 필요한 제품 버그는 발견하지 못했다. 관찰 — ① 공개 API는 `T24:00:00`을 거절하지 않고 DB에 넘긴다(DB 입력 판정에 의존). ② `exactDate`(라우트)와 `validDay`(일정)는 같은 규칙의 두 구현이며 통합은 보류 결정에 따라 하지 않았다.
- 미검증: 71개 ID 전체(현재 열은 모두 미실행 유지), RPC 응답의 실제 DB 계약 일치, 브라우저·E2E, 실제 푸시 전송·DNS, `proxy.ts`, `booking-form.tsx`, CI. `npm run lint` 전체는 S5-6 작업 중인 `scripts/concurrency-session.mjs`의 기존 지적(noUnsafeFinally 오류 1·미사용 import 경고 1)으로 실패한다. S5-7 파일은 통과했다.
- 의존성 변동: vitest 외에 vite 8.4.4 등 전이 패키지 24개가 추가됐고 `postcss` 8.5.33→8.5.35, `source-map-js` 1.2.4→1.3.0이 올랐다. `npm audit` 취약점 0건(설치 출력).
- Knowledge Base는 수정하지 않았다. 갱신 필요: 서버 액션·API를 공개 인터페이스로 테스트하면 헬퍼 추출이 필요 없다는 판단과 `server-only` alias 방식.

## 2026-12-16 · S5-7C 독립 리뷰 후 단위 테스트 보완

- 기존 Vitest 설정·테스트·테스트 문서만 보완했다. Vite의 환경 파일 탐색을 끄고 워커의 앱 설정 9개를 비웠다. 기존 web-push의 키 생성기를 사용하고 공개 API의 오류 응답을 한 번만 읽어 허용된 본문 전체와 비교한다.
- 공개 API의 작업별 정상 응답·RPC 순서·요청 제한 인자, 입금·차액·종료 후 수납·환불의 요청과 결과, 인증 클라이언트 구분과 로그인 사용자 기준 샵 조회를 확인한다. 잘못된 UTF-8, 멀티바이트 본문 크기, same-site, 전화번호 경계, 24시 처리, 영업 구간과 푸시 리다이렉트 사례도 보완했다. S5-7 의존성 기록 중 source-map-js 1.2.4 → 1.3.0은 마이너 업데이트다. 이번 변경에서 의존성은 그대로 유지했다.
- Node 24.22.3, Vitest 5.1.2, Vite 8.4.4에서 `npm run test:unit` 연속 2회, `npm run test:unit:tz`의 UTC·Asia/Seoul 각각 18개 파일 719개 전부 통과. `npm run typecheck`, `npm run lint`(149개 파일), `git diff --check` 통과. 검증 프로세스의 환경을 분리하고 환경 파일 접근을 가로챘다. Next.js typegen의 환경 파일 존재 확인 4회는 파일 없음으로 처리했다.
- P1 대조 검증은 실행 프로세스 메모리에서만 수행했다. 가상의 .env.local을 Vite 기본 설정은 조회·읽기 각 1회, Vitest 설정은 0회 접근했다. 부모 환경에 가짜 앱 설정 9개를 넣고 서로 다른 31바이트 개인키를 14회 강제 생성한 전체 실행에서도 719개 통과. 처음 동일한 키를 반복 주입했을 때는 불일치 검사가 실패해 서로 다른 키로 주입 방식을 고쳤다. 실제 환경 파일과 제품 코드는 수정하지 않았다.
- 워커 설정에 가짜 secret을 남기거나, 개인키의 선행 0 복원을 생략하거나, 503 본문에 가짜 DB 오류를 넣으면 각각 해당 검사가 실패했다. UTF-8 오류를 대체 문자로 허용한 대조 실행도 400 대신 200을 검출했다. 의도적 실패는 정상 실행 집계에서 제외했다.
- **제품 개선 과제 NET-01** — `lib/booking/client.ts`는 HTTP 200에 파싱 가능한 JSON이면 생성 응답의 형태를 검사하지 않는다. `app/book/[slug]/booking-form.tsx`가 잘못된 성공 판정으로 진행 중 요청을 삭제할 수 있다. 후속 작업에서 `created`가 boolean인 신규·재시도 응답과 규격 외 JSON을 구분하고, 불확실한 경우 원래 키·내용·토큰 보존과 복구를 검증한다. 현재 동작을 정상 요구사항으로 확정하지 않았다.
- 실제 DB 계약·권한·입금 상태 전이, 24시의 DB 판정, 브라우저 세션과 복구는 미검증이다. 71개 시나리오의 전체 실행 상태는 유지했다. 후속 확인 시 생성 응답 이상 후 새 요청 없이 원래 요청으로 복구되는지 점검한다. DB 접속·설치·커밋·배포·Knowledge Base 변경은 없었다.

## 2026-12-16 · S5-6 동시성 테스트와 최종 통합

### Claude Code 독립 검토 및 보완 보고

사용자가 전달한 Claude Code의 결과를 기록한다. 아래 반복 실행과 잠금 제거 변이는 이번 Codex 통합 검증 횟수에 합산하지 않았다.

- M1 전용 DB 조건이 맞지 않으면 skip 없이 실패. M2 DATA-01 음성 대조군 9가지로 보고받았다. 통합 시작 시 실제 코드와의 차이는 아래에 기록했다.
- M3 샵 행에 `FOR KEY SHARE`를 보유해 명시적 잠금을 검사했다. online·manual·block·move에서 샵 잠금을 제거한 변이 4개를 검출했다고 보고했다.
- L1 원래 오류와 정리 오류를 구분했다. L2 신고 기한 여유 4초와 대기 한도 8초를 적용했다. L4 전용 DB 검사와 만료 호출의 스냅샷을 고정하고 운영 격리 수준과의 차이를 명시했다.
- 동시성 40건 연속 2회 통과, 시험 데이터·세션 잔존 0건으로 보고받았다.

### Codex 직접 통합 검증

- S5-7 인덱스 사본에서 동시성 파일 없이 단위 719건·typecheck·lint 통과. 기존 패키지와 잠금 파일의 Vitest 변경을 첫 작업으로 분리했다. S5-6은 `test:db:concurrency` 명령, 로컬 DB 검사 공유, 다중 세션 도구·SQL·문서를 묶었다. 실행 방법은 [README](../README.md#postgresql-동시성-테스트)에 있다.
- 통합 전 DATA-01의 controls 배열에 독립 롤백 사례가 8개 있었다. 이전 보고와 달라진 원인은 확인되지 않았다. 해제된 차단에 네 슬롯이 남은 경우를 추가해 여분 4건을 검출하고 원복했다. 최종 9가지가 Node 테스트 1건 안에서 실행된다.
- Node 24.22.3, npm 11.19.1, 로컬 PostgreSQL 17.12에서 직접 실행했다. 시작 전 전용 스택이 없어 기존 볼륨에서 시작했다. 실제 게시 포트 54321~54324는 루프백 전용이며 마이그레이션 7개, 타 샵·시험 세션 0건이었다.
- `npm run test:unit` 18개 파일 719건 통과. `npm run test:db` SQL 7개 통과 및 각각 ROLLBACK 확인. `npm run test:db:concurrency` 1회 40건 통과, 실패·건너뜀·취소 0건. 별도 읽기 전용 연결로 시험 대상 17개 테이블의 행과 s56 세션·다른 psql 연결이 모두 0임을 확인했다. 이번에 시작한 스택만 볼륨을 보존해 종료하고 잔존 컨테이너가 없음을 확인했다.
- `npm run typecheck`, `npm run lint`(149개 파일), `git diff --check` 통과. lint의 문자열 표기 안내를 반영한 뒤 단위·타입·lint를 다시 확인했다. 실제 환경 파일은 제외했다. 샌드박스의 루프백 바인딩이 차단돼 컴파일에 머문 첫 임시 빌드를 종료했다. 별도 사본에서 공개 설정을 비운 빌드는 /dashboard 사전 렌더링에서 실패했다. 기존 의존성을 복사하고 루프백 URL과 합성 공개 키만 설정해 `npm run build` 통과, 26/26 페이지 생성. 실제 비밀값과 원격 연결은 사용하지 않았다.
- [실행 범위](TEST_PLAN.md#s5-6-postgresql-동시성-검증)와 ID를 대조했다. RACE-09(P0) 추가로 71→72건, P0 47·P1 22·P2 3. 동시성 40건은 ID 11개에 연결된다. RACE-01~06·09와 PAY-07은 해당 행 통과, DATA-01·03 및 PAY-06은 부분 실행이다. 나머지 61건은 ID 전체 미실행이며 SQL·TS의 부분 증거는 별도로 유지한다.
- 시나리오 표의 9개 열, ID 중복과 우선순위 합계를 검사했다. README·테스트 문서 4개·DECISIONS·WORKLOG의 상대 링크와 문서 내 앵커를 대조해 S5-7 단독 101개, 통합 117개 모두 유효했다. 작업별 추가 파일과 변경 줄에서 임시 파일·개인 경로·실제 키가 발견되지 않았다.
- 남은 확인 사항은 PAY-07의 일부 대기가 명시적 잠금 때문인지 구별하는 한계, 복제 DB와 원본의 소유자·기본 권한 동일성, `r6_unblock`·`r7_record`·`r5_confirmation` 개별 잠금 제거 변이, CHECK·PK로 만들 수 없는 소유자 배타성·중복·종료 시각 오류 대조군이다. PAY-08·12 등 미구현 경합과 DATA-03의 실제 링크 복구도 남아 있다. 재검증 시 전용 DB 조건, 건너뜀 0건, 종료 후 잔존 행·세션을 함께 확인한다.

## 2026-12-16 · S5-8 GitHub Actions CI 자동 검증

- 추가: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). 변경·갱신: README, TEST_PLAN(S5-8), DECISIONS. 제품 코드, 마이그레이션, DB 스크립트, 의존성, Knowledge Base는 바꾸지 않았다. 트리거는 `main` push와 `pull_request`. 권한은 `contents: read`, secret 참조 없음, `persist-credentials: false`, PR 동시 실행은 취소.
- `app` 작업: `npm ci` → `typecheck` → `lint` → `test:unit:tz` → `build`. `database` 작업: 데몬 게시 주소 설정 → `db:start` → `test:db` → `test:db:concurrency` → `db:stop`(항상 실행)과 컨테이너 잔존 검사. 실패 시 연결 환경변수의 이름만 출력한다.
- 호환성 검토(스크립트 읽기, 실행 아님): `local-docker.mjs`는 `unix:///` 컨텍스트만 허용하고 Linux 기본 소켓과 맞는다. `local-test-db.mjs`의 루프백 게시 검사는 Linux Docker Engine 기본(`0.0.0.0`)에서 실패할 것으로 판단했다. 스크립트는 수정하지 않고 CI에서 Docker 데몬 `ip`를 `127.0.0.1`로 설정한다. 처음 작성한 `daemon.json` 갱신이 같은 파일을 읽으면서 `tee`로 쓰는 경합이 있어, 먼저 변수에 읽도록 고치고 기존 내용이 있거나 비어 있는 경우를 로컬에서 시뮬레이션했다.
- 실제 실행(Node 24.22.3, npm 11.19.1, macOS): Ruby YAML 파싱 통과(작업 2개, 권한 `contents: read`). 깨끗한 클론(실제 `.env.local` 없음)에서 `npm ci`, `typecheck`, `lint`(149개 파일), `test:unit:tz` 18개 파일 719건씩 UTC·Asia/Seoul 통과. 가짜 공개 설정으로 `build` 통과. 같은 클론에서 설정 없이 빌드하면 `/dashboard` 사전 렌더링이 실패해 설정이 필요함을 확인했다. 시작 전 컨테이너 0개. 같은 클론에서 `db:start` → `test:db` SQL 7개 통과 → `test:db:concurrency` 40건 통과(실패·건너뜀·취소 0) → `db:stop` 후 프로젝트 컨테이너 0개. `db:reset`, 원격 접속, push, 배포는 없었다.
- **미검증**: 실제 GitHub 러너 실행 전부. 구체적으로 워크플로의 GitHub 측 파싱(actionlint 없음), Action SHA·`node-version-file`·`cache` 동작, 러너의 npm 버전, `daemon.json`의 `ip` 설정으로 게시 주소가 루프백만 되어 포트 검사를 통과하는지, 러너의 `PG*`·`DOCKER_*` 변수 유무, 느린 러너에서 동시성 테스트의 시간 여유와 내부 연결 검사, Supabase 이미지 내려받기 시간·실패. 첫 실행에서 `database`가 실패하면 먼저 데몬 설정과 포트 검사 단계를 본다. 필수 상태 검사 지정은 저장소 설정이며 하지 않았다.
- 사용자가 확인할 행동: 승인 후 push하고 첫 Actions 실행 결과를 알려 달라. 실패하면 조건을 완화하지 않고 로그의 단계부터 원인을 확인한다. Knowledge Base 갱신 필요: "Linux Docker는 기본 게시가 0.0.0.0이라 로컬 DB 포트 검사를 데몬 설정으로 맞춘다"는 결정.

## 2026-12-16 · S5-8B 실제 GitHub Actions 실행 검증

- 원격 반영 범위(커밋 11개, 파일 83개)를 점검했다. 실제 비밀값·개인 경로·비공개 Knowledge Base 본문은 없었고, 가짜 시험 값만 있었다. 작성자 이메일은 이미 공개된 `origin/main`에도 있다. 저장소는 public이며 Render 설정은 확인할 수 없었다. PR은 만들지 않았고 `ci/validation`에만 push했다. main 변경·배포·외부 설정 변경은 없었다.
- push 트리거에 `ci/validation`을 추가해 실행했다. 1회차: `app` 성공, `database`는 SQL 회귀에서 실패. 로그 원문이 403이라 진단 step의 annotation으로 확인했다. 포트가 `0.0.0.0`·`::`였고 `local-test-db.mjs`가 루프백 불일치로 거부했다. 안전장치는 의도대로 작동했다.
- 2회차: 진단 step 추가만 했고 같은 실패를 재현했다. 3회차: 데몬 설정 step을 Supabase 네트워크 사전 생성으로 교체했다. `app`, `database` 모두 전 step 성공(SQL 회귀, 동시성, 정리·잔존 검사). 로그 숫자(7개, 40건)는 직접 보지 못했고 step 성공 결론으로 판단했다.
- 미검증: pull request 이벤트·fork PR, 반복 실행 안정성, 러너 npm 버전, 필수 상태 검사. 정정 전 S5-8 항목은 과거 기록으로 남긴다. Knowledge Base 갱신 필요: "Linux Docker 루프백 게시는 데몬 `ip`가 아니라 네트워크 옵션으로 맞춘다".

## 2026-12-16 · S5-8B 간헐 실패 관찰

- 네트워크 사전 생성 수정 뒤 `ci/validation` 실행 결과: `4eeeaa2` 성공, `68d2abb`(문서만 변경) `database`의 `PostgreSQL concurrency` 단계 실패, 이후 `610fb01`·`2eb9688`·`c7a72d4` 성공, `6fce9f8`은 대기 중 대체되어 취소. `app`은 모든 실행에서 성공했다.
- 실패한 실행의 진단 annotation에는 SQL 회귀 7/7 통과와 포트 `127.0.0.1`만 있었고, 동시성 테스트의 실패 항목은 로그 원문이 403이라 확인하지 못했다. 원인은 **미확인**이다. 이후 동시성 step이 실패 시 실패 항목 텍스트를 annotation으로 남기도록 했다(테스트 조건은 불변). 재현 시 그 annotation으로 원인을 분석한다.
- 의미: 이 CI는 아직 안정적이라고 단정할 수 없다. 필수 상태 검사로 지정하기 전에 반복 실행(예: 수 회 연속 성공)과 실패 원인 확인이 필요하다.

## 2026-12-16 · S5-8B PAY-06 간헐 실패 원인 분석과 수정

- 사용자가 확인한 로그: `68d2abb`에서 `PAY-06 · cancel`이 `dedicated()`(`scripts/db-concurrency.test.mjs`)의 `'0|0|1' !== '0|0|0'`로 실패, 타 샵·cron 0, 미확인 백엔드 1.
- 진단 추가: `dedicated()`가 실패할 때 거부된 백엔드의 PID, 역할, `backend_type`, 앞 60자의 `application_name`, 상태, 대기 이벤트, 시작·상태 변경 후 경과 초를 메시지에 포함한다. 쿼리 본문과 클라이언트 주소는 쓰지 않는다. 허용 조건은 한 SQL 조각으로 합쳐 판정과 진단이 어긋나지 않게 했다. 외부 세션(`PGAPPNAME=stray-diag`)을 일부러 연결하면 검사가 실패하고 그 세션이 표시됨을 로컬에서 확인했다.
- 재현: 임시로 `database` job을 독립 러너 6개, 12개로 병렬 실행했다(재시도 아님, 각각 1회). 6개는 모두 통과, 12개 중 1개가 재현됐고 원인은 `pid=1750 user=- type=autovacuum worker app= state=active started_s_ago=0`이었다. 가설(러너 속도에 따라 테스트 데이터 커밋 직후 자동 통계 갱신이 겹침)은 시점 정황에서 나온 추정이다.
- 수정: [DECISIONS](DECISIONS.md#2026-12-16--s5-8b-전용-db-검사에-autovacuum-worker-허용)의 좁은 허용 한 줄. 안전 검사 제거·무조건 통과·자동 재시도는 없다. 수정 뒤 12개 병렬 실행과 `app` 모두 성공(`45117ec`). 최신 `a59acd1` 실행도 성공이었다. 임시 matrix는 제거했다.
- 미검증: 장기 반복 안정성(발생률이 낮아 12회 통과가 증명은 아니다), 다른 내부 프로세스 출현, PR·fork 이벤트, 러너 npm 버전. Knowledge Base 갱신 필요: "전역 함수 사전 검사의 백엔드 허용 목록은 CI에서 autovacuum worker를 만난다".

## 2026-12-17 · S5-9 Playwright E2E 구축

사용자 요청으로 로컬 커밋과 `ci/validation` push까지 수행한다(AGENTS.md의 승인 규칙에 대한 이번 요청의 명시 지시). main 변경·PR·운영 DB·배포·전역 설정·Knowledge Base 변경은 없었다.

### 변경
- 추가: `@playwright/test` 1.66.0(정확히 고정, devDependency), [`playwright.config.ts`](../playwright.config.ts), [`scripts/e2e.mjs`](../scripts/e2e.mjs), [`tests/e2e/`](../tests/e2e/)(테스트 6개 파일·보조 4개), `npm run test:e2e`, CI의 `e2e` 작업, `.gitignore`의 `test-results/`·`playwright-report/`. 갱신: README, TEST_PLAN(S5-9 섹션과 자동화 순서 표), TEST_ACCESS·TEST_BOOKING·TEST_OPERATIONS의 해당 ID 현재 열, DECISIONS. 제품 코드·마이그레이션·`supabase/config.toml`·기존 테스트와 DB 스크립트는 바꾸지 않았다.
- 시작 상태: 브랜치 `ci/validation`, 작업 트리 깨끗함, 로컬 Supabase는 정지 상태(볼륨 2개 보존). `npm run db:start`로 기존 볼륨에서 시작했고 시작 직후 사용자·샵·예약·차단이 모두 0건임을 읽기 전용으로 확인했다. `db:reset`은 실행하지 않았다.

### 검증(로컬, macOS, Node 24.22.3, npm 11.19.1, Docker Desktop 29.10.1, 로컬 PostgreSQL 17.12)
- `npm run test:e2e`: **14건(desktop 13·mobile 1) 모두 통과**. 최종 구성의 전체 실행 2회 통과, 그 전 13건 구성(가입 테스트 추가 전) 연속 3회 통과(처음 수정 사이클의 실패는 아래 문제 참고). 한 번의 실행은 빌드 제외 약 9초. 매 실행 뒤 접두사 데이터 정리와 잔존 0을 확인했다.
- 검증한 흐름: 사업자 로그인·로그아웃, 비로그인 대시보드 차단, 사업자 간 격리, 고객 공개 링크, 고객 예약·완료 확인, 예약금 없는 예약 자동 확정, 예약금 신고·사업자 승인, 사업자 변경·취소, 취소 후 재예약, 중복 예약 거절, 응답 유실·저장 전 단절 복구, 모바일 예약 흐름, 그리고 가입·로컬 메일함 인증·첫 샵 등록. ID와 범위는 [S5-9](TEST_PLAN.md#s5-9-playwright-e2e).
- 검출력 확인(변이 실험): 제품 코드를 임시로 바꿔 E2E-02(인증 리다이렉트 제거)와 E2E-11(재시도마다 새 키 발급)이 각각 실패함을 확인하고 `git checkout`으로 원복했다. 이 실패는 정상 실행 집계에서 제외했다.
- 기존 검증 보존: `npm run typecheck`, `npm run lint`(163개 파일), `npm run test:unit:tz` UTC·Asia/Seoul 각 18개 파일 719건, `npm run test:db` SQL 7/7, `npm run test:db:concurrency` 40건(실패·건너뜀·취소 0)을 E2E 실행 뒤에도 그대로 통과했다. E2E 뒤 로컬 DB의 사용자·샵·예약은 0건이다.
- 실행기 확인: SIGINT 중단 뒤 서버 프로세스가 남지 않고 정리가 수행됐다.

### 문제와 해결(테스트 작성 중)
- 같은 주소로의 `goto`는 hash 이동이라 확인 화면을 다시 조회하지 않았다. `reload`로 바꿨다. 시술 이름이 두 샵에서 같아 격리 판정이 불가능했다. 샵 라벨을 이름에 넣었다. 인증 사용자는 `bookings`를 열 단위 권한으로만 읽을 수 있어 `select *`가 거절됐다(예상된 권한 동작). 읽기 대상 열을 `shop_id`로 좁혔다.
- 어떤 테스트도 조건·권한·검증을 완화해 통과시키지 않았다.

### 발견된 제품 관찰(제품 변경은 하지 않았다)
- **경미·확정 아님 — WEB-06:** 시간 충돌로 거절된 뒤 양식이 다시 만들어져 이름·연락처는 유지되지만 필수 동의 체크는 해제된다. PRD §5는 "입력을 유지하고 시간만 다시 선택"이라고 쓴다. 동의를 다시 받는 것이 의도일 수 있어 요구사항으로 확정하지 않고 보고한다. E2E-10은 현재 동작(해제됨, 다시 체크하면 제출)을 확인한다.
- 앞선 NET-01 개선 과제(HTTP 200의 규격 외 JSON)는 이번 범위가 아니어서 확인하지 않았다.
- 구현되지 않아 E2E를 만들지 않음: 고객 직접 취소(WEB-07), 사업자 일정의 주기 갱신(NET-03, 검색으로 코드 부재만 확인).

### 미검증·남은 위험
- 미실행 ID와 변형은 [S5-9](TEST_PLAN.md#s5-9-playwright-e2e)의 "범위 밖이라 미실행"과 각 행의 현재 열에 있다. 모든 연결 ID는 **부분 실행**이며 ID 전체 통과로 집계하지 않는다.
- Chromium(데스크톱·Pixel 7 412px)만 확인했다. 320·360px, 실기기, iOS Safari, Firefox, 키보드가 올라온 화면, HTTPS 전용 쿠키 속성, 프록시 IP 헤더, 푸시, 실제 메일 공급자·템플릿 설정은 미검증이다.
- 반복 안정성: 위 로컬 통과 횟수가 전부다. 로컬 Auth 로그인 5분당 제한 때문에 짧은 간격의 반복 실행은 실패할 수 있다(원인이 메시지에 표시된다).
- 사용자가 확인할 행동: 없음(트레이스는 로컬 `test-results/`에만 있다). CI 결과는 아래 후속 항목에 기록한다.
- Knowledge Base 갱신 필요: "로컬 Auth의 5분당 로그인 제한 때문에 E2E는 워커별로 세션을 재사용한다", "E2E trace는 세션 쿠키를 담으므로 public 저장소 CI에 올리지 않는다", "같은 주소 goto는 재조회가 아니다".

## 2026-12-17 · S5-9 GitHub Actions 실행 결과

- `ci/validation`에 `a493f52`를 push했다(실행 49827086012). `app` 41초, `database` 110초, `e2e` 138초 모두 성공했다. `e2e`는 Chromium 설치 44초, E2E 단계 23초이고, 마지막 단계의 컨테이너 잔존 검사도 통과했다. Playwright의 GitHub 어노테이션에 "14 passed (12.5s)"가 남았다. 기존 `app`·`database` 작업은 변경 없이 성공했다(SQL 7개와 동시성 40건 단계 성공).
- 로그 원문은 인증 없이 읽을 수 없어 단계 결론과 어노테이션으로 판단했다. 이 어노테이션이 테스트 수의 유일한 CI 근거다.
- 미검증: 반복 안정성(CI 통과 1회), pull request·fork 이벤트, 필수 상태 검사 지정. E2E의 CI 실패 시 시각 증거(trace)는 업로드하지 않으므로 로컬 재실행으로 확보해야 한다.

## 2026-12-17 · S6-1 비정상 예약 생성 성공 응답 처리 (NET-01)

- 재개 상태: `ci/validation`이 원격과 같은 `90f976b`였고, 작업 트리에 회귀 테스트 두 파일의 변경만 있었다. 진행 중인 테스트 프로세스와 전용 로컬 DB 컨테이너는 없었다. 기존 테스트 변경을 이어받아 실행했다.
- 원인과 수정: 클라이언트가 HTTP 성공과 JSON 파싱만으로 성공을 반환해 예약 폼이 진행 기록을 삭제하고 확인 화면으로 이동했다. `lib/booking/client.ts`의 생성 요청에 boolean `created` 검사를 추가해 규격 외 본문을 기존 `unavailable` 경로로 보낸다. [응답 판정 결정](DECISIONS.md#2026-12-17--s6-1-예약-생성-응답-판정)
- 수정 전 재현: `npm run test:unit -- tests/unit/booking-client.test.ts`에서 규격 외 응답 8건이 `ok: true`로 잘못 분류됐다(기존 14건 통과). `npm run test:e2e -- --grep E2E-15`는 커밋 후 `{}` 응답을 받은 뒤 확인 화면으로 이동해 재확인 안내 검사가 실패했다. 시험 예약 1건을 정리했고 잔존은 0이었다.
- 수정 후 로컬 검증: `npm run test:unit:tz` UTC·Asia/Seoul 각 18개 파일 727건, `npm run test:e2e` 15건, `npm run test:db` SQL 7개, `npm run test:db:concurrency` 40건이 통과했다. `npm run typecheck`, `npm run lint`, 가짜 공개 설정을 주입한 `npm run build`, `git diff --check`도 통과했다. 브라우저 실행은 전용 로컬 PostgreSQL 17.12를 썼고 종료 후 시험 데이터 잔존은 0이었다.
- 실행 중 조치: 수정 전 Playwright가 쓰는 생성 파일을 lint가 함께 읽어 실패했다. 실패 자료를 권한을 제한한 로컬 임시 폴더로 옮긴 뒤 전체 lint가 통과했다. 기본 샌드박스에서 진행이 멈춘 빌드는 이번 작업의 프로세스만 종료하고 가짜 설정을 그대로 주입해 다시 실행해 통과했다.
- 독립 읽기 전용 검토에서 차단 이슈는 없었다. 본문·토큰 비교가 실패해도 비교값을 출력하지 않도록 새 E2E 단언을 조정했다. E2E-15에서 새로고침 후 같은 요청으로 `created: false`를 받고, 동일 예약 1건·점유 3개·생성 이벤트 1건과 진행 기록 제거를 확인했다.
- 범위: 규격 외 응답의 브라우저 검증은 예약금 없는 시술의 `{}` 변형이다. 예약금 시술의 규격 외 응답은 브라우저에서 미실행이다. 별도 사용자 확인 행동은 없다.
- 검증을 위해 시작한 전용 로컬 Supabase는 종료했고 프로젝트 컨테이너 잔존 0을 확인했다. Knowledge Base 갱신 후보는 규격 외 성공 응답 재현 방식과 E2E 단언에서 민감한 비교값을 가리는 방법이다.

### GitHub Actions 실행 결과

- `ci/validation`에 푸시한 `d8818cf`의 워크플로가 성공했다. `app` 31초, `database` 127초, `e2e` 141초가 모두 성공했다. 브라우저 작업의 어노테이션에서 15건 통과(19.1초)를 확인했다. [GitHub Actions 실행 49838087490](https://github.com/tjwls04/teum-booking/actions/runs/49838087490)


## 2026-12-17 · S6-2 고객 직접 취소 (WEB-07)

사용자 확정 정책과 [판정 기준](TEST_PLAN.md#s6-2-고객-직접-취소-web-07)을 적용했다. 구현 이유는 [결정 기록](DECISIONS.md#2026-12-17--s6-2-고객-직접-취소-web-07)에 남겼다. 시작 시 `ci/validation`은 원격 추적 브랜치보다 1커밋 앞서 있었고 작업 트리는 깨끗했다.

- [신규 마이그레이션](../supabase/migrations/20261217010000_customer_cancel.sql)에서 기존 확인·신고 RPC의 공개 서명을 유지하고 취소 RPC와 고객 취소 알림을 추가했다. 사업자 취소 및 금전 기록 RPC와 기존 마이그레이션은 변경하지 않았다.
- [예약 API](../app/api/booking/%5Boperation%5D/route.ts)와 [확인 화면](../app/booking-confirmation/view.tsx)에 취소 가능 시각, 확인·유지, 완료·중복·문의·결과 불확실 안내와 재조회를 연결했다. 예약 신청 전에도 대기와 확정의 취소 기한을 구분한다.
- 전용 로컬 스택이 중지된 상태여서 시작했다. Docker 실제 게시 주소는 루프백으로 확인했다. PostgreSQL 17.12에서 기존 SQL 7개 통과 후 새 마이그레이션을 트랜잭션 안에서 검증하고 격리한 설정으로 `migration up --local`을 실행했다. DB 초기화 없이 신규 1개만 적용했다.
- 처음에는 SQL에서 취소 함수 누락, 신고 후 취소 시 후속 상태 제약 위반, 알림 작업 누락을 재현했다. 기존 R6의 예약금 후속 규칙과 R8 트리거를 반영했다. Vitest에서 API·알림 표시·규격 외 응답 실패, Playwright에서 취소 버튼 부재를 확인하고 각 경로를 구현했다.
- 전체 브라우저 실행 중 방문과 마감의 동일 시각이 중복 표시되어 기존 검사 2건이 실패했다. 동일 시각은 ‘예약 시작 전’으로 표현했다. 오류 안내 검사는 Next.js의 별도 알림과 구분해 본문을 확인했다. Pixel 7에서 취소 확정 버튼 하단이 화면을 0.15625px 벗어난 문제를 2회 재현했다. 확인을 열 때 예약 유지 버튼에 초점을 두고 중앙으로 이동한 뒤 화면 내 100% 기준으로 2회 통과했다. 임시 측정 코드를 제거하고 전체를 다시 실행했다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | 8/8 통과, 각 파일 롤백. 마감 전·같음·후, 저장된 정책, 시작 후 신고 건, 고객 마감 후 사업자 취소, 실제 anon·사업자 A/B 실행 거절, 입금 보존, 알림 작업 실패 주입 확인 |
| `npm run test:db:concurrency` | 50/50 통과, 건너뜀 0. 기존 40건과 고객 취소 관련 10건. 잠금 대기, 입금 신고·승인·만료·사업자 취소·중복 취소와 재예약 중 과거 요청 검증 |
| `npm run test:unit:tz` | Vitest 18개 파일, UTC와 Asia/Seoul 각각 737/737 통과 |
| `npm run test:e2e` | Chromium 데스크톱 16건·Pixel 7 에뮬레이션 2건 모두 통과. E2E-16~18은 GET 405, 두 탭, 재예약, 알림함, 마감 거절, 응답 유실 후 복구 확인 |
| `npm run typecheck`, `npm run lint`, `npm run build` | 모두 통과. 단독 빌드는 샌드박스에서 컴파일 진행이 멈춰 해당 프로세스만 종료했다. 루프백과 가짜 공개 설정으로 샌드박스 밖에서 재실행해 성공했다. |
| 정리 | 로컬 마이그레이션 8개. 계정·샵·예약·점유·이벤트·알림함·발송 작업 잔존 각 0건. 직접 시작한 스택은 데이터를 보존하고 중지했다. |

정확한 마감 동시점은 DB 내부 판정 함수에 고정 시각을 넣어 확인했다. 실제 시계에서 잠금 대기 중 입금 기한을 넘기는 경우도 별도로 실행했다. 실기기 푸시, 외부 전송, 환불 실행, 운영 DB, 배포, 원격 CI 및 구현자와 별개의 독립 검토는 미실행이다. commit·push·병합은 하지 않았다.

독립 검토에서는 새 SQL의 실행 권한과 잠금 순서, R7 종료 후 신고 보존, R8 고객 취소 한정 알림, R9 신고·취소 한도 공유를 확인한다. 사용자 확인 시 기존 링크에서 예약 유지와 취소 확정을 각각 눌러 보고 사업자 알림함과 금전 후속 목록을 대조할 수 있다. 비공개 `../teum-knowledge`에는 S6-2 구현 상태와 검토 결과를 후속 반영할 필요가 있다.

### S6-2 독립 검토 (구현: Codex, 검토: Claude Code)

미커밋 변경 전체를 PRD, BOOKING_RULES, 위에 기록된 사용자 확정 정책, R2·R5~R9 마이그레이션과 대조했다. **중대한 미해결 문제는 없다.** 제품 코드와 신규 마이그레이션은 수정하지 않았다.

**코드 대조로 확인**
- 권한: `customer_cancel`은 서버 역할만 실행한다. 내부 함수는 서버 역할에도 닫혀 있다. 대상은 토큰 해시로만 정하고 취소 본문의 추가 필드는 거절한다.
- 잠금: 샵 → 예약 순서가 R5~R7과 같다. 시각은 두 잠금을 얻은 뒤 읽는다. 취소의 후속 확인 규칙은 R6 사업자 취소와 같고 입금 상태·확인자·기존 이벤트를 바꾸지 않는다.
- 복구: 취소 응답이 불확실하면 화면의 이전 예약 정보를 지우고 재조회를 안내한다. 재조회는 별도 요청 한도를 쓴다.

**결함 주입**: 로컬 DB에서 변형한 함수로 기존 테스트를 실행했다. SQL 변형은 롤백했고, 동시성 변형은 원본으로 되돌린 뒤 함수 정의와 권한의 해시 일치를 확인했다.

| 대상 | 결과 |
|---|---|
| `customer_cancel.sql`에 결함 19종 | 16종 검출. 마감 정각 허용, 저장된 여유 분 무시, 재시도의 이벤트 중복·새 예약 점유 삭제·금전 후속 재개, 입금 상태 초기화, 사업자 취소 알림, anon·authenticated 실행 허용을 포함한다. |
| WEB-07·PAY-07 고객 동시성 10건에 결함 6종 | 5종 검출. 잠금 전 시각, 문장 시작 시각, 잠금 전 예약 상태, 샵 잠금 누락, 만료 누락(SQL에서 놓친 1종). |

**수정 2건**
- 취소가 같은 샵의 다른 예약 점유까지 지우는 결함은 SQL과 동시성 테스트를 모두 통과했다. [SQL 회귀](../supabase/verify/customer_cancel.sql)에 다른 활성 예약 3건의 점유 9개가 유지되는지 확인하는 단언을 추가했고 같은 결함이 검출됨을 확인했다. 제품 SQL은 처음부터 해당 예약만 지운다.
- [배포 안내](R9_DEPLOYMENT.md)에 새 마이그레이션을 앱보다 먼저 적용하는 순서를 추가했다. 순서가 바뀌면 화면이 활성 예약의 취소 기한이 지났다고 잘못 안내한다(코드로 확인, 실행하지 않음).

**남은 관찰(차단 아님)**
- 신고와 취소는 샵당 분당 45회, 신뢰 IP를 설정한 경우 주소당 12회를 함께 쓴다. 신뢰 IP가 없으면 유효한 링크 하나로 45회를 모두 쓸 수 있음을 실행으로 확인했다(50회 중 45회 허용). 소진되면 최대 1분간 같은 샵의 신고와 취소가 429로 거절되고 조회는 허용된다. 신고만으로도 생기던 기존 한계이며, 이제 취소에도 영향을 준다. 마감 직전이면 기한을 놓칠 수 있다. 한도 분리는 별도 결정이 필요하다.
- 반복 취소가 다른 예약의 만료를 정리하지 않는다는 결정은 테스트가 검출하지 못한다. 어긋나도 이미 기한이 지난 예약만 만료되므로 단언을 추가하지 않았다.
- 취소를 기다리던 종료 후 신고는 이벤트 시각이 트랜잭션 시작 시각이라 변경 이력에서 취소보다 먼저 표시될 수 있다. 상태와 금액에는 영향이 없다.

**검증**: 보강 후 `npm run test:db` 8/8 통과. 제품 코드가 그대로여서 위에서 통과한 동시성 전체·단위·E2E·typecheck·lint·build는 로컬에서 반복하지 않고 CI로 확인한다. 시작한 로컬 스택은 종료했고 컨테이너와 시험 샵·계정 잔존은 0이다. 운영 DB, 배포, main 병합, Knowledge Base는 변경하지 않았다.

### S6-2 GitHub Actions 실행 결과

- `ci/validation`에 푸시한 `ce9be3f`의 워크플로가 성공했다. `app` 42초, `database` 144초, `e2e` 140초가 모두 성공했다. 새 러너에서 마이그레이션 8개를 처음부터 적용했고, 브라우저 작업의 어노테이션에서 18건 통과(23.2초)를 확인했다. [GitHub Actions 실행 49851317305](https://github.com/tjwls04/teum-booking/actions/runs/49851317305)

### S6-2 보완 · 입금 신고와 고객 취소의 요청 한도 분리

독립 검토에서 보고한 한도 공유를 사용자 승인에 따라 분리했다. 수치와 이유는 [결정 기록](DECISIONS.md#고객-취소-요청-한도-분리-사용자-승인)에 있다. 구현과 검증 모두 Claude Code가 했으며 다른 작성자의 독립 검토는 받지 않았다.

- [신규 마이그레이션](../supabase/migrations/20261217020000_cancel_quota.sql)이 `r9_allow_booking`에 취소 작업과 링크별 한도를 추가한다. [예약 API](../app/api/booking/%5Boperation%5D/route.ts)는 취소를 신고로 바꿔 보내지 않는다. 취소 기한·토큰 검증·RPC 권한과 기존 IP·샵·전체 한도 수치는 그대로다. IP 헤더 처리 코드는 바꾸지 않았다.
- 검토 중 확인: 취소 화면이 확인 요청으로 열리므로 확인 한도 소진도 다른 고객의 취소를 막는다. 링크별 한도를 확인·신고에도 적용했다.
- 마이그레이션 적용 전에 새 SQL 검사가 실패하는 것을 먼저 확인했다. 구현 후 결함 10종을 주입해 9종을 검출했다. 놓친 ‘신뢰 IP가 있으면 링크별 한도 생략’은 주소를 바꿔 같은 링크를 쓰는 단언을 추가해 검출했다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | 8/8 통과. 신고 소진 후 취소·확인 허용, 링크별 취소 6회·확인 24회, 거절분의 샵 한도 미차감, 없는 링크 미차감, IP별·샵별 45회·전체 한도 유지 |
| `npm run test:db:concurrency` | 50/50 통과 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 737건 통과. 설정하지 않은 IP 헤더를 보내도 주소 버킷을 만들지 않음 |
| `npm run test:e2e` | 18건 통과. E2E-17에서 위조 IP를 바꿔 가며 보낸 동시 취소 20건이 429로 제한되고 같은 샵의 다른 고객은 허용됨 |
| `npm run typecheck`, `npm run lint` | 통과. 빌드는 E2E 실행기가 수행해 성공 |

로컬 DB에는 새 마이그레이션 1개만 초기화 없이 적용했다. 시험 샵·계정·예약 잔존은 0이고 시작한 스택은 종료했다. 운영 환경변수, 운영 DB, 배포, main은 변경하지 않았다. 실제 프록시의 IP 헤더 덮어쓰기는 여전히 미검증이다. 배포할 때는 두 취소 마이그레이션을 앱보다 먼저 적용한다.

### S6-2C 독립 검토와 GitHub Actions 결과

- Claude Code가 작성한 `4e8f4fc`를 Codex가 이전 커밋과 대조했다. 차단 이슈는 발견하지 못했다. 확인·이체 신고·고객 취소는 링크별 및 신뢰 IP별로 분당 24·12·6회, 샵별로 90·45·45회를 각각 사용한다. 유효 링크 한도를 넘으면 샵·전체 한도를 차감하기 전에 종료된다. 헤더를 설정하지 않은 환경에서도 링크 한도가 적용된다.
- 형식에 맞지 않는 토큰은 API에서 400으로 거절한다. 형식은 맞지만 예약이 없는 토큰은 404로 처리되며 링크·샵 한도를 쓰지 않는다. 이 경우 설정된 신뢰 IP 한도는 예약 조회 전에 적용된다. RPC는 고정 `search_path`를 유지하며 `service_role`만 실행한다. 확인·취소는 서버에서 해시한 토큰으로 예약을 찾고 기존 권한·취소 조건을 유지한다.
- 전용 로컬 PostgreSQL 17.12에서 `npm run test:db` 8/8 통과. 검증 SQL은 롤백했다. 4,096개 고정 버킷의 충돌 가능성은 기존 결정에 기록돼 있다. 실제 운영 프록시의 헤더 설정은 이번 검토에서 확인하지 않았다. 제품 코드 수정 없이 검토를 마쳤다. [한도 결정](DECISIONS.md#고객-취소-요청-한도-분리-사용자-승인)
- `4e8f4fc`의 `app` 28초, `database` 127초, `e2e` 131초가 모두 성공했다. Playwright 어노테이션에 18건 통과(17.1초)가 기록됐다. [GitHub Actions 실행 49853682168](https://github.com/tjwls04/teum-booking/actions/runs/49853682168)

## 2026-12-17 · S6-3 사업자 일정 자동 갱신 (NET-03)

- [일정 화면](../app/dashboard/schedule/page.tsx)의 최초 표시를 서버에서 조회하고 목록과 집계만 30초마다 갱신한다. 화면·탭 복귀와 연결 복구 시에는 즉시 조회한다. 갱신 중에도 날짜·보기·상태 필터와 작성 중인 입력을 유지한다. 숨겨진 탭이나 다른 화면에서는 반복 조회를 멈추며, 실패한 조회는 오류와 재시도를 표시한다. [갱신 결정](DECISIONS.md#2026-12-17--s6-3-사업자-일정-자동-갱신-net-03)
- 새 조회 주소는 기존 Supabase 사용자와 샵 소유권을 확인한 뒤 같은 `r6_schedule` RPC를 호출한다. 인증·소유권이 거절되면 이전 일정 목록을 숨기고 갱신을 중단한다. 독립 검토에서 교차 샵 노출과 캐시 누출은 발견되지 않았다. 지적된 두 항목은 일반 타이머로 읽기 시간 초과를 처리하고, 샵 조회 때도 401·403을 그대로 처리하도록 수정했다.
- 로컬 `test:unit:tz`는 UTC·Asia/Seoul 각각 743건(19개 파일) 통과했다. 새 단위 테스트 6건을 포함한다. `typecheck`, `lint`, `git diff --check`와 Playwright 실행기의 프로덕션 빌드도 통과했다. PostgreSQL 17.12의 SQL 회귀 8건과 동시성 회귀 50건이 통과했다.
- 로컬 Playwright 전체 21건 통과(데스크톱 Chromium 19건, Pixel 7 에뮬레이션 2건). 새 E2E-19~21에서 열린 일정의 예약 생성·시간 이동·고객 취소, 오류·다시 시도, 가시성 변화 후 복귀, 날짜·상태 입력과 수동 예약 입력 보존, A/B·익명 격리, 세션 상실과 실제 로그아웃 후 중단을 확인했다. 첫 실행의 E2E-21은 Next.js 경로 알림과 본문 로그인 안내를 함께 선택해 실패했다. 본문 안내를 가리키도록 수정한 뒤 통과했다. [테스트 계획](TEST_PLAN.md#s6-3-사업자-일정-자동-갱신-net-03)
- 전체 실행 뒤 같은 주에 기존 취소가 있어도 취소 건수의 증가분을 확인하도록 단언을 보강했다. 최종 E2E-19~21 재실행 3/3 통과. 전용 스택 종료 후 테스트 데이터와 프로젝트 컨테이너 잔존은 0이었다.
- NET-03의 실기기·다른 브라우저와 운영 환경은 미검증이다. 별도 사용자 확인 행동은 없다. 비공개 Knowledge Base에 가시성 변화·네트워크 실패 재현과 갱신 경로의 샵 확인 방법을 추가할 후보가 생겼다.

### S6-3 GitHub Actions 실행 결과

- `ci/validation`에 푸시한 구현 커밋 `32dc43f`의 `app` 44초, `database` 122초, `e2e` 128초가 모두 성공했다. Playwright 어노테이션에서 21건 통과(22.5초)를 확인했다. [GitHub Actions 실행 49857049224](https://github.com/tjwls04/teum-booking/actions/runs/49857049224)

## 2026-12-17 · S6-4 사업자 완료·노쇼 정정 (OWN-08)

- 작업 시작 시 `ci/validation`은 원격 추적 브랜치와 일치했고 작업 트리는 깨끗했다. PRD, 예약 규칙, R6 상태 변경·상세 RPC를 대조한 뒤 Given–When–Then 기준을 먼저 기록했다. [판정 기준](TEST_PLAN.md#s6-4-사업자-완료노쇼-정정-own-08)
- 기존 예약 상세에 양방향 정정과 1~200자 사유 입력을 추가했다. 변경 이력에는 정정 방향과 사유, 처리 시각이 표시된다. 서버 역할 RPC는 검증된 세션의 사업자 ID와 샵·예약의 일치를 확인한다. 샵 → 예약 순으로 잠그고 요청 키와 revision을 확인한 뒤 상태와 감사 이벤트를 원자적으로 기록한다. [결정 기록](DECISIONS.md#2026-12-17--s6-4-사업자-완료노쇼-정정) · [신규 마이그레이션](../supabase/migrations/20261217030000_owner_status_correction.sql)
- 구현 전 SQL은 RPC 부재, Vitest 신규 8건은 정정 액션 부재, E2E-22는 완료 예약의 정정 조작 부재로 실패하는 것을 확인했다. 첫 E2E 빌드에서 테스트 데이터 배열의 타입 추론 오류가 있어 명시적으로 타입을 지정했다. Playwright 실행 중 lint가 일시적인 trace HTML을 읽어 실패했고, 브라우저 실행 종료 후 같은 lint를 다시 실행해 통과했다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | PostgreSQL 17.12에서 9/9 통과, 파일별 롤백. 양방향 정정, anon·사업자 A/B 직접 실행 거절, 타 샵·예약 혼합 거절, 사유·상태 제한, 이력 보존, 이벤트 저장 실패 롤백과 원요청 재시도 확인 |
| `npm run test:db:concurrency` | 55/55 통과, 0건 건너뜀. 신규 5건은 같은 키의 동일·다른 사유, 별도 키의 오래된 버전, 선행 롤백, 샵 행 잠금과 잠금 해제 후 처리 시각을 확인 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 761/761 통과, 19개 파일. 서버 액션 단위 테스트 18건 추가 |
| `npm run test:e2e` | 22/22 통과. 데스크톱 Chromium 20건, Pixel 7 에뮬레이션 2건. 신규 E2E-22는 기존 완료 기록, 두 방향 정정과 이력, 공백·누락 사유, 두 탭의 오래된 제출, 타 샵 404, 일정·점유 보존 확인 |
| 빌드·정적 검사 | E2E 실행기의 `next build`와 `npm run typecheck`, `npm run lint`, `git diff --check` 통과 |
| 로컬 정리 | 전용 스택에 신규 마이그레이션 1개만 초기화 없이 적용했다. 총 10개 적용, 계정·샵·예약·점유·이벤트·알림·발송 작업 각 0건 확인 후 스택 종료. 컨테이너 잔존 0개 |

검토자는 미커밋 변경의 새 RPC 권한과 세션 행위자 전달, 성공 이력 우선 순서, 상태·감사 이벤트 외 데이터 보존을 확인할 수 있다. 직접 사용해 보려면 로컬 상세의 완료·노쇼 예약에서 반대 상태 정정을 열고 사유를 저장한 뒤 변경 이력을 확인한다. 독립 검토, 운영 DB, 원격 CI, 실기기에서의 신규 정정 경로는 미검증이다. 변경은 로컬 작업 트리에 보관했다. 비공개 `../teum-knowledge`에는 정정 RPC의 권한 경계와 두 연결 경합 검증을 후속 반영할 수 있다.

### S6-4 독립 검토 (Claude Code)

Codex가 작성한 S6-4 변경을 Claude Code가 독립 검토했다. 이 검토에서 제품 코드 수정은 없었다.

- **상태 전이**: 정정 RPC는 완료 ↔ 노쇼만 허용한다. 확정·입금 대기·취소·만료 예약과 같은 상태로의 정정은 `r6_state`로 거절한다. 상태 값은 두 종류만 받는다.
- **권한**: 새 RPC는 `service_role`만 실행하며 고정 `search_path`를 가진다. 서버 액션이 검증된 세션의 사용자 ID를 넘기고, DB는 `shops.owner_user_id = p_actor`로 소유를 확인한 뒤 샵과 예약의 일치를 `r6_missing`으로 검사한다.
- **이력 보존**: 상태 열과 자동 갱신되는 revision만 바뀐다. 검증 SQL이 같은 샵의 모든 예약 행(revision 제외), 점유, 기존 이벤트와 알림·발송 작업이 그대로임을 대조한다. 정정은 이전·변경 상태와 사유를 담은 새 이벤트로 남는다. 예약금·입금·금전 후속 상태 열은 변경되지 않는다.
- **멱등성·오래된 화면**: 동일 키의 성공 이력은 revision과 상태 검사보다 먼저 확인한다. 같은 키에 다른 사유·방향이거나 최초 기록의 키를 재사용하면 `r6_key`, 새 키로 오래된 revision을 보내면 `r6_stale`로 거절한다. 일정 이후 정정이 쌓여도 원요청 재시도는 성공한다.
- **동시성**: 잠금 순서는 샵 → 예약으로 고객 취소·입금 RPC와 같아 교차 잠금이 없다. 미커밋 정정 뒤 동일 요청은 성공, 다른 사유는 `r6_key`, 별도 키는 `r6_stale`이다. 선행 트랜잭션 롤백 뒤 후행 요청이 적용되고 이벤트는 1건이다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | PostgreSQL 17.12 9/9 통과 |
| `npm run test:db:concurrency` | 55/55 통과, 건너뜀 0 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 761/761 통과 |
| `npm run typecheck`, `npm run lint` | 통과 |
| 결함 주입(검토자 추가) | 정정 RPC에 8종을 주입해 7종 검출: 소유자 검사 제거, 예약 조회의 샵 조건 제거, 성공 이력 확인 전 revision 검사, 같은 상태로의 정정 허용, 확정 예약 정정 허용, 사유 필수 해제, revision 검사 제거. 주입 후 원본으로 복원해 9/9 재통과 확인 |

- 미검출 1종은 재시도 때 이벤트의 행위자 ID를 비교하는 조건 제거다. 앞단에서 소유자가 `p_actor`와 같아야 하고 이 RPC가 만드는 이벤트의 행위자도 항상 그 소유자라 현재는 도달할 수 있는 동작 차이가 없는 중복 방어로 판단했다. 소유권 이전 기능이 생기면 다시 검토한다.
- 로컬 Playwright는 구현자가 보고한 22/22를 재실행하지 않고 CI의 `e2e` 작업으로 확인한다. 정정 화면의 오래된 두 탭 제출과 타 샵 404는 E2E-22가 담당한다. 운영 DB, 실기기, 실제 프록시는 미검증이다. 운영 DB·main·배포는 변경하지 않았다.
- 배포 때는 이 마이그레이션을 앱보다 먼저 적용한다. 그렇지 않으면 정정 저장이 “예약 관리 기능이 아직 준비되지 않았어요”로 표시된다.

### S6-4 GitHub Actions 실행 결과

- `ci/validation`에 푸시한 검토 기록 커밋 `6b9cbd1`(구현 커밋 `2b28f40` 포함)의 `app` 41초, `database` 125초, `e2e` 146초가 모두 성공했다. Playwright 어노테이션에서 22건 통과(24.7초)를 확인했다. 실패 시에만 실행되는 진단 단계 2개는 건너뛰었다. [GitHub Actions 실행 49865666495](https://github.com/tjwls04/teum-booking/actions/runs/49865666495)
- 검토 후 로컬 스택은 종료했고 프로젝트 컨테이너 잔존은 0이다.

## 2026-12-17 · S6-5 과입금 기록 (PAY-09~11)

- 기존 R7을 확인했다. 입금 대기 중 초과 금액은 사유를 포함한 차이 이력으로 남아 대기를 유지한다. 만료·취소 건은 실제 금액을 수납으로 확인할 수 있고, 종료 상태와 점유는 유지하면서 금전 후속 확인을 연다. 환불은 사업자가 은행에서 처리한 뒤 기록하고, 기록한 환불 누계는 확인 수납액을 넘을 수 없다.
- [예약금 상세](../app/dashboard/deposits/%5BbookingId%5D/page.tsx)에 설정 예약금·실제 입금액·양수인 과입금 차액을 표시했다. 미확인 금액에는 ‘차이 기록’을 표시하고, 수납 확인 이후에는 확인 이벤트의 금액을 표시한다. 환불 뒤에도 원래 입금액과 차액을 남기고, 기존의 환불 차감 후 금액을 따로 보여준다. 제품 변경은 상세 화면에 한정했고 R7 RPC·서버 액션·마이그레이션은 기존 구현을 사용했다.
- [SQL](../supabase/verify/r7_deposits.sql)에서 만료·취소 양쪽의 PAY-10을 검증했다. 일반 승인과 오래된 화면의 수납을 거절하고, 6,500원 수납을 한 번만 기록하며, 이전 이력·확인자·시각·같은 시간의 다른 예약 점유를 보존한다. PAY-09 과입금 차이 기록과 PAY-11의 6,501원 거절, 6,500원 전액 또는 1,500원 차액의 수동 환불 기록도 확인한다. 제한된 이벤트 열은 기존 사업자 상세 RPC로 검증했다.
- [E2E-23](../tests/e2e/booking.spec.ts)은 변경 전 설정 예약금 항목 누락으로 실패했다. 변경 후에는 대기 중 6,000원 차이 기록, 취소 뒤 6,500원 수납과 세 금액 표시, 1,500원 환불 기록, 환불 차감 후 5,000원과 이전 이력을 확인했다.

| 검증 | 로컬 결과 |
| --- | --- |
| `npm run test:db` | PostgreSQL 17.12에서 SQL 9/9 통과, 각 파일 롤백 |
| `npm run test:db:concurrency` | PostgreSQL 17.12에서 기존 경합 55/55 통과, 건너뜀 0 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 761/761 통과 |
| `npm run test:e2e` | 데스크톱·모바일 Chromium 전체 23/23 통과, Next.js 빌드 통과, 합성 데이터 잔존 0 |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 통과 |

전용 로컬 스택을 종료했고 프로젝트 컨테이너 잔존은 0이다. 변경은 로컬 작업 트리에 있다.

독립 검토자는 작업 트리에서 실제 입금액의 표시 근거, 과입금 차액과 환불 차감 후 금액의 구분, PAY-10의 일반 승인 거절과 점유 보존 단언을 확인할 수 있다. 직접 확인할 때는 로컬 예약금 상세에서 취소된 5,000원 예약에 테스트 수납 6,500원을 기록하고, 수동 환불 기록 전후에 세 금액과 기존 이력을 비교한다. 새 과입금 UI의 모바일 경로, 실기기, 실제 송금·환불, 독립 검토 및 원격 CI는 미실행이다. 비공개 `../teum-knowledge`에는 S6-5 확정 정책과 로컬 검증 결과를 후속 반영할 수 있다.

### S6-5 독립 검토 (Claude Code)

Codex가 작성한 S6-5 변경(커밋 `85acc82`)을 Claude Code가 독립 검토했다. 이 검토에서 제품 코드 수정은 없고, 모바일 확인용 E2E-24를 추가했다. 중대한 문제는 발견하지 못했다.

- **금액 구분**: 예약금 상세는 `deposit_krw`를 ‘설정 예약금’으로, 이벤트의 `amount_krw`를 ‘실제 입금액’으로 따로 표시한다. 상세 RPC는 이벤트를 최신순으로 돌려주고 화면은 첫 일치 이벤트를 쓰므로 수납 확인 전에는 최근 차이 기록, 확인 뒤에는 확인 이벤트의 금액이다. 과입금 차액은 실제 입금액이 설정 예약금보다 클 때만 두 값의 차이다. 환불 뒤에도 입금 이벤트는 남아 세 금액이 유지되고, ‘확인액 − 기록한 환불액’은 DB의 `refundable_krw`를 그대로 쓴다. E2E-23·24가 5,000원·6,500원·1,500원·5,000원을 각각 확인한다.
- **기존 제한·권한**: 마이그레이션·RPC·서버 액션 변경이 없다. 대기 중 과입금은 사유를 요구하고 승인하지 않으며, 종료 건 수납 후 환불은 확인 수납액까지(6,501원 거절)이고 `resolved_recorded` 이후는 거절된다. 상세 RPC는 샵 소유 조건으로 조회한다. V7 SQL과 55건의 경합 테스트가 기존 그대로 통과했다.
- **이력 보존**: 차이 기록, 종료 건 수납, 수동 환불이 별도 이벤트로 남고 SQL이 이전 이벤트가 새 상세에 그대로 포함됨(`@>`), 종료 상태·점유 해제·다른 예약의 점유 불변을 대조한다.
- **모바일**: 기존 E2E는 데스크톱만 실행했으므로 [E2E-24](../tests/e2e/mobile.spec.ts)(Pixel 7 에뮬레이션)를 추가했다. 대기 중 6,000원 차이 → 취소 → 6,500원 수납 → 1,500원 환불을 사업자 화면에서 탭으로 진행하고, 각 단계에서 가로 넘침 0·저장 버튼이 가려지지 않음·네 금액 구분을 확인했다. 첫 실행에 통과했다.
- **관찰(변경 없음)**: 상세 RPC의 이벤트는 최근 100건으로 제한되어 이론상 100건을 넘는 예약에서는 금액 표시가 달라질 수 있으나 현실적인 건수가 아니다. 과소입금은 실제 입금액만 표시하고 부족액은 표시하지 않는다. 둘 다 S6-5 범위 밖이다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | PostgreSQL 17.12 9/9 통과 |
| `npm run test:db:concurrency` | 55/55 통과 |
| `npm run test:e2e -- --project=mobile -g E2E-24` | 1/1 통과, 데이터 잔존 0 |
| 결함 주입 | 미실행 |

실기기, 실제 송금·환불, 운영 DB는 미검증이다. main·운영 DB·배포는 변경하지 않았다.

## 2026-12-17 · S6-6 예약 입력·동의 유지 (WEB-06)

- **원인**: [예약 화면](../app/book/%5Bslug%5D/booking-form.tsx)은 동의 체크박스가 비제어 입력이었다. 시간 충돌이나 조건 변경으로 진행 중 요청을 정리하면 양식이 다시 만들어져 이름·연락처(상태로 보관)는 남지만 체크는 사라졌다. 시술을 바꿔도 체크가 남는 반대 문제도 있었다. 이전 기록(S5-9)의 ‘경미·확정 아님’ 항목이다.
- **정책(사용자 확정)**: 동의 내용이 같으면 기존 입력과 고객이 직접 체크한 동의를 유지, 가격·예약금·취소 정책 등이 바뀌면 재확인, 새 예약에는 자동 적용 안 함. ‘동의 대상 조건’의 범위는 AI 판단이며 [DECISIONS](DECISIONS.md#2026-12-17--s6-6-예약-입력동의-유지-web-06)에 적었다.
- **변경**: `bookingTerms`([lib/booking/types.ts](../lib/booking/types.ts))가 보이는 예약 조건의 지문을 만든다. 체크박스는 제어 입력으로 바꿔 체크 당시 지문과 현재 지문이 같을 때만 체크로 표시한다. 조건이 바뀌면 해제하고 재동의 안내를 보인다. 시술을 바꾸면 해제한다. 지문은 기존 진행 중 요청 기록에 함께 저장해 새로고침 뒤에도 쓰고(서버 전송 없음), 복구 때 시술·날짜도 되살린다. 서버 검증·API·DB는 변경 없음.
- **테스트**: 단위 `bookingTerms` 11건, E2E-10 기대 결과를 동의 유지로 변경, 신규 E2E-25(조건 변경 시 재동의), E2E-26(네트워크 오류 뒤 충돌, 새로고침 유무 2건), E2E-27(새 예약·시술 변경 시 미적용). 구현 전 E2E-10·25·26(2건)·27이 모두 실패하는 것을 확인했고, 첫 구현 뒤 새로고침 경로에서 날짜가 오늘로 초기화돼 E2E-26이 한 번 실패해 날짜 복구를 추가했다. 정책 변경은 테스트 후 원래 문구로 되돌린다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 772/772 통과 |
| `npm run test:e2e` | 데스크톱·모바일 Chromium 28/28 통과, 합성 데이터 잔존 0 |
| `npm run test:db`, `npm run test:db:concurrency` | 9/9, 55/55 통과 (DB 변경 없음) |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 통과 |

미검증: 모바일 폼에서의 동의 유지·재동의 안내 문구 배치, 실기기, 실제 네트워크 단절, 운영 DB. main 병합·운영 DB·배포는 하지 않았다. 비공개 `../teum-knowledge`에는 동의 지문 방식과 E2E-10 기대 결과 변경을 후속 반영할 수 있다.

### S6-5·S6-6 GitHub Actions 실행 결과

- `ci/validation`에 푸시한 `f796bd7`(S6-5 구현 `85acc82`, 독립 검토 `009405a` 포함)의 `app` 40초, `database` 148초, `e2e` 127초가 모두 성공했다. Playwright 어노테이션에서 28건 통과(27.3초)를 확인했다. 실패 시에만 실행되는 진단 단계 2개는 건너뛰었다. [GitHub Actions 실행 49880611396](https://github.com/tjwls04/teum-booking/actions/runs/49880611396)
- 검토 후 로컬 Supabase 스택은 `npm run db:stop`으로 종료했고 프로젝트 컨테이너 잔존은 0이다. main 병합·운영 DB 변경·배포는 하지 않았다.

## 2026-12-17 · S7-1 UI/UX 기초 점검

- 기준은 `df3e6f5`의 DESIGN·PRD·USER_FLOW와 BOOKING_RULES다. 환경 파일을 제외한 로컬 사본에서 Next.js 빌드 후 전용 Supabase(PostgreSQL 17.12)와 Chromium 160을 사용했다. 중단 후 제품 소스 일치를 확인하고 기존 40장을 재사용했다. 허구 데이터로 34개 화면·상태를 320×640, 360×800, 412×915, 1440×900에서 비교했고 WEB-06은 360px에서 4건을 추가했다. 저장소 밖 `../teum-S7-1-20261217/index.html`에서 원본 140장을 열 수 있다. 파일 너비·링크·복사본 일치를 확인했다.
- 가입·로컬 메일 인증(기본 메일 링크를 앱 형식으로 변환)·첫 샵·영업시간·시술 등록, 무예약금 확정, 입금 대기→이체 신고→사업자 확인→확정→고객 취소·재조회, 금전 후속 표시, 수동 등록·차단·일주월 보기·필터를 확인했다. 문서 가로 넘침은 없었다. 첫 Tab 포커스, 입력 라벨, 가입 오류 및 취소 확인 시 ‘예약 유지’ 포커스를 확인했다.
- **우선 검토** — PRD §5와 WEB-05·06을 대조했다. 예약금 시술에 동의한 뒤 사업자가 계좌번호·예금주·은행을 각각 변경하면 이전 요청은 매번 409·생성 0건이다. 시간이 해제되지만 동의는 유지돼 시간만 다시 선택해 제출하면 각 1건이 생성되고 결과에서 변경값이 보인다. 취소 안내 변경은 재동의 전 생성 0건이다. `bookingTerms`에는 계좌 변경을 구분할 값이 없다. 계좌 원문 공개 없이 변경 사실을 알리고 재동의를 받는 방안을 제안한다.
- **사용성** — 대시보드 이체 신고 1건에서 예약금 관리로 이동하면 입금 대기 0건이 먼저 열린다. 수동 등록 시 320·360px에서 선택창의 예약금 액수가 잘린다. 확정·취소 후에도 샵의 이체 요청 문구가 남는다. 신고 목록 바로가기, 선택창 아래 금액 표시와 상태별 안내 분리를 제안한다. 전화번호 오류는 공통 경고만 뜨며 필드 연결이 없다. 일정 이동 링크는 28×44px였다. 첫 설정 순서와 제출 직전 일시 요약도 개선 후보다.
- **후속 확인** — 제안은 미확정이다. 첫 샵 테스트 전에 계좌 변경 재동의와 신고 목록 진입을 우선 검토하고 실제 휴대폰에서 키보드·일정 이동을 확인한다. 같은 상태에서 폭을 바꿔 비교했으며 폭별 전 과정 반복, 실기기·Safari·스크린리더, 실제 입금·환불은 미검증이다. 기존 전체 자동 테스트는 재실행하지 않았다.
- 실행별 테스트 계정·샵 잔존 0, 임시 서버·브라우저·전용 스택 종료, 임시 사본 정리 완료. 기존 Docker 백엔드와 데이터 볼륨은 유지했다. 제품 코드·디자인 변경, 운영 DB 접속, 커밋·푸시·배포는 없었다.

## 2026-12-17 · S7-1 중요 문제 후속 수정

- **WEB-06** — 은행·계좌번호·예금주 변경마다 기존 화면이 409 뒤 동의를 유지하는 것을 재현했다. [계좌 식별자 마이그레이션](../supabase/migrations/20261217040000_deposit_account_consent.sql)으로 값이 실제로 바뀔 때 무작위 UUID를 새로 발급하고, 기존 카탈로그의 같은 DB 조회에서 정책 버전과 함께 전달한다. 공개 예약 화면은 예약금 시술에 동의한 때의 식별자를 비교해 체크를 해제하고 변경을 안내한다. 원래 키·요청으로 복구하며 `r5_create`의 서버 검증, 멱등 처리와 예약 당시 계좌 사본을 유지한다.
- **예약금 관리** — 대시보드의 신고 건수 링크를 키보드로 열면 기존 이체 신고 탭과 신고 예약이 보인다. ‘예약금 관리 열기’에도 확인할 신고가 있으면 같은 탭을 지정했다. 입금 대기 예약은 기존 입금 대기 탭에서 확인하며, 비로그인·다른 샵 접근 제한을 검증했다.
- **수동 예약** — 선택창에는 시술명을 표시하고 바로 아래에 총액·예약금·등록 예정 상태를 둔다. 예약금 시술과 일반 시술을 전환해 값과 상태가 함께 바뀌는 것을 검증했다. 기존 서체와 색상 토큰을 사용했다.
- [회귀 테스트 E2E-28~30](../tests/e2e/s7-regressions.spec.ts) 9건과 R5 SQL 검증을 추가했다. 수정 전 재동의가 유지되는 세 케이스, 바로가기 부재, 금액 요약 부재를 확인했다. 전체 테스트에서는 여러 테스트가 쓰던 샵에 이전 신고가 남아 정확한 건수 검사가 실패해 신고 목록 테스트에 전용 샵을 만들었다. 경합 테스트의 로컬 마이그레이션 목록도 새 버전에 맞췄다.
- 캡처는 저장소 밖 `../teum-S7-1-fixes-20261217/index.html`에 보관했다. Chromium에서 320×640, 360×800, 412×915, 1440×900로 계좌 변경 뒤 양식, 대시보드, 대시보드에서 연 예약금 목록, 수동 예약 등록을 전후 비교했다. 32개 PNG의 크기와 복사본 일치를 확인했다.

| 검증 | 로컬 결과 |
| --- | --- |
| `npm run test:e2e` | Chromium 37/37 통과, 신규 9건 포함. Next.js 빌드 성공, 테스트 데이터 잔존 0 |
| `npm run test:db`, `npm run test:db:concurrency` | PostgreSQL 17.12에서 SQL 9/9, 경합 55/55 통과 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 772/772 통과 |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 통과 |

- 독립 검토에는 계좌 식별자 갱신과 카탈로그 권한, 이전 계좌로 이미 성공한 요청의 복구, 신고 탭 진입 및 수동 시술 변경을 확인할 수 있도록 변경분과 재현 테스트를 남겼다. 독립 검토, 실기기·Safari·스크린리더는 미실행이다. 계좌 동의 결정과 검증 결과는 독립 검토 뒤 비공개 `../teum-knowledge`에 반영할 후보다. 전용 로컬 Supabase는 데이터 볼륨을 유지하며 종료했다. 커밋·푸시·운영 DB 변경·배포는 하지 않았다.

### S7-2 독립 검토 (Claude Code)

Codex가 작성한 S7-1 중요 문제 후속 수정(커밋 `538b7f4`)을 Claude Code가 독립 검토했다. 제품 코드 수정은 없고 모바일 확인용 E2E-31·32를 추가했다. 중대한 문제는 발견하지 못했다.

- **계좌 식별자 보안**: 공개 카탈로그에 추가된 값은 `consent_revision`(무작위 UUID)뿐이며 계좌 값에서 파생되지 않는다. 카탈로그 응답과 양식에 은행·계좌번호·예금주가 없음을 E2E-28이 응답 본문과 페이지 HTML에서 확인한다. 로컬 DB 권한 조회: `r5_catalog`는 service_role만 실행 가능(anon·authenticated 불가)하고 `create or replace` 뒤에도 유지되며 SECURITY DEFINER·`search_path=''`다. 트리거 함수는 어느 역할도 실행할 수 없다. 새 열은 anon 조회 불가, authenticated는 RLS 아래 자기 샵만 조회하고 갱신 권한은 없다(쓰기는 기존 SECURITY DEFINER RPC만). 식별자는 값이 실제로 바뀔 때만 갱신되며, 같은 값 저장·복원·삭제 후 재등록의 동작은 R5 SQL이 단언한다.
- **재동의·멱등성**: 계좌 변경은 기존 RPC가 `policy_revision`도 올리므로 서버는 오래된 요청을 409로 거절하고 생성 0건이다(E2E-28 세 필드 + 응답 실패·새로고침 경로). 화면은 동의 당시 식별자와 현재 식별자를 비교해 체크를 해제하고, 새 계좌 원문 없이 변경 사실만 알리며 이름·연락처는 유지한다. 계좌 변경 전에 이미 성공한 요청을 같은 키·내용으로 재시도하면 `created:false`와 이전 계좌의 예약 당시 사본이 유지됨을 R5 SQL이 확인한다. 같은 요청 재확인은 동의 비교를 거치지 않으므로 복구를 막지 않는다.
- **예약금 관리 필터·접근**: 신고 건수 링크와 ‘예약금 관리 열기’는 기존 `?tab=reported`를 쓴다. 탭 값은 허용 목록으로 검증하고 샵은 서버의 `requireShop`에서 얻으므로 새 입력 경로나 권한 규칙이 없다. E2E-29가 비로그인 로그인 이동, 다른 샵 사업자의 빈 목록, 소유자의 키보드 이동과 입금 대기 탭 전환을 확인한다.
- **모바일 수동 예약**: 선택창은 시술명만 표시하고 총액·예약금·등록 예정 상태가 그 아래 `role="status"` 행에 있다. 기존 E2E-30은 Chromium 데스크톱에서 320~1440px 뷰포트를 확인했으므로 Pixel 7 터치 에뮬레이션의 [E2E-31·32](../tests/e2e/mobile.spec.ts)를 추가했다. E2E-31은 동의 후 사업자가 예금주를 바꾸면 변경 안내가 화면 안에 보이고 체크가 해제되며 탭으로 다시 동의할 수 있음과 가로 넘침 0·생성 0건을 확인한다. E2E-32는 예약금 시술(30,000원·5,000원·입금 대기)과 일반 시술(30,000원·0원·확정)의 값 전환과 가로 넘침 0을 확인한다.
- **관찰(변경 없음)**: 이 변경 배포 전에 저장된 진행 중 요청 기록에는 식별자가 없어 복구 뒤 일반 재동의 문구가 나온다(계좌 전용 문구는 아님). 수동 예약 선택창에서는 시술 가격이 빠져 요약 행을 봐야 한다. 둘 다 의도한 범위 안이다.

| 검증 | 로컬 결과 |
|---|---|
| `npm run test:db` | PostgreSQL 17.12 SQL 9/9 통과(R5 계좌 식별자 단언 포함) |
| `npm run test:db:concurrency` | 55/55 통과, 건너뜀 0 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 772/772 통과 |
| `npm run test:e2e` | 데스크톱·모바일 Chromium 39/39 통과(신규 모바일 2건 포함), 합성 데이터 잔존 0 |
| 결함 주입 | 화면의 식별자 비교를 끄면 E2E-31이 실패함을 확인하고 원복 |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 통과 |

첫 E2E-31 실행은 테스트가 영업시간에 없는 12:00을 골라 실패했고(제품 문제 아님) 10:00으로 고쳤다. 실기기·Safari·스크린리더, 실제 송금, 운영 DB는 미검증이다. main 병합·운영 DB 변경·배포는 하지 않았다. 비공개 `../teum-knowledge`에는 계좌 변경 식별자 결정과 이 검토 결과를 후속 반영할 수 있다.

### S7-2 GitHub Actions 실행 결과

- `ci/validation`에 푸시한 `9e22ebe`(S7-1 수정 `538b7f4`, 독립 검토 포함)의 `app` 41초, `database` 135초, `e2e` 155초가 모두 성공했다. 실패 시에만 실행되는 진단 단계 2개는 건너뛰었다. [GitHub Actions 실행 49909587865](https://github.com/tjwls04/teum-booking/actions/runs/49909587865)
- 검토 후 로컬 Supabase 스택은 `npm run db:stop`으로 종료했다. main 병합·운영 DB 변경·배포는 하지 않았다.

## 2026-12-17 · S7-4 공통 디자인 시스템과 레이아웃

### 기준과 범위

- `ci/validation`의 `15bcf42`에서 시작했다. 시작 당시 작업 트리는 깨끗했다. S7-2 수정 `538b7f4`, Claude Code 독립 검토·모바일 확인 `9e22ebe`, CI 성공 기록을 확인했다. 중단 뒤에는 기존 변경과 캡처를 보존하고 종료된 검사 결과를 회수해 남은 작업을 이어갔다.
- 사용자 승인 S7-3B 시안의 색상·서체·간격·버튼·입력·상태·포커스를 [디자인 기준](DESIGN.md)과 공통 CSS에 반영했다. 루트 레이아웃, 뷰포트와 링크 관련 설치본 Next.js 16.4.6 문서를 확인했다. 새 의존성은 없다.
- 공개·인증 페이지, 고객 예약·확인, 사업자 관리의 틀을 구분했다. 고객 예약은 기존 한 양식을 유지하며 800px 이하에서 제출 영역을 하단에 둔다. 사업자는 990px 이하에서 고정 메뉴와 더보기 대화상자를 사용한다. 샵 정보는 기존 홈 안의 폼으로 연결한다. [결정 기록](DECISIONS.md)에 이유를 남겼다.
- 기존 라우트, 서버 액션, API, SQL, 예약·인증·권한·입금·멱등 처리, 기존 테스트 파일을 변경하지 않았다. 랜딩과 개별 업무 화면 전면 개편은 S7-5·S7-6 범위다.

### 문제와 확인 과정

- 첫 Playwright 실행은 38/39였다. E2E-28 계좌 변경 후 응답 실패·새로고침 경로에서 시술 시간 조회와 신청 결과의 같은 경고가 동시에 두 번 노출됐다. 화면에서 같은 경고의 중복 출력만 막았다. 재시도와 원래 테스트 조건을 유지했고 해당 테스트와 최종 전체 실행이 통과했다.
- 초기 반응형 검사에서 짧은 링크와 월간 달력의 날짜 폭이 44px에 미달했다. 공통 최소 폭과 좁은 달력의 좌우 여백을 조정했다. CSS 선택자 순서와 알림 건수의 접근성 속성도 lint 결과에 따라 수정했다.
- 초기 임시 키보드 검사에서 63건을 표시했다. 이 중 60건은 고정 메뉴 자체의 좌표를 본문 경계와 비교한 측정 오류였다. 메뉴 항목은 뷰포트 안에서, 본문 항목은 고정 영역 위에서 검사하도록 구분했다. 나머지 3건은 320·360·412px 예약 정책의 여러 줄 입력창 일부가 메뉴에 가려진 사례였다. 고정 영역 높이를 측정하고 키보드로 이동한 요소에는 가장 가까운 위치로 스크롤을 보정했다. [E2E-33](../tests/e2e/dashboard-navigation.spec.ts)에 더보기 열기·Escape 복귀·샵 폼 이동·저장 버튼과 정책 입력창 노출·데스크톱 전환을 추가했다.

### 로컬 검증 결과

| 검증 | 결과 |
| --- | --- |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각각 19개 파일, 772/772 통과 |
| `npm run test:db` | 로컬 PostgreSQL 17.12 SQL 9/9 통과, 모두 롤백 |
| `npm run test:db:concurrency` | 55/55 통과, 건너뜀 0 |
| `npm run test:e2e` | Chromium 데스크톱·Pixel 7 에뮬레이션. 기존 39건, 신규 1건, 임시 화면 검사 2건으로 42/42 통과. 최종 실행 계정 9개·샵 9개·예약 44개 정리, 잔존 0 |
| `next build` | E2E 실행기가 로컬 전용 설정으로 최적화 빌드 성공. 변경 전후 라우트 목록 일치 |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 임시 검사 파일을 저장소 밖으로 옮긴 뒤 통과 |
| 반응형·터치 | 320×640, 360×800, 412×915, 768×1024, 1024×768, 1440×900. 19개 화면 × 6개 폭에서 가로 넘침 0, 측정한 조작 영역 44×44px 미달 0. 체크박스는 클릭 가능한 라벨 포함 |
| 키보드 | 홈페이지·로그인·고객 예약·사업자 홈·수동 등록·예약 정책의 6개 폭에서 Tab 이동 596회 확인. 3px 포커스, 화면 경계·고정 영역 가림·중앙 지점 검사 실패 0 |

- 비교 자료는 저장소 밖 `../teum-S7-4-20261217/index.html`에 있다. 홈페이지·로그인·고객 예약·사업자 홈·예약 관리·수동 예약·예약금 관리 전후와 모바일 하단·더보기를 담았다. 변경 전 54장과 변경 후 78장의 폭과 비교 페이지의 원본 이미지 로딩을 확인했다. 전후 실행의 합성 데이터와 건수는 다를 수 있다. 고정 영역은 첫 화면·맨 아래 캡처에서 확인한다.
- 캡처·키보드 점검용 스크립트와 중간 자료는 비교 폴더의 `checks/`로 분리했다. 저장소에는 신규 회귀 테스트 1개만 남겼다. 전용 Supabase는 데이터 볼륨을 유지하고 `npm run db:stop`으로 종료했다. 프로젝트 컨테이너 0개, 테스트 서버와 Playwright 실행 프로세스 없음, 실행용 임시 폴더 이동을 확인했다. 기존 빌드 캐시와 무관한 파일은 유지했다.
- S7-4 독립 검토, 실제 휴대전화·Safari·스크린리더·가상 키보드와 노치 안전 영역은 미확인이다. 독립 검토에서는 모바일 더보기와 뒤로 가기, 샵 미등록 상태, 긴 정책 입력과 예약 동의·오류 안내가 하단에 가려지지 않는지 확인한다. 기기 회전과 글자 확대도 실기기 확인 대상으로 남긴다. 실제 송금·발송, 운영 DB 변경, 커밋·푸시·main 병합·배포는 하지 않았다. 승인 시안과 키보드 가림 해결 경험은 독립 검토 후 비공개 `../teum-knowledge`에 반영할 후보다.

## 2026-12-17 · S7-4 독립 검토 (Claude Code)

Codex가 작성한 S7-4 변경을 Claude Code가 독립 검토했다. 구현은 Codex 작업이며 커밋 `2a54fcf`로 묶었다. 이 검토의 수정은 `feee531`이다. 시안 승인과 기준은 [디자인 기준](DESIGN.md), 이유는 [결정 기록](DECISIONS.md)에 있다.

### 검토 범위와 결과

- **S7-2 상태**: 수정 `538b7f4`, 독립 검토 `9e22ebe`, CI 기록 `15bcf42`가 `ci/validation`에 있고 시작 시 원격과 일치했다. `15bcf42`의 CI 실행(GitHub Actions 49911734553)이 성공으로 끝난 것을 확인했다.
- **디자인 일관성**: 색상 토큰 12개, 4px 반경, 52px 입력창, 44px 조작 영역, 3px 포커스, 예약 제출 56/48px, 사이드바 232/192px와 990px 하단 메뉴 전환이 [디자인 기준](DESIGN.md)과 CSS에서 일치한다. 시안의 샵·고객·금액·건수 예시는 제품에 들어가지 않았다. 알림 건수는 기존 조회 결과다. 색상 대비를 직접 계산했다. 본문·상태 글자는 모두 5.4:1 이상이고(사용 불가 버튼 글자는 4.77:1) 입력창 테두리 3.36:1, 포커스 4.65:1로 3:1 이상이다.
- **레이아웃 분리**: 루트 레이아웃에서 공통 헤더·푸터를 제거하고 공개·인증 8개 화면과 개발 상태 화면이 `PublicPage`, 고객 예약·확인이 `CustomerHeader`, 사업자가 대시보드 레이아웃을 쓴다. 헤더가 빠진 화면은 없다.
- **메뉴·접근·권한**: 기존 7개 사업자 메뉴와 로그아웃이 모두 남아 있고 미등록 계정은 샵 등록·계정 동작만 보인다. 서버 컨텍스트 검사, 라우트, 서버 액션, API, SQL, 기존 테스트 파일 변경은 없다. 알림 건수는 `aria-label`로 유지한다.
- **예약·입금·멱등성**: 예약 양식은 마크업과 클래스만 바뀌었고 제출·재시도·복구·재동의 로직은 같다. 같은 경고 문구를 한 번만 그리는 비교(`validTimes.error !== message`)는 표시만 줄이며 재조회 버튼과 요청 처리에 영향이 없다. 테스트 조건 완화는 없다. 기존 테스트 파일은 그대로이고 신규 E2E-33을 추가했다.
- **불필요한 추상화·의존성**: 새 의존성이 없다. `site-header.tsx`와 `bottom-bar.ts`는 각각 여러 화면이 공유한다.

### 발견과 수정

- **중요(수정함)** — 모바일 고객 예약에서 제출 버튼이 하단에 고정되면서 서버 오류 안내가 폼 끝에 남아 화면 밖에 있을 수 있었다. 선택한 시간이 이미 찼거나 조건이 바뀐 경우 시간 목록이 다시 불러와지며 스크롤이 목록 쪽으로 밀리고 제출 버튼은 비활성화되어, 고객이 이유를 보지 못한다. E2E-31에 뷰포트 안 표시와 고정 영역에 가려지지 않음을 단언하고 실행해 실패(뷰포트 비율 0)를 확인했다. 스크롤을 맞추는 첫 시도도 같은 이유로 실패했다. 안내를 제출 영역 안 버튼 위에 두어 해결했고 캡처로 확인했다.
- **경미(보고만)** — 존재하지 않는 주소와 형식이 틀린 예약 링크의 404는 이제 헤더·푸터 없는 Next.js 기본 화면이다. 이전에는 루트 레이아웃의 헤더가 있었다. 접근 제어에는 영향이 없다. 전용 404 화면은 신규 화면이므로 S7-5·S7-6에서 정한다.
- **경미(보고만)** — 오류 안내는 다음 제출 전까지 남는다. 이는 이전 동작과 같지만 모바일에서는 고정 영역 높이를 늘린다. 문구는 짧다.

### 검증 결과

| 검증 | 결과 |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `git diff --check` | 통과 |
| `npm run test:unit:tz` | UTC·Asia/Seoul 각 19개 파일, 772/772 통과 |
| `npm run test:e2e` | 최종 40/40 통과(Chromium 데스크톱·Pixel 7). Codex 기록의 42건은 저장소에 남기지 않은 임시 화면 검사 2건을 포함한다. 정리 후 잔존 0 |
| 수정 전 확인 | E2E-31에 추가한 단언이 수정 전에 실패함을 확인 |

- Codex의 반응형 6개 폭·키보드 596회 점검 결과는 다시 실행하지 않고 활용했다. 이번 수정은 예약 화면의 오류 안내 위치만 바꿨다.
- `test:db`와 `test:db:concurrency`는 SQL·서버 코드 변경이 없어 다시 실행하지 않았다. Codex의 로컬 결과(9/9, 55/55)와 CI의 `database` 작업으로 확인한다.
- 미확인: 실제 휴대전화·Safari·스크린리더·가상 키보드·노치 안전 영역·기기 회전·글자 확대. 시안의 모바일 캡처와 완전한 시각 대조는 하지 않았고 토큰과 수치로 비교했다. main 병합, 운영 DB 변경, 배포는 하지 않았다.

### 검증용 CI 결과

- `ci/validation`에 푸시한 `e543a5d`(S7-4 구현 `2a54fcf`, 오류 안내 수정 `feee531`, 독립 검토 기록)의 `app` 43초, `e2e` 157초, `database` 125초가 모두 성공했다. 실패 시에만 실행되는 진단 단계 2개는 건너뛰었다. [GitHub Actions 실행 49977361313](https://github.com/tjwls04/teum-booking/actions/runs/49977361313)
- CI의 `database` 작업이 SQL 회귀와 동시성을 확인해, 이번 검토에서 다시 실행하지 않은 `test:db`·`test:db:concurrency`가 변경 후에도 통과함을 확인했다.
- 검토 후 로컬 Supabase 스택은 `npm run db:stop`으로 종료했고 프로젝트 컨테이너 0개를 확인했다. main 병합·운영 DB 변경·배포는 하지 않았다.
- 비공개 `../teum-knowledge` 반영 후보: 고정 하단 영역이 있는 화면에서 오류 안내를 스크롤로 맞추지 말고 고정 영역 안에 둔다. 승인 시안 기반 공통 디자인 적용 경험도 후보다. 반영하지 않았다.

## 2026-12-17 · S7-7A 디자인 통합과 전체 회귀

### 구현과 독립 검토

- 시작 시 원격과 로컬 `ci/validation`은 `c2caa45`로 같았고 세 worktree가 깨끗했다. `feat/s7-5-landing-booking`의 `7133a88`과 `feat/s7-6-owner-dashboard`의 `fd0a374`를 순서대로 병합했다. 병합 커밋은 `4175979`, `7be3b85`다. 변경 파일 교집합과 Git 충돌은 없었다. 원본 브랜치와 worktree를 유지했다.
- S7-5는 랜딩·404, 고객 예약 두 단계, 날짜별 참고 상태, 전화번호 오류와 이체 전 안내를 적용했다. 최초 구현 기록은 저장소 밖 `../teum-S7-5-20261217/WORKLOG.md`에 있다. 두 작업의 독립 검토 완료는 사용자가 확인했다. S7-5 최종 커밋은 초기 기록의 ‘마감’을 ‘예약 불가’로 바꾸고 시간 충돌·재동의와 신고 경로를 유지한다. 최초 기록 이후 별도 검토 원문은 확인하지 못해 세부 의견을 추정하지 않았다.
- [S7-6 검토 기록](S7-6_OWNER_DASHBOARD.md)의 후속 결과를 적용했다. 날짜 제목과 모바일 입금 우선 배치, 전날 시작·여러 날 차단·목록 한도 이후 집계, 조회 실패 표시, 공개·활성 시술 판정, 링크 복사, 입력 유지와 키보드 검사를 포함한다.
- [승인 시안](DESIGN.md)의 360·1440px 랜딩·시술과 일정·정보와 확인·사업자 홈을 대조했다. 랜딩은 가입과 구조 미리보기, 고객 화면은 실제 정책·조회 결과, 사업자 홈은 로그인 정보·선택일 실데이터와 샵 설정을 표시한다. 예시 고객과 금액은 사용하지 않았다.

### 통합에서 발견한 문제와 재검증

- 첫 전체 E2E는 신규 한도 검사 포함 48/50이었다. E2E-35가 공개 링크에서 이전 select 옵션을 찾았다. 시술 선택 구역의 유일한 버튼에 이름·시술·준비시간·금액·선택 상태를 확인하도록 바꿨다. 기존 pickDay·pickSlot과 양쪽 신규 테스트를 모두 유지했다. 고객 화면 5건은 E2E-38~42로 번호를 부여했다.
- E2E-43에서 60일을 7일씩 둘러봤다. IP 설정이 없으면 마지막 선택 직전까지 61회였고, 전용 로컬 신뢰 IP로는 45회 성공 후 46번째부터 마지막 선택 요청까지 429가 발생했다. `a65cdf4`에서 보조 조회만 조절했다. 수정 후 마지막 선택까지 20회, 429 없이 11시가 표시됐다. 이번 변경만 독립 검토했고 차단 결함은 없었다. 느린 실행에서도 보조 조회가 시작되도록 매주 선택일의 응답을 확인한 뒤 기다린다. 공유 IP와 여러 탭 합계는 보장하지 않는다.
- 1024×768 정책 화면의 예약금 안내 입력창이 Tab 이동 후 59%만 노출됐다. E2E-37에서 수정 전 실패를 확인하고 데스크톱 초점 보정을 적용했다. 모바일 랜딩의 두 자리 이용 순번이 줄바꿈되는 문제도 고쳤다(`2d253d7`). 측정 스크립트는 두 텍스트 노드를 두 줄로 오인해 실제 세로 위치를 비교하도록 고쳤고 6개 폭에서 각 번호가 한 줄임을 확인했다.
- 첫 수정 후 전체 50건이 통과했으나 후속 실행에서 E2E-28 예금주 변경이 간헐적으로 실패했다. 원인은 재동의 요청이 생성 API의 429를 받은 것이었다. 두 파일을 한 워커로 연속 실행해 25/26과 샵 생성 요청 31회를 재현했다. 생성 집중 파일의 시험 샵을 분리했다. [결정 이유](DECISIONS.md)와 [통합 시나리오](TEST_PLAN.md#s7-7a-디자인-통합-회귀)를 참조한다.

### 검증 환경과 결과

- macOS, Node 24.22.3, npm 11.19.1, Next.js 16.4.6, 로컬 Supabase `teum-booking-local-test` PostgreSQL 17.12, Chromium 데스크톱과 Pixel 7 에뮬레이션. 허구 데이터와 로컬 메일함만 사용했다.
- `test:db` SQL 9/9 롤백, `test:db:concurrency` 55/55 통과. 실제 anon·사업자 격리, 중복과 멱등성, 점유·취소·만료, 입금·후속 처리 경합을 포함한다. 별도 DB·브라우저 검사에서 23:45부터 이틀 뒤 09:15까지 차단의 날짜별 구간, 차단의 예약 수 제외, 501건의 취소 뒤 유효 예약 1건 집계·잘림 안내와 확정 필터 노출을 확인했다.
- `test:unit:tz`는 UTC·Asia/Seoul 각 21파일 784건 통과. 단독 `npm run build`는 샌드박스에서 컴파일이 멈춰 해당 빌드만 종료하고 CI 방식의 가짜 공개 설정으로 재실행해 27/27 생성에 성공했다.
- 캡처 전용 검사는 영구 테스트 수에 포함하지 않았다. 320×640, 360×800, 412×915, 768×1024, 1024×768, 1440×900에서 18화면 108회 측정, 가로 넘침과 44px 미만 조작 영역 0건이다. 7개 경로·상태 Tab 772회에서 초점 윤곽·경계·중앙 가림 문제 0건이다. 최종 PNG 164장과 비교 보고서 위치는 저장소 밖 `../teum-S7-7A-20261217/index.html`이다.
- 실기기·iOS Safari·가상 키보드·화면 읽기·노치·회전·글자 확대는 미실행이다. 기기에서는 하단 오류와 동의문 가림, 복사 거부 후 주소 선택, 더보기 복귀와 읽기 순서를 확인한다. 실제 이체·환불·외부 발송, 운영 DB 변경, main 병합과 배포는 하지 않았다. 비공개 `../teum-knowledge`에는 보조 조회와 요청 한도, 테스트 샵 분리, 부분 노출 초점 보정 경험을 추가할 만하다.
- 시험 샵 분리(`7162114`) 후 같은 단일 워커 조합 26/26, 최종 `npm run test:e2e` 50/50 통과. desktop 45건과 mobile 5건, 서로 다른 제목 50개, ID 01~43 연속이다. 반복은 기존 26·28·30의 매개변수 변형뿐이다. 예약 생성과 응답 유실·복구, 재동의, 인증·권한, 입금·환불·취소, 자동 갱신을 포함한다.
- `typecheck`, `lint`, `git diff --check c2caa45` 통과. E2E 도중 린트가 임시 trace HTML을 읽고 실패해 종료 후 같은 명령으로 재검사했다. 최종 실행 계정 13개·샵 13개·예약 46개 정리 후 잔존 0, 종료 전 DB에서 시험 계정·샵과 전체 예약·점유 모두 0을 확인했다. `db:stop` 후 프로젝트 컨테이너 0개, 기존 로컬 볼륨은 보존했다.
- [ci/validation 검증 이력](https://github.com/tjwls04/teum-booking/actions/workflows/ci.yml?query=branch%3Aci%2Fvalidation)에서 푸시한 커밋의 app·database·e2e를 확인한다. 실행별 결과는 저장소 외부 비교 보고서에 함께 기록한다.

## 2026-12-17 · S7-7B iPhone Safari 실기기 검증 준비

- `ci/validation`의 로컬·원격 추적 기준 `6e7e442`를 별도 임시 폴더에 추출하고 설치된 의존성 사본을 사용했다. 제품 파일과 환경 설정을 바꾸지 않았다. 실행 도구와 고객·사업자 체크리스트는 저장소 밖 `../teum-S7-7B-20261217/`에 보관한다.
- 프로덕션 빌드의 Secure 쿠키와 예약 API의 동일 출처 검사를 유지하기 위해 맥의 Wi-Fi IPv4에 HTTPS 8443만 열고 Next.js는 임시 루프백 포트에 두었다. 맥과 지정한 아이폰 주소로 제한하고 브라우저별 연결 번호를 사용한다. 사용자가 승인한 전용 인증서 방식으로 발급용 개인키는 발급 직후 폐기한다. 기기에서의 설치와 신뢰는 사용자가 직접 수행한다.
- Docker 실제 게시 포트를 확인했다. 전용 로컬 Supabase API·DB·Studio·메일함 54321~54324는 IPv4·IPv6 루프백에만 게시됐고 별도 관리 포트는 외부에 게시되지 않았다. 운영 DB·외부 푸시·실제 송금·신규 설치·배포는 사용하지 않았다.
- 맥 내부 예행에서 27개 페이지 빌드, HTTPS 검증, 합성 계정 로그인 303과 Secure·HttpOnly·SameSite=Lax, 사업자 홈, 공개 시술 2개, 시간 조회, 타 출처 거절을 확인했다. 예행 계정·샵·예약 각 1건 정리 후 잔존 0과 전용 스택 종료를 확인했다.
- 별도 Terminal 자동 시작은 실행을 확인하지 못해 대화형으로 직접 시작했다. Wi-Fi 주소에서 동일한 자체 검사를 통과하고 맥에서 TLS 검증과 연결 화면 HTTP 200을 확인했다. 실기기용 세션은 검증을 위해 유지하며 90분 후 자동 종료한다. 수동 종료는 stop.command, 중단 후 정리는 cleanup.command를 사용한다. 사용자는 아이폰의 임시 인증서 프로파일도 삭제한다.
- 미검증은 아이폰에서의 실제 네트워크 연결·인증서 신뢰·로그인, 고객 예약, 사업자 입금 확인, 키보드·하단 안전 영역·회전·확대·VoiceOver, 현재 실기기 세션의 최종 정리다. 실기기 결과는 별도로 기록한다.

## 2026-12-18 · S7-8A 실기기 피드백 기반 UX 개선

- S7-7B 준비 기록을 이어서 작업했다. 시작 시 로컬·원격 추적 `ci/validation`은 `6e7e442`였고, GitHub 공개 API에서도 같은 최신 SHA의 앱·DB·E2E 성공을 확인했다. [기준 CI](https://github.com/tjwls04/teum-booking/actions/runs/50036735191)
- 기준 커밋의 Chromium·WebKit에서 더보기의 샵 정보가 `/dashboard#shop-info`, 저장 성공이 `/dashboard`로 이어지는 것을 재현했다. 레이아웃 높이 844px에서 보이는 높이만 430px로 만든 검사에서는 기존 예약 제출 영역과 관리 하단 메뉴가 보이는 범위 밖에 남았다. 수정 후 두 브라우저에서 샵 정보의 탐색·저장 경로는 `/dashboard/shop`이며, 같은 조건에서 확인 단계의 고정 제출 영역은 없고 관리 메뉴는 접혔다.
- 고객은 방문 날짜·시간과 총 시술 금액·입금할 예약금을 확인 화면 상단에서 확인한다. 입력 오류는 해당 필드에 표시하고 시간 충돌이나 재조회 실패에는 화면 내 안내로 초점을 옮긴다. 전화번호 검증, 필수 안내와 동의, 조건 변경 재동의, 같은 요청 복구는 기존 기준을 적용했다. 홈은 확인할 입금과 오늘 일정 위주로 정리했고, 고객과 관리 화면의 입금·예약 상태 문구를 정리했다. 고객 예약 찾기는 S7-9 요구사항에 기록했다.
- Chromium과 WebKit에서 320·360·390·412·768·1440px의 시술·일정, 확인, 입금 안내, 홈, 샵 정보와 390px 모의 키보드를 비교했다. 가로 넘침, 주요 버튼의 44px 터치 영역과 중앙 가림, 하단 메뉴 복귀, 폼의 저장·접근 경로를 검사했다. 전후 PNG 128장과 안전 영역 모의 검사 PNG 4장, HTML 보고서는 저장소 밖 `../teum-S7-8A-20261218/index.html`에 있다. 캡처 자동화는 영구 E2E 수에 포함하지 않는다.
- 로컬 SQL 회귀 9개 롤백, 동시성 55건, Vitest UTC·Asia/Seoul 각 21파일·784건을 확인했다. 실제 아이폰 Safari의 키보드, 노치·홈 인디케이터, 회전 및 VoiceOver는 사용자 재검증 전까지 미실행이다. 브라우저 모사는 실제 기기 환경의 판정으로 사용하지 않는다.
- 시각·문구 기준은 [DESIGN](DESIGN.md), 진행 순서와 S7-9는 [USER_FLOW](USER_FLOW.md), 테스트 케이스는 [TEST_PLAN](TEST_PLAN.md#s7-8a-실기기-피드백-회귀), 결정 이유는 [DECISIONS](DECISIONS.md)에 남겼다. 비공개 `../teum-knowledge`에는 모바일 입력 화면에서 제출을 문서 흐름에 두는 결정과 WebKit 네이티브 선택 상자 점검 사례를 반영할 만하다. 독립 검토용 변경은 작업 트리에 남겼다.

- WebKit의 관리 일정에서 네이티브 선택 상자가 24px로 줄어드는 것을 재현했다. 선택의 동작은 유지하면서 표시 높이를 52px로 맞췄다. WebKit 키보드 검사는 링크까지 순회하는 macOS Option+Tab으로 실행해 등가 조작을 확인했다. [Safari 조작 방식](https://support.apple.com/guide/safari/keyboard-shortcuts-and-gestures-cpsh003/mac)
- Chromium에서 세로 390×844px의 상단 47px·하단 34px와 가로 844×390px의 좌우 59px·하단 21px를 지정했다. 처음에는 가로 모드 고객 예약 제목과 다음 버튼이 안전 영역 검사를 통과하지 못했다. 넓은 고객 화면에도 좌우 여백을 적용하고 가로로 낮은 화면에는 하단 다음 버튼을 유지한 뒤 제목·주요 동작의 경계를 재검증했다. [WebKit 안전 영역](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)
- 두 엔진을 한 실행으로 돌렸을 때 E2E-29가 같은 이름으로 계정을 두 번 만들어 실패했다. 워커 번호를 합성 계정·샵 이름에 포함해 프로젝트끼리 격리했다. 데이터 정합성이나 화면 단언은 같은 조건으로 재실행했다.
- 최종 통합 실행에서 Chromium 50건과 WebKit 50건, 전후 비교 검사 2건이 모두 통과했다(102건). 모의 안전 영역 검사는 별도 1건 통과했다. `typecheck`·`lint`·`git diff --check`와 CI 방식의 가짜 설정을 사용한 `build`(28개 생성)에 성공했다. 보고서의 PNG 132개 링크와 아이폰 재검증 체크리스트 파일을 확인했다.
- 최종 E2E에서 생성한 계정 26개·샵 26개·예약 96개를 삭제하고 실행 접두사 잔존 0건을 확인했다. 종료 전 전체 로컬 집계는 계정 1개, 샵·예약·점유·차단 각 0건이었다. 별도 계정의 생성 경위는 이번 작업에서 확인하지 않았다. 전용 스택을 종료했고 프로젝트 컨테이너는 0개다. Git 커밋·푸시·main 병합, 운영 DB 변경, 배포는 실행하지 않았다.

## 2026-12-18 · S7-8A 독립 검토 CONDITIONAL PASS 보완

- 시작 시 `ci/validation`의 HEAD는 `6e7e442`였다. 기존 미커밋 48개 파일의 해시가 독립 검토용 사본과 모두 일치했다. 이전 S7-8A와 실기기 준비 기록을 보존했다. 이번 보완은 화면, 테스트와 문서에 한정했다. 서버 액션, DB, 예약 조건 및 동의 검증은 그대로다. 내 예약 찾기는 S7-9에 남겨 두었다.
- 수정 전 E2E-44~47을 Chromium과 WebKit에서 실행했다. 각 엔진에서 중복 주소 거절 후 성공 안내 1개 잔존, 확대와 키보드 동시 사용 시 메뉴 노출, 확인 단계의 소요 시간 누락, 재조회 실패 시 재시도 버튼의 초점 유실을 재현했다. 추가 검사에서 브라우저 필수 입력 검사가 제출을 막아도 성공 안내가 남고, 샵 정보 재조회 성공 뒤에도 초점이 사라지는 것을 확인했다.
- 샵 정보의 성공 안내는 URL, 오류는 폼 상태를 각각 읽고 있었다. 저장 버전별로 폼에서 결과를 함께 표시한다. 새 제출이나 브라우저 입력 검사가 실패하면 이전 성공 표시와 URL의 saved 값을 지운다. 서버가 거절한 값은 편집할 수 있게 남기고 마지막 저장 이름·주소와 링크를 구분한다.
- 확대 배율이 1.05를 넘으면 키보드 검사를 건너뛰던 조건을 제거했다. 보이는 높이에 배율을 곱한 뒤 레이아웃과 비교한다. 390×844px에서 1.2배·2배 확대만 한 상태, 키보드 380px 표시, 입력 초점을 유지한 채 닫기를 각각 모사했다.
- 시술 시간과 시술 뒤 샵이 다음 예약을 위해 쓰는 준비 시간을 별도로 표시한다. 준비 0분은 생략한다. 예약 조건 재시도 중 사라지는 버튼에서 방문 시간 제목으로 초점을 옮기고, 실패하면 해당 재시도 버튼으로 돌린다. 사용자가 이미 다른 곳으로 이동했다면 초점을 가져오지 않는다.
- 두 예약 요약에서 직계 문단이 없음을 확인하고 미사용 `.review > p` 규칙을 제거했다. PostCSS로 파싱한 해당 선택자는 수정 전 1개, 수정 후 0개다. [회귀 시나리오와 CSS 확인 명령](TEST_PLAN.md#s7-8a-독립-검토-후속-회귀)에 E2E-44~48을 기록했다.

### S7-7B Safari ‘보안 안 됨’ 조사

- 기존 실행 도구는 아이폰 접속에 HTTPS 8443과 최소 TLS 1.2를 사용한다. HTTP는 맥 내부 루프백의 Next.js 연결에 쓰인다. 시작 때마다 임시 발급자와 현재 Wi-Fi IP용 서버 인증서가 바뀐다. 서버 인증서 유효 기간은 24시간, 세션은 90분이다.
- 동일 발급 스크립트를 격리된 임시 디렉터리에서 루프백 주소로 실행했다. 기기용 인증서와 발급자 지문 일치, 서명과 IP 일치를 확인했다. 다른 IP는 일치하지 않았고, 전용 발급자를 지정한 서버 인증서 검증은 성공했다. 발급자 미지정은 검증 오류 20, 25시간 뒤 모사는 만료 오류 10이었다. 테스트 키는 임시 디렉터리와 함께 폐기했다. 기기·시스템 신뢰 설정은 바꾸지 않았고 LAN 세션을 열지 않았다.
- [Apple의 경고 사유](https://support.apple.com/ko-kr/102279)와 [수동 설치 인증서의 신뢰 조건](https://support.apple.com/ko-kr/102390)을 대조했다. 당시 아이폰의 실제 접속 주소, 인증서 세부 정보와 신뢰 상태가 없어 원인은 미확정이다. 재검증 시 해당 세션의 HTTPS 주소·IP, 발급자 지문과 기기 신뢰 상태를 먼저 대조한다. 경고가 남으면 로그인하거나 정보를 입력하지 않는다. 경고 무시나 보안 설정 완화는 하지 않는다.

### 보완 후 검증과 재검토 범위

- `npm run typecheck`, `npm run lint`, 관련 단위 테스트 6파일 206건, E2E 실행기가 수행한 Next.js 프로덕션 빌드(28/28), `git diff --check` 통과. 단위 테스트 대상은 booking-client·types와 dashboard-actions·settings·overview·setup이다.
- 로컬 Supabase와 임시 Playwright 설정으로 Chromium 55건과 WebKit 55건, 총 110건을 통과했다. 각 엔진의 데스크톱 50건에 모바일 에뮬레이션 5건을 더한 수치다. 최종 실행의 시험 계정 28개, 샵 28개, 예약 92개 정리 후 실행 접두사 잔존 0건을 확인했다. 로컬 스택을 종료하고 컨테이너 0개를 확인했다. 기존 볼륨은 보존했다. 서버·DB 로직 변경이 없어 앞서 통과한 전체 SQL·동시성 검사는 반복하지 않았다.
- 실제 아이폰 Safari의 경고 원인, 두 손가락 확대·키보드 표시 및 닫기, 하단 안전 영역·회전과 VoiceOver는 미검증이다. 실기기에서 경고 없이 연결된 뒤 샵 주소를 편집하며 확대·키보드 종료 후 메뉴 복귀, 중복 주소 실패 뒤 마지막 저장 주소, 예약 확인의 시술·샵 준비 시간 구분을 확인한다.
- 독립 재검토용으로 기존 48개 파일과 이번에 추가 수정한 공용 폼 `app/dashboard/settings-form.tsx`를 미커밋 상태로 남겼다. 기준은 검토 직전의 미커밋 사본이며 보완분만 담은 패치는 저장소 밖 `../teum-S7-8A-20261218/review-fixes.patch`다. 커밋·푸시·main 병합·운영 DB 변경·배포는 하지 않았다.

## 2026-12-18 · S7-8A 교차 독립 재검토 최종 보완

- `ci/validation` HEAD `6e7e442`에서 기존 49개 미커밋 파일을 보존했다. 이번에 추가로 수정한 경로는 `lib/dashboard/settings.ts`다. 이전 보완 패치에는 이번 변경이 포함되지 않는다.
- [E2E-49~51](TEST_PLAN.md#s7-8a-교차-재검토-후속-회귀)을 수정 전에 Chromium과 WebKit에서 실행했다. 두 엔진 모두 N-2와 N-3를 재현했고 공용 폼의 오류 전환 검사는 통과했다.
- N-2는 이전 조건으로 시간 재시도가 실패한 뒤 새 조건이 도착하는 순서에서 발생했다. 재시도 버튼이 사라지는 순간 그 버튼에 초점이 있을 때만 방문 시간 제목으로 옮긴다. 시간 제목이 없으면 예약 화면 제목을 사용한다.
- N-3는 기존 샵 수정에서 받은 r4_stale을 별도 충돌로 표시한다. 화면에 작성한 값은 남겨 두고 상단의 오래된 이름과 열기 링크, 복사할 주소, 이전 저장 정보 요약을 숨긴다. 같은 버전으로는 저장할 수 없어 버튼을 비활성화하고 필요한 입력을 복사한 후 새로고침하도록 안내한다. 새로고침하면 미저장 입력은 사라진다. 두 탭 검사에서 먼저 저장한 값이 유지됐다. RPC와 리비전 검사는 유지했고 실시간 동기화는 추가하지 않았다.
- 공용 폼은 제출 중 이전 실패를 숨기고 aria-busy와 버튼 비활성화로 진행 중임을 표시한다. 실패하면 즉시 수정이 필요한 오류가 한 번에 한 건만 나타나므로 기존 role="alert"를 유지했다. 같은 오류를 두 번 받는 경우까지 확인했다. 다른 설정의 동작은 바꾸지 않았다.
- 관련 단위 테스트 4파일 195건, typecheck, lint, E2E 실행기의 프로덕션 빌드 28/28, git diff --check 통과. Chromium과 WebKit 각각 16건 통과(03·25·26 두 경우·33·35·37·38·39·41·44·47~51). 최종 시험 계정 16개·샵 16개·예약 18개 정리 후 실행 접두사 잔존 0건, 로컬 스택 종료와 볼륨 보존을 확인했다. 전체 SQL·동시성 검사는 반복하지 않았다.
- S7-10 실기기 검증으로 N-1 확대 시 과도한 keyboard-space, Safari 인증서 경고 원인, 회전 시 viewport 갱신 시차, 안전 영역, VoiceOver 오류 낭독과 초점 이동을 남긴다. 실제 아이폰은 미검증이다. 커밋·푸시·병합·운영 DB 접근·배포 없이 검토 가능한 작업 트리로 남겼다.

## 2026-12-18 · S7-8B 예약·입금 안내와 용어 일관성

- 시작 시 `ci/validation` HEAD는 `0638d87`이었고 변경 파일이 없었다. 고객 화면은 신청과 계좌 안내, 설정된 기한과 예약 시작 전까지의 입금·알림, 샵 확인 후 확정을 순서대로 안내한다. 기한이 0분인 취소 안내의 반복 문장을 줄였다. 입금 및 알림 기한이 좁은 고객 화면에서 세 줄로 나뉘어 420px 이하에서 날짜와 시간을 라벨 아래에 표시했다. 고객 개인 예약 확인 링크와 샵 공개 링크의 복사 문구를 구분했다.
- 예약 상태는 ‘확정 대기’, 고객의 알림 전후는 ‘입금 알림 대기’와 ‘고객 입금 알림’, 샵의 확인 목록은 ‘확인할 입금’으로 구분했다. 랜딩 미리보기·정책·예약금 관리·일정·알림에도 적용했다. 알림 오류는 서비스 미설정, 보안 연결, 미지원, 권한 거부·미결정, 초기화 실패 및 재시도 상황별로 구분했다.
- 기존 SQL에서 종료 후 알림은 입금 상태가 그대로인 채 이벤트로 기록되는 것을 확인했다. 따라서 취소·만료 건에서 알림이 없다고 단정하지 않는다. 확인 전에는 ‘입금 미확인’, 상세 이력에 종료 후 알림이 있으면 해당 사실을 표시한다. E2E-52로 뒤늦은 알림과 점유 해제 유지를 확인했다. 차이 기록과 확인된 입금액을 구분하고, 입금 확인을 마친 종료 건에서만 서버가 반환한 환불 차감 후 금액을 표시한다. 상태 코드·API·DB·금전 처리·동의 검증은 유지했다.
- 기존 58건을 두 브라우저에서 실행해 116건 통과 후 종료 후 알림 검사를 추가했다. 첫 별도 캡처에서 저장 후 사라지는 입금 기록 입력란을 계속 찾던 검사 2건이 실패했다. 실제로 열린 입력 폼이 남지 않는지 검사하고 새 입금 확인 상태와 환불 결과를 대조하도록 캡처 스크립트를 고쳤다. 제품 테스트의 상태·금액·이벤트·점유 단언은 유지했다.
- 최종 단위 21파일 785건, typecheck·lint, E2E 실행기의 Next.js 프로덕션 빌드 28/28, git diff --check 통과. Chromium·WebKit 각각 59건(데스크톱 54건, 모바일 에뮬레이션 5건)과 캡처용 검사 각 2건까지 합계 122건 통과했다. 320×640, 390×844, 1440×900에서 가로 넘침과 주요 문구·조작 대상 가림을 점검했다. 예약금 안내는 30분 설정과 60분 설정을 확인했다. 전체 SQL·동시성 테스트는 반복하지 않았다.
- 외부 보고서 `../teum-S7-8B-20261218/index.html`에 변경 후 화면 168장과 문구 대조 46건을 수록했다. 기기 알림 오류 42장은 실제 컴포넌트에 브라우저 동작을 모사한 결과다. 최종 로컬 실행의 계정 32개·샵 32개·예약 98개 정리 후 해당 실행 잔존 0건, 스택 종료와 볼륨 보존을 확인했다. 실송금·환불·외부 알림 수신은 미검증이다.
- S7-9 예약 찾기와 S7-10 실제 아이폰 확인은 이번 범위에서 제외했다. 실제 아이폰에서는 긴 기한과 알림 안내의 가독성, 확대·회전·키보드·안전 영역·VoiceOver 및 Safari 인증서 경고를 확인한다. 커밋·푸시·병합·운영 DB 접근·배포와 Knowledge Base 갱신은 하지 않았다.

### 2026-12-18 · S7-8B 교차 검토 최종 보완

- F1. E2E-52에서 취소 직후 점유 해제를 확인하고 같은 시간에 교체 예약을 만들었다. 늦은 알림 뒤 원본의 cancelled / awaiting_transfer / review_needed와 deposit_reported_late 이벤트, 빈 점유를 DB에서 확인한다. 교체 예약의 확정 상태·조회한 필드와 15분 점유 3칸을 전후 대조한다.
- 임시 디렉터리에서 Chromium으로 실제 로컬 DB 조회 결과에만 변이를 주입했다. 원본 재개, reported 전환, 후속 확인 누락, 원본 점유 복원, 이벤트 누락, 교체 예약 취소, 교체 점유 1칸 해제 모두 목표 단언에서 실패했다(7/7 검출). 변이 코드는 작업 트리에 없으며 RPC·DB·정책·만료 로직을 바꾸지 않았다.
- F2·F3·F6. 고객 제목을 ‘예약금을 입금해 주세요’로 바꾸고 입금한 고객에게 ‘입금 알리기’ 버튼을 안내한다. 설정 시간보다 예약 시작이 빠르면 입금과 알림 모두 시작 전에 마치도록 명시했다. 관리 상태 ‘입금 알림 대기’는 유지한다. 접수 후 고객 화면이 행동 기한을 숨기는 기존 동작과 DB 기한 보존을 검사했다. 관리 목록에서는 접수 후 기한을 숨기고 예약·예약금 상세는 기존 기한에 ‘(기록)’을 붙였다. F7 관련 테스트 제목과 주석도 정리했다.
- 단위 21파일 790건, typecheck, lint, E2E 실행기 Next.js 프로덕션 빌드 28/28, git diff --check 통과. Chromium·WebKit 각각 관련 E2E 13건과 별도 화면 검사 1건 통과. 변이 검사와 테스트 문구 정리 후 두 브라우저에서 E2E-24·34·52 정상 대조 6건도 통과했다. 매 실행 전용 데이터 잔존 0건, 로컬 스택 종료 및 볼륨 보존. 전체 SQL·동시성은 반복하지 않았다.
- 320×640·390×844에서 가로 넘침과 주요 대상 가림을 검사했다. 320px 예약 상세의 기한 날짜는 세 줄에 걸쳐 모두 보인다. 최종 보완 화면 48장은 기존 외부 보고서와 별도로 `../teum-S7-8B-20261218/final-review/index.html`에 보관했다.
- F4 목록과 상세의 이벤트 정보 차이를 수용했다. F5 실제 아이폰의 고객 입금 알림·예약 만료·종료 후 입금 알림 본문 3종 수신은 S7-10으로 보류한다. Safari 인증서와 세션, 확대 시 하단 여백, 키보드 종료·회전 시차, 안전 영역, VoiceOver 및 긴 문구 가독성도 실기기 미검증이다. Knowledge Base 갱신은 S7 전체 완료 후 진행한다.

## 2026-12-19 · S7-9C 내 예약 찾기 요구사항과 설계 확정

- 시작 기준은 `ci/validation`의 `e259475`였고 미커밋 변경은 없었다. AGENTS와 AI_WORKFLOW, 기존 고객 예약 화면·API·RPC·권한·복구 규칙을 대조했다. S7-9A 별도 원문은 저장소에서 확인되지 않아 사용자가 전달한 S7-9C 최종 결정문과 대화의 S7-9B 분석을 적용했다.
- [PRD](PRD.md#8-내-예약-찾기), [고객 흐름](USER_FLOW.md#내-예약-찾기), [디자인](DESIGN.md)에 신청 직전 확인창, 샵별 찾기와 복귀, 개인 링크와 공통 안내 복사, 인증 후 목록·상세·조회 종료를 구분했다. 기존 두 단계와 원래 요청 복구는 유지한다.
- [예약 규칙](BOOKING_RULES.md#10-예약-찾기-규칙), [구조](ARCHITECTURE.md#9-예약-찾기-설계), [결정](DECISIONS.md#s7-9c-예약-찾기-결정)에 온라인 예약의 상태별 30일 경계, 번호 소유 관련 잔여 위험 수용, 고정 세션·개별 권한과 비용 상한을 기록했다. 최종 결정에 따라 새로고침해도 최초 인증 후 30분까지 조회를 유지하고 공통 안내에는 개별 식별자를 넣지 않는다.
- [로드맵](ROADMAP.md#s7-9-내-예약-찾기)에 C~J의 의존성과 독립 검토 시점을, [테스트 계획](TEST_PLAN.md#s7-9c-예약-찾기-인수-기준)에 기존 분석 40건과 추가 17건을 기록했다. S7-10 실제 아이폰과 푸시 3종은 유지한다.
- **검증 범위** — 문서 변경 범위·추가한 내부 링크와 표 구조·FIND-01~57 연속성 및 중복·단계 순서·정책 수치와 비용 산식을 정적으로 확인하고 `git diff --check`를 통과했다. 기능 구현, 제품 테스트·빌드, DB·운영 환경 확인, 가입·SMS 실발송·정산, 커밋·푸시·배포와 Knowledge Base 갱신은 하지 않았다.
- **후속 확인** — 이번 문서화에 남은 사용자 결정은 없다. D 이후 구현은 별도 작업이다. 사업자등록 전에는 J를 보류하고 모의 공급자로 개발한다. 실제 연동 전 최신 요금·자격·서류·개인정보 조건과 별도 승인을 확인해야 한다. S7 전체 완료 후 비공개 지식 기록에 번호 소유의 한계와 기존 개인 링크 보존 이유를 반영할 만하다.

### 2026-12-19 · S7-9C 독립 설계 검토 후 보완

- 시작은 `ci/validation`의 `e259475`와 미커밋 문서 9개(+308/−6)였다. 기존 작업 위에서 사용자가 제공한 Claude Opus 원문 전체(CONDITIONAL PASS)와 DR-01~15 최종 지시를 코드에 대조했다. [항목별 결정과 대안](DECISIONS.md#2026-12-19--s7-9c-독립-설계-검토-후-최종-보완)을 기록했다.
- 생성·취소·입금·정정·만료의 잠금, 신원 컬럼 쓰기 경로, 이름 정규화, API와 IP 처리, 네이티브 dialog, 설치된 Next.js의 after, E2E 실행기와 Playwright 설정을 읽었다. 초기 D 선행 지적 네 건에 대해 적격 예약만 발송·예산 확보, 전역 한도 격리, 잠금 순서, 늦은 취소의 종료 기준을 명시했다. 실제 발송 전 운영 비노출, 쿠키와 탭 복구, 모의 환경 격리도 보완했다.
- [FIND 인수 기준](TEST_PLAN.md#s7-9c-예약-찾기-인수-기준)에서 08은 대체, 29는 해당 변경 기능 도입까지 보류하고 58~69를 추가했다. 자체 검증은 유지하고 독립 검토는 네 시점으로 조정했다. S7-10은 J와 분리한다.
- **정적 확인** — 기존 9개 문서의 변경 범위, 새 내부 링크·표, DR-01~15와 FIND-01~69의 번호·변경 구분, 단계 순서와 주요 정책 문구를 대조하고 `git diff --check`를 통과했다. 기능 구현·빌드·테스트·DB 접속·환경변수 열람·외부 호출·실수신·청구 확인·재심은 하지 않았다. 커밋·푸시·배포와 Knowledge Base 갱신도 하지 않았다.
- **미검증** — 실제 응답 시간 편차, after 중단, 브라우저별 Secure 쿠키·뒤로 가기, 병렬 테스트 격리와 DB 교착은 향후 검증 대상이다. J의 외부 이용 조건과 별도 승인은 보류한다. 향후 비공개 기록에 발송 남용 방지와 운영·모의 환경 분리 교훈을 반영할 만하다.

## 2026-12-19 · S7-9D 예약 찾기 PostgreSQL 기반 (d7143e7)

- **D-1** — `20261219010000_lookup_foundation.sql`, `lookup_eligibility.sql`에 기존 정규화·온라인 후보 인덱스·최초 취소와 720시간 판정을 추가했다. 승인 범위의 검증 경계는 SQL 판정·서버 RPC·실제 역할·독립 연결이다. `scripts/{lookup-test-stack,local-test-db,test-db}.mjs`와 package.json으로 매 실행 새 루프백 Supabase DB를 준비했다. PG 17.12에서 미구현 3F000 확인 후 기존 9+신규 1개 롤백 통과, 전용 자원 잔존 0. 다음은 D-2 저장 제약·RLS, 이후 실제 원장과 조합 검증.

- **D-2** — 기반 SQL에 비공개 테이블 9개와 제약·RLS를 추가했다. 인입 승인과 비교값의 1회 사용을 보장하기 위해 tickets를 단기 요청 이력과 분리하고 같은 고객의 신원 스냅샷은 세션당 한 번 저장한다. `lookup_security_cleanup.sql` 및 SQL 실행기에 ACL·예산 상한 검사를 추가해 미구현 42P01 확인 후 11/11 통과, 잔존 0. 다음은 D-3 요청·승인·발송권과 실제 RPC 권한 검증.

- **D-3** — `20261219020000_lookup_admission.sql`, `lookup_{fixture,admission}.sql`, `scripts/test-db.mjs`에 IP 티켓과 비교값, 요청키·제한·서울 일월 승인, 발송권과 결과 기록을 추가했다. 함수 미구현 42883 확인 후 12/12 롤백 통과. 일치 2건에 발송 시도 1개, 불일치 0개와 중복·불확실 결과를 검사했다. 잔존 0. 다음은 D-4 실패 누적·일회 소비·세션 권한, D-6에서 전역 잠금 측정.

- **D-4** — `20261219030000_lookup_access.sql`, `lookup_{access,admission}.sql` 및 SQL 실행기에 티켓 비교값, 실패 누적·소비, 브라우저별 세션 교체와 권한·폐기 검사를 추가했다. 미구현 42883 후 실제 제약 실패로 예산·소비 롤백 확인. 테스트의 열 이름 충돌과 동일 문장 스냅샷을 분리해 13/13 통과, 잔존 0. 서버 고정 시간 비교는 E 미검증. 다음은 D-5 정리·집계와 역할 검증.

- **D-5** — access SQL에 관리자 전용 배치 정리·재대조·키 버전 전환을, security_cleanup SQL에 실제 역할·RLS·보존·재실행 검사를 추가했다. 미구현 42883 후 신규 4개 통과. 기존 customer_cancel 종료 문구 누락으로 한 차례 전체 실패했고 단언 변경 없이 새 스택에서 13/13, 자원 잔존 0을 확인했다. 원인은 미확정이다. 운영 Cron 미등록. 다음 D-6에서 독립 연결과 타 샵 지연을 측정한다.

- **D-6** — `lookup-concurrency.test.mjs`, `concurrency-session.mjs`, `lookup-test-stack.mjs`, `concurrency/lookup_cleanup.sql`, admission SQL과 검증 파일, package.json·CI의 전용 검증을 연결했다. A샵 잠금 뒤 B샵이 커밋·롤백 모두 503ms 이상 대기하는 결함을 재현했다. 샵 행을 SKIP LOCKED로 시도하고 경합이면 승인 하위 트랜잭션 전체를 되돌린다. 다른 결함으로 실코드 5번째 오답의 미커밋 차단을 놓쳐 25/26이었다. 번호 행 잠금 후 평가로 고쳤다. PG17.12 독립 2스택 동시 실행 결과 각 SQL 13/13·경합 26/26, A 4~5ms·B 5~6ms, 교착·시간 초과·잔존 0. 기존 경합도 별도 55/55. 다음 D-7은 최종 회귀 재실행과 계약·운영 경계 문서화다.

- **D-7** — README, ARCHITECTURE §10, DECISIONS, ROADMAP, TEST_PLAN과 이 기록에 계약·실행 순서·한계·FIND 범위를 반영하고 E2E 실행기의 최소 마이그레이션 수를 14개로 맞췄다. typecheck·lint 통과, test:unit:tz는 UTC·Asia/Seoul 각각 21파일 790/790이다. 첫 샌드박스 빌드는 5분 이상 진전이 없어 해당 프로세스만 종료했다. CI와 같은 가짜 공개 설정으로 로컬 재실행해 build 통과(28/28). git diff --check 및 신규 파일 공백 검사를 통과했다.
- **최종 DB 검증** — 12월 19일 서울 기준 16:16 독립 스택 2개 병렬 실행 후 16:18에 전용 스택으로 반복했다. 두 최종 실행 모두 기존 SQL 9+신규 SQL 4개가 롤백 통과했다. 기존 경합 55/55, 신규 경합 26/26 통과(실패·건너뜀 0). 기존 고객 코드 변경이 없어 E2E 미실행. 테스트 전용 데이터와 Docker 자원 잔존 0, 기존 볼륨 4개 유지. 운영·원격 DB, 실제 SMS, Cron 등록, 커밋·푸시·배포, Knowledge Base 변경은 없다.
- **다음 시작 지점** — E에서 [서버 계약](ARCHITECTURE.md#10-s7-9d-db-구현과-e-인계)의 실제 HMAC·bytea 전달·요청키 수명과 IP·응답 후 모의 송신을 검증한다. 실시간 월 경계, 대규모 인덱스 적용 비용, 실제 브라우저·운영 로그·정리 경보는 미검증이다. D+E 독립 검토 전 F로 넘어가지 않는다. 사용자는 E 인계 전 티켓·재판정·키 전환 방식을 검토할 수 있다. 전역 잠금과 번호 차단 경합의 교훈은 향후 비공개 기록 후보로 남긴다.

### 2026-12-19 · S7-9D 로컬 커밋 전 추가 검증

- **범위** — `ci/validation`의 S7-9C 커밋 `d7143e7`과 기존 마이그레이션 11개를 보존했다. 신규 3개를 포함한 14개 적용을 전용 로컬 Supabase에서 확인했다. 기존 볼륨을 쓰지 않도록 임시 복사본과 별도 프로젝트·포트를 사용했다.
- **Chromium 전체** — 두 차례 각각 58건 통과·1건 실패했다. E2E-22에서 직접 SQL을 실행하는 Playwright 워커에 격리 DB 선택이 전달되지 않았다. 임시 복사본에서 모듈을 로드할 때 각 프로세스가 같은 전용 대상을 선택하게 한 뒤 59/59 통과했다(데스크톱 54, 모바일 5, 시나리오 ID 52개, 누락 0). 테스트·기대값과 프로젝트·컨테이너·루프백 검사는 유지했다. 이 임시 설정은 커밋에 넣지 않았다. 마지막 실행에서 계정 15개·샵 15개·예약 48개를 정리했다. 세 실행 모두 데이터와 전용 Docker 자원 잔존 0, 기존 볼륨 4개 유지.
- **D-5 고객 취소 SQL** — 기존 SQL·단언과 실행기 입력은 동일했다. `spawnSync`가 docker exec와 psql의 출력을 수집한 후 종료 상태를 먼저 검사한다(ON_ERROR_STOP, 60초 제한). 상태 0이어도 끝에 ROLLBACK과 정확한 성공 문구가 없으면 전체 실패다. 변경 전후 실행기 각각에 모의 결과 7종을 주입해 정상 1건만 성공하고 문구 누락·롤백 누락·잘림·뒤에 추가 출력·비정상 종료·시간 초과는 모두 종료 코드 1임을 확인했다. 별도 로컬 자식 프로세스에서도 지연 출력 수집과 시간 초과 분기를 확인했다. 최초 기록은 상태 0과 출력 끝 불일치까지만 입증한다. 원본 출력이 없어 원인은 미확정이며 재발 가능성이 남는다. 판정 코드는 그대로 유지했다.
- **CI 정적 검토** — app·database·e2e는 별도 러너를 유지한다. database의 기존 SQL 9개와 경합 55건 다음에 전용 스택으로 SQL 9+4개와 신규 경합 26건을 실행한다. 기존 파이프라인의 실패 코드 전달과 항상 실행하는 정리, 신규 실행기의 SQL 실패 시 중단·경합 결과 전달·종료 시 자원 검사 및 출력 제한을 확인했다. 강제 종료 시 정리는 보장되지 않는다. 원격 CI는 실행하지 않았다.
- **인계** — D-7의 빌드·단위·DB 통과 수치는 이전 실행 기록이다. 이번에는 Chromium과 종료 판정 확인, 문서·코드 대조와 스테이징된 23개 파일의 공백·민감정보·생성물 검사를 수행했다. 다음은 E의 서버 계약 검증이다. F 전에 D+E 독립 검토에서 티켓·세대와 고정 시간 비교, 오답 커밋, 재시도와 중복 차감, 발송권 획득 후 중단, 신뢰 IP와 비밀값 로그 차단을 확인한다. 실제 SMS·외부 인증·원격 DB·운영 공개는 이번 검증 범위에서 제외했다.

## 2026-12-20 · S7-9E OTP 서버와 격리 모의 발송 (ef7bcde)

- **E-1** — scripts/{disposable-stack,lookup-test-stack,local-test-db,e2e}.mjs, package.json, booking.spec.ts와 lookup-stack 단위 검증. 일회성 Supabase 설정과 컨테이너 ID를 워커까지 대조했다. 잘못된 선택 6/6 거절, test:e2e:isolated Chromium 59/59(45.5초), E2E-22 단언 유지. 계정 15·샵 15·예약 48 정리, 실행 자료·Docker 잔존 0. 다음은 E-2 바이트 계약과 PostgREST 실증.

- **E-2** — lib/booking-lookup/crypto.ts 및 booking-lookup-crypto 단위 4/4. OTP·세대·UTF-8·UUID·bytea·challenge·세션 검증값 검사. 실제 PostgREST 왕복은 전용 앱 연결 후 E-7에서 검증한다. 다음은 E-3 환경·요청 증명.

- **E-3** — security.ts, vitest.config.mts, 설정·보안 단위 22/22. 전용 실행 증명과 요청키, IP 정규화, prepare 분당 12회 프로세스 제한, 본문 검사를 추가했다. 별도 스택 두 개의 SQL 13개씩과 기존 경합 55/55·D 경합 26/26 통과, 각 자원 잔존 0. 다음은 E-4 승인·제한 및 E-5 실제 요청 경계 검증.

- **E-4** — lib/booking-lookup/server.ts와 기존 bookingClient의 선택적 목적지 고정. SDK 재시도 차단과 40001·retry 경우에만 최대 3회 재판정, 단위 5/5. 실제 한도·응답 비교는 통합 검증에 남긴다. 다음은 E-5 발송권과 모의 공급자.

- **E-5** — sms.ts와 scripts/lookup-sms-server.mjs. 응답 후 단일 발송권 획득·고정 루프백 POST·결과 분류와 IPC 기록을 연결했다. 서울 자정·만료와 EUC-KR 단문 왕복 단위 2/2. 다음은 E-6 세션 인계와 실제 모의 장애 검증.
- **E-6** — app/api/booking-lookup/[operation]/route.ts와 서버 검증·폐기. 인증 전 쿠키와 검증 문맥을 분리하고 오답도 소비 RPC에 전달한다. typecheck·lint 통과. 목록·조회 종료 제외. E-7에서 실제 HTTP, WebKit, 경합·장애·운영 차단과 전체 회귀를 확인한다.

- **E-7 회귀** — scripts/lookup-integration{,.test}.mjs, CI lookup 작업과 README·ARCHITECTURE·DECISIONS·ROADMAP·TEST_PLAN을 추가·갱신했다. 14개 마이그레이션 그대로 PG 17.12에서 SQL 13/13(기존 9+신규 4), 기존 경합 55/55, D 경합 26/26. D 전용 스택 반복도 13/13·26/26이다. typecheck·lint와 격리 앱 next build 통과. UTC·Asia/Seoul 각각 26파일 811/811(기존 790+신규 21). 신규 API 빌드에서 기존 Chromium 전체를 39.9초에 다시 59/59 통과했다. 계정 15·샵 15·예약 48 정리, 시험 데이터 및 전용 Docker 잔존 0. E-1과 E-7 결과를 중복 집계하지 않는다.
- **E-7 병렬 실행** — 같은 날 별도 임시 프로젝트 두 개에서 실제 PostgREST 바이트·challenge·티켓 소비와 재사용, 익명 거절, 번호 공통 오답·IPv6 제한, 재전송과 동시 검증, 예산 마지막 1회·롤백, 승인 직후 및 실제 모의 호출 중 앱 강제 종료, 결과 기록 실패, 늦은 거절과 키 교체를 확인했다. Chromium·WebKit 각각 일회성 로컬 HTTPS에서 동시 최초 탭·쿠키 속성·문맥 교체·소비 코드 재제출 거절을 확인했다. 운영 표식·설정 오류 차단, 모의 서버 종료 후 차단, 앱 출력·빌드 표식 검사 통과. 두 스택 모두 종료 코드 0과 전용 컨테이너·볼륨·네트워크 잔존 0을 확인했다.
- **접수 시간** — TLS 요청 시작부터 본문 수신, 준비 API 제외, 워밍업 한 쌍 제외, 일치·미일치 순서 교대, 각 셀 n=10, 단위 ms(중앙값/p95). 본문은 전부 202·260바이트, 동일 문구·필드·재전송/만료 간격 120초. 아래 병렬 실행 80개 표본의 중앙값 차이는 최대 1.5ms다. 지연 900ms가 응답에 그대로 더해지지 않았다. 소표본에서 p95는 최댓값이고 DB 부하·통신과 문자 수신 여부에 의한 추론은 남는다. 300ms 하한을 유지한다.

| 병렬 스택 | 일반 불일치 | 일반 일치 | 900ms 지연 불일치 | 900ms 지연 일치 |
| --- | --- | --- | --- | --- |
| A | 309.7/315.5 | 309.1/315.3 | 307.6/319.4 | 309.1/313.4 |
| B | 309.3/316.0 | 309.5/316.8 | 309.9/319.4 | 310.6/315.8 |

- **E-7 최종 단독 실행** — 오답·잠금 비교와 루프백 연결 거부를 추가한 test:lookup 종료 0, suite 검사 467회(독립 사례 수와 다름). 준비 확인 뒤 모의 리스너를 닫아 연결 거부를 재현했다. 실제 접수 0건·DB uncertain·차감 유지, 모의 재기동 후 동일 키로 추가 발송 0건이다. 종료 시 mock·Next·TLS 중단 및 Docker 잔존 0. 같은 방식으로 접수 각 n=10의 중앙값/p95는 일반 불일치 311.6/316.2, 일반 일치 311.9/317.1, 지연 불일치 312.7/316.5, 지연 일치 313.8/317.0ms였다. 세 쌍의 별도 흐름에서 1~4회 오답(각 n=12)은 일치 314.2/319.6, 불일치 315.7/319.7ms, 5회 잠금(각 n=3)은 일치 315.0/320.6, 불일치 317.8/320.7ms였다. 각각 400·429와 본문·크기가 동일했다.
- **인계** — git diff --check, 신규 14개 파일 공백, 변경 파일 키 패턴, 문서 경로·FIND 69개 매핑 검사 통과. 미검증은 원격 CI, 실제 Render 인입·로그·운영 부하·월 자정, 통신 단절 후 F 목록 복구, 실단말 및 SENS 수신·청구·Cron 감시다. 다음은 사용자 별도 요청에 따른 D+E 독립 검토 ①이며 최초 동시 쿠키 경쟁, 키/티켓·오답 커밋, 재판정·발송권과 중단, 비용·권한·로그 및 모의 환경 경계를 확인한다. 기존 DB 파일·의존성 변경, F 이후 구현, 실제 외부 인증·SMS·운영 DB 접근, 커밋·푸시·배포·비공개 지식 갱신은 없다.

## 2026-12-20 · S7-9D+E 독립 검토 ① 보완

- **기준**. ci/validation의 778d19f, 기존 C·D·E 3개 로컬 커밋, 시작 시 작업 트리 깨끗함. 사용자 전달 Opus 판정은 CONDITIONAL PASS(P0·P1 각 0, P2 1, P3 4). 이번 첨부에서 D+E 보고서 원문을 찾지 못해 요청 본문의 항목을 코드와 대조했다. 추가 권고의 완전성 확인과 독립 재검토는 남았다.
- **수정 전 재현**. 기존 앱과 14개 SQL의 격리 사본에서 번호 차단 새 요청, 동일 키 입력 충돌, 잠긴 흐름 재전송, OTP 버전 불일치가 모두 429였다. 새 SQL 검사 14개 중 3개가 기존 키 응답·무효 증명 응답·차단 전 승인 실행권에서 예상대로 실패했다. 수정 중 실행권 변경과 같은 문장의 조회가 이전 상태를 읽어 두 문장으로 분리했다.
- **R-01 B안**. 사용자 승인대로 [15번째 SQL](../supabase/migrations/20261220010000_lookup_review.sql)에서 번호 실패와 요청 한도를 분리했다. 차단 시 새 세대는 코드 없이 접수하며 차단 전 승인도 실행권 확정 전에 다시 검사한다. 정답도 실패로 커밋하고 번호 차단 연장과 신규 권한을 막는다. 합산 5번째 오답과 새 승인의 경합, 재전송·동일 키, 차단 중 추가 차감·시도·발송·세션·허용 예약 0건, 차단 종료 모의 후 정상 인증을 확인했다.
- **R-02·04**. 같은 SQL과 lib/booking-lookup/{server,security}.ts, app/api/booking-lookup/[operation]/route.ts에서 무효 상태와 일시 제한, 키·설정 중지를 구분했다. 네 요청이 각각 202·400·400·503으로 바뀌었다. IP 초과와 이른 재전송 429를 별도 단언한다. Supabase 공개 키 누락이 일반 예외로 빠진 단위 검사도 실패 확인 후 503 서비스 안내로 고쳤다.
- **데이터·권한**. scripts/{disposable-stack,lookup-upgrade,concurrency-session,e2e,test-db}.mjs와 supabase/verify/lookup_{review,access,security_cleanup}.sql, scripts/lookup-concurrency.test.mjs를 보완했다. 빈 15개 일괄 적용과 14→15 순차 적용 모두 성공했다. 순차 적용 전후 합성 예약 4건·승인 1건·원 HMAC·양쪽 차감 유지, 기존 14개 변경 없음. PostgreSQL 17.12 SQL 14/14(기존 9 + D 4 + 이번 1), 기존 경합 55/55, 찾기 26/26. PUBLIC 실행권 없음, anon·authenticated 거절, service_role의 서버 RPC 7개와 비공개 테이블 RLS 유지.
- **서버**. tests/unit/booking-lookup-security.test.ts와 scripts/lookup-integration{,.test}.mjs를 보완했다. typecheck·lint 성공, test:unit:tz UTC·서울 각각 812/812(기존 811 + 설정 오류 1). test:lookup 안에서 환경 파일을 제외한 임시 앱으로 npm run build 실행. 첫 통합 검증은 내부 단언 568회(기존 467 대비 101회 증가, 개별 사례 수와 다름), Chromium·WebKit 쿠키·문맥, 운영 비활성 5개 경로와 배포 표식, 로그·번들 확인 통과. 별도 test:e2e:isolated Chromium 59/59 통과.
- **접수 분포**. 루프백 TLS 요청 시작부터 본문 수신까지, 준비 제외, 공통 하한 300ms. 워밍업 1세트 제외, 일치·불일치 순서 교대 후 차단 요청을 측정했다. 각 칸 n=10, 단위 ms 중앙값/p95. 모두 202·432바이트, 동일 필드·문구·쿠키 미발급·만료와 재전송 간격 120초다.

| 실행 | 일반 불일치 | 일반 일치 | 일반 차단 | 900ms 지연 불일치 | 지연 일치 | 지연 차단 |
| --- | --- | --- | --- | --- | --- | --- |
| 1차 | 307.9/312.5 | 308.4/313.1 | 307.8/310.6 | 307.9/312.3 | 307.8/310.7 | 307.8/314.6 |
| 최종 | 308.5/312.0 | 307.3/311.2 | 311.0/313.2 | 308.0/338.4 | 308.1/312.5 | 307.2/312.6 |

- **해석**. 두 실행 총 120건. 1차 중앙값 범위 0.6ms, 최종 3.8ms. 차단이 일관되게 빠르거나 느린 패턴은 보이지 않았다. 최종 지연 불일치 1건은 338.4ms였다. 각 칸 p95는 최댓값이며 차단이 항상 마지막인 순서 효과와 별도 스택 동시 부하를 배제하지 못한다. 통계적 동등성·운영 부하에서의 추론 방지는 미확인이다. 최종 오답 일치/불일치 각 12건 중앙값·p95는 315.1·319.2 / 315.3·317.8ms, 흐름 잠금 각 3건은 316.8·317.4 / 314.2·314.3ms였다.
- **최종 검증과 정리**. 설정 오류 보완 후 격리 빌드·통합 568회와 별도 Chromium 59건을 반복해 통과했다. 스택별 E2E 계정 15·샵 15·예약 48건 정리 후 잔존 0. 실패 재현용을 포함한 실행기 소유 프로젝트의 Docker 컨테이너·볼륨·네트워크 잔존 0. 기존 로컬·운영·원격 DB, 실제 SMS, 기존 예약 API, 의존성, Knowledge Base에는 변경이 없다. git diff --check와 신규 파일 공백, 민감값 패턴, FIND 01~69 중복·경로 점검 통과. 미커밋.
- **인계**. README의 격리 명령과 ARCHITECTURE·DECISIONS·TEST_PLAN·USER_FLOW·ROADMAP을 갱신했다. 원문 대조 후 독립 재검토자는 신규 SQL의 번호 잠금 순서와 실행권 획득 직후 차단 경계, 비용·세션 원자성, 재시작과 서비스 중지 구분을 우선 확인한다. R-03·N-1은 F, N-2는 H, R-05·N-5·N-6은 J 전으로 이관한다. 실제 통신·운영 부하·원격 CI·실단말은 미검증이다.

## 2026-12-21 · D+E 독립 재검토 PASS와 통합 준비

- **독립 재검토**. 사용자 전달 기준으로 Claude Opus가 기존 23개 파일 보완분의 R-01·02·04 해결을 확인했다. 격리 사본에서 명령 9개를 직접 실행해 통과했고 미해결 P0~P2 없이 PASS, 신규 P3 4건이다. 이전 CONDITIONAL PASS 기록은 당시 판정으로 유지한다.
- **재검토 이후 NEW-2**. ROADMAP에 R-01~05, N-1~7, NEW-1~4의 상태와 담당 시점을 기록했다. DECISIONS에 N-4 현행 수용과 비용 대조, NEW-1·N-7 후속 범위를 남겼다. TEST_PLAN에 추가 검증 근거를 기록했다.
- **NEW-3**. scripts/lookup-concurrency.test.mjs에서 같은 번호의 서로 다른 흐름으로 실행권과 5번째 오답의 두 처리 순서를 검사했다. PostgreSQL 17.12 독립 연결에서 실제 대기를 확인한 후 선행 커밋했다. 실행권 선행은 claimed, 차단 선행은 skipped였다. 교착·시간 초과·재획득·추가 차감 없이 기존 26건과 추가 2건 모두 통과했다.
- **NEW-4**. supabase/verify/lookup_permissions.sql에 기존 ACL·RLS 검사를 모아 lookup_security_cleanup.sql과 scripts/test-db.mjs의 신규 설치 경로 및 scripts/lookup-upgrade.mjs에서 함께 사용했다. SQL 회귀 14/14, 14→15 순차 적용 후 같은 권한과 합성 데이터 보존 확인. 두 일회용 스택 모두 정리 후 잔존 0. CLI 3.6.0 도움말과 격리 실행을 바탕으로 README에 기존 데이터 보존 절차를 추가했다. 사용자 DB에는 적용하지 않았다.
- **통합**. .github/workflows/ci.yml의 4개 작업을 YAML 구조로 대조했다. lookup에 순차 적용 검사가 한 단계 추가됐고 기존 단계와 실패 전달 조건은 동일하다. typecheck·lint·공백 검사 통과. 제품 코드와 15개 SQL 변경 없이 관련 검사만 로컬 실행했다. 전체 검증은 push 후 최종 SHA의 Actions에서 확인한다. 다음 기능은 별도 요청 시 F부터 시작한다.

## 2026-12-21 · S7-9F 인증 세션과 목록

- F-1. ci/validation 74e54a1, 시작 작업 트리 clean. 사용자 승인으로 Web Locks 직렬화 및 문맥 완전 유실 시 임의 폐기 금지를 채택했다. TEST_PLAN에 구현 전 GWT를 추가했다. 다음은 기존 동작 재현과 16번째 SQL.
- F-1 재현. 최초 승인 검토 크레딧 부족으로 실행되지 않은 시험을 재개했다. 임시 재현 코드의 중복 변수명 수정 후 격리 스택에서 두 준비 쿠키를 교체하자 승인된 OTP가 restart, 원래 쿠키는 verified였다. 기존 logout 404, 자원 잔존 0. 임시 조기 종료 분기는 제거했다.
- F-2. 16번째 SQL에서 공통 기간·단건/목록 판정, 제한·조회·종료 RPC를 추가했다. 일회용 PostgreSQL 17.12에서 14→15→16, RPC 7→10개·ACL·RLS·기존 데이터 및 유효 세션 검증 통과. 신규 SQL의 종료와 조회를 한 조건식에서 비교해 선후 관계가 보장되지 않아 별도 문장으로 분리했다. 다음은 독립 연결 경합과 HTTP 검증.
- F-3. 새 설치 SQL 15/15, 기존 경합 55/55, 조회 경합 43/43. 조회와 재인증·종료·변경 양방향 및 대기 중 만료 통과. 일회용 스택별 잔존 0. 다음은 F-4/5 API와 브라우저 검증.
- F-4/5. list/logout POST와 Web Locks 통신 모듈 구현. typecheck·lint·build, UTC/서울 각 813건, 기존 Chromium 59/59 통과. 계정·샵 15개씩과 예약 48건 정리, 잔존 0. 장애 주입 후 RPC 이름 복구 직후 PostgREST 스키마 갱신 지연을 관측해 명시적 갱신과 제한된 복구 확인을 추가했다. 다음은 전체 모의 통합 완료 확인.
- F-6. 최종 UTC·서울 각각 815건, typecheck·lint·공백 검사 통과. 모의 통합 620회, Chromium·WebKit 실제 모듈로 잠금 대기·탭 종료·인증 응답 유실·구 목록 폐기·문맥 유실·교체 고객 보호 통과. PostgREST 목록 1,003건, 공급자 중단 중 조회·종료, 로그·번들 통과. 전용 환경 종료·잔존 0. G는 공통 행동 추출과 실제 원장 경합부터 진행한다. 실단말·운영·독립 검토는 미실행.
- F 커밋 d5e7e82. G는 기존 고객 행동을 잠금 후 비공개 함수로 추출하고 개별 허용 범위를 재검증한다.
- G 구현. 17번째 SQL과 세 작업의 서버·통신 모듈 연결. 순차 적용 14→15→16→17, 기존 세션 상세·권한·데이터 보존 통과. 입금 시술 합성 샵의 필수 취소·입금 안내 누락으로 PT409를 확인하고 시험 데이터에 두 안내를 추가했다. 신규 설치 SQL 16/16 통과. 다음은 실제 동시성·HTTP 회귀 결과 확인.
- G 경합. 기존 55/55 및 조회 57/57 통과. 14개 신규 행동 경합에서 취소·신고 각각 종료/교체/개인 링크 양방향과 만료 대기를 확인했다. 두 스택 정리 후 잔존 0. UTC·서울 각 815건, typecheck·lint 통과.
- G 완료. 격리 빌드 및 HTTP·PostgREST·모의 SMS 627회, Chromium·WebKit, 로그·번들 통과. 운영 비활성 10개 경로 유지. 모든 전용 스택 잔존 0. H의 화면·재확인창·복사부터 이어간다. 독립 검토는 I 이후다.
- G 커밋 fe6578b. H는 FIND-41~44·49~52·62~63·66 기준으로 기존 2단계 폼, 확인 화면, 샵 공유 영역을 확장한다. 기존 브라우저 테스트에서 유효한 제출에만 최종 승인 동작을 추가한다.
- H 화면 완료. 네이티브 확인창과 선택 복원, 활성 경로의 찾기·인증·목록·상세·종료·안내 복사, N-2 실행 소유 샵의 세션과 흐름 정리를 적용했다. 최초 배치 검사 실패 후 닫기 버튼 높이를 44px로 보완했다. 브라우저 방문 기록을 추가하지 않고 native cancel을 따른다.
- H 자체 검증. typecheck·lint·UTC/서울 각 815건, 격리 빌드, Chromium 61/61(기존 59 + E2E-53·54), 모의 통합 733회와 양 엔진 통과. E2E 계정·샵 각각 15, 예약 48 정리. 모든 스택 잔존 0. I에서는 마지막으로 추가한 긴 문구·장애·0건 검사까지 전체 재실행하고 인수 기준과 시연을 정리한다.

## 2026-12-21 · S7-9I 통합 회귀와 중간발표 시연 준비 (Claude Code 인수)

- **인수 상태**. Cursor Codex가 사용량 한도로 멈춘 뒤 09:22에 인수했다. HEAD eac2708(H), 작업 트리 clean, 작업 트리 3개(본 저장소·S7-5·S7-6), 실행 중 서버·teum-find Docker 자원·시연 잠금 없음. 사용자 기존 볼륨 4개(teum-booking-local-test·teum-s76-local의 db·storage)는 끝까지 건드리지 않았다. F d5e7e82·G fe6578b·H eac2708 커밋은 재구현하지 않았다.
- **I 자체 검증**. typecheck, lint 218파일, UTC·서울 각 815/815, 환경 파일 없는 HEAD 사본 build(정적 28/28), test:db:lookup SQL 16/16·경합 57/57, 기존 경합 55/55, 순차 적용 14→15→16→17, test:lookup 종료 0·단언 743, E2E Chromium·WebKit 각 61/61. 모든 일회용 스택 잔존 0. 상세와 FIND-01~69 대조(충족 55·부분 13·보류 1)는 [TEST_PLAN](TEST_PLAN.md#s7-9i-통합-회귀와-인수-기준-대조)에 기록했다.
- **보완 1 · FIND-51 검증 공백**. 찾기에서 돌아왔을 때 고른 시간의 선점·재조회 실패를 확인하는 화면 시험이 없어 scripts/lookup-ui.mjs에 두 엔진 공통 8단언을 추가했다. 기존 코드가 통과했으므로 제품 결함이 아니라 검증 공백이다. 변이 시험은 하지 않았다.
- **보완 2 · 샵 정보 복사 버튼 간격**. 시연 화면 검토에서 ‘예약 확인 안내 복사’가 ‘예약 링크 복사’에 간격 없이 붙고 패널 폭으로 늘어난 H 배치를 발견했다. 샵 정보 패널에서만 간격 12px·왼쪽 정렬을 주고 고객 상세는 유지했다. 기본 E2E는 찾기가 꺼져 이 버튼이 없으므로 저장소 밖 시연 리허설에 두 폭 간격·정렬 검사를 넣었다. 수정 후 lint·typecheck·E2E 두 엔진 61/61·리허설 통과.
- **시연 준비(저장소 밖 ~/Desktop/teum-S7-9-demo)**. 기존 실행기를 보존·백업한 뒤 합성 데이터(오늘 수동 2·입금 알림 1·예약금 없음 1·윤봄 취소 1·수동 1)를 실제 RPC로 만들고 한국어 날짜·2배 해상도·클립보드 전문 검증을 더했다. 리허설 18장면 약 1분, 시작 약 30초, 종료 약 5초, 초기화 약 31초 실측. 가상 터미널에서 모의 인증번호 줄이 터미널에만 표시됨을 확인했다. SIGKILL 비정상 종료를 재현해 잔존 자원과 정리 절차를 DEMO_GUIDE에 기록했다. 고정 OTP·인증 우회·실제 SMS·송금은 없다.
- **미수행**. 독립 검토 ②(F+G)·③(H+I), 원격 CI(push 안 함), 실기기·실제 SENS(J)·S7-10, 운영 배포. FIND-07·27의 화면 조합은 직접 검사하지 않아 부분으로 남겼다.

## 2026-12-21 · 화면 문구 쉬운 말 정리 (사용자 요청)

- **요청**. 사용자가 “어려운 단어나 문장들 수정”을 요청했다. 화면 문자열 652개를 뽑아 내부 용어(같은 요청, 복구 정보, 금전 상태, 기준액, 대조, 접수 경로, 표시 한도, 갱신, UTF-8 바이트)가 드러난 고객·사장님 안내 30곳을 쉬운 말로 바꿨다. 동작·조건·응답 코드는 그대로다.
- **제외**. 찾기 인증 전 응답 문구(크기 동일 조건), 동의문 `r5-privacy-v1`, 사용자 확정 문구, 수동 예약 ‘등록 예정 상태’(DECISIONS 확정 항목), 내부 오류 문자열.
- **테스트·문서**. E2E 5개·단위 3개 파일의 찾는 문구만 바꿨다. USER_FLOW의 버튼 이름, DESIGN의 예약금 표시 이름, R3_AUTH의 화면 안내를 맞췄다. 첫 E2E는 두 엔진 모두 53/61이었다. 옛 문구 앞부분만 찾는 기대값 8건을 사전 검색에서 놓쳤기 때문이며, 고친 뒤 61/61이다. 상세는 [TEST_PLAN](TEST_PLAN.md#쉬운-말-문구-정리-사용자-요청).
- **검증**. typecheck, lint 218, 단위 UTC·서울 815/815, E2E Chromium·WebKit 61/61, test:lookup 종료 0·단언 743. 일회용 스택 잔존 0. 독립 검토는 하지 않았다.

## 2026-12-21 · NEW-P2-01 응답 유실 복구 타이머 수정 (구현자 자체 검증)

- **기준**. ci/validation a807860, 기존 미커밋 22개 파일(P2-01 등 4건 보완)과 Orca 체크포인트 e59e218. 시작 전 미커밋 diff와 새 파일 2개를 저장소 밖에 백업했고, 기존 해결 4건은 다시 구현하지 않았다.
- **원인**. 같은 요청키 복구 시 lookup_request는 저장된 최초 issued를 돌려준다. 라우트가 이를 `serverNow`로 보내 화면이 현재 시각으로 해석했다.
- **수정**. 현재 서버 시각을 `X-Lookup-Server-Time` 헤더로 옮기고 본문 `serverNow`는 제거했다. 본문 동일성과 응답 크기 동등성은 그대로다. 선택 이유는 [DECISIONS](DECISIONS.md#2026-12-21--new-p2-01-복구-시-서버-시각-전달). 인증번호 3분·재전송 60초·실패 제한·요청키·예산·세션 정책과 마이그레이션은 바꾸지 않았다.
- **재현과 검증**. 새 화면 회귀(두 엔진)가 수정 전 남은 180초·재전송 잠김으로 실패했고 수정 후 통과했다. 처음 만든 재현은 Playwright `route.fetch`가 브라우저의 Sec-Fetch-Site를 보내지 않아 403이 됐다. 그래서 페이지 안에서 응답을 버리는 방식으로 바꿨다. test:lookup 단언 812, 단위 833/833(UTC·서울), typecheck, lint, diff check, 환경 파일 없는 build 통과. 상세는 [TEST_PLAN](TEST_PLAN.md#new-p2-01-응답-유실-복구-타이머).
- **미수행·주의**. 독립 재검토는 하지 않았다. 기존 CONDITIONAL PASS 기록은 바꾸지 않았다. 커밋하지 않았다. 검증 도중 내 실행 기록에 없는 일회용 스택 `teum-find-7dcdaaf…`(14:39 생성, 소유 프로세스 없음)가 보여 그대로 두었다.

## 2026-12-21 · S7-9F~I 독립 검토 ②③ 최종 PASS와 통합 커밋

- **판정**. 사용자가 전달한 Codex 독립 검토 ②③ 최종 판정은 PASS다. 앞선 CONDITIONAL PASS의 발견 5건과 NEW-P2-01이 해결됐고, NEW-P3-01은 사용자 승인으로 S7-9J로 이관했다. 이전 판정 기록은 바꾸지 않았다.
- **통합 범위**. a807860 위의 검토 대상 26개 파일(신규 lib/booking-lookup/clock.ts·tests/unit/booking-lookup-clock.test.ts 포함)과 이 문서 갱신. 내용은 인증번호 시간 계산(단말 시계 대신 서버 시각과 단조 시계, 복구 시 헤더 기준), 예약 신청 복구 안내 문구, 예약금 상세 이름 통일(예약 시 정한 예약금), 비밀번호 바이트 초과 안내 분리, 다른 샵 예약과 없는 예약의 같은 안내, 관련 테스트·문서다. 마지막 정리는 clock 단위 테스트의 끝 빈 줄 제거뿐이며 제품 코드는 검토 이후 바꾸지 않았다.
- **커밋 전 확인**. 마지막 자체 검증 diff와 현재 diff가 같음, 마이그레이션 변경 없음, 테스트 단언 삭제 없음(문구 변경과 헬퍼 이동은 사용처 8곳으로 늘어남), 비밀값·실제 개인정보 없음(시험 번호 01000000000만), 임시 인증서·로그·test-results 제외, diff check 통과. 제품 코드가 그대로라 로컬 전체 회귀는 반복하지 않았다.
- **이관**. S7-9J: NEW-P3-01, 앱 서버와 DB 시각 동기화, 기존 J 전 항목. S7-10: 실기기 검증.

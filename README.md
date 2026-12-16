# 틈예약

샵인샵·1인 프리랜서 사업자를 위한 예약 관리 웹서비스입니다. R1에서는 틈예약 소개, 개발 상태 안내, 로컬 런타임 확인을 제공합니다. R2에서는 Supabase 마이그레이션과 서버·브라우저 클라이언트 기반을 제공합니다. R3에서는 사업자 이메일 인증과 대시보드 보호를 제공합니다. 예약, 결제, 알림은 후속 단계입니다.

## 로컬 실행

macOS arm64에서 Node.js **24.22.3 LTS**와 npm **11.19.1**로 검증했습니다. nvm 사용자는 `nvm install`과 `nvm use`로 [`.nvmrc`](.nvmrc)의 버전을 적용할 수 있습니다. nvm이 없는 Mac에서는 공식 릴리스에서 해당 Node 버전의 설치 파일을 받을 수 있습니다. [Node.js 24.22.3 LTS](https://nodejs.org/en/blog/release/v24.22.3)

```sh
npm ci
npm run dev
```

- [틈예약 소개](http://localhost:3000/)
- [개발 상태](http://localhost:3000/setup)
- [런타임 health API](http://localhost:3000/api/health)에서 HTTP 200과 `{"status":"ok"}`를 확인합니다.

소개 페이지는 환경변수 없이 실행할 수 있습니다. Supabase 마이그레이션은 [R2 데이터베이스 안내](docs/R2_DATABASE.md)에, 이메일 템플릿 설정과 로그인 테스트는 [R3 인증 안내](docs/R3_AUTH.md)에 있습니다.

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

`npm start`는 빌드 후 프로덕션 서버를 시작합니다. 같은 포트를 쓰려면 개발 서버를 먼저 종료합니다.

## 격리된 로컬 Supabase 테스트 DB

Docker Desktop을 실행한 뒤 저장소 루트에서 실행합니다. `npm ci`는 잠금 파일에 고정된 Supabase CLI 3.6.0을 설치합니다. 첫 시작에는 Docker 이미지를 내려받습니다. 로컬 스택을 시작하기 전에 Docker Desktop의 **Settings → Resources → Network → Port binding behavior**를 **Localhost by default**로 설정합니다. Docker Desktop 4.102.0(Engine 29.10.1)에서 이 설정을 적용한 뒤 포트 `54321`~`54324`가 IPv4 `127.0.0.1`과 IPv6 `::1`에만 게시됨을 확인했습니다. 이 전역 설정은 같은 Docker Desktop에서 주소를 생략해 새로 게시하는 다른 컨테이너에도 적용됩니다. [설정 및 검증 기록](docs/WORKLOG.md#2026-12-11--s5-3b-로컬-supabase-포트-게시)

```sh
npm ci
npm run db:start
npm run test:db
npm run db:stop
```

첫 시작에 [마이그레이션](supabase/migrations)이 적용됩니다. 로컬 스택의 PostgreSQL은 `127.0.0.1:54322`의 `postgres` DB이며, API는 `http://127.0.0.1:54321`, Studio는 `http://127.0.0.1:54323`, 테스트 메일함은 `http://127.0.0.1:54324`에서 엽니다. 포트를 다른 로컬 스택이 사용 중이면 해당 스택을 종료한 뒤 시작합니다.

스택이 실행 중일 때 `npm run db:reset`을 실행하면 **로컬 테스트 DB의 데이터가 삭제**되고 저장소의 마이그레이션이 다시 적용됩니다. 초기화 명령은 로컬 대상을 지정하고 추가 인수를 거부합니다. 세 명령 모두 설정과 마이그레이션만 복사한 임시 작업 디렉터리에서 실행합니다. Next.js의 기존 환경 설정은 별개입니다. [로컬 검증 결과](docs/WORKLOG.md#2026-12-11--s5-3-격리된-supabase-로컬-테스트-환경)

### SQL 회귀 테스트

마이그레이션 7개가 적용된 스택이 이미 실행 중이면 `npm run test:db`로 단일 세션 회귀를 실행합니다. 반복 실행해도 자동 시작·초기화·종료하지 않습니다. 위의 `db:stop`은 직접 시작한 스택에만 사용합니다.

- 추가 인수와 셸의 DB·Supabase 연결 설정(`PGHOST`, `DATABASE_URL`, `SUPABASE_DB_URL` 등), Docker 대상 재지정(`DOCKER_HOST`, `DOCKER_CONTEXT` 등)을 거부합니다. `.env.local`을 불러오지 않습니다. Docker Desktop의 로컬 Unix 소켓과 DB의 루프백 게시가 필요합니다.
- 컨테이너 내부 `psql`로 [검증 SQL](supabase/verify/) R2, R4~R9를 순서대로 실행합니다. 파일마다 허구 데이터를 롤백합니다. 오류가 나면 해당 파일에서 멈추고 다음 파일을 새 연결에서 검사합니다. 파일명·행·SQLSTATE와 마지막 요약을 확인하세요. 하나라도 실패하면 종료 코드는 1입니다.
- PostgreSQL 17.12에서 연속 두 번 각각 7개가 통과했습니다. R6의 예약·차단 슬롯 대조를 포함합니다. 파일별 통과는 전체 72개 시나리오 중 해당 SQL이 직접 확인한 범위에만 적용됩니다. [범위와 한계](docs/TEST_PLAN.md#s5-5-단일-세션-sql-회귀) · [실행 기록](docs/WORKLOG.md#2026-12-16--s5-5-postgresql-sql-회귀-자동화)

### PostgreSQL 동시성 테스트

전용 로컬 스택을 시작한 뒤 저장소 루트에서 `npm run test:db:concurrency`를 실행합니다. 이미 실행 중이면 시작 단계는 생략합니다. 단일 세션 회귀와 동시성 테스트는 한 번에 하나씩 실행합니다.

- 위의 연결 제한과 함께 프로젝트 `teum-booking-local-test`, 루프백 포트 `54322`, PostgreSQL 17, 마이그레이션 7개가 필요합니다. 테스트 전용으로 비워 둔 스택에서 앱·워커·다른 DB 클라이언트를 연결하지 않고 실행합니다.
- PAY-06은 모든 샵에 작용하는 만료 함수를 호출합니다. 해당 사례의 두 샵 외에 다른 샵이 있거나, pg_cron 확장 또는 cron.job이 있거나, 허용된 내부 연결(PostgREST·Realtime·Auth·Storage의 알려진 연결, pg_net·cron 프로세스, 역할이 없는 autovacuum worker) 외에 미확인 세션이 있으면 **함수 호출 전에 해당 검사가 실패**합니다. 기존 데이터 삭제나 DB 초기화로 해결하지 마세요. 대상 스택과 다른 연결을 확인하고 조건을 갖춘 전용 환경에서 다시 실행하세요.
- 각 사례는 여러 연결이 볼 수 있도록 허구 데이터를 커밋합니다. 종료 시 해당 사례의 UUID와 샵 주소·시험 계정이 일치하는 데이터만 정리하고 세션과 잔존 행을 검사합니다. 강제 종료 뒤에는 `s56-` 접두사의 시험 계정·샵·세션 잔존 여부부터 확인하세요.
- `node --test scripts/db-concurrency.test.mjs`의 40건은 11개 ID에 연결됩니다. [전체·부분 검증 구분](docs/TEST_PLAN.md#s5-6-postgresql-동시성-검증)을 참고하세요. 테스트는 스택을 자동 종료하지 않습니다. 직접 시작했다면 검증을 마친 뒤 `npm run db:stop`으로 종료합니다.

## TypeScript 단위 테스트

`npm run test:unit`은 Vitest로 DB·Docker·네트워크 없이 입력 검증, 서울 날짜 계산, 오류 문구 변환, 인증 이동, 푸시 보안 검사를 확인합니다. `npm run test:unit:tz`는 `TZ=UTC`와 `TZ=Asia/Seoul`에서 각각 실행합니다. 예약 규칙·권한·경합은 이 테스트가 아니라 위의 SQL 회귀와 PostgreSQL 동시성 테스트에서 확인합니다. [범위와 한계](docs/TEST_PLAN.md#s5-7-typescript-단위-테스트)

## GitHub Actions CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml)이 `main` push와 모든 pull request에서 두 작업을 병렬로 실행합니다. 배포는 하지 않습니다.

- **app**: `npm ci`(기존 잠금 파일) → `typecheck` → `lint` → `test:unit:tz` → `build`. [`.nvmrc`](.nvmrc)의 Node를 쓰고 npm은 그 Node에 포함된 버전을 사용합니다. 빌드에는 가짜 공개 설정(루프백 URL과 `sb_publishable_ci_placeholder_…`)만 이 단계에 넣습니다. 실제 키와 운영 환경변수는 쓰지 않습니다.
- **database**: 러너에서 새 로컬 Supabase 스택을 시작해 `test:db`와 `test:db:concurrency`를 차례로 실행하고, 성공·실패와 관계없이 `db:stop` 후 프로젝트 컨테이너 잔존 여부를 확인합니다. DB 스크립트는 `SUPABASE_*`, `PG*`, `DOCKER_*` 등 연결 환경변수가 있으면 거부하므로 이 작업에는 어떤 환경변수도 설정하지 않습니다.
- 토큰 권한은 `contents: read`뿐이고 워크플로에서 secret을 참조하지 않습니다. fork의 pull request도 같은 검사를 비밀값 없이 실행합니다. Action 두 개는 커밋 SHA로 고정했습니다.
- DB 스크립트는 DB 포트가 루프백에만 게시돼야 실행됩니다. Docker Engine(Linux)은 기본이 `0.0.0.0`이므로 database 작업이 Supabase CLI가 재사용하는 Docker 네트워크를 호스트 바인딩 `127.0.0.1`로 미리 만든 뒤 시작합니다. 스크립트의 검사는 완화하지 않았습니다.
- 같은 명령의 macOS 실행과 GitHub 호스트 러너(`ubuntu-24.04`)의 `ci/validation` 브랜치 실행에서 두 작업이 통과했습니다. 아래 범위의 미검증 항목은 남아 있습니다. [범위와 미검증 사항](docs/TEST_PLAN.md#s5-8-github-actions-ci)

## 이전 프로토타입을 이미 받았다면

- 이전 소스 폴더는 별도로 보관합니다. 이 폴더 위에 통째로 덮어쓰지 않습니다.
- 기존 문구, 고객 흐름, 예약 규칙, 테스트 시나리오는 참고할 수 있습니다. 새 화면의 시각 기준은 [DESIGN.md](docs/DESIGN.md)에 있습니다.
- 기존 Vinext/Vite/Cloudflare D1/ChatGPT 로그인은 새 프로젝트의 실행·인증·DB 구조와 다릅니다.
- 기존 프로젝트의 `AGENTS.md`에는 예약금 보류 및 Sites 인증 등 이전 결정이 있습니다. 새 프로젝트는 이 묶음의 최신 문서와 사용자의 후속 지시를 따릅니다.
- 기존 코드가 없어도 이 묶음만으로 시작할 수 있습니다. 이전 DB의 데이터 삭제·이전 작업은 포함하지 않습니다.

## 파일 안내

| 파일 | 역할 |
| --- | --- |
| `AGENTS.md` | 코딩 에이전트의 작업 범위와 검증 규칙 |
| `docs/PROJECT_CONTEXT.md` | 사용자의 확인된 요구와 현재 작업 방식 |
| `docs/PRD.md` | 이번 제품의 범위, 기능, 완료 기준 |
| `docs/DESIGN.md` | 확정한 색상·서체·화면 설계 기준 |
| `docs/WORKLOG.md` | R1 구현과 로컬 검증 결과 |
| `docs/BOOKING_RULES.md` | 시간 중복 방지, 예약금, 취소·만료 규칙 |
| `docs/USER_FLOW.md` | 고객·사업자 흐름과 화면 구성 |
| `docs/ARCHITECTURE.md` | Next.js/Supabase 구조와 데이터 접근 원칙 |
| `docs/ROADMAP.md` | 작은 단위로 구현할 순서 |
| `docs/TEST_PLAN.md` | 실제 DB·기기에서 확인할 핵심 조건 |
| `docs/DECISIONS.md` | 확정된 요구, 제안한 기본값, 후속 결정 |
| `docs/SOURCES.md` | 현재 도구·연동 조건의 공식 참고 자료 |
| `prompts/01-bootstrap.md` | 지금 실행할 첫 요청문 |
| `prompts/review-task.md` | 기능 구현 후 독립 검토 요청문 |

## 작업 분담

사용자는 최종 결정을 내리고 코드·GitHub·Supabase·Render 계정을 소유하고 관리합니다. ChatGPT는 프로젝트 총괄·기획을 맡고, Codex와 Claude Code는 작업에 따라 구현·검증 또는 독립 검토를 맡습니다. [AI 협업 절차](docs/AI_WORKFLOW.md)

계약, 계정 연결, 실기기 확인처럼 사용자 환경이 필요한 단계는 구현과 구분하여 보고합니다. 미실행 검증을 통과로 표시하지 않습니다.

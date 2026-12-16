# 원격 접속(본인 + 친구) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자 Mac의 CutLab을 Cloudflare Tunnel 뒤에서 본인과 친구 1~2명이 각자 분리된 데이터로 쓰게 한다.

**Architecture:** 요청마다 Cloudflare Access JWT(또는 로컬 접속 규칙)로 사람을 정하고, AsyncLocalStorage에 담아 `loadConfig().home`이 그 사람의 폴더를 가리키게 한다. 주인 전용 기능은 서버에서 403으로 막고 화면에서 숨긴다. 큰 파일은 조각 업로드, 렌더는 서버 전체 단일 대기열, 운영은 빌드된 웹을 Fastify가 함께 내보낸다.

**Tech Stack:** Fastify 5, Node AsyncLocalStorage, `jose`(JWT 검증), `@fastify/static`, React 18, Vitest

**Spec:** `docs/superpowers/specs/2026-12-16-remote-access-design.md`

## Global Constraints

- 주인 데이터는 `CUTLAB_HOME`(기본 `~/ShortsMaker`)에 그대로 둔다. 옮기지 않는다.
- 친구 홈: `CUTLAB_HOME/users/<slug>/`.
- 새 `.env` 값: `CUTLAB_OWNER_EMAIL`, `CUTLAB_USERS`(쉼표 구분), `CF_ACCESS_TEAM_DOMAIN`(예: `xxx.cloudflareaccess.com`), `CF_ACCESS_AUD`, `PUBLIC_URL`(예: `https://cutlab.example.com`). `.env.example`에 설명과 함께 추가한다.
- 로컬 주인 판정: `Cf-Connecting-IP`·`Cf-Ray` 헤더가 **둘 다 없고** `Host`가 `127.0.0.1` 또는 `localhost`(포트 허용)일 때만. 그 밖에 JWT가 없거나 검증 실패면 401, 허용 목록에 없는 이메일이면 403.
- `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD`가 비면 원격 요청은 모두 401(지금과 같은 동작).
- 서버는 계속 `127.0.0.1`에서만 듣는다.
- 주인 전용: `GET /api/folders/files`, `POST /api/library/local`, `POST /api/projects/:id/capcut-draft`, 설정의 `watchFolders`.
- 렌더(`render(id)`, `render(id, { clean: true })`)는 서버 전체에서 동시에 1개.
- 조각 크기 50 MB(Cloudflare 무료 요청당 100 MB 제한 아래).
- 화면·오류 문구는 한국어, 기존 해요체 톤.
- 기존 테스트는 헤더 없는 `app.inject`(Host `localhost:80`)로 돌기 때문에 **주인으로 통과해야** 한다. 깨지면 이 규칙이 틀린 것이다.

## Review Focus

1. **대기열에서 깨어난 렌더가 다른 사람 폴더에 쓰는 것.** 대기열 루프가 먼저 넣은 사람의 컨텍스트로 다음 작업을 실행하면 B의 렌더가 A의 폴더를 본다. → Task 5 테스트 `queued render runs in the enqueuer's home`.
2. **Access 설정이 빠진 터널 요청.** `Host: cutlab.example.com`, `Cf-Ray` 있음, JWT 없음 → 401이어야 한다(주인 아님). → Task 2 테스트.
3. **친구가 프로젝트 ID를 알아도 남의 파일을 못 여는 것.** `/api/projects/<주인 프로젝트 id>/files/output.mp4`를 친구로 요청하면 404. → Task 3 테스트.
4. **조각 재전송.** 같은 offset의 조각이 두 번 와도 파일이 한 번만 쓰인 것과 같아야 한다. → Task 6 테스트.
5. **구글 인증 중간에 다른 사람 상태로 돌아오기.** A가 받은 `state`로 B가 콜백을 부르면 거부. → Task 4 테스트.

---

### Task 1: 사람 컨텍스트와 사람별 홈

**Files:**
- Create: `apps/server/src/context.ts`
- Modify: `apps/server/src/config.ts`
- Test: `apps/server/test/context.test.ts`

**Interfaces:**
- Produces:
  - `type User = { id: string; email: string; owner: boolean }` (`context.ts`)
  - `ownerUser(): User` → `{ id: 'owner', email: (process.env.CUTLAB_OWNER_EMAIL ?? '').toLowerCase(), owner: true }`(호출할 때마다 env를 읽음)
  - 효과음(`sfx/`)·성우 미리듣기(`voice-samples/`)도 사람 홈 아래에 생긴다. 다시 만들 수 있는 캐시라 공유하지 않는다(설계 5.2가 만드는 사람에게 맡긴 부분).
  - `currentUser(): User` — 컨텍스트 밖이면 `ownerUser()`
  - `runAs<T>(user: User, fn: () => T): T`
  - `enterAs(user: User): void` — `AsyncLocalStorage.enterWith` 래퍼(Fastify 훅용)
  - `slugForEmail(email: string): string` — 소문자, `[a-z0-9]` 외는 `-`, 앞 30자 + `-` + sha1 앞 6자
  - `config.ts`: `baseHome(): string`(지금의 home 계산), `homeFor(user: User): string`(주인은 `baseHome()`, 친구는 `join(baseHome(), 'users', user.id)`), `loadConfig().home`은 `homeFor(currentUser())`
  - 친구 `User.id`는 `slugForEmail(email)`

- [ ] **Step 1: 실패 테스트 작성** (`context.test.ts`)

```ts
it('outside any context the owner home is used', () => {
  const home = useTempHome();
  expect(loadConfig().home).toBe(home);
});
it('a friend gets users/<slug> under the base home', () => {
  const home = useTempHome();
  const f = { id: slugForEmail('Friend.One@Gmail.com'), email: 'friend.one@gmail.com', owner: false };
  expect(runAs(f, () => loadConfig().home)).toBe(join(home, 'users', f.id));
  expect(f.id).toMatch(/^friend-one-gmail-com-[0-9a-f]{6}$/);
});
it('context survives awaits and detached promises', async () => {
  useTempHome();
  const f = { id: 'f1', email: 'f@x.com', owner: false };
  const seen = await runAs(f, async () => { await new Promise((r) => setTimeout(r, 5)); return currentUser().id; });
  expect(seen).toBe('f1');
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/context.test.ts` → FAIL(모듈 없음)
- [ ] **Step 3: `context.ts` 구현, `config.ts`에 `baseHome`/`homeFor` 추가.** `context.ts`는 `node:async_hooks`·`node:crypto`만 import(순환 방지).
- [ ] **Step 4: 통과 확인 + 회귀** — `npx vitest run apps/server/test/context.test.ts apps/server/test/config.test.ts` → PASS
- [ ] **Step 5: 커밋** — `feat(server): 사람별 홈을 고르는 요청 컨텍스트`

---

### Task 2: Cloudflare Access 인증 훅과 `/api/me`

**Files:**
- Create: `apps/server/src/auth.ts`
- Modify: `apps/server/src/app.ts`(훅 등록, `AppDeps.verifyAccessJwt`, `/api/me`), `apps/server/package.json`(`jose`), `.env.example`
- Test: `apps/server/test/auth.test.ts`

**Interfaces:**
- Consumes: Task 1의 `User`, `ownerUser`, `enterAs`, `slugForEmail`
- Produces:
  - `type VerifyJwt = (token: string) => Promise<{ email: string }>`
  - `accessVerifier(): VerifyJwt | null` — 팀 도메인·AUD가 있으면 `jose`의 `createRemoteJWKSet(new URL('https://<team>/cdn-cgi/access/certs'))` + `jwtVerify(token, jwks, { issuer: 'https://<team>', audience: <AUD> })`, 없으면 `null`
  - `isLocalRequest(headers: Record<string, string | string[] | undefined>): boolean`
  - `resolveUser(headers, verify: VerifyJwt | null): Promise<User | { status: 401 | 403; message: string }>`
  - `allowedFriends(): string[]` — `CUTLAB_USERS` 소문자 목록
  - `AppDeps.verifyAccessJwt?: VerifyJwt`(테스트 주입)
  - `GET /api/me` → `{ email: string; owner: boolean; shared: boolean }` (`shared` = 친구 목록이 비어 있지 않음)
- 훅: `onRequest`에서 `resolveUser` → 실패면 그 상태와 `{ message }`로 응답, 성공이면 `enterAs(user)`. 모든 경로에 적용.
- 문구: 401 `'로그인이 필요해요. 주소로 다시 접속해 주세요'`, 403 `'이 계정은 CutLab을 쓸 수 없어요. 주인에게 이메일을 등록해 달라고 해 주세요'`

- [ ] **Step 1: 실패 테스트 작성** (`buildApp({ verifyAccessJwt })`로 가짜 검증기 주입, `env`는 테스트에서 설정)

```ts
const remote = { host: 'cutlab.example.com', 'cf-ray': 'x', 'cf-connecting-ip': '1.2.3.4' };
it('plain local request is the owner', async () => {
  expect((await app.inject({ url: '/api/me' })).json()).toMatchObject({ owner: true });
});
it('tunnel request without JWT is 401, not owner', async () => {
  expect((await app.inject({ url: '/api/me', headers: remote })).statusCode).toBe(401);
});
it('localhost Host but with Cf-Ray is still remote', async () => {
  expect((await app.inject({ url: '/api/me', headers: { host: '127.0.0.1:5178', 'cf-ray': 'x' } })).statusCode).toBe(401);
});
it('valid JWT for a listed friend', async () => {
  process.env.CUTLAB_USERS = 'friend@x.com';
  const r = await app.inject({ url: '/api/me', headers: { ...remote, 'cf-access-jwt-assertion': 'ok:Friend@X.com' } });
  expect(r.json()).toEqual({ email: 'friend@x.com', owner: false, shared: true });
});
it('valid JWT for the owner email is the owner', async () => { /* CUTLAB_OWNER_EMAIL=me@x.com → owner: true */ });
it('valid JWT but unlisted email is 403', async () => { /* → 403 */ });
it('invalid JWT is 401', async () => { /* 가짜 검증기가 throw → 401 */ });
it('no CF config: remote is 401 even with a JWT header', async () => { /* verifyAccessJwt 없음 + CF_ACCESS_* 비움 → 401 */ });
```
가짜 검증기: `async (t) => { if (!t.startsWith('ok:')) throw new Error('bad'); return { email: t.slice(3) }; }`

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/auth.test.ts` → FAIL
- [ ] **Step 3: `npm i jose -w @cutlab/server`, `auth.ts` 구현, `app.ts`에 훅·`/api/me` 추가, `.env.example`에 5개 값 설명 추가**
- [ ] **Step 4: 통과 + 전체 서버 회귀** — `npx vitest run apps/server` → PASS(기존 테스트는 로컬 주인으로 통과)
- [ ] **Step 5: 커밋** — `feat(server): Cloudflare Access로 사람을 구분한다`

---

### Task 3: 사람별 데이터 분리와 주인 전용 기능

**Files:**
- Modify: `apps/server/src/app.ts`(주인 전용 가드, 설정 저장 시 `watchFolders` 제거), `apps/server/src/index.ts`(시작 시 모든 홈 복구)
- Create: `apps/server/src/users.ts`
- Test: `apps/server/test/multi-user.test.ts`

**Interfaces:**
- Consumes: Task 1·2
- Produces:
  - `allUsers(): User[]` — 주인 + `CUTLAB_USERS`의 친구(`users.ts`)
  - `forEachUser(fn: () => Promise<void>): Promise<void>` — 각 사람 컨텍스트에서 순서대로 실행
  - `requireOwner(): void` — 주인이 아니면 `HttpError(403, '이 기능은 CutLab을 켠 컴퓨터의 주인만 쓸 수 있어요')`
- `index.ts`: `recoverInterrupted()`·`recoverLibrary()`를 `forEachUser`로 감싼다.
- `PUT /api/settings`: 주인이 아니면 `watchFolders`를 `[]`로 강제. `GET /api/settings`도 친구에게는 `watchFolders: []`.

- [ ] **Step 1: 실패 테스트 작성** (Task 2의 가짜 검증기, 친구 헤더 헬퍼 `asFriend`)

```ts
it('friend sees only their own projects and library', async () => {
  await store.createProject({ /* 주인 프로젝트 */ });
  expect((await app.inject({ url: '/api/projects', headers: asFriend })).json()).toEqual([]);
});
it('friend cannot open owner files even with the id', async () => {
  const p = await store.createProject({ /* 주인 */ });
  writeFileSync(join(store.projectDir(p.id), 'output.mp4'), 'x');
  expect((await app.inject({ url: `/api/projects/${p.id}/files/output.mp4`, headers: asFriend })).statusCode).toBe(404);
});
it.each([
  ['GET', '/api/folders/files'],
  ['POST', '/api/library/local'],
  ['POST', '/api/projects/abc/capcut-draft'],
])('%s %s is owner-only (403 for friends)', async (method, url) => { /* → 403 */ });
it('friend settings never keep watchFolders', async () => { /* PUT { watchFolders: ['~/Movies'] } → 이후 GET → [] */ });
it('youtube token is stored per person', async () => { /* 친구 컨텍스트 tokenFile()이 users/<slug>/youtube-token.json */ });
it('startup recovery runs for every person', async () => { /* 친구 홈의 'rendering' 프로젝트가 forEachUser(recoverInterrupted) 뒤 error */ });
```

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/multi-user.test.ts` → FAIL(주인 전용 403, 설정)
- [ ] **Step 3: `users.ts`, 가드, 설정 처리, `index.ts` 수정**
- [ ] **Step 4: 통과 + 서버 회귀** — `npx vitest run apps/server` → PASS
- [ ] **Step 5: 커밋** — `feat(server): 친구 데이터 분리와 주인 전용 기능 잠금`

---

### Task 4: 유튜브 연결을 도메인 주소로

**Files:**
- Modify: `apps/server/src/youtube/oauth.ts`, `apps/server/src/app.ts`(connect/callback), `README.md`(구글 콘솔에 두 주소 등록)
- Test: `apps/server/test/youtube.test.ts`(추가)

**Interfaces:**
- Consumes: Task 2의 `isLocalRequest`, Task 1의 `currentUser`
- Produces:
  - `redirectUri(remote: boolean): string` — 원격이면 `${PUBLIC_URL}/api/youtube/callback`(끝 `/` 제거), 아니면 지금 값
  - `authUrl(state: string, redirect: string): string`
  - `exchangeCode(code: string, redirect: string, fetchImpl: typeof fetch): Promise<void>`
  - `app.ts`: `oauthStates: Map<string, { userId: string; redirect: string }>`
- 원격인데 `PUBLIC_URL`이 비면 connect가 `HttpError(400, 'PUBLIC_URL을 .env에 넣어 주세요')`.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('remote connect uses PUBLIC_URL as the redirect', async () => {
  process.env.PUBLIC_URL = 'https://cutlab.example.com/';
  const r = await app.inject({ url: '/api/youtube/connect', headers: asFriend });
  expect(new URL(r.headers.location as string).searchParams.get('redirect_uri')).toBe('https://cutlab.example.com/api/youtube/callback');
});
it('local connect keeps 127.0.0.1', async () => { /* redirect_uri === http://127.0.0.1:5178/api/youtube/callback */ });
it('state from one person is rejected for another', async () => {
  // 친구 A로 connect → state 추출 → 친구 B 헤더로 callback?code=c&state=<A의 state> → 본문에 '만료' 문구, exchange 호출 없음
});
it('callback exchanges with the same redirect it started with', async () => { /* fetch mock의 body에 redirect_uri가 PUBLIC_URL 기반 */ });
```

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/youtube.test.ts` → FAIL
- [ ] **Step 3: 구현.** README의 유튜브 안내에 "승인된 리디렉션 URI에 `http://127.0.0.1:5178/api/youtube/callback`과 `https://<도메인>/api/youtube/callback` 둘 다" 추가.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `feat(server): 원격 접속에서도 유튜브 연결`

---

### Task 5: 렌더 대기열

**Files:**
- Create: `apps/server/src/render/queue.ts`
- Modify: `apps/server/src/app.ts`(`deps.render ?? realRender`를 대기열로 감쌈), `apps/server/src/store.ts`(`Project.renderQueue?: number`), `apps/web/src/api.ts`(타입), `apps/web/src/pages/QuickCreate.tsx`, `apps/web/src/pages/Review.tsx`
- Test: `apps/server/test/render-queue.test.ts`, `apps/web/test/render-queue.test.tsx`

**Interfaces:**
- Produces:
  - `createRenderQueue(): { run<T>(id: string, job: () => Promise<T>): Promise<T>; waiting(): string[] }` — 동시 1개. `run`은 넣을 때 `AsyncResource.bind(job)`로 **넣은 사람의 컨텍스트를 묶는다.**
  - 기다리는 동안 `updateProject(id, { status: 'rendering', renderProgress: 0, renderQueue: n })`(n = 1부터 대기 순서), 시작할 때 `renderQueue: undefined`. 앞 작업이 끝날 때마다 남은 작업의 n을 갱신. 대기열 갱신도 각 작업을 넣은 사람 컨텍스트에서.
  - `app.ts`: `const queue = createRenderQueue(); const render = (id, o?) => queue.run(id, () => (deps.render ?? realRender)(id, o));` — `finishReferenceStory`·`/render`·`/export-capcut` 모두 이 `render`를 쓴다.
  - 웹: `renderQueue`가 있으면 상태 줄을 `대기 중 · ${n}번째`로 표시(진행률 막대는 값 없는 형태).
- 서버 재시작 시 대기 중이던 프로젝트는 기존 `recoverInterrupted`가 `rendering`을 오류로 돌린다(그대로 둠). `renderQueue`도 함께 지운다.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('runs one at a time in order', async () => { /* 두 job, 첫 job 진행 중에 두 번째는 시작 안 함, 끝난 순서 [a, b] */ });
it('marks waiting projects with their position', async () => { /* 세 번째 넣은 프로젝트의 renderQueue === 2 (첫 번째 실행 중), 첫 번째 끝나면 1 */ });
it("queued render runs in the enqueuer's home", async () => {
  // 주인 컨텍스트에서 오래 걸리는 job 하나, 친구 컨텍스트에서 job 하나(loadConfig().home 기록) → 친구 job의 home이 users/<slug>
});
it('a failing job does not block the next', async () => { /* 첫 job reject → 두 번째 실행 */ });
```
웹: `QuickCreate`에 `renderQueue: 2`인 detail을 주면 `'대기 중 · 2번째'` 텍스트.

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/render-queue.test.ts apps/web/test/render-queue.test.tsx` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 + 회귀** — `npx vitest run apps/server/test/render-queue.test.ts apps/web/test/render-queue.test.tsx apps/server/test/quick-create.test.ts apps/server/test/routes.test.ts` → PASS
- [ ] **Step 5: 커밋** — `feat: 렌더를 한 번에 하나씩, 대기 순서 표시`

---

### Task 6: 조각 업로드

**Files:**
- Create: `apps/server/src/uploads.ts`, `apps/web/src/upload.ts`
- Modify: `apps/server/src/app.ts`(라우트 3개), `apps/server/src/index.ts`(오래된 조각 정리), `apps/web/src/api.ts`(`uploadToLibrary`가 조각 업로드 사용, 진행률 콜백)
- Test: `apps/server/test/uploads.test.ts`, `apps/web/test/upload.test.ts`

**Interfaces:**
- 서버(`uploads.ts`, 사람 홈의 `uploads/` 아래 `<id>.part` + `<id>.json { name, size, createdAt }`):
  - `startUpload(name: string, size: number): Promise<{ uploadId: string }>` — size는 1 B~4 GB, 이름의 확장자는 `VIDEO_EXT`
  - `writeChunk(uploadId: string, offset: number, data: Buffer): Promise<{ received: number }>` — `offset` 위치에 그대로 쓴다(같은 offset 재전송은 덮어쓰기라 결과 동일). `offset + data.length > size`면 400. `received` = 지금 파일에서 쓰인 최대 끝 위치.
  - `finishUpload(uploadId: string): Promise<{ path: string; name: string }>` — 크기가 `size`와 다르면 400 `'업로드가 끝나지 않았어요. 다시 올려 주세요'`
  - `cleanupStaleUploads(maxAgeMs = 24 * 3600_000): Promise<void>` — 모든 사람 홈에서(`forEachUser`)
  - 라우트: `POST /api/uploads` `{ name, size }` → `{ uploadId }` / `PUT /api/uploads/:id?offset=N`(`application/octet-stream`, 이 라우트만 bodyLimit 60 MB) → `{ received }` / `POST /api/uploads/:id/complete` → `probeOrThrow` 후 `library.addUpload` → 201 `LibraryItem`. 없는 `uploadId`는 404(다른 사람 것도 자기 홈에 없으니 404).
  - `index.ts`: 시작 시 + 1시간마다 `cleanupStaleUploads()`
- 웹(`upload.ts`):
  - `CHUNK_SIZE = 50 * 1024 * 1024`
  - `uploadInChunks(file: File, onProgress?: (ratio: number) => void, fetchImpl = fetch): Promise<LibraryItem>` — 조각마다 최대 3번 재시도(1초·3초 간격), 끝나면 complete
  - `api.uploadToLibrary(file, onProgress?)`가 이것을 쓴다. 기존 multipart `POST /api/library`는 남겨 둔다(테스트·로컬용).
- 진행률은 지금 업로드를 보여 주는 화면(`SourcePicker`)에 "올리는 중 · 37%"로.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('assembles chunks into a library item', async () => { /* makeLetterboxClip 파일을 3조각으로 PUT → complete → 201, item.status */ });
it('re-sending the same chunk is harmless', async () => { /* 같은 offset 두 번 → 최종 파일 바이트가 원본과 같음 */ });
it('complete before all bytes is 400', async () => { /* → 400 '업로드가 끝나지 않았어요' */ });
it('chunk past declared size is 400', async () => {});
it("another person's uploadId is 404", async () => { /* 주인 start → 친구 PUT → 404 */ });
it('stale parts are removed', async () => { /* createdAt을 25시간 전으로 → cleanup → 파일 없음 */ });
```
웹: `uploadInChunks`가 120 MB 가짜 파일을 offset 0/50MB/100MB 세 번 PUT, 두 번째 조각 첫 시도 500 → 재시도 후 성공, 진행률이 1로 끝남.

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/uploads.test.ts apps/web/test/upload.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 + 회귀** — `npx vitest run apps/server/test/uploads.test.ts apps/web/test/upload.test.ts apps/server/test/library.test.ts apps/web/test/new-project.test.tsx` → PASS
- [ ] **Step 5: 커밋** — `feat: 큰 영상을 조각으로 나눠 올린다`

---

### Task 7: 화면에서 주인 전용 기능 숨기기

**Files:**
- Create: `apps/web/src/me.ts`
- Modify: `apps/web/src/api.ts`(`me()`), `apps/web/src/new/SourcePicker.tsx`(내 폴더 탭), `apps/web/src/pages/Settings.tsx`(영상 폴더 칸, 업로드 한도 안내), `apps/web/src/pages/QuickCreate.tsx`·`Editor.tsx`·`Review.tsx`(`CapcutDraftButton`), `apps/web/src/editor/UploadPanel.tsx`(한도 안내)
- Test: `apps/web/test/owner-only.test.tsx`

**Interfaces:**
- Consumes: Task 2의 `GET /api/me`
- Produces:
  - `type Me = { email: string; owner: boolean; shared: boolean }`
  - `useMe(): Me | null` — 한 번만 불러와 모듈에 기억. 불러오기 전(`null`)에는 주인 전용 요소를 **숨긴다**.
- 규칙: `owner`가 거짓이면 「내 폴더」 탭, 설정의 영상 폴더 칸, `CapcutDraftButton`을 그리지 않는다. `CapcutExport`(영상+SRT)는 모두에게 그대로.
- `shared`가 참이면 설정의 유튜브 칸과 `UploadPanel`에 한 줄: `'업로드 한도는 하루 약 6편이고, 함께 쓰는 사람과 나눠 써요.'`

- [ ] **Step 1: 실패 테스트 작성**

```tsx
it('friend does not see CapCut project button but sees the SRT export', async () => { /* fetch /api/me → owner:false, Review 렌더 → '[CapCut 프로젝트로 보내기]' 없음, 'CapCut용 영상+SRT 만들기' 있음 */ });
it('owner sees the CapCut project button', async () => {});
it('friend has no 내 폴더 tab', async () => {});
it('shared shows the upload quota note', async () => {});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/web/test/owner-only.test.tsx` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 + 웹 회귀** — `npx vitest run apps/web` → PASS (기존 테스트가 `/api/me`를 모르면 `useMe`가 `null` → 주인 전용 요소가 숨어 깨질 수 있다. 그런 테스트의 fetch mock에 `/api/me` 주인 응답을 추가한다.)
- [ ] **Step 5: 커밋** — `feat(web): 친구 화면에서 주인 전용 기능 숨기기`

---

### Task 8: 운영 실행과 설정 안내

**Files:**
- Modify: `apps/server/src/app.ts`(빌드된 웹 내보내기), `apps/server/package.json`(`@fastify/static`), `package.json`(`start` 스크립트), `.env.example`
- Create: `scripts/launchd/com.cutlab.server.plist`, `docs/remote-access.md`
- Test: `apps/server/test/static.test.ts`

**Interfaces:**
- `buildApp`: `apps/web/dist/index.html`이 있으면 `@fastify/static`으로 `apps/web/dist`를 `/`에 등록(`/api`보다 뒤, `wildcard: false`). 화면 라우팅은 해시(`#/...`)라 대체 경로 처리 불필요. `AppDeps.webDist?: string`로 테스트 경로 주입.
- 루트 `package.json`: `"start": "npm run build -w @cutlab/web && npm run start -w @cutlab/server"`
- plist: `WorkingDirectory`는 저장소 경로 자리표시자, `ProgramArguments`는 `npm run start`, `RunAtLoad`·`KeepAlive` 참, 로그는 `~/Library/Logs/cutlab.log`.
- `docs/remote-access.md`(한국어, 순서대로): 도메인을 Cloudflare에 연결 → `brew install cloudflared` → 터널 만들기, `cutlab.<도메인>` → `http://127.0.0.1:5178` → Access 앱 만들기(허용 이메일 정책), Team domain·AUD를 `.env`에 → `.env`에 `CUTLAB_OWNER_EMAIL`, `CUTLAB_USERS`, `PUBLIC_URL` → 구글 콘솔 리디렉션 URI 2개, OAuth 앱 "프로덕션" 게시, 친구 계정 → `sudo cloudflared service install`, plist 복사·`launchctl load` → 시스템 설정에서 잠자기 끄기·정전 후 자동 시작 → 확인 방법(휴대폰 LTE로 접속, 친구 계정으로 /api/me).
- 업로드 100 MB 제한, 렌더 대기열, 업로드 한도 6편을 "알아 둘 점"에 적는다.

- [ ] **Step 1: 실패 테스트 작성**

```ts
it('serves the built web at / when dist exists', async () => { /* 임시 dist/index.html 'hello' → GET / → 200 'hello' */ });
it('api still wins over static', async () => { /* GET /api/me → JSON */ });
it('no dist folder: / is 404 and api works', async () => {});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run apps/server/test/static.test.ts` → FAIL
- [ ] **Step 3: 구현과 문서·plist 작성, `npm i @fastify/static -w @cutlab/server`**
- [ ] **Step 4: 전체 확인** — `npm test` → PASS, `npm run typecheck` → 오류 없음, `npm run start` 후 `curl -s http://127.0.0.1:5178/ | head -c 100`이 HTML
- [ ] **Step 5: 커밋** — `feat: 운영 실행과 원격 접속 설정 안내`; HANDOFF.md의 기능 표에 이번 작업 한 줄 추가

# CutLab 인수인계 (HANDOFF)

마지막 갱신: 2026-12-17 · 테스트 431개 통과(7개 건너뜀)(렌더 테스트는 `CUTLAB_BROWSER` 지정)

다음 작업자(Codex 등)가 바로 이어서 일할 수 있도록 현재 상태, 작업 방식, 남은 일을 정리한 문서예요. 제품 소개와 설치법은 `README.md`, 처음 설계는 `docs/superpowers/specs/2026-12-07-cutlab-design.md`, 단계별 계획은 `docs/superpowers/plans/`에 있어요.

---

## 1. 무엇을 만드는가

영화·드라마 장면으로 **수익 창출 기준을 지키는 해설 유튜브 숏츠**를 만드는 개인용 로컬 웹 도구예요(Mac에서 실행).

흐름: 영상 고르기 → 쓸 구간 자르기 → 작품 정보 → 길이·스타일 → 화면 구성 → 확인 → 대사 인식(STT) → AI 장면 분석·대본 → AI 음성(TTS) → 편집기에서 확인·수정 → Remotion으로 1080×1920 mp4 렌더 → (선택) YouTube 업로드·예약.

사용자는 한국어로 소통해요. UI 문구, 오류 메시지, 커밋 이외의 안내는 모두 한국어로 써 주세요.

## 2. 구조

npm workspaces 모노레포.

| 경로 | 내용 |
| --- | --- |
| `packages/core` | zod 스키마, 타임라인·가드레일·포맷, `layout.ts`(화면 구성 모델), `settings.ts`(설정 타입·기본값), extras |
| `packages/templates` | Remotion 4 레이아웃(`layouts/RecapLayout.tsx`, `MessageLayout.tsx`), 자막 등 컴포넌트, 썸네일 |
| `apps/server` | Fastify 5 (포트 5178). ffmpeg(execa), OpenAI SDK, 파이프라인, 라이브러리, 퍼블릭 도메인 검색(`pd/`), YouTube(`youtube/`), QA, 렌더 |
| `apps/web` | Vite + React 18 (포트 5173, `/api`는 5178로 프록시). `@remotion/player`로 편집기 미리보기 |

웹 주요 파일:
- `pages/NewProject.tsx`: 새 숏츠 마법사(6단계). 상태와 단계 이동을 모두 여기서 관리
- `new/`: 마법사 부품
  - `SourcePicker.tsx`: 1단계 소스(파일 올리기 / 내 폴더 / 퍼블릭 도메인)
  - `ReferencePicker.tsx`: 참고 숏츠 검색과 원본 찾기(`OriginalFinder`)
  - `autoUse.ts`: 고르면 바로 클립으로 넣는 훅. 받는 중이면 다 받은 뒤에 넣음
  - `TrimBar.tsx`, `trim.ts`: 2단계 드래그 자르기
  - `ScreenStep.tsx`, `ScreenControls.tsx`, `LayoutTemplates.tsx`, `FocusPicker.tsx`: 5단계 화면 구성
  - `LayoutMock.tsx`: 9:16 휴대폰 목업. 편집 모드와 `readOnly` 모드가 있고, `overlay`는 화면 맨 아래에 그림
  - `WizardPreview.tsx`: 오른쪽 미리보기. `PreviewPlayer`가 고른 구간을 이어서 재생
- `pages/Editor.tsx` + `editor/*`: 만든 뒤 편집기
- `pages/Home.tsx` + `home/{tokens,base,home}.css`: 홈(Hallmark로 디자인). `home.css` 첫 줄에 Hallmark 스탬프가 있음
- `styles.css`: 앱 전체 스타일. 맨 위 `:root`에 색 토큰이 있음

## 3. 실행·테스트

```bash
npm install
npm run dev          # 서버 5178 + 웹 5173
npm test             # 전체 (Vitest, 렌더 테스트 포함)
npm run typecheck    # tsc -p tsconfig.json
```

- 렌더 테스트는 크롬 헤드리스가 필요해요. 이미 설치된 브라우저를 쓰려면 `CUTLAB_BROWSER=<크롬 경로>`를 지정해 주세요. 지정하지 않으면 Remotion이 자동으로 설치해요.
- 웹 테스트는 jsdom 환경이고, `fetch`는 각 테스트 파일의 `handler`로 가짜 응답을 줘요. `apps/web/test/new-project.test.tsx`에 마법사 흐름 헬퍼(`pickFile`, `toScreenStep`, `withReference` 등)가 있어요.
- 데이터 폴더는 `CUTLAB_HOME`(기본 `~/ShortsMaker`)이에요. 테스트는 임시 홈을 써요.
- 렌더 테스트가 180초 시간 초과로 실패하면 Remotion이 브라우저를 받는 중일 수 있어요. `CUTLAB_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`로 돌리면 바로 끝나요.
- **알려진 불안정 테스트:** `apps/server/test/rev2-fixes.test.ts` › "aborts a running download when the item is deleted". 가끔 `ENOTEMPTY`로 실패하고, 다시 돌리면 통과해요. 이번 작업들과 무관하고 아직 고치지 않았어요(남은 일 참고).

## 4. 환경 변수와 보안

- 실제 키는 `.env`에만 두고, `.env`는 절대 커밋하지 않아요. `.env.example`에는 실제 값을 넣지 않아요. 예전에 사용자가 OpenAI 키를 `.env.example`에 넣은 적이 있어서, 푸시됐으면 폐기하라고 안내했어요.
- 키 값은 로그나 출력에 찍지 않아요.
- 사용하는 변수:
  - OpenAI: `OPENAI_API_KEY`, `ANALYSIS_MODEL`, `STT_MODEL`, `TTS_MODEL`, `TTS_VOICE_*`, `IMAGE_MODEL`(선택)
  - ElevenLabs 음성(**사실상 필수**, 성우 목록이 여기서 나옴): `ELEVENLABS_API_KEY`(`sk_`로 시작하는 실제 키. 키 ID를 넣으면 목록이 비어요), `ELEVENLABS_MODEL`(기본 `eleven_multilingual_v2`). 성우 id가 `el:<voice_id>`이면 `tts/route.ts`가 ElevenLabs로 보내요. 감정은 문장형 지시 대신 `voice_settings`(안정성·스타일)로 옮겨요(`tts/elevenlabs.ts`). 목록은 `/api/voices`가 10분 기억해요. 예상 비용(`cost.ts`)은 아직 OpenAI 요금 기준이에요.
  - 단계별 AI 추천(선택): `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`; `GEMINI_API_KEY`, `GEMINI_MODEL`. 키가 설정된 공급자 버튼만 활성화돼요. 기본 모델은 `claude-sonnet-5`, `gemini-3.8-flash`예요.
  - 참고 숏츠 스타일 분석(단계별 만들기 2): 같은 `GEMINI_API_KEY`, 모델은 `GEMINI_VIDEO_MODEL`(기본 `gemini-3.5-flash`). 2026-12-17에 `gemini-3.8-flash`는 유튜브 영상 분석이 4분을 넘겨 실패했고 3.5-flash는 약 40초였어요.
  - TMDB 작품 검색(선택): `TMDB_API_READ_ACCESS_TOKEN`. 3단계에서 영화·드라마를 검색해 제목·연도·감독/제작자·출연진·줄거리를 입력해요. TMDB 로고와 고지 문구를 UI에 표시하며, 상업적 사용 라이선스를 확인해야 해요.
  - YouTube 업로드: `YT_CLIENT_ID`, `YT_CLIENT_SECRET`
  - 참고 숏츠 검색: `YOUTUBE_API_KEY`. `YT_API_KEY`도 받음

## 5. 작업 방식(지금까지의 관례)

- 사용자는 **main에 바로 합치는 것**을 원해요. 기능 브랜치를 만들고, 전체 테스트를 돌리고, `git merge --no-ff`로 main에 합친 뒤 푸시하고, 브랜치는 지워요.
- 새 동작에는 테스트를 먼저 써요(웹 동작은 `apps/web/test`, 서버는 `apps/server/test`).
- UI를 바꾸면 dev 서버를 띄우고 Playwright 스크린샷으로 직접 확인했어요.
- 스타일 원칙:
  - 색은 토큰으로 써요(`styles.css`의 `:root`, 홈은 `home/tokens.css`).
  - `transition: all`은 쓰지 않아요.
  - 애니메이션은 transform과 opacity만 쓰고, 길이는 160~200ms, 이징은 `cubic-bezier(0.23, 1, 0.32, 1)`이에요.
  - 모든 버튼에 `:focus-visible`이 있어요.
  - `prefers-reduced-motion`을 지켜요.

### 메인 색(노랑) 규칙 · 스튜디오 다크 테마 (2026-12-15)

앱 전체가 어두운 테마예요. 공통 토큰은 `theme-c.css`의 `:root`가 최종값이고(`styles.css`의 `:root`를 덮어씀), 홈은 `home/home.css`의 `.hm` 블록이 같은 값을 써요.

| 토큰 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `--paper` / `--panel` / `--panel-2` | #0d0e11 / #1b1e24 / #23262d | 바탕 / 카드·입력칸 / 한 단계 밝은 면 |
| `--ink` / `--graphite` / `--line` | #f3f2ee / #9aa1ab / #2f333b | 글자 / 보조 글자 / 구분선 |
| `--accent` | #ffd600 | 채우기(주요 버튼, 현재 단계, 재생헤드) |
| `--accent-ink` | #111214 | 노랑 위 글자. 노랑 바탕에는 항상 이 색 |
| `--accent-soft` | rgba(255,214,0,.12) | 옅은 강조 배경 |

- 새 스타일에 밝은 색(#fff 바탕 등)을 하드코딩하지 말고 토큰을 써 주세요. 영상 미리보기 안의 흰 글자(`.pv-*`, `.lm-*`)는 예외예요.
- 로고는 `Cut<b>Lab</b>`이고, Lab만 노랑이에요.

### 수익 창출 규칙 (2026-12-15 결정)

- 내레이션 60% 미만은 **경고(warn)** 예요. 렌더링을 막지 않아요(원본 대사 중심 숏츠를 만들 수 있게). 자막만 모드(`narrationMode: 'caption'`)와 참고 스타일 편집(`editingPreset`)은 비중을 점검하지 않아요.
- 내레이션 비중을 직접 정할 때는 10~60%만 허용해요(서버 `app.ts`, AI 추천 `suggest.ts`, `shareRange`가 같은 범위를 씀). 범위 밖 값은 서버가 400으로 거절하고, AI 추천은 `auto`로 바꿔요.
- 원본 대사 5초 초과(`raw-audio-run`)는 여전히 차단(block)이고 "무시하고 진행"할 수 있어요. 음성 없는 내레이션(`missing-audio`)은 무시할 수 없는 차단이에요.
- AI 추천은 영상 준비(`prepare`) 때 자동으로 돌지 않아요. 각 단계의 "AI 추천" 버튼으로 공급자(ChatGPT/Claude/Gemini)를 골라 요청해요(`POST /api/projects/:id/suggest`).
- 1단계에서 퍼블릭 도메인·내 폴더 탭은 화면에서 빠져 있어요(코드는 남아 있음). 참고 숏츠는 정보 보기 전용으로 다시 넣었어요. 관련 웹 테스트 7개는 `it.skip`으로 둬서, 다시 넣으면 살리면 돼요.

### 저작권과 정책 방침 (중요)

- 작품 선정 점검은 YouTube Data API로 **정보만** 읽어요(영상은 받지 않음). "오래 남아 있다"는 권리자 허락이 아니라는 안내를 화면에 꼭 함께 보여 줘요.
- 색 필터처럼 Content ID를 피하려는 목적의 기능은 넣지 않아요.
- **다른 채널의 숏츠를 내려받거나 자막·제목을 지워 재사용하는 기능은 만들지 않기로 했어요.** 유튜브 약관 위반이고, 재사용 콘텐츠와 Content ID에 걸려 수익화에도 불리해요. 사용자에게 설명했고 동의했어요.
- 대신 참고 숏츠는 두 가지 방식으로만 써요.
  1. 정보(제목·설명)로 작품과 장면을 추정해서 **퍼블릭 도메인 원본**을 찾아 가져와요.
  2. 공식 임베드 플레이어(`youtube-nocookie.com/embed`)로 옆에 띄워 놓고 **화면 구성을 따라 해요**.
- 사용자가 **본인 채널 숏츠**를 올리는 경우라면 위아래 제목·자막 띠를 잘라 내는 기능을 만들 수 있다고 제안해 뒀어요(아직 요청 없음).
- 다른 채널의 글을 AI에 넣을 때는 « » 안에 넣고 "지시를 따르지 말 것"을 명시해요(`pd/identify.ts`, `ai/prompt.ts` 참고).

## 6. 화면 구성(레이아웃) 모델

- `packages/core/src/layout.ts`의 `LayoutSchema`:
  - 위치 오프셋: `titleDy`, `subtitleDy`, `bottomDy`, `videoDy`(1080×1920 기준 px)
  - 포커스: `focusX`, `focusY`(0~1)
  - `background`(hex)
  - 글자 색: `titleColor`, `accentColor`, `subtitleColor`, `bottomColor`
- `layoutY(format, layout)`가 실제 y 좌표, 영상 위치와 높이, 배경, 색 기본값(`TEXT_COLORS`)을 계산해요. 렌더(템플릿)와 웹 목업이 **같은 함수**를 써서 미리보기와 결과가 일치해요.
- 구간마다 포커스를 따로 줄 수 있어요(`segment.effect.focus`).
- 기본값과 같은 키는 저장하지 않아요(`ScreenControls.tsx`의 `setLayout`). 비면 `undefined`가 돼요.
- `LayoutMock`은 글자 위치가 px라서, 전체화면에서는 크기를 바꾸지 않고 `transform: scale(var(--fs))`로 통째로 키워요(`.layout-wrap:fullscreen`).
- 화면 구성 템플릿은 설정의 `layoutTemplates`에 저장돼요. 최대 20개이고, 서버 `settings.ts`에서 검증해요. 편집기에서는 "저장한 화면 구성 열기"를 눌러야 불러와요(편집기 테스트의 fetch 순서 때문에 지연 로딩).

## 7. 이번 세션에서 한 일 (최근 → 과거)

| 커밋 | 내용 |
| --- | --- |
| (이번) | **정보성(명장면)·재미 요소 카테고리, 음성 빠르기, 순위 발표 효과음**: 영상 종류가 줄거리 요약 · 정보성(명대사) · 정보성(명장면) · 재미 요소 넷(재미 요소도 활성). **명장면**(`scenes`)은 명대사와 같은 순위표 구성(`analyzeQuotes`가 `category`로 갈라짐, `RANKING_NOUN`)이고, AI가 대사·화면 전환 시각과 함께 키프레임 그림(`keyframeContent`)을 보고 5~8초 장면을 고름(`SCENES_PROMPT_RULES`, `SCENES_GUIDE`). **재미 요소**(`fun`, `core/fun.ts`·`server/ai/fun.ts`): 포스터 소개 → [장면(원본 순서, 펀치라인 `punch`에 순간 확대 fx·팝 효과음·밈 스티커 `sticker`) → AI 한마디 `quip`(j 구간)] × 5~6 → 시청자 질문. `layoutFun`이 음성 뒤 길이·스티커 시각을 맞춤(`narrateAll` 끝에서 `layoutQuotes`와 함께), 「ㅋ·!」로 끝나는 짧은 말은 폭발 스티커, 나머지는 라벨. 음악 장르 comic. 심한 욕설 장면은 고르지 않게 지시. 포스터 태그는 종류별(명대사·명장면·웃긴 장면). **음성 빠르기** `timeline.voiceSpeed`(1~1.6, 없으면 1.2): 명대사·명장면·재미 요소는 1.5(`QUOTES_VOICE_SPEED`), `normalizeVoice(file, speed)`, textHash에 포함. 명대사 시간 규칙도 줄임(lead 0.5, 순위 소개 최소 1.7초). **순위 소개**: 첫 순위만 AI 예고 문장(`call`, 「먼저 5위! …」), 다음 순위는 앞 뜻풀이 끝에 「자, 4위 갑니다!」(`rankHandoff`), 순위 칸이 생길 때 새 효과음 **reveal**(띠링, ffmpeg 합성 차임). 소개 멘트는 「우리가 놓쳤을 수도 있는 명대사(명장면)」 방향 |
| (이번) | **영상 종류(카테고리) + 정보성(명대사) 바로 만들기**: 바로 만들기 화면에 「영상 종류」 선택(`VIDEO_CATEGORIES`: 줄거리 요약 · 정보성(명대사) · 재미 요소(준비 중, 비활성)). 요청 `category`(없거나 `recap`이면 지금 방식, `fun`은 400) → `project.category`, 저장된 편집표는 줄거리 요약 전용. **명대사(`quotes`)**: `analyze`가 `ai/quotes.ts`의 `analyzeQuotes`로 갈라져 AI가 명대사 5개(rank·start·end·순위표 이름 label·구어체 뜻풀이 explain)와 소개 멘트를 고름(`QUOTES_PROMPT_RULES`, 겹치면 높은 순위 우선 `cleanQuotes`) → 대사 장면을 다시 받아 적고 `snapToSpeech`·`snapToShots` → `core/quotes.ts`의 `quotesSegments`(lead·intro 작품 소개(TMDB에서 작품을 고르면 큰 포스터 w780을 `work-poster.jpg`로 받아 `timeline.workPoster`, `components/PosterIntro.tsx`가 흐린 포스터 배경 + 포스터 카드 + 「오늘의 명대사」·제목·연도. 포스터가 없으면 빈 순위표) → [c 순위 소개 「5위!」(순위표는 처음엔 비어 있고 공개된 줄만 그림. 그 순위 칸이 0.3초에 생기고 대사 label이 밀려 들어온 뒤 `focus`, 끝 0.4초 그 줄 쪽으로 확대되며 사라짐 `exit: 'zoom'`, 최소 2.4초) → q 대사(줌 전환으로 등장) → f 멈춤+뜻풀이] × N → outro 다 찬 순위표(`settled`, 1위 노랑)와 시청자 질문 「여러분은 몇 위가…? 댓글로…」 → 엔딩 카드). 구간 `voiceEmotion`(소개·순위 소개 cheerful, 뜻풀이 warm)을 `narrateAll`이 씀. 음성 뒤 `layoutQuotes`가 멈춤 길이·순위 소개 폭발 스티커·순위 배지·순위표 시각을 다시 계산(`narrateAll` 끝에서 자동). 명대사는 `branding.introStyle: 'badge'`(필름 띠·오프닝 음악 없이 처음부터 코너 배지). 오른쪽 규칙은 `QUOTES_GUIDE`. **새 연출 부품**: 구간 슬로우모션 `effect.speed`(0.25~1, 길이·대사 자막도 늘어남, `OffthreadVideo playbackRate`), 스티커 `timeline.stickers`(burst·tag·stamp·rank·note, `components/Stickers.tsx`), 순위표 `timeline.rankBoard`(`components/RankBoard.tsx`). 참고 스타일 자막은 긴 문장(18자 초과)을 쉼표에서 먼저 끊음. CapCut 내보내기에는 슬로우모션·스티커·순위표가 빠짐 |
| (이번) | **단계별 만들기 2(참고 숏츠 스타일 따라 하기)** `#/new2`, 브랜치 `feature/wizard2-reference-style`: 왼쪽 내 영상 업로드, 오른쪽 참고 숏츠 검색·링크 → 서버가 Gemini `generateContent`에 `file_data.file_uri`(유튜브 주소)만 넘겨 **영상을 받지 않고** 스타일 레시피를 뽑음(`server/src/reference/style.ts`, `POST/GET /api/reference/style`, 사람 폴더 `recipes/<videoId>.json`에 캐시). 레시피 모델·레이아웃·AI 규칙 변환은 `core/src/recipe.ts`(`normalizeRecipe`가 범위 밖 값·영상 길이 넘는 구간을 다듬음, 다른 채널 글은 « »로 감쌈). 레시피 카드에서 목표 길이·평균 컷·내레이션 수·흐름·색을 고친 뒤 「편집안 만들기」 → 기존 `/api/projects/quick`에 `recipe`를 붙여 보냄 → `analyze`가 `recipeRules`·목표 길이·컷 상한(`avgCutSec×2`, `fitQuickSegments`의 `maxDialogue`)을 씀. 레시피 프로젝트는 **렌더링하지 않고 초안에서 멈춰** 검토 화면(`#/p/<id>`)으로 감. 설계 `docs/superpowers/specs/2026-12-17-wizard2-design.md`, 계획 `docs/superpowers/plans/2026-12-17-wizard2.md` |
| (이번) | **원격 접속(Cloudflare Tunnel + Access, 본인+친구)**: 요청마다 Access JWT(또는 로컬 규칙)로 사람을 정해(`auth.ts`·`context.ts`) 그 사람 폴더(`CUTLAB_HOME/users/<slug>`)를 씀, 주인 전용 기능은 서버 403 + 화면 숨김(`GET /api/me`), 큰 영상 50 MB 조각 업로드, 렌더 서버 전체 단일 대기열, 구글 인증 state 검증, 빌드된 웹을 서버가 같이 내보냄(`npm run start`, `scripts/launchd/com.cutlab.server.plist`). 설정 방법은 `docs/remote-access.md`. 「내 폴더」 기능의 주인 전용 게이트는 `SourcePicker.tsx`의 `FolderList`에 있음(지금은 화면에 렌더되지 않음) |
| (이번) | **모든 대사에 제때 자막(장면별 다시 받아 적기)**: 긴 원본을 한 번에 받아 적으면 대사 시각이 6~8초씩 어긋나거나 빠져 자막이 엉뚱한 때 나오거나 없었음. 바로 만들기는 장면 확정(`snapToSpeech`) 뒤 **대사 장면만** 정확히 잘라(앞뒤 0.3초) 다시 받아 적고(`stt/transcribe.ts`의 `refineClips`, language ko, 편집표는 표기 교정도), 그 장면 [a, b] 안의 대사만 바꿈(옆 장면·장면 밖은 그대로, 지어낸 문구뿐이면 예전 그대로). 내레이션 장면은 음악·울음을 엉뚱한 글자로 적어 제외. 분석이 진짜 AI 클라이언트로 돌 때(또는 `sttClient`를 넘길 때)만 실행해 테스트는 API를 안 부름. 지어낸 문구 목록에 「유료광고 포함」·「자막제작」·uptitle·URL 추가, 장면 끝에 0.25초 미만 걸친 대사는 자막에서 뺌. 제1화 편집표: 712.6·725.6 두 장면을 이어지는 한 말로 합침(711.4~732.3), 결말을 「대석이도 죽는 게 무서웠어. 너만큼」까지(2587~2610.6) → 본편 약 131초 |
| (이번) | **업로드 화면 편집 규칙 최신화**: `QUICK_GUIDE`에 그동안 바뀐 규칙 반영(최대 3분, 말 중간 자르지 않기, 전환 효과 자동, 모든 대사 자막·내레이션 중 대사, 지어낸 문구·신음 제외, 내레이션 1.2배, 작품 로고(TMDB), 채널 브랜딩 섹션). 1440×900에서 스크롤 없이 두 단에 들어가게 문구를 줄임 |
| (이번) | **문장 중간 컷 보강**: `snapToSpeech`가 잘린 말이 마침표·물음표 없이 끝나고 0.3초 안에 다음 말이 이어지면 문장이 끝날 때까지 함께 넣음(6초 한도). 제1화 혼내는 장면을 장면만 받아 적어 확인한 실제 시각으로 고침(937.8~958.0, 「…엎드려 뻗쳐볼까」까지). 표기 교정에 「교육권 보호국→교권보호국」, 「감독권 나화진→감독관 나화진」 추가. **화면 전환 번쩍임 제거**: `snapToShots`가 장면 끝(시작)이 원본 화면 전환을 0.5초 이하로 넘어 다른 화면이 잠깐 비치면 경계를 전환 시각(`preprocess.cuts`)으로 맞춤(잘리는 말이 끝 0.3초·시작 0.1초 이하일 때만, 원본에서 이어지는 장면끼리는 그대로). `snapToSpeech` 다음에 바로 만들기·편집표 둘 다 적용 |
| (이번) | **영상 제작 지시(프롬프트) 보강**: `QUICK_PROMPT_RULES`에 7번(말하는 도중 시작·끝 금지, 마침표 없는 줄은 다음 줄까지 한 문장, 줄일 땐 장면을 통째로 빼기)·8번(경계를 화면 전환 시각에 맞춰 다른 화면이 번쩍이지 않게, 대사 보호가 우선) 추가. 바로 만들기 사용자 지시에 원본 화면 전환 시각 목록(`pre.cuts`)을 넣음. 업로드 화면 규칙 문구도 「말하는 도중에는 자르지 않고, 화면 전환에 맞춰 잘라요」로 |
| (이번) | **배경음악 장르별 모음**: 영상마다 새로 만들던 자동 배경음악을 장르(`MUSIC_MOODS`: 긴장·감동·통쾌·코믹·미스터리·액션)별 한 곡으로. 분석 결과에 `musicMood`(AI가 고름, 편집표는 `musicMood`, 없으면 긴장) → 타임라인 `musicMood`. `addAutoMusic`은 `~/ShortsMaker/music-library/<장르>.mp3`가 없을 때만 200초짜리를 한 번 만들고(약 $0.5) 프로젝트에 `music-auto.mp3`로 복사. 키가 없어도 모음 곡이 있으면 깔림. 모음 곡(200초)보다 긴 영상만 예전처럼 그 길이로 새로 만듦 |
| (이번) | **CapCut 초안 완성도**: 움직이는 효과는 완성 영상(`output.mp4`, 대본보다 새것일 때만)에서 그 순간만 잘라 맨 위 트랙에 얹음(`bakedWindows`: 오프닝 띠 + 전환 앞뒤 0.15/0.25초, 겹치면 합침), 엔딩 카드는 잘라서 영상 트랙 끝에 이음(길이 = `totalDuration`). 코너 배지는 Remotion `ChannelBadge` 구성(`components/BadgeStill.tsx`, 글꼴 CSS 때문에 Branding.tsx와 분리 — 서버가 Branding.tsx를 import하므로 거기에 fonts를 넣으면 서버가 죽음)으로 투명 PNG를 그려 사진 트랙으로. 소리: 채널 오프닝 음악(일정 음량+끝 페이드), 배경음악(오프닝 음악 뒤 시작·엔딩 음악 앞 종료, 곡 위치 = 영상 시각), 엔딩 음악, 엔딩 내레이션, 효과음(브랜딩·전환) 트랙. 완성 영상이 없거나 오래되면 효과를 빼고 `notes`로 알림(웹 버튼 옆 표시) |
| (이번) | **장면 끝을 정확한 시각으로**: 예전엔 한 번에 받아 적은(0.5~8초 어긋나는) 시각으로 장면 끝을 맞춘 뒤 다시 받아 적어서, 제1화 40초 「치면 안 되죠」가 0.5초 일찍 끊김. 이제 `refineWindows`(대사 장면 앞뒤 6초, 다른 장면과 안 겹치게, 대사 장면 사이 틈은 반씩)를 먼저 다시 받아 적고(`refineClips`) 그 결과로 `snapToSpeech`→`snapToShots`. 바로 만들기·편집표 둘 다. 다시 받아 적는 길이가 늘어 영상 한 편 약 2~3센트 |
| (이번) | **대사 자르지 않기 보장 + 검수**: `snapToSpeech`가 6초 한도(또는 옆 장면) 안에 문장이 다 안 들어가면 늘리지 않고 그 문장이 시작되기 전(시작 쪽은 끝난 뒤)에서 끊음. 그러면 장면이 1.5초(`SNAP.minLen`)보다 짧아질 때만 한도까지 늘림. `snapToShots`가 화면 전환에 맞추며 잘라도 되는 말꼬리는 0.15초로 줄임. 자동 검수(`qa`)에 `cut` 항목 추가: `cutSpeech`가 장면 경계 양쪽으로 0.15초 넘게 걸친 대사를 찾아 「n초 장면이 바뀌면서 대사 「…」가 잘려요」로 알림(웹 검수 패널 「대사 잘림」) |
| (이번) | **음성 인식 시각 정확도·반복 문구**: whisper에 `timestamp_granularities: ['segment']`만 주면 대사 시각이 1초 단위로 뭉개지고 틈 없이 붙어 나옴 → 모든 받아 적기에 `'word'`도 함께 요청(같은 값, 시각이 정확해짐). `dropHallucinations`가 같은 짧은 문구가 6번 넘게 연달아 나오면(「GO!」 1초마다 수십 번) 뺌. `snapToSpeech`는 장면 끝에 걸친 말이 한도 안이면 반드시 넣고, 문장이 이어지면 한도 안의 말까지만 더 넣음(걸친 말조차 한도 밖일 때만 그 앞에서 끊음) — 문장부호 없는 인식 결과 때문에 「발령 받았는데」가 통째로 빠지던 문제 |
| (이번) | **쇼츠 업로드 정보 추천**: `generateMetadata`가 쇼츠 제목 후보 3개(40자 이내, 결말 숨김, 작품명·핵심 대사 활용 — 대사도 재료로 넘김)를 더 만들어 `titleOptions`(첫째는 영상 제목), 해시태그는 `cleanHashtags`(작품명 맨 앞, #·띄어쓰기·중복 정리, 최대 10개, 끝에 쇼츠·Shorts). 바로 만들기 완성 화면 영상 아래 `UploadInfo` 카드(제목 후보·해시태그·설명 각각 복사, 「다시 추천」 = `POST /api/projects/:id/metadata`) |
| (이번) | **말 도중에 자르지 않기**(`core/speech-snap.ts`의 `snapToSpeech`): 바로 만들기(AI 구성 뒤 `fitQuickSegments` 다음, 저장된 편집표 모두)에서 대사 장면의 시작·끝이 말하는 도중(0.1초 넘게 걸침)이면 그 말이 다 들어가게 늘림(앞 0.2초·뒤 0.3초 여유, 붙어 있는 옆 말 안으로는 안 넣음, 이어지는 다른 말은 끌고 오지 않음, 한쪽 최대 6초, 다른 구간과 안 겹침). 지어낸 인식 결과·내레이션 장면은 건드리지 않음. 제1화는 끊기던 10곳이 모두 말 끝까지 들어가 본편 약 115초. 작품 제목·로고를 키우고 내림: `QUICK_LAYOUT.bottomSize` 64→80(로고 높이 104), `bottomDy` -242→-170(위쪽 1600) |
| (이번) | **기승전결 보장**: 구간에 `beat`(`hook`·`setup` 기·`rise` 승·`turn` 전·`resolve` 결, `core/timeline.ts`의 `BEATS`) 추가. 분석 JSON 스키마에 `beat`(그 밖의 모드는 null), `sanitizeOrdered`가 옮김. `QUICK_PROMPT_RULES`: 본편 대사 장면마다 beat, 기·승·전·결 각 1개 이상 이 순서, 마지막 대사 장면은 결, 결말 앞 원본이 10분 넘게 뛰면 잇는 내레이션(그땐 내레이션 3개). `quick-fit.ts`의 `beatProblems`로 점검해 문제가 있으면 길이 문제와 함께 한 번 더 요청(`storyFeedback`, 다시 받은 결과가 더 나을 때만 채택). `fitQuickSegments`는 그 역할의 마지막 한 장면과 결말(마지막 본편 장면)은 빼지 않음. 제1화 편집표도 장면마다 beat를 달고, 결말 앞 22분 점프에 「기름이 뿌려진 복도에 불길이 번지고, 가해자는 공포에 휩싸입니다.」(2514~2521초, `ep1-n7.mp3` InJoon) 추가 → 본편 약 105초 |
| (이번) | **내레이션 1.2배·대사 자막 보강·지어낸 인식 결과 제거**: `AUDIO_LEVELS.narrationSpeed` 1.2를 `normalizeVoice`가 atempo로 적용(AI 음성·편집표 녹음·엔딩 문장 모두, 길이는 다시 잼, textHash에 속도 포함). 음성 인식이 조용한 구간·음악 밑에서 지어내는 문구(점자 문자, 「시청해 주셔서 감사합니다」 등, 같은 문장이 4초 이상씩 3번 넘게 반복)를 `core/hallucination.ts`의 `dropHallucinations`로 빼고, 인식 단계(`stt/transcribe.ts`의 `cleanAndRecover`)는 그 구간만 잘라 한 번 더 받아 적어(language ko, 최대 30구간) 실제 대사를 살림. `buildSubtitles`도 걸러서 기존 프로젝트의 가짜 자막은 안 나옴(단 놓친 대사는 다시 인식해야 생김). 바로 만들기는 내레이션 구간 밑 원본 대사도 대사 자막으로 넣고(내레이션 자막 뒤에 붙여 자막 번호 유지), `Subtitle`은 대사·내레이션 자리가 다르면 둘을 동시에 그림. `QUICK_LAYOUT` 대사 자막 52px, 내레이션 64px. 「아」·「으」 같은 한 음절 소리만 있는 인식 결과도 자막에서 뺌. 제1화 편집표에 선생님이 반 학생들을 혼내는 장면(941.4~951.8초, 「반성은 머리로 하는 거 아냐 몸으로 하는 거야 / 다 같이 엎드려 뻗쳐 볼까?」)을 추가해 본편이 약 98초. **바로 만들기 길이 상한 3분**: 1~3분이면 괜찮다고 해서, 레시피 없는 바로 만들기는 목표 90초는 그대로 두되 장면을 빼는 기준을 `QUICK_LIMITS.quickMaxSec`(180초)로, AI에게 다시 요청하는 기준도 180초 초과로 바꿈(단계별 만들기 2 레시피는 예전처럼 목표×1.1, 목표×1.5) |
| (이번) | **장면 전환 효과 자동 선택**(`core/transitions.ts`의 `assignTransitions`, `templates/components/Transitions.tsx`): 바로 만들기(레시피 제외)에서 분석 뒤 컷마다 들어오는 구간의 `effect.transition`을 정함. 훅→첫 내레이션은 오프닝 띠가 있으면 비움, 내레이션↔대사 경계는 `leak`(금빛 빛 번짐), 마지막 장면으로 원본 2분 넘게 건너뛰면 `zoom`(줌 블러, 한 번), 대사→대사 원본 2분 넘는 점프는 `flash`(화이트 플래시), 나머지는 컷. 전환끼리 8초 간격, 최대 5개(`TRANSITION_RULES`). 빛 번짐·플래시는 영상 칸 위 덮개(컷 0.15초 전~0.25초 뒤), 줌 블러는 `VideoBox`가 나가는 구간 끝을 1.3배·블러, 들어오는 구간 시작을 0.85배·블러에서 풀어 줌. 효과음은 `transitionSfx`(빛 번짐 swish, 나머지 whoosh, 컷 0.1초 전). CapCut 내보내기엔 없음 |
| (이번) | **마무리 내레이션 없앰 + 채널 오프닝·엔딩 카드**(시안 B, `templates/components/Branding.tsx`): 바로 만들기 내레이션은 연결·맥락 2개뿐(`QUICK_PROMPT_RULES`, 기본 레시피 `narrationCount` 2, 제1화 편집표 마무리 구간과 `ep1-n5.mp3` 삭제). 설정 「채널 오프닝·엔딩 카드」에서 채널 주소로 「유튜브에서 가져오기」(`POST /api/settings/channel`, `youtube/channel.ts`: 이름·`customUrl` 핸들·소개 첫 줄·프로필 이미지를 `channel-icon.jpg`로, `GET /api/settings/channel-icon`) → `settings.branding {intro, endCard}`. 바로 만들기를 누를 때 켜져 있으면(레시피 제외) `project.branding`(로고는 프로젝트 폴더로 복사) → `timeline.branding`. 템플릿: 훅(첫 구간) 끝에 1.25초 필름 띠(슬레이트 「콕!」+로고+이름+소개) → 코너 배지(높이 91px, 영상 왼쪽 위 모서리에 아래쪽 51px가 걸침, 테두리 없이 그림자)가 엔딩 전까지, 끝에 `END_CARD_SEC`(3초) 엔딩 카드(로고·이름·소개, 좋아요 → 구독중 누르는 손가락, 종). `totalDuration`은 엔딩 카드 포함, 구간만은 `contentDuration`(CapCut 내보내기는 이걸 써서 오프닝·엔딩 없음). 효과음은 기존 합성음(`brandingSfx`: 휙·팝, 휙·딸깍·딸깍·띵). 완료 화면 편집기에서 영상별로 켜고 끔. **엔딩 카드 내레이션**: `narrateAll`이 같은 목소리로 `END_CARD_NARRATION`(「재밌게 보셨다면, 좋아요와 구독 부탁드려요!」)을 만들어 `branding.voice`(실패해도 영상은 계속), 엔딩 카드 0.3초부터 재생(저장된 편집표 프로젝트는 내레이션이 미리 녹음된 목소리라, 편집표의 `endCardVoiceFile`(제1화: `assets/quick/ep1-endcard.mp3`, edge-tts InJoon -5%)을 복사해 같은 목소리로; 경로는 `ai/quick-assets.ts`), 엔딩 음성은 끝 무음을 잘라(`trimTrailingSilence`) 엔딩 카드가 말 끝나고 0.6초 뒤 끝나게, 엔딩 카드 길이는 `endCardSec`(3초, 내레이션이 길면 늘림). **채널 엔딩 음악**: `music/auto.ts`의 `addOutro`가 설정 폴더 `channel-outro.mp3`(없으면 ElevenLabs로 10초 한 번 생성)를 프로젝트에 복사해 `branding.outro`, 엔딩 카드 4초 전(`OUTRO_LEAD_SEC`)부터 깔리고 배경음악은 그 사이 페이드아웃(`Music`의 `endAt`), 내레이션 동안 엔딩 음악을 줄임. 주의: 지금 `.env`의 ElevenLabs 키는 음성은 되지만 `music_generation` 권한이 없어 음악 API가 401(자동 배경음악·엔딩 음악 모두 안 만들어짐, 오류 문구로 안내 → 사용자가 권한을 켜서 이제 됨). **채널 오프닝 음악**: `addIntroMusic`이 설정 폴더 `channel-intro.mp3`(없으면 ElevenLabs로 9초, `INTRO_PROMPT`: 낮은 긴장 → 큰 한 방)를 복사하고 `measureHit`(ffmpeg ebur128 순간 라우드니스 최대 창 − 0.35초)로 한 방 시각을 재서 `branding.introMusic {file, hitSec}`. 템플릿은 한 방이 필름 띠 시작(훅 끝)에 오도록 `훅 끝 − hitSec`부터 재생(훅 대사 밑 0.35 → 한 방 0.5 → 2초에 걸쳐 빠짐), 본 배경음악은 훅 끝 + 0.6초부터 1.6초에 걸쳐 들어옴(`Music`의 `startAt`) |
| (이번) | **바로 만들기 자막·작품 제목 배치 변경**(`QUICK_LAYOUT`): 대사 자막은 영상 위 하단(`subtitleDy` -10 → 한 줄 1230~1308, 영상 칸 605~1315 안), 내레이션 자막은 영상 밖 아래(`narrationDy` 132 → 위쪽 1362), 그 아래 작품 로고·제목(`bottomDy` -242 → 위쪽 1528, `bottomSize` 64 → 로고 높이 83). 새로 만드는 프로젝트부터 적용(기존 프로젝트는 타임라인에 저장된 layout을 씀) |
| (이번) | **작품 제목 TMDB 검색·로고**(`new/WorkTitlePicker.tsx`, `tmdb.ts`의 `getTmdbLogo`·`downloadTmdbImage`, `GET /api/tmdb/:type/:id/logo`): 업로드 화면 작품 제목 칸에서 TMDB 검색(Enter·버튼) → 작품을 고르면 로고 미리보기. 바로 만들기 요청에 `tmdb: {mediaType, id}`를 보내면 서버가 한국어 제목을 `work.title`로 쓰고, 로고(PNG만, 한국어 → 영어 → 언어 없음, 같은 언어면 평점·폭 순, w500)를 프로젝트 `work-logo.png`로 받아 `project.workLogo` → `timeline.workLogo {file, aspect}`. 템플릿은 `workLogoSrc`가 있으면 최하단에 로고(높이 bottomSize×1.3, 폭 760 넘으면 줄임), 없으면 제목 글자. 받기 실패·로고 없음·TMDB 미설정이면 글자(포스터의 한국어 제목 = TMDB 한국어 제목). 받는 주소는 `image.tmdb.org/t/p/w500/*.png`만 허용. 완료 화면 편집기에서 「로고 대신 글자로」/「작품 로고로 되돌리기」. CapCut 내보내기는 로고를 사진 자료(`type: photo`, 크기는 PNG 머리말에서)로 두 번째 영상 트랙에 영상 전체 길이로 얹고(렌더와 같은 크기·자리), 로고가 있으면 제목 글자는 넣지 않음 |
| (이번) | **최하단 작품 제목**: 바로 만들기 업로드 화면의 「작품 제목」(선택, 40자)을 `POST /api/projects/quick`의 `workTitle`로 보내면 `work.title`이 되고 `layout.showBottom: true`. 참고 스타일은 `showBottom`일 때만 `layoutY`의 `bottomY`가 `REFERENCE_BOTTOM_Y`(1770)이고(아니면 null), `RecapLayout` 참고 스타일 분기가 그 자리에 `workTitle`을 그림(CapCut 내보내기도 같은 조건). `QUICK_LAYOUT.bottomSize` 56. 완료 화면 편집기와 편집실 텍스트 탭에 「작품 제목」 칸(비우면 `showBottom` 해제). 색·글꼴·크기는 「하단 제목」 줄, 위치는 미리보기 「하단 제목」 칸 |
| (이번) | **강조 제목·내레이션 자막 위치 분리**: `LayoutSchema`에 `accentDy`(제목 2줄째를 1줄 바로 아래 자리에서 더 옮김)와 `narrationDy`(내레이션 자막을 대사 자막 자리에서 더 옮김) 추가. `layoutY`가 `accentDy`·`accentY`·`narrationY`를 돌려주고, 템플릿(Recap·Message 제목 2줄째는 `position: relative; top: accentDy`, `Subtitle`은 내레이션이면 `narrationY`)과 CapCut 내보내기에 반영. 제목·대사 자막을 옮기면 강조 제목·내레이션이 따라감. 미리보기 배치 층(`PreviewLayoutOverlay`)은 칸이 제목·강조 제목·대사 자막·내레이션 자막(·하단 제목) 따로이고, 겹치는 짝은 좌우 반씩 나눠 둘 다 잡게 함(라벨 「강조 제목 위치」·「내레이션 자막 위치」 추가, 기존 「상단 제목 위치」·「자막 위치」 유지). 5단계 `LayoutMock`은 그대로. AI가 만든 바로 만들기 제목은 2줄째에 [ ]가 없는 경우가 많아 강조 색·글꼴이 안 먹던 문제 → `core/extras.ts`의 `displayTitle`이 참고 스타일이면 [ ] 없는 2줄째를 통째로 강조로 감싸 그림(템플릿 Recap·CapCut 내보내기) |
| (이번) | **바로 만들기 진행 화면**(`QuickCreate.tsx`의 `quickProgress`·`QuickSteps`): 만드는 동안 단계 목록(영상 준비 → 대사 인식 → 장면 분석·대본 → 내레이션 음성 → 배경음악(자동일 때만) → 렌더링)과 전체 %를 보여 줌. %는 끝난 단계 비중(10/20/20/15/10/25)을 더하고 렌더링만 실제 진행률을 반영(완료 전 최대 99%). 단계 사이에 잠깐 `draft`가 되는 순간도 오류가 없으면 진행 중으로 보고 계속 폴링. 만드는 중·결과 화면에서는 오른쪽 편집 규칙을 숨기고 한 단으로. 완료 단계는 초록(`--ok`), 진행 중은 점 세 개 애니메이션. **완료 화면**: "완료" 문구·"새 영상 만들기" 버튼은 없앰. 「제목·자막 편집」을 누르면 영상 오른쪽에 `editor/QuickEditor.tsx`(탭 「글 내용」: 「제목」(1줄)과 「강조 제목」(2줄, 괄호 없이 입력하면 `[…]`로 감싸 저장)을 나누고, 자막은 `Cue.kind`로 「대사 자막」·「내레이션 자막」 칸을 나눠 글을 고침(`subtitleOverrides`), 각 칸 제목 옆에 지금 색 점, 탭 「색상·폰트·위치」: 편집실 「화면 구성」과 같은 `ScreenSettings`(배경색·글자 색·글꼴·크기, `focus`는 선택이라 뺌) → `timeline.layout`. 편집기를 여는 동안 완성 영상 자리에 `editor/QuickPreview.tsx`(편집실과 같은 Remotion Player + `PreviewLayoutOverlay`)가 떠서 고친 내용이 바로 보이고, 위치는 편집실처럼 미리보기에서 끌어 옮김. 편집 상태(draft)는 `QuickCreate`가 들고 편집기·미리보기가 같이 씀.)를 열고 「저장하고 다시 렌더링」이 타임라인 저장 → 확정 → 렌더링을 차례로 부름(시간·구간은 편집실로). 렌더링이 시작되면 진행 화면으로 돌아가고 새 영상은 `?v=`로 다시 불러옴 |
| (이번) | **자동 배경음악**(`server/src/music/auto.ts`의 `addAutoMusic`): 바로 만들기에서 음악을 올리지 않고 `ELEVENLABS_API_KEY`가 있으면 프로젝트에 `autoMusic: true`. 분석·음성이 끝난 뒤 렌더링 전에 ElevenLabs 음악 API(`POST /v1/music`, `force_instrumental`, 길이=영상+1초)로 연주곡을 만들어 `music-auto.mp3`로 저장하고 `timeline.music`에 깖. 분위기는 따로 AI를 부르지 않고 제목·내레이션을 지시문(`musicPrompt`)에 넣어 ElevenLabs가 고르게 함. 비용은 분당 $0.15로 계산해 `costUsd`에 더함. 만드는 동안 상태는 새 상태 `composing`("배경음악 만드는 중", BUSY 목록에 포함). 실패하면 `musicError`만 남기고 음악 없이 렌더링(완료 화면에 사유 표시). 이미 음악이 있으면 다시 만들지 않음. 단계별 만들기 2(레시피)는 대상 아님. 가이드는 2단(`.quick-guide-cols`)으로 바꿔 1280×800에서 스크롤 없이 보임 |
| (이번) | **업로드 상태바**: 바로 만들기에서 영상을 올리는 동안 상태바(퍼센트·올린 용량/전체), 올린 뒤 확인·준비 중에는 끝을 모르는 막대(`QuickCreate.tsx`의 `UploadProgress`). 준비가 끝나면 "준비 완료" 아래에 올린 영상(라이브러리 `preview.mp4`) 미리보기를 보여 주고(업로드 칸은 전후 같은 모양). 조각 업로드 크기를 50MB → 8MB(`web/src/upload.ts`의 `CHUNK_SIZE`)로 줄여 진행률이 자주 갱신됨(서버는 아무 크기나 받음). 편집 규칙 가이드에서 「교권보호국」 제1화 안내 문구는 뺌(저장된 편집표 기능은 그대로) |
| (이번) | **바로 만들기 길이 보정**(`server/src/ai/quick-fit.ts`의 `fitQuickSegments`): AI가 지시를 어기고 긴 구간을 골라도(제2화에서 목표 90초 → 433초) 코드에서 맞춤. 대사 장면은 대사가 가장 많이 들어가는 10초 안쪽 창으로(대사 없으면 앞 6초), 내레이션 장면은 9초까지, 그래도 목표×1.1을 넘으면 말 비율이 낮은 본편 대사 장면부터 뺌(맨 앞 훅·내레이션은 유지, 본편 최소 3개). AI 결과가 목표의 1.5배를 넘으면 길이를 알려 주며 한 번 더 요청(`analyze.ts`의 `lengthFeedback`). 이미 타임라인이 있는 프로젝트는 '다시 시도'해도 분석을 건너뛰므로 보정이 적용되지 않음 |
| (이번) | **CapCut 프로젝트로 보내기**(`server/src/capcut/draft.ts`, `POST /api/projects/:id/capcut-draft`): 렌더링 없이 타임라인을 CapCut 데스크톱 프로젝트(draft)로 만들어 `~/Movies/CapCut/User Data/Projects/com.lveditor.draft`(`CAPCUT_DRAFT_DIR`로 변경)에 넣고 `root_meta_info.json` 목록에 등록(처음 한 번 `.cutlab-backup`). CapCut 공식 편집 API는 없음. 형식은 CapCut 9.5(mac)의 JSON을 따라 했고 틀은 `assets/capcut/template.json`(기기 ID·경로를 지운 것). 영상 배치는 VideoBox와 같은 계산으로 보이는 원본 영역을 crop, 위치·배율로 옮김(참고 스타일 확대, 일반 cover·포커스·punch 반영, zoomTo 애니메이션·fx·효과음·댓글 카드는 빠짐). 제목·하단 제목·자막([강조]는 글자 범위 색), 내레이션 음성, 배경음악 트랙 포함. 미디어는 draft 폴더 `media/`에 하드링크(안 되면 복사) — CapCut이 다운로드 폴더 등 일부 위치를 못 읽기 때문. CapCut이 켜져 있으면 409(목록 파일을 덮어써 새 프로젝트가 사라질 수 있음). 버튼은 편집실·검토 화면·바로 만들기 완료 화면의 「CapCut 프로젝트로 보내기」. 예전 기록의 "draft는 암호화라 하지 않음"은 이 버전에선 해당 없음 |
| (이번) | **바로 만들기 규칙·가이드·편집표**(`core/src/quick.ts`가 기준): 화면 오른쪽 `QuickGuide`가 `QUICK_GUIDE`를 보여 주고(보기 전용), AI 지시 `reference-story.ts`는 같은 `QUICK_PROMPT_RULES`(훅 맨 앞 → 연결 내레이션 → 본편 시간순 → 맥락 내레이션 → 마무리 내레이션, 내레이션 3개, 목표 90초, 제목 2줄째 [강조])를 씀. 훅을 맨 앞에 두려고 참고 스타일은 `sanitize(..., keepOrder)`로 배열 순서를 지킴(겹침만 버림). 화면은 `QUICK_LAYOUT`(검정 배경, 영상 칸 605~1315 + `videoZoom` 1.4, 제목 흰/노랑, 대사 흰·내레이션 노랑). **배경음악(선택)**: 바로 만들기에서 음악 파일을 올리면 프로젝트에 `music.*`로 복사하고 `timeline.music`(15%, 페이드 0.5/2초)을 `components/Music.tsx`가 깔아 줌. **저장된 편집표**: 원본 길이가 `QUICK_PLANS`와 ±1초면(제1화 2959.67초) AI 없이 편집표로 타임라인을 만들고(`analyze.ts`의 `fromPlan`), 자막 표기 교정(`textFixes`)과 `apps/server/assets/quick/`의 미리 만든 내레이션 음성(textHash `preset-…`, 문장을 고치면 새로 만듦)을 씀. 참고 스타일 자막을 구절로 나눌 때 `kind`를 잃던 문제도 고침(내레이션 색 적용) |
| (이번) | **CapCut용 내려받기(영상+SRT)**: 완성 뒤 편집실·검토 화면의 「CapCut용 영상+SRT 만들기」→ `POST /api/projects/:id/export-capcut`가 `render(id, { clean: true })`로 자막 없는 `output-clean.mp4`와 `subtitles.srt`(`templates/src/srt.ts`의 `toSrt`, [강조] 괄호 제거)를 만듦. 만드는 동안 상태는 `rendering`, 실패해도 완성 영상은 그대로라 `done`+`error`. 준비되면 `detail.hasCapcut`이 참이고 두 파일 링크가 나옴. 다시 렌더링하면 예전 CapCut용 파일은 지움. CapCut 프로젝트 파일(draft) 직접 만들기는 비공개·암호화 형식이라 하지 않음 |
| (이번) | **편집기 배치는 큰 미리보기에서 바로**(`editor/PreviewLayoutOverlay.tsx`): 텍스트 칸을 열면 플레이어 위에 제목·자막·하단 제목 점선 틀이 생기고, 눌러 고른 뒤 위아래로 끌거나 ↑↓(Shift 50px)로 옮김. 영상은 '영상 ↕' 손잡이(영상 칸 클릭 재생은 그대로). 참고 스타일 배치(`layoutY` preset)와 표시 끔도 따름. 위치·배치 카드는 안내 문구 + (참고 스타일이면) 제목/자막 표시 체크만 남기고, 휴대폰 목업·크기·위치 슬라이더는 뺌(크기는 글꼴·크기 카드) |
| (이번) | 검토 화면(`#/p/…`)에서도 '저장한 화면 구성' 제거 → 화면에서 템플릿을 고르는 곳이 없어 `new/LayoutTemplates.tsx`와 관련 CSS·테스트 삭제(글꼴 줄 테스트는 `typography-rows.test.tsx`로 이름 바꿈). 서버 설정의 `layoutTemplates` 필드는 남아 있음(쓰는 화면 없음) |
| (이번) | 편집기에서 '저장한 화면 구성' 제거(텍스트 › 화면 구성 탭과 화면 구성 칸). 이제 화면 구성 템플릿을 고르는 곳은 검토 화면(`#/p/…`, Review.tsx)뿐. 설정의 `layoutTemplates` 저장 기능(서버)은 그대로 |
| (이번) | **화면 구성 설정을 공용 부품으로**(`new/ScreenSettings.tsx`: 배경색·글자 색·글꼴·크기·영상 포커스·기본값으로). 5단계와 편집기가 같이 씀. 편집기 텍스트 탭은 [텍스트] [화면 구성] 두 탭(예전 '위치'+'색상·글꼴'을 합침): 위치·배치(휴대폰 목업) → ScreenSettings(`compact`, 한 줄에 한 카드, 포커스는 구간별까지 되는 FocusEditor) → 저장한 화면 구성. 목업 제목은 두 줄 모두 [강조]를 색으로 표시 |
| (이번) | 구간 카드를 누르면 그 장면으로 이동(입력칸·버튼을 누를 때는 이동 안 함, 자막 카드도 같음). 구간 카드의 **유형 선택 상자(내레이션/원본 대사/정지) 제거**: 유형은 AI 분석이 정한 그대로이고 편집기에서는 바꾸지 않음 |
| (이번) | 참고 스타일 편집(`editingPreset`)의 **자막 탭을 선택 상자 대신 카드 목록**으로(`editor/CueList.tsx`): 자막마다 번호·분:초 시간(누르면 이동)·내용 입력. 고친 자막엔 '원래대로', 추가한 자막엔 시작·끝(분:초)·삭제. '재생 위치에 자막 추가'는 카드 머리에. 목록은 카드 안에서 스크롤, 고른 자막으로 목록만 이동. `ClockInput`은 SegmentList에서 내보냄 |
| (이번) | **구간 카드 탭별 분리**(`SegmentList`의 `mode`): 머리줄은 `#번호 · 유형`과 분:초 시간(`editor/time.ts`의 `formatClock`/`parseClock`, 누르면 그 위치로). 미디어=유형·시작·끝(분:초 입력, 잘못 쓰면 원래 값)·삭제·구간 추가 / 오디오=내레이션 대본·음성 없이 자막만 / 자막=대사 자막·내레이션 자막(비우면 'auto'). 편집기 오디오·자막 칸의 '선택한 구간 대본/자막' 카드는 목록과 겹쳐서 뺌. 검토 화면(Review)은 `mode='all'` |
| (이번) | 편집기 구간 목록(오디오·자막·미디어 칸)은 **카드 안에서만 스크롤**(`.inspector-list`, 최대 min(440px, 52vh)). 타임라인에서 구간을 고르면 목록만 그 구간으로 스크롤(`SegmentList`의 `data-seg`) |
| (이번) | **편집기(`#/studio/…`) 오른쪽 칸을 단계별 화면 카드 디자인으로**: `InspectorCard`(Editor.tsx 맨 아래)로 텍스트 내용·화면 형식 / 위치·배치·영상 포커스·저장한 화면 구성 / 배경색·글자 색·글꼴·크기(5단계와 같은 `TextColors typography={false}`+`TextTypography`) / 나레이션 방식·성우·감정(지금 성우 이름 표시, 오디오 칸을 열면 목록 불러옴)·선택한 구간 대본·구간 목록 / 자막을 카드로. 텍스트 탭 이름 '색상'→'색상·글꼴'. 구간 목록 줄은 [구간·유형]/[시작·끝·삭제] 두 줄, 체크박스는 글자 옆. 원래 `.card`(효과·점검)도 같은 모양 |
| (이번) | **TMDB 로고 수정**: 예전 외부 주소가 403이라 깨져 보였음. TMDB 로고 안내 페이지(themoviedb.org/about/logos-attribution)의 공식 'Primary long (blue)' SVG를 `apps/web/public/brand/tmdb-logo.svg`로 넣고 그걸 씀(폭 180px). 로고를 바꾸려면 같은 페이지에서 받아 이 파일을 바꾸면 됨 |
| (이번) | 3단계 작품 내용 칸(`.work-details-pane`)에 TMDB 검색 칸과 같은 배경(`--paper`). |
| (이번) | 4단계 **영상 길이를 카드로**(`.style-length-pane`, 아래 두 카드와 같은 모양). 선택지는 3칸 타일 + 직접 그린 라디오 점(`.length-dot`, 고르면 노란 점과 테두리). 예전 `.targets` 스타일은 다른 곳에서 안 씀 |
| (이번) | 4단계 AI 추천 버튼을 **영상 구성 요청 카드 안**으로 옮기고, 적용하면 **요청 문구(prompt)만** 채움(길이·해설 시각·비중·감정·성우는 그대로). 추천 창의 4단계 요약도 요청 문구만 보여 줌. 서버 `suggest`는 그대로(다른 값도 돌려주지만 4단계에서는 안 씀) |
| (이번) | 5단계: 영상 포커스 카드는 내용 높이만큼, 남는 높이는 글자 색·글꼴·크기 카드가 가져감(두 카드 줄이 같은 높이로 늘어남, 최소 36px) |
| (이번) | 5단계 폭: 미리보기 칸 300px(휴대폰 목업은 칸 크기에 맞춰 180~280px, `ScreenStep`의 ResizeObserver), 스타일 설정 칸이 나머지 전부. 설정 카드는 세로로 칸을 꽉 채움(영상 포커스 줄이 남는 높이를 가져가고, 모자라면 칸 안에서 스크롤). 미리보기 설명 문구는 제목과 겹쳐서 뺌 |
| (이번) | 글꼴·크기 줄을 **제목 → 강조 → 내레이션 자막 → 대사 자막 → 하단 제목** 순서로(색 카드와 같은 순서). **강조 글꼴·크기**(`layout.accentFont`, `accentSize` %, 기본은 제목 글꼴·100%)를 `RichText`의 `accentFont`/`accentScale`로 제목·하단 제목에 적용(강조가 커진 만큼 줄바꿈 폭을 줄여 맞춤). **내레이션 자막 크기**(`narrationSize`, 기본은 대사 자막 크기). 글자 색·글꼴·크기 카드의 줄 높이를 36px로 통일 |
| (이번) | 5단계 설정: **글자 색(왼쪽) · 글꼴·크기(오른쪽)** 카드를 나란히 배치(1100px 이하에서는 위아래). 배경색·영상 포커스는 한 줄 전체 |
| (이번) | 5단계의 '템플릿 선택' 카드 제거(사용자 요청). 저장한 화면 구성은 그 뒤 편집기에서도 빠짐(검토 화면에만 남음) |
| (이번) | 5단계에서 **영상 형식(스토리형/명작 메시지형) 선택 제거**(형식은 AI 추천·분석이 정함). 설정 칸을 배경색 / 글자 색 / **글꼴·크기** 카드로 분리(`TextColors typography={false}` + `TextTypography`, 편집기·검토 화면은 예전처럼 한 칸). 템플릿 삭제 전에 확인 창 |
| (이번) | **글꼴 14종**(`core/layout.ts`의 `FONTS`, 모두 SIL OFL/상업 무료): 굵은 제목(검은고딕·도현·주아·가석·베이글), 깔끔한 고딕(프리텐다드·본고딕·고딕 A1·IBM Plex), 명조·감성(나눔명조·고운바탕), 손글씨(나눔펜·개구·감자꽃). 글꼴 파일은 `templates/src/fonts.ts`에서 한 번에 불러오고 렌더 전 `loadFonts`로 기다림. 굵기는 `fontWeight(id)`. 내레이션 자막 글꼴을 따로 고를 수 있음(`layout.narrationFont`, 기본 검은고딕). **5단계 맨 위 '템플릿 선택' 카드**(`TemplateCard`): 저장한 구성을 선택 상자로 고르면 바로 적용, 삭제·지금 구성 저장. 5단계 설정 칸은 길어지면 안에서 스크롤 |
| (이번) | **성우 목록을 ElevenLabs 줄거리 낭독 성우로 교체**: `/api/voices`가 보이스 라이브러리(`/v1/shared-voices`, language=ko, use_cases=narrative_story·entertainment_tv)에서 한국어(`language==='ko'`, 방송용 분류엔 다른 언어가 섞여 걸러 냄)만, 줄거리 낭독 12명 + 방송용 8명을 많이 쓰인 순으로 보여 줌(`listStoryVoices`, 10분 캐시). 무료 계정에서 못 쓰는 성우는 '유료 요금제' 표시. 예전 OpenAI 성우·내 계정 목소리는 목록에서 뺌(예전 프로젝트에 저장된 성우는 '예전 성우'로 표시되고 그대로 동작). 처음 쓰는 라이브러리 성우는 TTS가 400/404면 `/v1/voices/add/{owner}/{id}`로 계정에 추가한 뒤 다시 시도. 미리듣기는 감정이 '자동'이면 라이브러리 미리듣기 mp3를 씀. 성우를 안 고르면 목록 첫 성우. 테스트는 `useTempHome`에서 ELEVENLABS_API_KEY를 지움(실제 키로 네트워크에 나가지 않게) |
| (이번) | 3단계(작품 정보)에서 **AI 추천 버튼 제거**. 작품 정보는 TMDB 검색이나 직접 입력으로 채움. 서버의 3단계 추천(`suggest`)과 다른 단계(2·4·5)의 AI 추천은 그대로 |
| (이번) | 1단계 **참고 숏츠** 다시 넣음: 업로드 오른쪽(`new/ReferenceShorts.tsx`, 좁으면 아래로). 검색 결과의 조회수·좋아요·댓글·구독자 수·구독자 대비 조회수·길이·올린 날을 **참고로만** 보여 줌(고르기·원본 찾기·가져오기 없음). 정렬: 관련도/조회수/최신(`/api/youtube/search?order=`). 구독자 수는 `channels.list`로 받고 비공개면 표시 안 함. 예전 `ReferencePicker`는 코드만 남아 있음 |
| (이번) | 드라마 숏츠 제작 기법 반영: ① 분석 후 원본 대사 구간의 **호흡(말 없는 틈) 자르기**(`core/breaths.ts`의 `trimBreaths`, STT 기준, 0.35초 넘는 틈) ② 나뉜 대사 조각 두 번째부터 **1.1배 펀치인**(`effect.punch`) ③ **음량 기준**: 프록시·내레이션을 -16 LUFS로 맞추고(`preprocess`, `normalizeVoice`), 효과음 -9dB, 내레이션 밑 원본 -16.5dB(`AUDIO_LEVELS`) ④ 3단계 **작품 선정 점검**(`GET /api/work-check`: 같은 작품 숏츠 최고 조회수=수요, 1년 넘게 남은 숏츠 수=참고) ⑤ **내레이션/대사 자막 구분**(대사 흰색 Pretendard, 내레이션 노랑 Black Han Sans, `Cue.kind`, `layout.dialogueColor`) ⑥ **첫 장면 규칙**: 프롬프트 '첫 장면(후킹)' + 경고 `silent-opening` |
| `eabb13d` | 오른쪽 미리보기 재생바를 영상 칸이 아니라 **휴대폰 화면 맨 아래**로 옮김. 마우스를 올리면 보이고, 그동안 하단 제목이 바 위로 비켜 줌 |
| `1a7bde3` | 미리보기 재생바를 **브라우저 기본 플레이어(2단계 영상)와 같은 모양**으로 맞춤: 윗줄 재생·시간·소리·전체화면, 아랫줄 얇은 흰 재생바. ⋮ 메뉴는 넣지 않음 |
| `7b469ae` | 1단계: 고른 영상이 **업로드 버튼 자리에 미리보기 카드**로 뜸(재생 가능). "삭제"를 누르면 다시 고를 수 있고, "＋ 영상 하나 더 이어붙이기"로 추가 |
| `d2f8380` | 참고 숏츠 → ① 작품·장면 추정 + 퍼블릭 도메인 원본 찾기·가져오기(`POST /api/reference/identify`), 2단계에 장면 안내 ② 5단계에 참고 숏츠 임베드 + 화면 구성 템플릿 저장·적용(편집기에도 있음) |
| `af06c45` | 1단계에서 영상을 고르면 바로 사용("+ 사용" 없앰). 업로드 아래 라이브러리 목록 제거(받는 중·실패 항목만 표시). 퍼블릭 도메인은 다 받으면 자동으로 사용. 미리보기 안 재생바 첫 버전 |
| `36c85e7` | 메인 색을 노랑으로, 로고를 예전 `Cut**Lab**` 형태로. 홈 단계 캡처 이미지 4장 다시 찍음 |
| `ad6c151` | 마법사 6단계화(5단계 "화면 구성" 추가), 글자별 색 지정(제목·강조·자막·하단 제목), 오른쪽 미리보기는 보기 전용 + 재생 가능 |
| `27c5ac6` | 홈 화면 Hallmark 리디자인(애니메이션은 emil-design-eng 기준) |

그 전 단계(rev1~rev4, 드래그 자르기, 위치·배경·포커스 조정, 참고 숏츠 검색, 내 폴더)는 `git log`와 `docs/superpowers/plans/`에 있어요.

## 8. 남은 일 / 사용자에게 제안만 해 둔 것

아직 요청받지 않았어요. 사용자가 원하면 진행해 주세요.

1. **web-design-guidelines 리뷰 지적 사항(홈 화면)**
   - "불러오는 중…"에 `aria-live`가 없음
   - 탭에 Home/End 키가 없음
   - 선택한 탭이 URL에 남지 않음
   - "이 단계부터 해 보기" 문구가 오해를 부름
   - 포커스가 안 가는 div에 `title`이 있음
   - 피드 스크롤 시 `scroll-padding-top`이 없음
   - `touch-action`과 tap-highlight 미설정
   - `hm-swap` 키프레임이 중간에 끊기지 않음
   - (`theme-color` 메타와 로고 `translate="no"`는 이미 처리함)
2. ~~컷 길이 따라 하기~~: 단계별 만들기 2의 레시피(평균 컷 길이 → 대사 장면 최대 길이)로 해결했어요. 내 영상 업로드부터 렌더까지 실제 키로 끝까지 돌려 본 적은 아직 없어요(참고 분석까지만 실제 확인).
3. **참고 장면 자동 찾기:** 지금은 2단계에 장면 설명 글만 보여 줘요. 원본 영화에서 그 장면 위치로 자동으로 이동하지는 않아요. 하려면 원본 전체를 STT하거나 장면 검색이 필요해서 비용이 커요.
4. **영상 안 댓글 카드 프로필 원 색:** 아직 예전 분홍(#e0336b)이에요(템플릿, 렌더 결과물). 노랑으로 바꿀지 사용자에게 물어봤고, 답이 없어요.
5. **예전에 올린 영상 다시 쓰기:** 업로드 아래 라이브러리 목록을 없애서, 예전에 "파일 올리기"로 올린 영상은 목록에서 다시 고를 수 없어요(내 폴더에서 가져온 파일은 재사용 가능). 필요하면 접어 둔 "최근 올린 영상" 목록을 되살리면 돼요.
6. **불안정 테스트 수정:** `rev2-fixes.test.ts`의 다운로드 중 삭제 테스트. 다운로드가 끝나기 전에 폴더를 지우다가 `ENOTEMPTY`가 나요. 삭제 시 다운로드 중단을 기다리거나 `rm`을 재시도하면 될 것으로 보여요.
7. **본인 채널 숏츠 정리 기능:** 위아래 제목·자막 띠를 잘라 영상만 쓰는 기능. 본인 영상인 경우에만 해당해요.

## 9. 사용자 선호 메모

- 결과를 짧게 한국어로 보고하는 걸 좋아해요. 무엇이 바뀌었고 화면에서 어떻게 보이는지 위주로 써 주세요.
- 디자인이나 동작에 선택지가 있으면 2~3개를 짧게 비교하고, 추천 하나를 붙여 물어보면 잘 골라 줘요.
- 이미지 생성처럼 ChatGPT가 맡는 게 맞는 일은 ChatGPT 쪽으로 넘겨 달라는 선호가 있어요.
- Higgsfield 작업은 Higgsfield open API로 해 달라고 했어요.

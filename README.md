# CutLab

영화·드라마 클립으로 **수익 창출 기준을 지키는 해설 숏츠**를 만드는 개인용 로컬 도구.

녹화한 클립 + 작품 정보 + 프롬프트 → 대사 인식 → AI 장면 분석·내레이션 대본 → AI 음성 → 브라우저에서 확인·수정 → 1080×1920 mp4

- 포맷 2종: **스토리 몰아보기**(반말 스토리텔링 + 원본 대사), **명작 메시지**(존댓말 해설 + 마지막 메시지)
- 수익 창출 점검: 내레이션 60% 이상, 원본 대사만 나오는 구간 5초 이하, 30~120초 권장(180초 초과 불가), 같은 포맷 3연속 경고, 광고 제한 표현 경고, 확정해야 렌더링 가능
- 설계: `docs/superpowers/specs/2026-12-07-cutlab-design.md`

## 설치 (Mac)

```bash
brew install ffmpeg node       # Node 20 이상
git clone https://github.com/khamaeleon/CutLab.git && cd CutLab
npm install
cp .env.example .env           # OPENAI_API_KEY 입력
npm run dev                    # 서버(5178) + 화면(5173)
```

브라우저에서 http://localhost:5173 을 엽니다. 첫 렌더링 때 Remotion이 렌더링용 크롬을 자동으로 내려받아요(1회, 약 100MB).

작업 파일은 `~/ShortsMaker/projects/` 에 저장돼요(`.env`의 `CUTLAB_HOME`으로 변경).

## 사용 순서

1. **OBS로 장면 녹화** (10초~10분). 넷플릭스 같은 DRM 영상은 검은 화면이 되니, 공식 예고편이나 구매한 영상을 쓰세요.
2. **새로 만들기**에 클립, 작품명, 등장인물("이름: 설명"), 줄거리 메모, 프롬프트를 넣고 **초안 만들기**. 등장인물과 줄거리 메모를 넣을수록 내레이션이 정확해져요. AI는 입력하지 않은 사실을 지어내지 않도록 되어 있어요.
3. 1~3분 뒤 편집 화면이 열리면 미리보기를 보며 제목, 내레이션, 구간을 고치고 **변경 저장**(바뀐 문장만 음성을 다시 만듦).
4. **수익 창출 점검** 패널의 빨간 항목을 해결하거나, 판단 후 **무시하고 진행**.
5. **확정**, **렌더링**, **다운로드**. 오른쪽 아래 업로드 정보(제목, 설명, 해시태그)를 복사해서 YouTube에 붙여 넣으세요.

## 설정 (.env)

| 키 | 기본값 | 설명 |
|---|---|---|
| `OPENAI_API_KEY` | | 필수 |
| `ANALYSIS_MODEL` | `gpt-5.4-mini` | 장면 분석·대본. 품질이 아쉬우면 `gpt-5.4` |
| `STT_MODEL` | `whisper-1` | 대사 인식(문장별 타임스탬프 지원 모델) |
| `TTS_MODEL` | `gpt-4o-mini-tts` | AI 음성. OpenAI 최신 TTS 모델로 바꿀 수 있어요 |
| `TTS_VOICE_RECAP` / `TTS_VOICE_MESSAGE` | `onyx` / `nova` | 포맷별 목소리 |
| `CUTLAB_BROWSER` | (자동) | 이미 설치된 크롬 헤드리스 경로를 쓰고 싶을 때 |

편당 비용은 약 200~400원이에요. 프로젝트 목록과 편집 화면에 실제 사용 금액이 표시돼요.

## 명작 메시지 배경 이미지 (선택)

기본 배경은 코드로 그린 어두운 극장풍 그라데이션이에요. ChatGPT 이미지 생성으로 아래 프롬프트를 써서 만든 이미지를 `packages/templates/assets/frame-message.png`(1080×1920)로 저장하면 자동으로 쓰여요.

> 세로 1080×1920 유튜브 숏츠용 배경 이미지. 고전 영화관 분위기. 위쪽 약 25%에는 짙은 와인색 벨벳 커튼이 양옆으로 걷혀 있고 은은한 무대 조명이 비친다. 가운데 520~1600px 구간은 영상이 들어갈 자리라 단순한 어두운 영역으로 비워 둔다. 아래쪽 약 15%에는 어두운 객석 의자 실루엣. 글자, 로고, 사람 없음. 전체적으로 어둡고 따뜻한 톤.

## 개발

```bash
npm test          # 전체 테스트 (렌더링 테스트 포함, 1분 내외)
npm run typecheck
npm run studio    # Remotion Studio로 템플릿 확인
npm run e2e -- ~/Movies/clip.mov "작품명" "프롬프트"   # 실제 키로 처음부터 끝까지 (서버 실행 중일 때)
```

구조: `packages/core`(타임라인·가드레일·포맷), `packages/templates`(Remotion 레이아웃), `apps/server`(Fastify·ffmpeg·OpenAI·렌더링), `apps/web`(업로드·편집기).

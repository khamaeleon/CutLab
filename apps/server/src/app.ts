import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline as streamPipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, sep } from 'node:path';
import {
  GUARDRAIL_RULES, canRender, checkGuardrails, clampExtras, fitToNarration, markEdited, parseTimeline, totalDuration,
  narrationSeconds, TARGETS, DEFAULT_STYLE, LANGS, SFX_NAMES, LayoutSchema, type Lang, PERSPECTIVES, EMOTIONS, isVoice, QUICK_LAYOUT, findQuickPlan, isVideoCategory,
  type Emotion,
  type GuardrailRule, type Settings, type Style, type TargetSec, type Utterance, type WorkInfo,
} from '@cutlab/core';
import { buildSubtitles, findTextOverflow } from '@cutlab/templates/src/fit';
import { audioDurationMs, probe } from './media/probe';

const MUSIC_EXTS = ['.mp3', '.m4a', '.wav', '.aac'];
import { assemble, validateClips, type Clip } from './media/assemble';
import { cachedSpeechSelection, speechOnlyClips } from './stt/speech-clips';
import { prepare as realPrepare, runPipeline as realPipeline } from './pipeline';
import { generateMetadata, type Metadata } from './ai/metadata';
import { listLocalFiles, resolveLocal } from './folders';
import { NO_API_KEY, SEARCH_ORDERS, apiKey, searchShorts, type SearchOrder } from './youtube/search';
import { checkWork } from './youtube/work-check';
import { aiProviderStatus, suggest as realSuggest, usableSeconds, type AIProvider, type Suggestion } from './ai/suggest';
import { render as realRender, resolveChannelIcon } from './render/render';
import { createRenderQueue } from './render/queue';
import { exportCapcutDraft, isCapcutRunning } from './capcut/draft';
import * as store from './store';
import * as library from './library';
import { discardUpload, finishUpload, startUpload, writeChunk } from './uploads';
import { getSettings, saveSettings, settingsDir } from './settings';
import { downloadAvatar, fetchChannel } from './youtube/channel';
import { sfxDir } from './sfx';
import { makeThumbnail, type ThumbDeps } from './thumbnail';
import { runQa, type QaDeps, type QaReport } from './qa';
import { authUrl, disconnect, exchangeCode, isConfigured, isConnected, redirectUri } from './youtube/oauth';
import { nextSlot } from './youtube/schedule';
import { uploadVideo } from './youtube/upload';
import { translateProject } from './translate';
import { randomBytes } from 'node:crypto';
import { searchArchive } from './pd/archive';
import { searchCommons } from './pd/commons';
import { abortImport, reimport, startImport } from './pd/importer';
import { toEnglishQuery } from './pd/translate';
import { identifyReference, type Identified, type RefInfo } from './pd/identify';
import { narrateAll } from './tts/narrate';
import { openaiVoice } from './tts/openai';
import { elevenVoice, cachedStoryVoices } from './tts/elevenlabs';
import { addAutoMusic, addIntroMusic, addOutro } from './music/auto';
import { routedVoice } from './tts/route';
import { loadConfig } from './config';
import { accessVerifier, allowedFriends, isLocalRequest, resolveUser, type VerifyJwt } from './auth';
import { currentUser, enterAs } from './context';
import { requireOwner } from './users';
import { HttpError } from './http-error';
import { analyzeStyle, startStyle, styleState } from './reference/style';
import { StyleRecipeSchema, recipeLayout, youtubeId } from '@cutlab/core';
import { voiceSample } from './tts/samples';
import type { VoiceProvider } from './tts/types';
import { downloadTmdbImage, downloadTmdbPoster, getTmdbDetails, getTmdbLogo, searchTmdb, tmdbConfigured, type TmdbMediaType } from './tmdb';

export type AppDeps = {
  /** 빌드된 웹(dist) 경로(테스트에서 대체). 기본은 apps/web/dist */
  webDist?: string;
  /** Cloudflare Access JWT 검증(테스트에서 대체) */
  verifyAccessJwt?: VerifyJwt;
  runPipeline?: (id: string) => Promise<void>;
  /** 2단계 "다음"의 준비 작업(테스트에서 대체) */
  prepare?: (id: string) => Promise<void>;
  /** 사용자가 각 단계에서 누른 AI 추천(테스트에서 대체) */
  suggest?: (id: string, provider?: AIProvider) => Promise<Suggestion>;
  voice?: VoiceProvider;
  /** clean: 자막을 넣지 않은 CapCut용 영상(output-clean.mp4)과 subtitles.srt */
  render?: (id: string, opts?: { clean?: boolean }) => Promise<string>;
  /** 외부 HTTP(퍼블릭 도메인 검색·다운로드) */
  fetch?: typeof fetch;
  /** 한글 검색어 → 영어 */
  translate?: (q: string) => Promise<string>;
  /** 번역판 만들기용 AI(테스트에서 대체) */
  translator?: { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };
  /** 썸네일 렌더·AI 이미지(테스트에서 대체) */
  thumbnail?: ThumbDeps;
  /** 자동 검수 AI(테스트에서 대체) */
  qa?: QaDeps;
  /** 참고 숏츠 → 작품·장면 추정(테스트에서 대체) */
  identify?: (ref: RefInfo) => Promise<Identified>;
  /** CapCut 프로젝트 내보내기: 저장 폴더와 CapCut 실행 여부(테스트에서 대체) */
  capcut?: { root?: string; isRunning?: () => Promise<boolean> };
  /** 업로드 정보 다시 추천(테스트에서 바꿔 끼움) */
  metadata?: (id: string) => Promise<Metadata>;
};

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json',
};

/** 저장소 폴더 안의 파일만 Range 지원으로 보낸다. */
function serveFile(reply: FastifyReply, root: string, rel: string, range?: string) {
  const file = normalize(join(root, rel));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    return reply.status(404).send({ message: '파일이 없어요' });
  }
  const size = statSync(file).size;
  reply.header('Accept-Ranges', 'bytes').type(MIME[extname(file)] ?? 'application/octet-stream');
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return reply.status(416).header('Content-Range', `bytes */${size}`).send();
    reply.status(206).header('Content-Range', `bytes ${start}-${end}/${size}`).header('Content-Length', end - start + 1);
    return reply.send(createReadStream(file, { start, end }));
  }
  reply.header('Content-Length', size);
  return reply.send(createReadStream(file));
}

/** ffprobe로 읽어 보고, 못 읽으면 원인을 담은 오류를 던진다. */
async function probeOrThrow(file: string, log: { warn: (o: object, m: string) => void }) {
  try {
    return await probe(file);
  } catch (e) {
    const err = e as { code?: string; stderr?: string; message: string };
    if (err.code === 'ENOENT') {
      throw new HttpError(500, 'ffmpeg(ffprobe)를 찾을 수 없어요. 터미널에서 brew install ffmpeg 를 실행한 뒤 서버를 다시 켜 주세요');
    }
    const detail = (err.stderr || err.message).trim().split('\n').filter(Boolean).pop() ?? '알 수 없는 오류';
    log.warn({ err: detail, file }, 'ffprobe failed');
    throw new HttpError(400, `영상 파일을 읽지 못했어요: ${detail}`);
  }
}

export function buildApp(deps: AppDeps = {}): FastifyInstance {
  const cfg = loadConfig();
  const voice =
    deps.voice ??
    routedVoice(openaiVoice(), cfg.elevenlabsKey ? elevenVoice({ apiKey: cfg.elevenlabsKey, model: cfg.elevenlabsModel }) : undefined);
  const runPipeline = deps.runPipeline ?? ((id: string) => realPipeline(id, voice));
  const renderQueue = createRenderQueue();
  const render: NonNullable<AppDeps['render']> = (id, o) => renderQueue.run(id, () => (deps.render ?? realRender)(id, o));
  const prepareJob = deps.prepare ?? ((id: string) => realPrepare(id));
  const suggestRecommendation = deps.suggest ?? ((id: string, provider?: AIProvider) => realSuggest(id, { provider }));
  const fetchImpl = deps.fetch ?? fetch;
  const translate = deps.translate ?? ((q: string) => toEnglishQuery(q));
  const identify = deps.identify ?? ((r: RefInfo) => identifyReference(r));

  const app = Fastify({ bodyLimit: 10 * 1024 * 1024 });

  // 모든 요청에서 사람을 정한다. 실패하면 여기서 막고, 성공하면 이후 흐름 전체를 그 사람으로 둔다.
  // async 훅 안의 enterWith는 핸들러로 전달되지 않아서, 콜백 방식으로 enterAs 직후 done()을 부른다.
  app.addHook('onRequest', (req, reply, done) => {
    resolveUser(req.headers, deps.verifyAccessJwt ?? accessVerifier()).then(
      (r) => {
        if ('status' in r) return void reply.code(r.status).send({ message: r.message });
        enterAs(r);
        done();
      },
      (e) => done(e),
    );
  });
  app.get('/api/me', async () => {
    const u = currentUser();
    return { email: u.email, owner: u.owner, shared: allowedFriends().length > 0 };
  });
  app.register(multipart, { limits: { fileSize: 4 * 1024 * 1024 * 1024, files: 1 } });
  app.setErrorHandler((err, _req, reply) => {
    const status = err instanceof HttpError ? err.status : (err as any).statusCode ?? 500;
    reply.status(status).send({ message: (err as Error).message });
  });

  const qaRunning = new Set<string>();
  const qaOnce = async (id: string) => {
    qaRunning.add(id);
    try {
      return await runQa(id, deps.qa);
    } finally {
      qaRunning.delete(id);
    }
  };

  app.get('/api/tmdb/status', async () => ({ configured: tmdbConfigured() }));
  app.get<{ Querystring: { q?: string } }>('/api/tmdb/search', async (req) => {
    const query = (req.query.q ?? '').trim();
    if (query.length < 2) return { results: [] };
    if (query.length > 120) throw new HttpError(400, '검색어는 120자 이내로 입력해 주세요');
    return { results: await searchTmdb(query, fetchImpl) };
  });
  app.get<{ Params: { mediaType: string; id: string } }>('/api/tmdb/:mediaType/:id', async (req) => {
    const { mediaType, id } = req.params;
    if (mediaType !== 'movie' && mediaType !== 'tv') throw new HttpError(400, '영화 또는 드라마를 선택해 주세요');
    if (!/^\d+$/.test(id) || Number(id) <= 0) throw new HttpError(400, '작품 정보 요청이 올바르지 않아요');
    return getTmdbDetails(mediaType as TmdbMediaType, Number(id), fetchImpl);
  });
  /** 작품 로고 미리보기(바로 만들기에서 고를 때). 없으면 logo 없이 */
  app.get<{ Params: { mediaType: string; id: string } }>('/api/tmdb/:mediaType/:id/logo', async (req) => {
    const { mediaType, id } = req.params;
    if (mediaType !== 'movie' && mediaType !== 'tv') throw new HttpError(400, '영화 또는 드라마를 선택해 주세요');
    if (!/^\d+$/.test(id) || Number(id) <= 0) throw new HttpError(400, '작품 정보 요청이 올바르지 않아요');
    const logo = await getTmdbLogo(mediaType as TmdbMediaType, Number(id), fetchImpl);
    return logo ? { logo } : {};
  });

  async function detail(id: string) {
    const project = await store.getProject(id);
    const saved = await store.loadTimeline(id);
    const qa = (await store.loadJson<QaReport>(id, 'qa.json')) ?? null;
    const extra = { suggestion: await store.loadJson(id, 'suggestion.json'), qa, channel: { name: (await getSettings()).channelName }, hasThumbnail: existsSync(join(store.projectDir(id), 'thumbnail.png')), hasCapcut: ['output-clean.mp4', 'subtitles.srt'].every((f) => existsSync(join(store.projectDir(id), f))) };
    if (!saved) return { project, timeline: null, issues: [], subtitles: [], stats: null, metadata: null, ...extra };
    const fitted = fitToNarration(saved);
    const overflow = fitted.overflow;
    // 편집·음성 재생성으로 길이가 바뀌어도 효과·카드가 영상 밖으로 나가지 않게
    const timeline = clampExtras(fitted.timeline);
    const recentFormats = await store.recentFormats(2, id);
    const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
    const subtitles = buildSubtitles(timeline, utterances);
    const issues = checkGuardrails(timeline, { recentFormats, overflow, utterances, textOverflow: findTextOverflow(timeline, subtitles) });
    const total = totalDuration(timeline);
    return {
      project,
      timeline,
      utterances,
      recentFormats,
      issues,
      canRender: canRender(timeline, issues),
      subtitles,
      stats: { total, narration: narrationSeconds(timeline), coverage: total ? narrationSeconds(timeline) / total : 0 },
      metadata: await store.loadJson(id, 'metadata.json'),
      ...extra,
    };
  }

  const parseStyle = (v: Partial<Style> | undefined): Style => {
    const s = { ...DEFAULT_STYLE, ...(v ?? {}) };
    if (!(s.perspective in PERSPECTIVES)) throw new HttpError(400, '알 수 없는 해설 시각이에요');
    if (s.narrationShare !== 'auto' && (typeof s.narrationShare !== 'number' || s.narrationShare < 0.1 || s.narrationShare > 0.6)) throw new HttpError(400, '나레이션 비중은 자동 또는 10~60%로 지정해 주세요');
    if (!(s.emotion in EMOTIONS)) throw new HttpError(400, '알 수 없는 감정이에요');
    if (s.voice !== undefined && !isVoice(s.voice)) throw new HttpError(400, '알 수 없는 성우예요');
    if (s.narrationMode !== undefined && !['voice', 'caption'].includes(s.narrationMode)) throw new HttpError(400, '나레이션 설정이 올바르지 않아요');
    const ex = s.extras as Record<string, unknown> | undefined | null;
    if (ex != null && !(['commentCard', 'sfx', 'fx'] as const).every((k) => typeof ex[k] === 'boolean')) throw new HttpError(400, '부가 요소 설정이 잘못됐어요');
    const extras = ex ? { commentCard: ex.commentCard as boolean, sfx: ex.sfx as boolean, fx: ex.fx as boolean } : undefined;
    const lay = LayoutSchema.safeParse(s.layout ?? undefined);
    if (s.layout != null && (!lay.success || typeof s.layout !== 'object')) throw new HttpError(400, '글자 위치 설정이 잘못됐어요');
    const layout = lay.success && lay.data && Object.keys(lay.data).length ? lay.data : undefined;
    return { perspective: s.perspective, narrationShare: s.narrationShare, emotion: s.emotion, ...(s.narrationMode && { narrationMode: s.narrationMode }), ...(s.voice && { voice: s.voice }), ...(extras && { extras }), ...(layout && { layout }) };
  };

  const parseTarget = (v: unknown): TargetSec => {
    const n = Number(v);
    const t = TARGETS.find((x) => x.sec === n);
    if (!t) throw new HttpError(400, '길이는 1분, 2분, 3분 중에서 골라 주세요');
    return t.sec;
  };

  /** 파이프라인·렌더링 중에는 타임라인을 바꾸지 못하게 한다(저장 경합으로 편집이 사라지는 것 방지). */
  const ensureIdle = async (id: string) => {
    const p = await ensure(id);
    if (store.BUSY_STATUSES.includes(p.status)) throw new HttpError(409, '작업 중이에요. 끝난 뒤에 다시 시도해 주세요');
    return p;
  };

  const ensure = async (id: string) => {
    try {
      return await store.getProject(id);
    } catch {
      throw new HttpError(404, '프로젝트를 찾을 수 없어요');
    }
  };

  /** 바로 만들기는 사용자가 누른 요청에 한해 초안 확정과 렌더까지 진행한다. */
  const finishReferenceStory = async (id: string) => {
    try {
      await runPipeline(id);
      const p = await store.getProject(id);
      // 단계별 만들기 2(참고 스타일 레시피)는 검토 화면에서 장면표를 확인한 뒤 사용자가 렌더링한다.
      if (p.status === 'error' || p.recipe) return;
      await addAutoMusic(id);
      await addOutro(id);
      await addIntroMusic(id);
      const d = await detail(id);
      if (!d.timeline) throw new Error('영상 초안을 만들지 못했어요');
      const confirmed = { ...d.timeline, confirmed: true };
      if (!canRender(confirmed, d.issues)) {
        await store.updateProject(id, { status: 'draft', error: '렌더링 전 확인할 항목이 있어요. 편집실에서 수정해 주세요.' });
        return;
      }
      await store.saveTimeline(id, confirmed);
      await render(id);
      await qaOnce(id);
    } catch (e) {
      const p = await store.getProject(id);
      if (p.status !== 'done' && p.status !== 'error') await store.updateProject(id, { status: 'error', error: `바로 만들기 실패: ${(e as Error).message}` });
    }
  };

  // 바로 만들기: JSON { libraryId } 또는 multipart(libraryId 필드 + 선택 배경음악 파일 music)
  app.post('/api/projects/quick', async (req, reply) => {
    const tmp = await mkdtemp(join(tmpdir(), 'cutlab-quick-'));
    try {
      let id: string | undefined;
      let music: { path: string; name: string } | undefined;
      let recipeRaw: unknown;
      let workTitle = '';
      let tmdbRaw: unknown;
      let categoryRaw: unknown;
      if (req.isMultipart()) {
        for await (const part of req.parts()) {
          if (part.type === 'file') {
            const ext = extname(part.filename).toLowerCase();
            if (!MUSIC_EXTS.includes(ext)) throw new HttpError(400, '배경음악은 MP3, M4A, WAV, AAC 파일로 올려 주세요');
            const path = join(tmp, `music${ext}`);
            await streamPipeline(part.file, createWriteStream(path));
            music = { path, name: part.filename };
          } else if (part.fieldname === 'libraryId') {
            id = String(part.value);
          } else if (part.fieldname === 'workTitle') {
            workTitle = String(part.value);
          } else if (part.fieldname === 'tmdb') {
            try { tmdbRaw = JSON.parse(String(part.value)); } catch { tmdbRaw = null; }
          } else if (part.fieldname === 'category') {
            categoryRaw = String(part.value);
          } else if (part.fieldname === 'recipe') {
            try { recipeRaw = JSON.parse(String(part.value)); } catch { recipeRaw = null; }
          }
        }
      } else {
        const body = req.body as { libraryId?: string; recipe?: unknown; workTitle?: unknown; tmdb?: unknown; category?: unknown } | undefined;
        id = body?.libraryId;
        categoryRaw = body?.category;
        tmdbRaw = body?.tmdb;
        workTitle = typeof body?.workTitle === 'string' ? body.workTitle : '';
        recipeRaw = body?.recipe;
      }
      const parsedRecipe = recipeRaw === undefined ? undefined : StyleRecipeSchema.safeParse(recipeRaw);
      if (parsedRecipe && !parsedRecipe.success) throw new HttpError(400, '참고 스타일 정보를 읽지 못했어요');
      const recipe = parsedRecipe?.data;
      const item = (await library.listLibrary()).find((it) => it.id === id);
      if (!item?.file || item.status !== 'ready') throw new HttpError(400, '업로드가 끝난 영상을 선택해 주세요');
      if (item.duration < 10) throw new HttpError(400, '10초 이상 영상을 올려 주세요');
      if (music) {
        const ms = await audioDurationMs(music.path).catch(() => 0);
        if (!(ms > 0)) throw new HttpError(400, '배경음악 파일을 읽을 수 없어요');
      }
      // 영상 종류: 줄거리 요약(기본) · 정보성(명대사). 재미 요소는 아직 준비 중
      const category = categoryRaw === undefined || categoryRaw === '' ? 'recap' : categoryRaw;
      if (!isVideoCategory(category)) throw new HttpError(400, '영상 종류를 다시 골라 주세요');
      if (category === 'fun') throw new HttpError(400, '재미 요소는 아직 준비 중이에요');
      if (category === 'quotes' && recipe) throw new HttpError(400, '참고 스타일은 줄거리 요약에서만 쓸 수 있어요');
      // 저장된 편집표는 줄거리 요약 전용
      const plan = category === 'recap' ? findQuickPlan(item.duration) : undefined;
      // TMDB에서 작품을 골랐으면 한국어 제목을 쓰고 로고가 있으면 받아 둔다(실패하면 적은 제목 글자로).
      const tmdb = tmdbRaw && typeof tmdbRaw === 'object' ? tmdbRaw as { mediaType?: unknown; id?: unknown } : undefined;
      let logo: { url: string; aspect: number } | undefined;
      let poster: { url: string; year?: string } | undefined;
      if (tmdb && (tmdb.mediaType === 'movie' || tmdb.mediaType === 'tv') && Number.isInteger(tmdb.id) && Number(tmdb.id) > 0 && tmdbConfigured()) {
        try {
          const work = await getTmdbDetails(tmdb.mediaType, Number(tmdb.id), fetchImpl);
          if (work.title.trim()) workTitle = work.title;
          logo = await getTmdbLogo(tmdb.mediaType, Number(tmdb.id), fetchImpl);
          // 명대사는 작품을 소개할 때 포스터를 띄운다
          if (category === 'quotes' && work.posterLargeUrl) poster = { url: work.posterLargeUrl, ...(work.year && { year: work.year }) };
        } catch { /* TMDB가 안 되면 적은 제목 글자로 넣는다 */ }
      }
      // 드라마·영화 제목을 적으면 작품 제목으로 쓰고 영상 최하단에 보여 준다(없으면 파일 이름, 최하단 제목 없음).
      workTitle = workTitle.replace(/\s+/g, ' ').trim().slice(0, 40);
      const title = workTitle || basename(item.title, extname(item.title)).trim() || '스토리 영상';
      const project = await store.createProject({
        file: join(library.libraryDir(item.id), item.file),
        work: { title }, prompt: '', targetSec: item.duration <= 90 ? 60 : 120, editingPreset: 'reference-story',
        style: { ...DEFAULT_STYLE, narrationShare: 0.3, layout: { ...(recipe ? recipeLayout(recipe) : QUICK_LAYOUT), ...(workTitle && { showBottom: true }) } },
        ...(recipe && { recipe }),
        sources: item.attribution ? [item.attribution] : [],
        ...(music && { musicFile: music }),
        ...(!music && !recipe && loadConfig().elevenlabsKey && { autoMusic: true }),
        ...(plan && !recipe && { quickPlan: plan.id }),
        ...(category !== 'recap' && { category }),
      });
      // 채널 오프닝·엔딩 카드: 설정에서 켰으면 지금 채널 정보와 로고를 프로젝트에 담아 둔다(참고 스타일 레시피는 제외).
      const settings = await getSettings();
      if (!recipe && (settings.branding.intro || settings.branding.endCard)) {
        const logoFile = await resolveChannelIcon(store.projectDir(project.id), settings).catch(() => undefined);
        await store.updateProject(project.id, { branding: {
          name: settings.channelName, ...(settings.channelHandle && { handle: settings.channelHandle }), ...(settings.channelTagline && { tagline: settings.channelTagline }),
          ...(logoFile && { logo: logoFile }), intro: settings.branding.intro, endCard: settings.branding.endCard,
        } });
      }
      if (logo) {
        try {
          await downloadTmdbImage(logo.url, join(store.projectDir(project.id), 'work-logo.png'), fetchImpl);
          await store.updateProject(project.id, { workLogo: { file: 'work-logo.png', aspect: logo.aspect } });
        } catch { /* 로고를 못 받으면 제목 글자로 */ }
      }
      if (poster) {
        try {
          const file = `work-poster${extname(poster.url).toLowerCase()}`;
          await downloadTmdbPoster(poster.url, join(store.projectDir(project.id), file), fetchImpl);
          // TMDB 포스터는 2:3
          await store.updateProject(project.id, { workPoster: { file, aspect: 2 / 3, ...(poster.year && { year: poster.year }) } });
        } catch { /* 포스터를 못 받으면 빈 순위표로 소개 */ }
      }
      void finishReferenceStory(project.id);
      return reply.status(202).send(project);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  app.post<{ Body: { clips?: Clip[]; work?: WorkInfo; prompt?: string; targetSec?: number; style?: Partial<Style> } }>(
    '/api/projects',
    async (req, reply) => {
      const b = req.body ?? {};
      const work = b.work;
      if (!work?.title?.trim()) throw new HttpError(400, '작품명을 입력해 주세요');
      const targetSec = parseTarget(b.targetSec ?? 60);
      const style = parseStyle(b.style);
      const clips = (b.clips ?? []).map((c) => ({ libraryId: String(c.libraryId), start: Number(c.start), end: Number(c.end) }));
      const items = await library.listLibrary();
      const invalid = validateClips(clips, items, targetSec);
      if (invalid) throw new HttpError(400, invalid);
      const sources = [...new Map(
        clips.map((c) => items.find((i) => i.id === c.libraryId)?.attribution).filter((a): a is library.Attribution => !!a).map((a) => [a.sourceUrl, a]),
      ).values()];
      const project = await store.createProject({ clips, prompt: (b.prompt ?? '').trim(), work: { ...work, title: work.title.trim() }, targetSec, style, sources });
      void runPipeline(project.id);
      return reply.status(201).send(project);
    },
  );

  const pickClips = async (raw: unknown, targetSec: TargetSec) => {
    const clips = (Array.isArray(raw) ? raw : []).map((c: any) => ({ libraryId: String(c.libraryId), start: Number(c.start), end: Number(c.end) }));
    const items = await library.listLibrary();
    const invalid = validateClips(clips, items, targetSec);
    if (invalid) throw new HttpError(400, invalid);
    const sources = [...new Map(
      clips.map((c) => items.find((i) => i.id === c.libraryId)?.attribution).filter((a): a is library.Attribution => !!a).map((a) => [a.sourceUrl, a]),
    ).values()];
    return { clips, sources };
  };

  app.post<{ Body: { clips?: Clip[] } }>('/api/speech/detect', async (req) => {
    const clips = (Array.isArray(req.body?.clips) ? req.body.clips : []).map((c) => ({ libraryId: String(c.libraryId), start: Number(c.start), end: Number(c.end) }));
    const items = await library.listLibrary();
    if (!clips.length) throw new HttpError(400, '음성을 분석할 영상을 선택해 주세요');
    for (const clip of clips) {
      const item = items.find((entry) => entry.id === clip.libraryId);
      if (!item || item.status !== 'ready' || !item.file) throw new HttpError(400, '준비가 끝난 영상을 선택해 주세요');
      if (!(clip.end > clip.start) || clip.start < 0 || clip.end > item.duration + 0.5) throw new HttpError(400, '분석 구간이 영상 길이를 벗어났어요');
    }
    try {
      const result = await speechOnlyClips(clips);
      return { clips: result.clips };
    } catch (e) {
      throw new HttpError(500, `음성 구간을 분석하지 못했어요: ${(e as Error).message}`);
    }
  });

  // 2단계 "다음": 작품 정보 없이 프로젝트를 만들고 대사 인식까지 준비한다.
  app.post<{ Body: { clips?: Clip[]; reference?: unknown } }>('/api/projects/prepare', async (req, reply) => {
    const selected = await pickClips(req.body?.clips, 60);
    const clips = selected.clips;
    const speech = await cachedSpeechSelection(clips);
    const sources = selected.sources;
    const r = req.body?.reference as Record<string, unknown> | undefined;
    const reference =
      r && typeof r.videoId === 'string' && /^[\w-]{6,20}$/.test(r.videoId)
        ? {
            videoId: r.videoId, title: String(r.title ?? '').slice(0, 200), channel: String(r.channel ?? '').slice(0, 100),
            description: String(r.description ?? '').slice(0, 1000), views: Number(r.views) || 0, durationSec: Number(r.durationSec) || 0,
            url: `https://youtube.com/shorts/${r.videoId}`, ...(typeof r.thumb === 'string' && { thumb: r.thumb }),
          }
        : undefined;
    const project = await store.createProject({ clips, prompt: '', work: { title: '' }, sources });
    if (speech) {
      await store.saveJson(project.id, 'utterances.json', speech.utterances);
      if (speech.costUsd) await store.addCost(project.id, speech.costUsd);
    }
    if (reference) await store.updateProject(project.id, { reference });
    void prepareJob(project.id);
    return reply.status(201).send(await store.getProject(project.id));
  });

  app.get('/api/ai/providers', async () => aiProviderStatus());

  app.post<{ Params: { id: string }; Body: { provider?: AIProvider } }>('/api/projects/:id/suggest', async (req) => {
    const p = await ensureIdle(req.params.id);
    if (p.status !== 'setup') throw new HttpError(409, '대사 인식이 끝난 뒤 AI 추천을 사용할 수 있어요');
    const provider = req.body?.provider ?? 'chatgpt';
    if (!['chatgpt', 'claude', 'gemini'].includes(provider)) throw new HttpError(400, '지원하지 않는 AI예요');
    return suggestRecommendation(req.params.id, provider);
  });

  // 5단계 "초안 만들기": 확인한 입력으로 분석부터 이어 간다.
  app.post<{ Params: { id: string }; Body: { work?: WorkInfo; prompt?: string; targetSec?: number; style?: Partial<Style> } }>('/api/projects/:id/start', async (req, reply) => {
    const id = req.params.id;
    const p = await ensure(id);
    if (p.status !== 'setup') throw new HttpError(409, '준비가 끝난 뒤에 초안을 만들 수 있어요');
    const b = req.body ?? {};
    if (!b.work?.title?.trim()) throw new HttpError(400, '작품명을 입력해 주세요');
    const targetSec = parseTarget(b.targetSec ?? 60);
    const style = parseStyle(b.style);
    const pre = await store.loadJson<{ duration: number }>(id, 'preprocess.json');
    if (pre && targetSec * 0.8 > usableSeconds(p.clips, pre.duration)) throw new HttpError(400, `고른 구간이 ${targetSec / 60}분짜리로 만들기엔 짧아요. 더 짧은 길이를 골라 주세요`);
    await store.updateProject(id, { work: { ...b.work, title: b.work.title.trim() }, prompt: (b.prompt ?? '').trim(), targetSec, style, status: 'analyzing' });
    void runPipeline(id);
    return reply.status(202).send({ ok: true });
  });

  app.get('/api/projects', async () => store.listProjects());

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req) => {
    await ensure(req.params.id);
    return detail(req.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/retry', async (req, reply) => {
    const p = await ensureIdle(req.params.id);
    // 작품 정보를 넣기 전(준비 단계)에 실패한 프로젝트는 준비부터 다시
    void (p.editingPreset === 'reference-story' ? finishReferenceStory(req.params.id) : p.work.title.trim() ? runPipeline(req.params.id) : prepareJob(req.params.id));
    return reply.status(202).send({ ok: true });
  });

  app.post<{ Params: { id: string }; Body: { targetSec: number } }>('/api/projects/:id/regenerate', async (req, reply) => {
    const id = req.params.id;
    await ensureIdle(id);
    const targetSec = parseTarget(req.body?.targetSec);
    if ((await store.getProject(id)).translatedFrom) throw new HttpError(409, '번역판은 다시 구성할 수 없어요. 원본에서 다시 만든 뒤 번역해 주세요');
    await store.removeFile(id, 'timeline.json');
    await store.removeFile(id, 'metadata.json');
    await store.updateProject(id, { targetSec, status: 'analyzing', error: undefined });
    void runPipeline(id);
    return reply.status(202).send({ ok: true });
  });

  app.put<{ Params: { id: string }; Body: Partial<Style> }>('/api/projects/:id/style', async (req) => {
    const id = req.params.id;
    const p = await ensureIdle(id);
    const body = { ...(req.body ?? {}) } as Partial<Style> & { voice?: string | null };
    const merged = { ...(p.style ?? DEFAULT_STYLE), ...body } as Partial<Style> & { voice?: string | null };
    if (merged.voice === null) delete merged.voice; // 기본(포맷별) 목소리로 되돌리기
    const style = parseStyle(merged as Partial<Style>);
    await store.updateProject(id, { style });
    const t = await store.loadTimeline(id);
    if (t) {
      await store.saveTimeline(id, markEdited({ ...t, ...(body.narrationMode && { narrationMode: body.narrationMode }) }));
      try {
        await narrateAll(id, voice);
      } catch {
        // 실패 정보는 프로젝트 상태에 남는다.
      }
    }
    return detail(id);
  });

  // 성우는 ElevenLabs 보이스 라이브러리의 한국어 줄거리 낭독용 목소리만 보여 준다(예전 OpenAI 목소리는 목록에서 뺐다).
  app.get('/api/voices', async () => {
    const apiKey = loadConfig().elevenlabsKey;
    const voices = await cachedStoryVoices({ apiKey, fetch: deps.fetch });
    const voiceNotice = voices.length
      ? undefined
      : apiKey
        ? 'ElevenLabs에서 성우 목록을 가져오지 못했어요. .env의 ELEVENLABS_API_KEY가 sk_로 시작하는 실제 키인지 확인해 주세요'
        : '.env에 ELEVENLABS_API_KEY(sk_로 시작)를 넣으면 줄거리 낭독용 성우 목록이 나와요';
    return {
    voices,
    ...(voiceNotice && { voiceNotice }),
    emotions: Object.entries(EMOTIONS).map(([id, e]) => ({ id, label: e.label })),
    perspectives: Object.entries(PERSPECTIVES).map(([id, x]) => ({ id, label: x.label })),
    };
  });

  app.get<{ Params: { voice: string }; Querystring: { emotion?: string } }>('/api/voices/:voice/sample', async (req, reply) => {
    const v = req.params.voice;
    const emotion = (req.query.emotion ?? 'auto') as Emotion;
    if (!isVoice(v)) throw new HttpError(400, '알 수 없는 성우예요');
    if (!(emotion in EMOTIONS)) throw new HttpError(400, '알 수 없는 감정이에요');
    const file = await voiceSample(v, emotion, voice);
    return serveFile(reply, dirname(file), basename(file), req.headers.range);
  });

  app.put<{ Params: { id: string } }>('/api/projects/:id/timeline', async (req) => {
    const id = req.params.id;
    const project = await ensureIdle(id);
    let t;
    try {
      t = markEdited(parseTimeline(req.body));
    } catch (e) {
      throw new HttpError(400, `타임라인 형식 오류: ${(e as Error).message}`);
    }
    await store.saveTimeline(id, t);
    await store.updateProject(id, { style: { ...(project.style ?? DEFAULT_STYLE), narrationMode: t.narrationMode ?? 'voice' } });
    try {
      await narrateAll(id, voice);
    } catch {
      // 실패 정보는 프로젝트 상태에 남는다.
    }
    return detail(id);
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/confirm', async (req) => {
    const id = req.params.id;
    await ensureIdle(id);
    const t = await store.loadTimeline(id);
    if (!t) throw new HttpError(409, '아직 초안이 없어요');
    await store.saveTimeline(id, { ...t, confirmed: true });
    return detail(id);
  });

  app.post<{ Params: { id: string }; Body: { rule: GuardrailRule } }>('/api/projects/:id/override', async (req) => {
    const id = req.params.id;
    await ensureIdle(id);
    const rule = req.body?.rule;
    if (!GUARDRAIL_RULES.includes(rule)) throw new HttpError(400, '알 수 없는 규칙이에요');
    const t = await store.loadTimeline(id);
    if (!t) throw new HttpError(409, '아직 초안이 없어요');
    await store.saveTimeline(id, { ...t, overrides: [...new Set([...t.overrides, rule])] });
    return detail(id);
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/render', async (req, reply) => {
    const id = req.params.id;
    await ensureIdle(id);
    const d = await detail(id);
    if (!d.timeline || !d.canRender) return reply.status(409).send({ message: '확정 전이거나 해결되지 않은 차단 항목이 있어요', issues: d.issues });
    await store.saveTimeline(id, d.timeline);
    await store.removeFile(id, 'qa.json'); // 이전 영상의 검수 결과가 새 영상 것처럼 보이지 않게
    // 렌더링이 끝나면 자동 검수(실패해도 영상에는 영향 없음)
    void render(id).then(() => qaOnce(id)).catch(() => undefined);
    return reply.status(202).send({ ok: true });
  });

  /** 업로드 정보(쇼츠 제목 후보·설명·해시태그)를 다시 추천받는다 */
  app.post<{ Params: { id: string } }>('/api/projects/:id/metadata', async (req) => {
    const id = req.params.id;
    if (!(await store.loadTimeline(id))) throw new HttpError(409, '대본이 만들어진 뒤에 추천받을 수 있어요');
    return await (deps.metadata ?? generateMetadata)(id);
  });

  /** CapCut 등에서 이어 편집하도록 자막 없는 영상과 SRT 자막 파일을 만든다(완성 영상이 있을 때만). */
  app.post<{ Params: { id: string } }>('/api/projects/:id/export-capcut', async (req, reply) => {
    const id = req.params.id;
    const p = await ensureIdle(id);
    if (p.status !== 'done' || !existsSync(join(store.projectDir(id), 'output.mp4'))) throw new HttpError(409, '영상을 만든 뒤에 CapCut용 파일을 만들 수 있어요');
    void render(id, { clean: true }).catch(() => undefined);
    return reply.status(202).send({ ok: true });
  });

  /** 타임라인을 CapCut 데스크톱 프로젝트로 만든다(렌더링 없이). CapCut이 켜져 있으면 목록 파일이 덮어써질 수 있어 막는다. */
  app.post<{ Params: { id: string } }>('/api/projects/:id/capcut-draft', async (req) => {
    requireOwner();
    const id = req.params.id;
    await ensureIdle(id);
    if (!(await store.loadTimeline(id))) throw new HttpError(409, '대본이 만들어진 뒤에 CapCut 프로젝트로 보낼 수 있어요');
    if (await (deps.capcut?.isRunning ?? isCapcutRunning)()) throw new HttpError(409, 'CapCut을 완전히 종료한 뒤 다시 눌러 주세요. 켜져 있으면 새 프로젝트가 목록에서 지워질 수 있어요');
    try {
      return await exportCapcutDraft(id, { root: deps.capcut?.root });
    } catch (e) {
      throw new HttpError(400, `CapCut 프로젝트를 만들지 못했어요: ${(e as Error).message}`);
    }
  });

  app.get<{ Params: { id: string; '*': string } }>('/api/projects/:id/files/*', async (req, reply) => {
    await ensure(req.params.id);
    return serveFile(reply, store.projectDir(req.params.id), req.params['*'], req.headers.range);
  });

  app.post<{ Params: { id: string }; Body: { frameTime?: number; text?: unknown; ai?: boolean } }>('/api/projects/:id/thumbnail', async (req) => {
    const id = req.params.id;
    await ensureIdle(id);
    if (!(await store.loadTimeline(id))) throw new HttpError(409, '대본이 만들어진 뒤에 썸네일을 만들 수 있어요');
    const b = req.body ?? {};
    const text = b.text;
    if (text !== undefined && !(Array.isArray(text) && text.length === 2 && text.every((x) => typeof x === 'string' && x.trim() && x.length <= 30))) {
      throw new HttpError(400, '썸네일 문구는 두 줄(각 30자 이내)로 적어 주세요');
    }
    if (b.frameTime !== undefined && !Number.isFinite(b.frameTime)) throw new HttpError(400, '장면 시각이 잘못됐어요');
    return makeThumbnail(id, { frameTime: b.frameTime, text: text as [string, string] | undefined, ai: b.ai === true }, deps.thumbnail);
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/qa', async (req) => {
    const id = req.params.id;
    await ensureIdle(id);
    if (!existsSync(join(store.projectDir(id), 'output.mp4')) || !(await store.loadTimeline(id))) throw new HttpError(409, '영상을 만든 뒤에 검수할 수 있어요');
    if (qaRunning.has(id)) throw new HttpError(409, '검수 중이에요. 잠시 뒤에 확인해 주세요');
    return qaOnce(id);
  });

  app.post<{ Params: { id: string }; Body: { lang?: string } }>('/api/projects/:id/translate', async (req) => {
    const id = req.params.id;
    await ensureIdle(id);
    const lang = req.body?.lang;
    if (!LANGS.some((l) => l.id === lang) || lang === 'ko') throw new HttpError(400, '영어·일본어·스페인어·중국어 중에서 골라 주세요');
    if (!(await store.loadTimeline(id))) throw new HttpError(409, '대본이 만들어진 뒤에 번역판을 만들 수 있어요');
    try {
      const newId = await translateProject(id, lang as Lang, { client: deps.translator, voice }, { voiceInBackground: true });
      return { id: newId };
    } catch (e) {
      throw new HttpError(502, (e as Error).message);
    }
  });

  // ── YouTube ──
  /** 구글 인증 중인 요청: state → 시작한 사람과 그때 쓴 리디렉션 주소. */
  const oauthStates = new Map<string, { userId: string; redirect: string }>();
  const uploading = new Set<string>();
  /** 올리는 중인 영상이 잡아 둔 예약 시각(끝나면 업로드 기록으로 옮겨 간다). 사람마다 채널이 달라 `사람id|시각`으로 둔다. */
  const reservedSlots = new Set<string>();
  const takenSlots = async () => [
    ...(await store.listProjects()).map((x) => x.upload?.publishAt).filter((x): x is string => !!x),
    ...[...reservedSlots].filter((k) => k.startsWith(`${currentUser().id}|`)).map((k) => k.slice(currentUser().id.length + 1)),
  ];
  app.get('/api/youtube/next-slot', async () => ({ at: nextSlot((await getSettings()).uploadSlots, await takenSlots(), new Date()) }));
  app.get<{ Querystring: { q?: string; order?: string } }>('/api/youtube/search', async (req) => {
    const q = (req.query.q ?? '').trim();
    const order = (SEARCH_ORDERS as readonly string[]).includes(req.query.order ?? '') ? (req.query.order as SearchOrder) : 'relevance';
    if (!q) throw new HttpError(400, '검색어를 적어 주세요');
    if (!apiKey()) throw new HttpError(400, NO_API_KEY);
    try {
      return { results: await searchShorts(q.slice(0, 100), fetchImpl, order) };
    } catch (e) {
      throw new HttpError(502, (e as Error).message);
    }
  });

  // 참고 숏츠 스타일 분석(단계별 만들기 2): 영상은 받지 않고 Gemini에 유튜브 주소만 넘긴다.
  app.post<{ Body: { url?: string; title?: string; channel?: string } }>('/api/reference/style', async (req, reply) => {
    const b = req.body ?? {};
    const url = String(b.url ?? '');
    if (!youtubeId(url)) throw new HttpError(400, '유튜브 영상 주소를 넣어 주세요');
    const cfg = loadConfig();
    if (!cfg.geminiKey) throw new HttpError(400, '설정에 Gemini 키를 넣으면 분석할 수 있어요');
    const info = { title: typeof b.title === 'string' ? b.title : undefined, channel: typeof b.channel === 'string' ? b.channel : undefined };
    const state = await startStyle(url, () => analyzeStyle(url, { key: cfg.geminiKey!, model: cfg.geminiVideoModel, fetchImpl, info }));
    return state?.status === 'ready' ? state : reply.status(202).send({ status: 'analyzing', videoId: youtubeId(url) });
  });
  app.get<{ Params: { videoId: string } }>('/api/reference/style/:videoId', async (req) => {
    if (!/^[A-Za-z0-9_-]{11}$/.test(req.params.videoId)) throw new HttpError(400, '영상 id가 올바르지 않아요');
    const state = await styleState(req.params.videoId);
    if (!state) throw new HttpError(404, '분석한 적 없는 참고 숏츠예요');
    return state;
  });

  // 작품 선정 점검: 같은 작품 숏츠의 조회수 고점(수요)과 1년 넘게 남아 있는지(참고용)를 본다. 영상은 받지 않는다.
  app.get<{ Querystring: { title?: string } }>('/api/work-check', async (req) => {
    const title = (req.query.title ?? '').trim();
    if (!title) throw new HttpError(400, '작품명을 먼저 적어 주세요');
    if (!apiKey()) throw new HttpError(400, NO_API_KEY);
    try {
      return await checkWork(title.slice(0, 100), fetchImpl);
    } catch (e) {
      throw new HttpError(502, (e as Error).message);
    }
  });

  // 참고 숏츠가 다루는 작품·장면을 추정하고, 퍼블릭 도메인 원본 후보를 찾는다(숏츠 영상은 받지 않는다)
  app.post<{ Body: { title?: unknown; channel?: unknown; description?: unknown } }>('/api/reference/identify', async (req) => {
    const b = req.body ?? {};
    const ref: RefInfo = {
      title: typeof b.title === 'string' ? b.title.slice(0, 300) : '',
      channel: typeof b.channel === 'string' ? b.channel.slice(0, 100) : '',
      description: typeof b.description === 'string' ? b.description.slice(0, 1000) : '',
    };
    if (!ref.title.trim()) throw new HttpError(400, '참고 숏츠를 먼저 골라 주세요');
    let work: Identified;
    try {
      work = await identify(ref);
    } catch (e) {
      throw new HttpError(502, `작품을 알아보지 못했어요: ${(e as Error).message}`);
    }
    if (!work.query) return { work, results: [] };
    const settled = await Promise.allSettled([searchArchive(work.query, fetchImpl), searchCommons(work.query, fetchImpl)]);
    const results = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).slice(0, 8);
    return { work, results };
  });

  // ── 내 폴더 ──
  app.get('/api/folders/files', async () => {
    requireOwner();
    return listLocalFiles();
  });
  app.post<{ Body: { path?: string } }>('/api/library/local', async (req, reply) => {
    requireOwner();
    const real = await resolveLocal(String(req.body?.path ?? ''));
    if (!real) throw new HttpError(400, '설정한 영상 폴더 안의 영상 파일만 가져올 수 있어요');
    await probeOrThrow(real, req.log);
    const item = await library.addUpload(real, basename(real), String(req.body!.path));
    return reply.status(201).send(item);
  });

  app.get('/api/youtube/status', async () => ({ configured: isConfigured(), connected: isConfigured() && isConnected() }));
  app.get('/api/youtube/connect', async (req, reply) => {
    if (!isConfigured()) throw new HttpError(400, 'YT_CLIENT_ID, YT_CLIENT_SECRET을 .env에 넣고 서버를 다시 켜 주세요');
    const redirect = redirectUri(!isLocalRequest(req.headers));
    if (!redirect) throw new HttpError(400, 'PUBLIC_URL을 .env에 넣어 주세요');
    const state = randomBytes(16).toString('hex');
    oauthStates.set(state, { userId: currentUser().id, redirect });
    return reply.redirect(authUrl(state, redirect));
  });
  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/api/youtube/callback', async (req, reply) => {
    const { code, state, error } = req.query;
    const page = (msg: string) =>
      reply.type('text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><title>CutLab</title><body style="font-family:sans-serif;padding:40px"><h2>${msg}</h2><p>이 창을 닫고 CutLab으로 돌아가세요.</p><script>setTimeout(()=>window.close(),1500)</script>`);
    if (error) return page(`연결을 취소했어요 (${String(error).replace(/[<>&"]/g, '')})`);
    const started = state ? oauthStates.get(state) : undefined;
    // 다른 사람이 받은 state로는 연결할 수 없다(조회 후 사람이 맞을 때만 소진).
    if (!code || !state || !started || started.userId !== currentUser().id) return page('연결 요청이 만료됐어요. 설정에서 다시 눌러 주세요');
    oauthStates.delete(state);
    try {
      await exchangeCode(code, started.redirect, fetchImpl);
      return page('YouTube 채널이 연결됐어요');
    } catch (e) {
      return page((e as Error).message.replace(/[<>&"]/g, ''));
    }
  });
  app.post('/api/youtube/disconnect', async () => {
    await disconnect(fetchImpl);
    return { ok: true };
  });

  app.post<{ Params: { id: string }; Body: Record<string, unknown> }>('/api/projects/:id/upload', async (req) => {
    const id = req.params.id;
    const p = await ensureIdle(id);
    const dir = store.projectDir(id);
    if (p.status !== 'done' || !existsSync(join(dir, 'output.mp4'))) throw new HttpError(409, '영상을 만든 뒤에 올릴 수 있어요');
    if (p.upload) throw new HttpError(409, `이미 올린 영상이에요: ${p.upload.url}`);
    if (uploading.has(`${currentUser().id}|${id}`)) throw new HttpError(409, '올리는 중이에요');
    const b = req.body ?? {};
    const privacy = b.privacy;
    if (privacy !== 'public' && privacy !== 'private' && privacy !== 'scheduled') throw new HttpError(400, '공개 방식을 골라 주세요');
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (!title || [...title].length > 100 || /[<>]/.test(title)) throw new HttpError(400, '제목은 1~100자, < > 없이 적어 주세요');
    const description = typeof b.description === 'string' ? b.description : '';
    if (description.length > 5000 || /[<>]/.test(description)) throw new HttpError(400, '설명은 5000자 이하, < > 없이 적어 주세요');
    const tags = Array.isArray(b.tags) ? b.tags.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : [];
    if (tags.join(',').length > 500) throw new HttpError(400, '태그가 너무 길어요(합쳐서 500자 이하)');
    let publishAt: string | undefined;
    if (privacy === 'scheduled') {
      if (b.nextSlot === true) {
        publishAt = nextSlot((await getSettings()).uploadSlots, await takenSlots(), new Date()) ?? undefined;
        if (!publishAt) throw new HttpError(400, '앞으로 14일 안에 빈 업로드 시간이 없어요');
      } else {
        const at = new Date(String(b.publishAt ?? ''));
        if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 15 * 60 * 1000) throw new HttpError(400, '예약 시간은 지금부터 15분 이후로 정해 주세요');
        publishAt = at.toISOString();
      }
    }
    uploading.add(`${currentUser().id}|${id}`);
    if (publishAt) reservedSlots.add(`${currentUser().id}|${publishAt}`);
    try {
      const r = await uploadVideo(
        {
          file: join(dir, 'output.mp4'),
          thumbnail: existsSync(join(dir, 'thumbnail.png')) ? join(dir, 'thumbnail.png') : undefined,
          title, description, tags,
          privacy: privacy === 'public' ? 'public' : 'private',
          publishAt,
          synthetic: b.synthetic === true,
        },
        fetchImpl,
      );
      const upload = { videoId: r.videoId, url: r.url, privacy, ...(publishAt && { publishAt }), at: new Date().toISOString(), ...(r.thumbnailError && { thumbnailError: r.thumbnailError }) } as const;
      await store.updateProject(id, { upload });
      return upload;
    } catch (e) {
      throw new HttpError(502, (e as Error).message);
    } finally {
      uploading.delete(`${currentUser().id}|${id}`);
      if (publishAt) reservedSlots.delete(`${currentUser().id}|${publishAt}`);
    }
  });

  app.get<{ Params: { name: string } }>('/api/sfx/:name', async (req, reply) => {
    const m = /^(\w+)\.wav$/.exec(req.params.name);
    if (!m || !(SFX_NAMES as readonly string[]).includes(m[1])) throw new HttpError(404, '없는 효과음이에요');
    return serveFile(reply, sfxDir(), req.params.name, req.headers.range);
  });

  // ── 채널 설정 ──
  // 친구는 내 컴퓨터의 폴더를 볼 수 없으니 감시 폴더는 늘 비운다.
  const forUser = (s: Settings): Settings => (currentUser().owner ? s : { ...s, watchFolders: [] });
  app.get('/api/settings', async () => forUser(await getSettings()));
  app.put<{ Body: Partial<Settings> }>('/api/settings', async (req) => {
    try {
      return forUser(await saveSettings(forUser((req.body ?? {}) as Settings)));
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });

  /** 설정의 채널 아이콘(설정 화면 미리보기용). 파일 이름은 저장할 때 검사했다 */
  app.get('/api/settings/channel-icon', async (_req, reply) => {
    const icon = (await getSettings()).channelIcon;
    const file = icon ? join(settingsDir(), icon) : '';
    if (!icon || !existsSync(file)) throw new HttpError(404, '채널 아이콘이 없어요');
    return reply.type(icon.endsWith('.png') ? 'image/png' : icon.endsWith('.webp') ? 'image/webp' : 'image/jpeg').header('cache-control', 'no-store').send(await readFile(file));
  });

  /** 채널 주소로 이름·핸들·한 줄 소개·프로필 이미지를 가져와 설정에 넣고, 채널 오프닝·엔딩 카드를 켠다. */
  app.post<{ Body: { url?: unknown } }>('/api/settings/channel', async (req) => {
    if (!currentUser().owner) throw new HttpError(403, '채널 설정은 주인만 바꿀 수 있어요');
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    try {
      const ch = await fetchChannel(url, fetchImpl);
      let channelIcon: string | undefined;
      if (ch.avatarUrl) {
        await mkdir(settingsDir(), { recursive: true });
        await downloadAvatar(ch.avatarUrl, join(settingsDir(), 'channel-icon.jpg'), fetchImpl);
        channelIcon = 'channel-icon.jpg';
      }
      return forUser(await saveSettings({
        channelName: ch.name || (await getSettings()).channelName, channelHandle: ch.handle, channelTagline: ch.tagline,
        ...(channelIcon && { channelIcon }), branding: { intro: true, endCard: true },
      }));
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });

  // ── 퍼블릭 도메인 ──
  app.get<{ Querystring: { source?: string; q?: string } }>('/api/pd/search', async (req) => {
    const { source, q } = req.query;
    if (source !== 'archive' && source !== 'commons') throw new HttpError(400, '검색 출처는 archive 또는 commons예요');
    if (!q?.trim()) throw new HttpError(400, '검색어를 입력해 주세요');
    let englishQuery = q.trim();
    try {
      englishQuery = await translate(englishQuery);
    } catch {
      // 번역에 실패하면 입력 그대로 찾는다.
    }
    const results = source === 'archive' ? await searchArchive(englishQuery, fetchImpl) : await searchCommons(englishQuery, fetchImpl);
    return { query: q, englishQuery, results };
  });

  app.post<{ Body: { source: 'archive' | 'commons'; id: string } }>('/api/pd/import', async (req, reply) => {
    const { source, id } = req.body ?? ({} as any);
    if ((source !== 'archive' && source !== 'commons') || !id) throw new HttpError(400, '가져올 항목을 골라 주세요');
    try {
      return reply.status(202).send(await startImport(source, id, { fetch: fetchImpl }));
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });

  // ── 소스 라이브러리 ──
  const ensureItem = async (id: string) => {
    try {
      return await library.getItem(id);
    } catch {
      throw new HttpError(404, '라이브러리 항목을 찾을 수 없어요');
    }
  };

  app.post('/api/library', async (req, reply) => {
    const tmp = await mkdtemp(join(tmpdir(), 'cutlab-lib-'));
    try {
      let upload: string | null = null;
      let name = '';
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          name = part.filename;
          upload = join(tmp, `upload${extname(part.filename).toLowerCase() || '.mp4'}`);
          await streamPipeline(part.file, createWriteStream(upload));
        }
      }
      if (!upload) throw new HttpError(400, '클립 파일을 올려 주세요');
      await probeOrThrow(upload, req.log);
      return reply.status(201).send(await library.addUpload(upload, name));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  // 조각 업로드: Cloudflare의 요청당 100 MB 제한을 넘는 큰 영상을 나눠 받는다.
  // 조각 본문 파서와 60 MB 제한은 이 플러그인 안에서만 쓴다(전역 10 MB는 그대로).
  app.register(async (s) => {
    s.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 60 * 1024 * 1024 }, (_req, body, done) => done(null, body));
    s.post<{ Body: { name?: string; size?: number } }>('/api/uploads', async (req) =>
      startUpload(String(req.body?.name ?? ''), Number(req.body?.size)));
    s.put<{ Params: { id: string }; Querystring: { offset?: string } }>('/api/uploads/:id', async (req) => {
      if (!Buffer.isBuffer(req.body)) throw new HttpError(400, '조각 데이터가 없어요');
      const q = req.query.offset;
      return writeChunk(req.params.id, typeof q === 'string' && /^\d+$/.test(q) ? Number(q) : NaN, req.body);
    });
    s.post<{ Params: { id: string } }>('/api/uploads/:id/complete', async (req, reply) => {
      const { path, name } = await finishUpload(req.params.id);
      let item: library.LibraryItem;
      try {
        await probeOrThrow(path, req.log);
        item = await library.addUpload(path, name);
      } finally {
        await discardUpload(req.params.id); // 성공이든 실패든 큰 조각 파일을 남기지 않는다
      }
      return reply.status(201).send(item);
    });
  });

  app.get('/api/library', async () => library.listLibrary());
  app.get<{ Params: { id: string } }>('/api/library/:id', async (req) => ensureItem(req.params.id));
  app.delete<{ Params: { id: string } }>('/api/library/:id', async (req) => {
    await ensureItem(req.params.id);
    abortImport(req.params.id);
    await library.deleteItem(req.params.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/library/:id/reimport', async (req, reply) => {
    await ensureItem(req.params.id);
    try {
      return reply.status(202).send(await reimport(req.params.id, { fetch: fetchImpl }));
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });
  app.get<{ Params: { id: string } }>('/api/library/:id/filmstrip', async (req, reply) => {
    await ensureItem(req.params.id);
    try {
      await library.ensureFilmstrip(req.params.id);
    } catch (e) {
      throw new HttpError(409, (e as Error).message);
    }
    return serveFile(reply, library.libraryDir(req.params.id), 'filmstrip.jpg', req.headers.range);
  });
  app.get<{ Params: { id: string; '*': string } }>('/api/library/:id/files/*', async (req, reply) => {
    await ensureItem(req.params.id);
    return serveFile(reply, library.libraryDir(req.params.id), req.params['*'], req.headers.range);
  });

  // 빌드된 웹을 같이 내보낸다. /api 경로가 먼저 등록돼 있어 그쪽이 우선이다. 화면 라우팅은 해시라 대체 경로는 필요 없다.
  const webDist = deps.webDist ?? join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (existsSync(join(webDist, 'index.html'))) {
    app.register(fastifyStatic, { root: webDist, wildcard: false });
  }

  return app;
}

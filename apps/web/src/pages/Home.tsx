import React, { useEffect, useRef, useState } from 'react';
import { api, STATUS_LABEL, type Project } from '../api';
import '../home/home.css';

/** 히어로 띠: 실제 구간 유형과 60% 기준선으로 CutLab이 만드는 구성을 보여 준다(예시 구성). */
const SEGMENTS: Array<{ kind: 'narrate' | 'dialogue' | 'freeze'; w: number; text: string }> = [
  { kind: 'narrate', w: 18, text: '한참 모험 놀이 중인데' },
  { kind: 'dialogue', w: 7, text: '원본 대사' },
  { kind: 'narrate', w: 16, text: '사실 배리는 극작가였죠' },
  { kind: 'freeze', w: 8, text: '정지 확대' },
  { kind: 'narrate', w: 15, text: '피터만은 달랐죠' },
  { kind: 'dialogue', w: 6, text: '원본 대사' },
  { kind: 'narrate', w: 18, text: '상상은 상처를 낫게 하죠' },
  { kind: 'dialogue', w: 12, text: '원본 대사' },
];
/** 만들기 화면의 실제 캡처(샘플 클립) */
const STEPS = [
  { id: 'source', tab: '소스', title: '소스 고르기', body: '내 폴더의 녹화본이나 저작권이 끝난 고전 영화를 바로 가져와요.', img: '/home/1-source.webp', w: 1600, h: 1118 },
  { id: 'range', tab: '구간', title: '쓸 구간 정하기', body: '필름스트립 위 손잡이를 끌어 쓸 장면만 남겨요.', img: '/home/2-range.webp', w: 1600, h: 1016 },
  { id: 'work', tab: '작품 정보', title: 'AI가 채운 작품 정보', body: '대사를 듣고 등장인물과 줄거리를 미리 채워요. 확인하고 고치면 돼요.', img: '/home/3-work.webp', w: 1600, h: 1268 },
  { id: 'style', tab: '길이와 스타일', title: '길이와 스타일', body: '1분, 2분, 3분 중 길이를 고르고 해설 시각과 성우를 정해요. 제목과 자막 위치도 끌어서 옮겨요.', img: '/home/4-style.webp', w: 1600, h: 884 },
  { id: 'short', tab: '완성', title: '세로 숏츠로 받기', body: 'AI 대본에 목소리와 자막이 입혀져요. 문장을 고치고 확정하면 1080×1920 영상으로 받아요.', img: '/home/6-short.webp', w: 720, h: 1280 },
] as const;

const RULES = [
  { name: '내레이션 60% 이상', body: '해설이 영상의 중심이 되도록, 내레이션이 전체 길이의 60% 넘게 덮어야 렌더링돼요.' },
  { name: '원본 대사는 한 번에 5초까지', body: '원본 소리만 길게 이어지는 구간을 막아 재사용 콘텐츠 판정을 피해요.' },
  { name: '확정해야 렌더링', body: 'AI 대본을 직접 확인하고 확정하기 전에는 영상이 나오지 않아요. 고치면 다시 잠겨요.' },
  { name: '출처와 AI 사용 고지', body: '퍼블릭 도메인 출처와 AI 보조 사용 문구가 설명란에 자동으로 붙어요.' },
];

const date = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
};

/** 만드는 순서: 탭으로 단계를 바꿔 실제 화면을 본다(←→로도 이동). */
const Steps: React.FC = () => {
  const stepFromHash = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('step');
  const initialStep = STEPS.findIndex((step) => step.id === stepFromHash());
  const [i, setI] = useState(initialStep < 0 ? 0 : initialStep);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const go = (n: number) => {
    const k = (n + STEPS.length) % STEPS.length;
    setI(k);
    location.hash = `#/home?step=${STEPS[k].id}`;
    tabs.current[k]?.focus();
  };
  useEffect(() => {
    const syncStep = () => {
      const next = STEPS.findIndex((step) => step.id === stepFromHash());
      if (next >= 0) setI(next);
    };
    addEventListener('hashchange', syncStep);
    return () => removeEventListener('hashchange', syncStep);
  }, []);
  const s = STEPS[i];
  return (
    <section className="hm-steps" aria-labelledby="hm-steps-h">
      <div className="container">
        <div className="hm-steps-head">
          <h2 id="hm-steps-h">장면 하나가 해설 숏츠가 되기까지</h2>
          <div className="hm-tabs" role="tablist" aria-label="만드는 단계">
            {STEPS.map((t, k) => (
              <button
                key={t.id}
                ref={(el) => (tabs.current[k] = el)}
                type="button"
                role="tab"
                id={`hm-tab-${t.id}`}
                aria-selected={k === i}
                aria-controls="hm-step-panel"
                tabIndex={k === i ? 0 : -1}
                className="hm-tab"
                onClick={() => {
                  setI(k);
                  location.hash = `#/home?step=${t.id}`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') go(k + 1);
                  else if (e.key === 'ArrowLeft') go(k - 1);
                  else if (e.key === 'Home') go(0);
                  else if (e.key === 'End') go(STEPS.length - 1);
                  else return;
                  e.preventDefault();
                }}
              >
                <span className="num">{k + 1}</span> {t.tab}
              </button>
            ))}
          </div>
        </div>
        <div className="hm-step" id="hm-step-panel" role="tabpanel" aria-labelledby={`hm-tab-${s.id}`}>
          <figure className={`hm-frame ${s.h > s.w ? 'tall' : ''}`}>
            <img key={s.id} src={s.img} width={s.w} height={s.h} alt={`${s.title} 화면`} loading={i === 0 ? 'eager' : 'lazy'} />
          </figure>
          <div className="hm-step-text">
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <a className="hm-link" href="#/new">새 숏츠 만들기</a>
          </div>
        </div>
      </div>
    </section>
  );
};

export const Home: React.FC = () => {
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    api.list().then(setProjects).catch(() => setProjects([]));
  }, []);
  const narrated = SEGMENTS.filter((s) => s.kind !== 'dialogue').reduce((n, s) => n + s.w, 0);
  const recent = (projects ?? []).slice(0, 6);

  return (
    <div className="hm">
      <section className="hm-hero">
        <div className="container">
          <div className="hm-hero-row">
            <h1 className="hm-rise" style={{ '--i': 0 } as React.CSSProperties}>
              영화 한 장면을
              <br />
              해설이 있는 숏츠로
            </h1>
            <div className="hm-hero-side hm-rise" style={{ '--i': 1 } as React.CSSProperties}>
              <p className="lead">AI가 대사를 듣고 대본과 목소리, 자막을 입혀요. 당신은 다듬고 확정만 해요.</p>
              <div className="hm-actions">
                <a className="hm-btn primary" href="#/new">새 숏츠 만들기</a>
                <a className="hm-btn" href="#/list">만든 숏츠 보기</a>
              </div>
            </div>
          </div>

          <figure className="hm-band hm-rise" style={{ '--i': 2 } as React.CSSProperties} aria-label="CutLab이 만드는 구간 구성 예시 도표">
            <div className="hm-tl">
            <div className="hm-threshold" aria-hidden="true">
              <span>내레이션 60% 기준</span>
            </div>
            <div className="hm-track">
              {SEGMENTS.map((s, k) => (
                <div key={k} className={`hm-seg ${s.kind}`} style={{ flexGrow: s.w }}>
                  <span>{s.text}</span>
                </div>
              ))}
              <div className="hm-playhead" aria-hidden="true" />
            </div>
            <div className="hm-meter" aria-hidden="true">
              <div className="hm-meter-fill" style={{ transform: `scaleX(${narrated / 100})` }} />
            </div>
            </div>
            <figcaption>
              <ul className="hm-legend">
                <li className="narrate">내레이션</li>
                <li className="dialogue">원본 대사</li>
                <li className="freeze">정지 확대</li>
              </ul>
              <p>
                <strong>내레이션 {narrated}%</strong>, 원본 대사는 짧게 끊고 장면을 멈춰 설명해요. 이 비율이 재사용 콘텐츠 기준을 넘는 해설 영상을 만들어요.
              </p>
            </figcaption>
          </figure>
        </div>
      </section>

      <Steps />

      <section className="hm-rules" aria-labelledby="hm-rules-h">
        <div className="container hm-rules-grid">
          <h2 id="hm-rules-h">수익 창출을 지키는 규칙</h2>
          <dl>
            {RULES.map((r) => (
              <div key={r.name} className="hm-rule">
                <dt>{r.name}</dt>
                <dd>{r.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="hm-recent" aria-labelledby="hm-recent-h">
        <div className="container">
          <div className="hm-recent-head">
            <h2 id="hm-recent-h">최근 만든 숏츠</h2>
            <a className="hm-link" href="#/list">전체 목록</a>
          </div>
          {projects === null ? <p className="hm-muted" aria-live="polite" aria-busy="true">불러오는 중…</p> : null}
          {projects?.length === 0 ? (
            <div className="hm-empty">
              <p>아직 만든 숏츠가 없어요. 첫 장면을 골라 보세요.</p>
              <a className="hm-btn" href="#/new">첫 숏츠 만들기</a>
            </div>
          ) : null}
          {recent.length ? (
            <ol className="hm-index">
              {recent.map((p, k) => (
                <li key={p.id} className={k === 0 ? 'lead-row' : ''}>
                  <a href={`#/p/${encodeURIComponent(p.id)}`}>
                    {p.titles?.length || p.work.title ? (
                      <strong>{p.titles?.join(' ').replace(/[[\]]/g, '') || p.work.title}</strong>
                    ) : (
                      <strong className="untitled">제목 없는 숏츠</strong>
                    )}
                    <span className="hm-work">{p.work.title || '작품 미정'}</span>
                    <span className={`hm-status s-${p.status}`}>{STATUS_LABEL[p.status]}</span>
                    <span className="hm-date num">{date(p.createdAt)}</span>
                  </a>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </section>

      <footer className="hm-foot">
        <div className="container hm-foot-grid">
          <p className="hm-mark" translate="no">Cut<b>Lab</b></p>
          <nav aria-label="바닥글">
            <a href="#/new">새 숏츠</a>
            <a href="#/list">만든 숏츠</a>
            <a href="#/settings">설정</a>
          </nav>
          <p className="hm-colophon">내 맥에서 돌아가는 숏츠 편집실.</p>
        </div>
      </footer>
    </div>
  );
};

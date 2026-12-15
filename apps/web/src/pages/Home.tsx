import React, { useEffect, useState } from 'react';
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

/** 만드는 방식 세 가지. 결과물은 같고 손이 가는 정도만 다르다. */
const MODES = [
  { id: 'quick', tag: '추천 · 가장 빠름', title: '원터치', body: '영상만 올리면 구간·작품 정보·대본·목소리를 AI가 정해요. 마지막에 확인만 해요.', time: '약 3분', href: '#/quick', action: '원터치로 시작하기', label: '시작하기' },
  { id: 'wizard', tag: '직접 고르기', title: '단계별', body: '6단계를 따라가며 구간, 길이, 스타일, 화면 구성을 하나씩 정해요.', time: '약 10분', href: '#/new', action: '단계별로 시작하기', label: '시작하기', steps: ['소스', '구간', '작품', '스타일', '화면', '확인'] },
  { id: 'editor', tag: '전문가', title: '편집실', body: '타임라인에서 문장·구간·효과를 바로 다뤄요. 익숙한 편집기 방식이에요.', time: '자유롭게', href: '#/new?mode=editor', action: '편집실 열기', label: '열기' },
] as const;

const RULES = [
  { name: '내레이션 60% 점검', body: '내레이션이 60%보다 적으면 재사용 콘텐츠로 볼 위험을 알려 줘요. 원본 대사 중심으로 만들 땐 경고를 보고 판단해요.' },
  { name: '원본 대사 5초까지', body: '원본 소리만 길게 이어지는 구간을 막아 재사용 콘텐츠 판정을 피해요.' },
  { name: '확정해야 렌더링', body: 'AI 대본을 직접 확인하고 확정해야 영상이 나와요. 고치면 다시 잠겨요.' },
  { name: '출처·AI 고지', body: '퍼블릭 도메인 출처와 AI 사용 문구가 설명란에 자동으로 붙어요.' },
];

const date = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
};

/** 파일 이름에서 온 "2026-12-15 15-30-41" 같은 값은 작품 이름으로 보이지 않게 한다. */
const isStamp = (s: string) => /^\d{4}-\d{2}-\d{2}[ T_-]\d{2}[-:]\d{2}([-:]\d{2})?$/.test(s.trim());
const workTitle = (p: Project) => (p.work.title && !isStamp(p.work.title) ? p.work.title : '');

/** 최근 숏츠 카드: 썸네일이 있으면 보여 주고, 없으면 제목을 자막처럼 얹은 바탕을 쓴다. */
const ShortCard: React.FC<{ p: Project; k: number }> = ({ p, k }) => {
  const [thumb, setThumb] = useState(true);
  const title = p.titles?.join(' ').replace(/[[\]]/g, '') || workTitle(p);
  const [top, bottom] = p.titles?.length ? [p.titles[0].replace(/[[\]]/g, ''), p.titles[1]?.replace(/[[\]]/g, '')] : [title, ''];
  const work = workTitle(p);
  return (
    <li className="hm-short">
      <a href={`#/p/${encodeURIComponent(p.id)}`}>
        <div className={`hm-thumb g${k % 6}`}>
          {thumb ? <img src={`/api/projects/${encodeURIComponent(p.id)}/files/thumbnail.png`} alt="" loading="lazy" onError={() => setThumb(false)} /> : null}
          <span className={`hm-status s-${p.status}`}>{STATUS_LABEL[p.status]}</span>
          {!thumb && title ? (
            <span className="hm-cap" aria-hidden="true">
              {top}
              {bottom ? <b>{bottom}</b> : null}
            </span>
          ) : null}
        </div>
        {title ? <strong>{title}</strong> : <strong className="untitled">제목 없는 숏츠</strong>}
        <span className="hm-meta">
          {work ? `${work} · ` : ''}
          <span className="num">{date(p.createdAt)}</span>
        </span>
      </a>
    </li>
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
        <div className="container hm-hero-row">
          <div className="hm-hero-copy">
            <p className="hm-eyebrow hm-rise" style={{ '--i': 0 } as React.CSSProperties}>
              <i aria-hidden="true" />내 맥에서 돌아가는 숏츠 편집실
            </p>
            <h1 className="hm-rise" style={{ '--i': 1 } as React.CSSProperties}>
              영화 한 장면을
              <br />
              <em>해설 숏츠</em>로
            </h1>
            <p className="lead hm-rise" style={{ '--i': 2 } as React.CSSProperties}>
              AI가 대사를 듣고 대본·목소리·자막을 입혀요. 당신은 다듬고 확정만 하면 1080×1920 영상이 나와요.
            </p>
            <div className="hm-actions hm-rise" style={{ '--i': 3 } as React.CSSProperties}>
              <a className="hm-btn primary lg" href="#/quick">영상 올리고 바로 만들기</a>
              <a className="hm-btn lg" href="#/list">만든 숏츠 보기</a>
            </div>
            <p className="hm-alt hm-rise" style={{ '--i': 4 } as React.CSSProperties}>
              직접 조정하고 싶다면 <a href="#/new">단계별로 만들기</a> · <a href="#/new?mode=editor">편집실에서 만들기</a>
            </p>
          </div>
          <figure className="hm-phone hm-rise" style={{ '--i': 2 } as React.CSSProperties}>
            <img src="/home/6-short.webp" width={720} height={1280} alt="CutLab으로 만든 세로 해설 숏츠 예시 화면" />
            <figcaption>
              <span className="hm-badge b1">
                <i aria-hidden="true" />내레이션 {narrated}%<small>수익 창출 기준 통과</small>
              </span>
              <span className="hm-badge b2">
                AI 성우 · 자막 입힘<small>1080×1920</small>
              </span>
            </figcaption>
          </figure>
        </div>

        <figure className="container hm-band hm-rise" style={{ '--i': 5 } as React.CSSProperties} aria-label="CutLab이 만드는 구간 구성 예시 도표">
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
              <strong>내레이션 {narrated}%</strong> · 원본 대사는 짧게 끊고, 장면을 멈춰 설명해요. 60%보다 적으면 경고로 알려 줘요.
            </p>
          </figcaption>
        </figure>
      </section>

      <section className="hm-modes" aria-labelledby="hm-modes-h">
        <div className="container">
          <h2 id="hm-modes-h">어떻게 만들까요?</h2>
          <p className="hm-sub">같은 결과물, 손이 가는 정도만 달라요.</p>
          <ul className="hm-cards">
            {MODES.map((m) => (
              <li key={m.id} className={`hm-card ${m.id === 'quick' ? 'hl' : ''}`}>
                <span className="hm-tag">{m.tag}</span>
                <h3>{m.title}</h3>
                <p>{m.body}</p>
                {'steps' in m ? (
                  <ol className="hm-chips" aria-label="단계">
                    {m.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                ) : null}
                <div className="hm-card-foot">
                  <span>{m.time}</span>
                  <a className={`hm-btn sm ${m.id === 'quick' ? 'primary' : ''}`} href={m.href} aria-label={m.action}>
                    {m.label}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="hm-recent" aria-labelledby="hm-recent-h">
        <div className="container">
          <div className="hm-recent-head">
            <h2 id="hm-recent-h">최근 만든 숏츠</h2>
            <a className="hm-link" href="#/list">전체 보기 →</a>
          </div>
          {projects === null ? <p className="hm-muted" aria-live="polite" aria-busy="true">불러오는 중…</p> : null}
          {projects?.length === 0 ? (
            <div className="hm-empty">
              <p>아직 만든 숏츠가 없어요. 첫 장면을 골라 보세요.</p>
              <a className="hm-btn primary" href="#/quick">첫 숏츠 만들기</a>
            </div>
          ) : null}
          {recent.length ? (
            <ol className="hm-grid">
              {recent.map((p, k) => (
                <ShortCard key={p.id} p={p} k={k} />
              ))}
            </ol>
          ) : null}
        </div>
      </section>

      <section className="hm-rules" aria-labelledby="hm-rules-h">
        <div className="container hm-rules-grid">
          <div>
            <h2 id="hm-rules-h">수익 창출을 지키는 규칙</h2>
            <p className="hm-sub">렌더링 전에 자동으로 검사해요.</p>
          </div>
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

      <footer className="hm-foot">
        <div className="container hm-foot-grid">
          <p>
            <span className="hm-mark" translate="no">Cut<b>Lab</b></span> · 내 맥에서 돌아가는 숏츠 편집실
          </p>
          <nav aria-label="바닥글">
            <a href="#/quick">새 숏츠</a>
            <a href="#/list">만든 숏츠</a>
            <a href="#/settings">설정</a>
          </nav>
        </div>
      </footer>
    </div>
  );
};

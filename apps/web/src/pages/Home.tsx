import React, { useEffect, useState } from 'react';
import { api, STATUS_LABEL, type Project } from '../api';

/** 히어로 아래 타임라인 띠: 실제 구간 유형과 60% 기준선으로 CutLab이 만드는 구성을 보여 준다. */
const SEGMENTS: Array<{ kind: 'narrate' | 'dialogue' | 'freeze'; w: number; text: string }> = [
  { kind: 'narrate', w: 18, text: '한참 모험 놀이 중인데' },
  { kind: 'dialogue', w: 7, text: '원본 대사' },
  { kind: 'narrate', w: 16, text: '사실 배리는 극작가였죠' },
  { kind: 'freeze', w: 8, text: '정지·확대' },
  { kind: 'narrate', w: 15, text: '피터만은 마음을 닫았어요' },
  { kind: 'dialogue', w: 6, text: '원본 대사' },
  { kind: 'narrate', w: 18, text: '상상은 상처를 낫게 하죠' },
  { kind: 'dialogue', w: 12, text: '원본 대사' },
];
const KIND_LABEL = { narrate: '내레이션', dialogue: '원본 대사', freeze: '정지' } as const;

const STEPS = [
  { title: '소스 고르기', body: '내 녹화본을 올리거나, 저작권이 끝난 고전 영화를 인터넷 아카이브·위키미디어에서 찾아 가져와요.' },
  { title: '쓸 구간 정하기', body: '미리보기를 보며 시작과 끝을 찍어요. 여러 장면을 순서대로 이어붙일 수 있어요.' },
  { title: '길이와 해설 고르기', body: '1·2·3분, 해설 시각(비평·심리·복선…)과 성우를 고르면 AI가 대본과 음성을 만들어요.' },
  { title: '확인하고 렌더링', body: '미리보기에서 문장을 고치고, 수익 창출 점검을 통과하면 1080×1920 영상으로 받아요.' },
];

const RULES = [
  { name: '내레이션 60% 이상', body: '해설이 영상의 중심이 되도록, 내레이션이 전체 길이의 60% 넘게 덮어야 렌더링돼요.' },
  { name: '원본 대사는 한 번에 5초까지', body: '원본 소리만 길게 이어지는 구간을 막아 재사용 콘텐츠 판정을 피해요.' },
  { name: '확정해야 렌더링', body: 'AI 대본을 직접 확인하고 확정하기 전에는 영상이 나오지 않아요. 고치면 다시 잠겨요.' },
  { name: '출처와 AI 사용 고지', body: '퍼블릭 도메인 출처와 AI 보조 사용 문구가 설명란에 자동으로 붙어요.' },
];

export const Home: React.FC = () => {
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    api.list().then(setProjects).catch(() => setProjects([]));
  }, []);
  const narrated = SEGMENTS.filter((s) => s.kind !== 'dialogue').reduce((n, s) => n + s.w, 0);

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <h1>
            영화 한 장면을
            <br />
            해설이 있는 1분 숏츠로
          </h1>
          <p className="lede">
            장면을 고르면 AI가 대사를 듣고 화면을 읽어 내레이션 대본을 쓰고, 목소리와 자막을 입혀 세로 영상으로 편집해요. 당신은 문장을 다듬고 확정만 하면 돼요.
          </p>
          <div className="hero-actions">
            <a className="button primary big" href="#/new">새 숏츠 만들기</a>
            <a className="button quiet big" href="#/list">만든 숏츠 보기</a>
          </div>
        </div>
        <figure className="phone" aria-label="완성 숏츠 예시">
          <div className="phone-title">
            <span>현실이 버거울수록</span>
            <span className="hl">동심을 잃지 말아야 하는 이유</span>
          </div>
          <div className="phone-video">
            <div className="phone-scene" />
            <p className="phone-caption">사실 배리는 연극을 말아먹은 극작가였죠</p>
          </div>
          <figcaption>1080 × 1920 · 명작 메시지 포맷</figcaption>
        </figure>
      </section>

      <section className="timeline-band" aria-label="CutLab이 만드는 구성 예시">
        <div className="track">
          {SEGMENTS.map((s, i) => (
            <div key={i} className={`seg ${s.kind}`} style={{ flexGrow: s.w }} title={KIND_LABEL[s.kind]}>
              <span>{s.text}</span>
            </div>
          ))}
          <div className="playhead" aria-hidden="true" />
        </div>
        <div className="meter">
          <div className="meter-fill" style={{ width: `${narrated}%` }} />
          <div className="meter-line" style={{ left: '60%' }}>
            <span>60%</span>
          </div>
        </div>
        <p className="band-note">
          내레이션 {narrated}% · 원본 대사는 짧게 끊어 넣고, 장면을 멈춰 확대해 설명해요. 이 구성이 YouTube 재사용 콘텐츠 기준을 넘는 해설 영상을 만들어요.
        </p>
      </section>

      <section className="steps">
        <h2>만드는 순서</h2>
        <ol>
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rules">
        <h2>수익 창출을 지키는 규칙</h2>
        <dl>
          {RULES.map((r) => (
            <div key={r.name}>
              <dt>{r.name}</dt>
              <dd>{r.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="recent">
        <div className="recent-head">
          <h2>최근 만든 숏츠</h2>
          <a href="#/list">전체 목록</a>
        </div>
        {projects === null ? <p className="muted">불러오는 중…</p> : null}
        {projects?.length === 0 ? <p className="muted">아직 만든 숏츠가 없어요. 첫 장면을 골라 보세요.</p> : null}
        <ul>
          {(projects ?? []).slice(0, 6).map((p) => (
            <li key={p.id}>
              <a href={`#/p/${encodeURIComponent(p.id)}`}>
                <strong>{p.titles?.join(' ').replace(/[\[\]]/g, '') ?? p.work.title}</strong>
                <span>
                  {p.work.title} · {STATUS_LABEL[p.status]}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

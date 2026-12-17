import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './pages/Editor';
import { Projects } from './pages/Projects';
import { Home } from './pages/Home';
import { QuickCreate } from './pages/QuickCreate';
import { NewProject } from './pages/NewProject';
import { New2 } from './pages/New2';
import { Settings } from './pages/Settings';
import './styles.css';
import './theme-c.css';

type Route = { page: 'quick'; id?: string } | { page: 'home' } | { page: 'new'; draft?: string; editorFirst?: boolean } | { page: 'new2' } | { page: 'list' } | { page: 'settings' } | { page: 'review' | 'edit'; id: string };

function parse(hash: string): Route {
  const quick = /^#\/quick(?:\/([^/]+))?$/.exec(hash);
  if (quick) return { page: 'quick', ...(quick[1] && { id: decodeURIComponent(quick[1]) }) };
  const m = /^#\/p\/(.+)$/.exec(hash);
  if (m) return { page: 'review', id: decodeURIComponent(m[1]) };
  const studio = /^#\/studio\/(.+)$/.exec(hash);
  if (studio) return { page: 'edit', id: decodeURIComponent(studio[1]) };
  if (hash === '#/list') return { page: 'list' };
  if (hash === '#/new2') return { page: 'new2' };
  const d = /^#\/new\/(.+)$/.exec(hash);
  if (d) return { page: 'new', draft: decodeURIComponent(d[1]) };
  if (hash.startsWith('#/new')) return { page: 'new', editorFirst: new URLSearchParams(hash.split('?')[1] ?? '').get('mode') === 'editor' };
  if (hash === '#/settings') return { page: 'settings' };
  return { page: 'home' };
}

const App: React.FC = () => {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const open = (id: string) => (location.hash = `#/p/${encodeURIComponent(id)}`);
  const openCreated = (id: string) => {
    location.hash = `#/studio/${encodeURIComponent(id)}`;
  };
  return (
    <>
      {route.page !== 'edit' && route.page !== 'review' ? <header className={route.page === 'home' ? 'top dark' : 'top'}>
        <a href="#/" className="logo" aria-label="CutLab 홈" translate="no">
          Cut<b>Lab</b>
        </a>
        <nav>
          <a href="#/list" className={route.page === 'list' ? 'on' : ''}>만든 숏츠</a>
          <a href="#/settings" className={route.page === 'settings' ? 'on' : ''}>설정</a>
          <a href="#/new" className={route.page === 'new' && !route.editorFirst ? 'on' : ''}>단계별로 만들기</a>
          <a href="#/new2" className={route.page === 'new2' ? 'on' : ''}>단계별 만들기 2</a>
          <a href="#/new?mode=editor" className={route.page === 'new' && route.editorFirst ? 'on' : ''}>편집실에서 만들기</a>
          <a href="#/quick" className={`button primary ${route.page === 'quick' ? 'on' : ''}`}>＋ 바로 만들기</a>
        </nav>
      </header>
      : null}
      <main className={route.page === 'home' || route.page === 'new' ? 'wide' : route.page === 'edit' || route.page === 'review' ? 'editor-main' : ''}>
        {route.page === 'home' && <Home />}
        {route.page === 'quick' && <QuickCreate key={route.id ?? 'upload'} id={route.id} />}
        {route.page === 'new' && <NewProject key={`${route.draft ?? 'new'}-${route.editorFirst ? 'editor' : 'wizard'}`} draftId={route.draft} editorFirst={route.editorFirst} onCreated={openCreated} />}
        {route.page === 'new2' && <New2 />}
        {route.page === 'list' && <Projects onOpen={open} />}
        {route.page === 'settings' && <Settings />}
        {route.page === 'review' && <Editor key={route.id} id={route.id} reviewMode />}
        {route.page === 'edit' && <Editor key={route.id} id={route.id} />}
      </main>
    </>
  );
};

createRoot(document.getElementById('root')!).render(<App />);

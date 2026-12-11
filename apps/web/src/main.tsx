import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './pages/Editor';
import { Projects } from './pages/Projects';
import { Home } from './pages/Home';
import { NewProject } from './pages/NewProject';
import { Settings } from './pages/Settings';
import './styles.css';

type Route = { page: 'home' } | { page: 'new'; draft?: string } | { page: 'list' } | { page: 'settings' } | { page: 'edit'; id: string };

function parse(hash: string): Route {
  const m = /^#\/p\/(.+)$/.exec(hash);
  if (m) return { page: 'edit', id: decodeURIComponent(m[1]) };
  if (hash === '#/list') return { page: 'list' };
  if (hash === '#/new') return { page: 'new' };
  const d = /^#\/new\/(.+)$/.exec(hash);
  if (d) return { page: 'new', draft: decodeURIComponent(d[1]) };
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
  return (
    <>
      <header className="top">
        <a href="#/" className="logo" aria-label="CutLab 홈">
          <span className="slate" aria-hidden="true" />
          CutLab
        </a>
        <nav>
          <a href="#/list" className={route.page === 'list' ? 'on' : ''}>만든 숏츠</a>
          <a href="#/settings" className={route.page === 'settings' ? 'on' : ''}>설정</a>
          <a href="#/new" className={`button primary ${route.page === 'new' ? 'on' : ''}`}>새 숏츠 만들기</a>
        </nav>
      </header>
      <main className={route.page === 'home' ? 'wide' : ''}>
        {route.page === 'home' && <Home />}
        {route.page === 'new' && <NewProject key={route.draft ?? 'new'} draftId={route.draft} onCreated={open} />}
        {route.page === 'list' && <Projects onOpen={open} />}
        {route.page === 'settings' && <Settings />}
        {route.page === 'edit' && <Editor key={route.id} id={route.id} />}
      </main>
    </>
  );
};

createRoot(document.getElementById('root')!).render(<App />);

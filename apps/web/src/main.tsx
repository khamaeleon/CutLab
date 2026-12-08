import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './pages/Editor';
import { Projects } from './pages/Projects';
import { NewProject } from './pages/NewProject';
import './styles.css';

type Route = { page: 'new' } | { page: 'list' } | { page: 'edit'; id: string };

function parse(hash: string): Route {
  const m = /^#\/p\/(.+)$/.exec(hash);
  if (m) return { page: 'edit', id: decodeURIComponent(m[1]) };
  if (hash === '#/list') return { page: 'list' };
  return { page: 'new' };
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
        <a href="#/" className="logo">Cut<b>Lab</b></a>
        <nav>
          <a href="#/" className={route.page === 'new' ? 'on' : ''}>새로 만들기</a>
          <a href="#/list" className={route.page === 'list' ? 'on' : ''}>목록</a>
        </nav>
      </header>
      <main>
        {route.page === 'new' && <NewProject onCreated={open} />}
        {route.page === 'list' && <Projects onOpen={open} />}
        {route.page === 'edit' && <Editor key={route.id} id={route.id} />}
      </main>
    </>
  );
};

createRoot(document.getElementById('root')!).render(<App />);

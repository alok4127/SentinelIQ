import React, { Suspense, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

export const Layout: React.FC = () => {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [pathname]);

  return (
    <div className="flex flex-1 min-h-0 w-full overflow-hidden bg-canvas text-text-primary">
      <a href="#main-content" className="console-skip console-action">Skip to content</a>
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Header />
        <main id="main-content" ref={main} tabIndex={-1} className="console-background flex-1 overflow-y-auto p-4 md:p-6 xl:px-8">
          <div className="console-content" key={pathname}>
            <Suspense fallback={<p role="status" className="console-route-status">Loading page…</p>}>
              <div className="page-enter"><Outlet /></div>
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
};

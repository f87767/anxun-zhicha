import React, { Suspense, lazy, useState } from 'react';
import { SwaProvider } from './store/SwaContext';
import { SwaAppShell } from './components/swa/SwaAppShell';

/**
 * Root Application Entrypoint.
 *
 * CRITICAL LIVE / FIXTURE ISOLATION (`00-GEMINI.md` Section 2.1, 4 & 5):
 * - In `live` production builds (`__SWA_APP_MODE__ === 'live'`, Vite base `/work/`):
 *   ONLY `<SwaProvider><SwaAppShell /></SwaProvider>` is rendered!
 *   Rollup/Vite statically dead-code-eliminates the lazy V3 demo shell and `swaFixtureAdapter`
 *   so ZERO demo enterprises, fake counts, or `/api/console/chat` code exist in the live `dist/` bundle!
 * - In `fixture` / dev builds (`__SWA_APP_MODE__ === 'fixture'`):
 *   Provides the SWA-4.1 walkthrough workspace (default) AND a developer toggle to the preserved
 *   V3 prototype regression workspace (Huasheng 2号车间 / D-02 / Hengan R-101 / Coal / Map).
 */

const FixtureDevShell =
  __SWA_APP_MODE__ === 'fixture'
    ? lazy(() => import('./dev/FixtureDevHost'))
    : null;

export function App() {
  const [devSpace, setDevSpace] = useState<'swa' | 'v3'>('swa');

  if (__SWA_APP_MODE__ === 'live' || !FixtureDevShell) {
    return (
      <SwaProvider>
        <SwaAppShell heightClass="h-screen" />
      </SwaProvider>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="h-screen flex items-center justify-center bg-[#F7F7F5] text-[14px] text-[#71717A]">
          正在加载安巡智查演练工作台…
        </div>
      }
    >
      <FixtureDevShell devSpace={devSpace} setDevSpace={setDevSpace} />
    </Suspense>
  );
}

export default App;

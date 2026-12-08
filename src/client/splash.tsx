import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { keepQuotes, type SplashResponse } from '../shared/api';

export const Splash = () => {
  const [d, setD] = useState<SplashResponse | null>(null);
  useEffect(() => {
    fetch('/api/splash')
      .then((r) => (r.ok ? r.json() : null))
      .then((x: SplashResponse | null) => setD(x))
      .catch(() => setD(null));
  }, []);
  const img = d?.topImage ?? d?.winnerImage ?? null;
  return (
    <div className="splash">
      <div className="pic">
        <img src={img ?? '/mannequin.jpg'} alt="" />
      </div>
      <div className="txt">
        <div className="mark">
          <b>FIT CHECK</b>#{d?.info.day ?? '…'}
        </div>
        <div className="mark" style={{ marginTop: 8, fontWeight: 400 }}>
          today’s situation · 180 seconds
        </div>
        <div
          className="theme"
          style={{ fontSize: 20, marginTop: 4, fontWeight: 700 }}
        >
          {d ? keepQuotes(d.info.theme.title) : '…'}
        </div>
        <div style={{ margin: '6px 0 12px' }}>
          {d?.info.theme.blurb && (
            <span className="twist">{d.info.theme.blurb}</span>
          )}
        </div>
        <button
          className="go"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {d?.posted ? 'See the runway' : 'Play ▸ 3:00'}
        </button>
        <div className="note" style={{ textAlign: 'left' }}>
          {d ? `${d.entries} fits posted · upvotes pick the winner` : ''}
          {d?.winnerName && !d.topImage
            ? ` · yesterday: u/${d.winnerName}`
            : ''}
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

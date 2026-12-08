import './index.css';
import './magazine.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ROUND_SECONDS, fmtClock, keepQuotes, type SplashResponse } from '../shared/api';
import { applyTint } from './tint';

const left = (closesAt: number) => {
  const ms = Math.max(0, closesAt - Date.now());
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
};

// The feed card is a magazine cover: whoever is leading (or yesterday's winner) is the cover
// star under the T.P.O masthead, and today's situation is the cover line.
export const Splash = () => {
  const [d, setD] = useState<SplashResponse | null>(null);
  useEffect(() => {
    fetch('/api/splash')
      .then((r) => (r.ok ? r.json() : null))
      .then((x: SplashResponse | null) => {
        applyTint(x?.info.theme.tint);
        setD(x);
      })
      .catch(() => setD(null));
  }, []);
  const leading = !!d?.topImage;
  const img = d?.topImage ?? d?.winnerImage ?? '/mannequin.jpg';
  const star = leading ? d?.topName : d?.winnerName;
  const score = leading ? d?.topScore : d?.winnerScore;
  const date = d ? d.info.dateLabel.replace(/, \d{4}$/, '') : '';
  return (
    <div className="cover">
      <img className="bgfill" src={img} alt="" aria-hidden="true" />
      <img className="model" src={img} alt={star ? `u/${star}'s fit` : 'Today’s cover'} />
      <div className="mast" aria-hidden="true">
        T.P.O
      </div>
      <div className="issue">
        <span>No. {d?.info.day ?? '…'}</span>
        <span className="tagline">Time · Place · Occasion</span>
        <span>{date}</span>
      </div>
      {star && (
        <div className="best">
          <b>▲ {score}</b>
          {leading ? (d?.closed ? 'Winner' : 'Leading') : 'Yesterday’s best'}
          <br />
          u/{star}
        </div>
      )}
      <div className="cpanel">
        <div className="kick">
          {d?.closed ? 'The situation was' : `Today’s situation · ${ROUND_SECONDS} seconds`}
        </div>
        <div className="sit">{d ? keepQuotes(d.info.theme.title) : '…'}</div>
        {d?.info.theme.blurb && <div className="tw">{d.info.theme.blurb}</div>}
        <div className="cmeta">
          {d && (
            <span>
              <i className="dot" />
              {d.entries} {d.entries === 1 ? 'fit' : 'fits'}
            </span>
          )}
          {d && !d.closed && <span>Closes in {left(d.info.closesAt)}</span>}
          {d?.closed && <span>Runway closed</span>}
        </div>
        <button className="go" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
          {d?.closed || d?.posted ? 'See the runway' : `Play ▸ ${fmtClock(ROUND_SECONDS)}`}
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

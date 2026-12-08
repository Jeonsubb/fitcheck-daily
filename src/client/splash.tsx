import './index.css';
import './magazine.css';

import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ROUND_SECONDS,
  fmtClock,
  keepQuotes,
  type SplashResponse,
} from '../shared/api';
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
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/splash')
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((x: SplashResponse | null) => {
        applyTint(x?.info.theme.tint);
        setD(x);
      })
      .catch(() => setFailed(true));
  }, []);
  // closed post: the settled winner of that day is the cover star; open: today's leader,
  // else yesterday's winner
  const won = d?.closed ? (d.dayWinner ?? null) : null;
  const leading = !!won || !!d?.topImage;
  const img = won?.image ?? d?.topImage ?? d?.winnerImage ?? '/mannequin.jpg';
  const star = won ? won.name : leading ? d?.topName : d?.winnerName;
  const score = won ? won.score : leading ? d?.topScore : d?.winnerScore;
  const today = d?.closed ? (d.today ?? null) : null;
  const expand = (e: MouseEvent) => requestExpandedMode(e.nativeEvent, 'game');
  const date = d ? d.info.dateLabel.replace(/, \d{4}$/, '') : '';
  return (
    <div className="cover">
      <img className="bgfill" src={img} alt="" aria-hidden="true" />
      <img
        className="model"
        src={img}
        alt={star ? `u/${star}'s fit` : 'Today’s cover'}
      />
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
          {d?.closed
            ? `No. ${d.info.day} · final`
            : `Today’s situation · dress for it in ${fmtClock(ROUND_SECONDS)}`}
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
          {d && !d.closed && <span>Crown in {left(d.info.closesAt)}</span>}
          {d?.closed &&
            (today?.kind === 'post' && today.title ? (
              <span className="today-line">
                Today: {keepQuotes(today.title)}
              </span>
            ) : (
              <span>Runway closed</span>
            ))}
        </div>
        {!d ? (
          failed ? (
            <button className="go" onClick={expand}>
              Open T.P.O ▸
            </button>
          ) : (
            <button className="go" disabled>
              …
            </button>
          )
        ) : today ? (
          <>
            <button className="go" onClick={() => navigateTo(today.url)}>
              {today.kind === 'post'
                ? 'Play today’s T.P.O ▸'
                : 'Today’s T.P.O ▸'}
            </button>
            <button className="cover-link" onClick={expand}>
              See results or try this one ▸
            </button>
          </>
        ) : (
          <button className="go" onClick={expand}>
            {d.closed || d.posted
              ? 'See the runway'
              : `Play ▸ ${fmtClock(ROUND_SECONDS)}`}
          </button>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

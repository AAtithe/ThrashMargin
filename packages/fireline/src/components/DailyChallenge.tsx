/**
 * The lobby's daily challenge (2026-12-10; src/sim/daily.ts): today's survival battle, the same for
 * every player, and the day's results table. The table is friendly: the browser runs the battle, so
 * it says so rather than presenting the scores as verified.
 */
import { useEffect, useState } from 'react';
import { Button } from '../lib/Kit';
import { LoadingRows } from '../lib/Loading';
import type { DailyResults } from '../hooks/useSaves';
import { MAP_TYPE_NAMES } from '../sim/rules';
import { dailyDay } from '../sim/daily';
import { survivalTime } from '../sim/survival';

export default function DailyChallenge({
  cloud,
  results,
  onPlay,
  busy,
}: {
  cloud: boolean;
  results: (day?: string) => Promise<DailyResults | null>;
  onPlay: () => void;
  busy: boolean;
}) {
  const day = dailyDay(Date.now());
  const [table, setTable] = useState<DailyResults | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    results(day).then(r => live && setTable(r));
    return () => {
      live = false;
    };
  }, [results, day]);
  return (
    <div className="fl-daily" data-testid="daily">
      <p className="fl-setup-note" style={{ margin: 0 }}>
        One survival battle a day, the same map, seed and waves for every player, on Normal. Play it as often as you like: your best counts.
        {table?.map ? ` Today: ${MAP_TYPE_NAMES[table.map as keyof typeof MAP_TYPE_NAMES] ?? table.map}.` : ''}
      </p>
      <div>
        <Button tone="primary" data-testid="daily-play" onClick={onPlay} disabled={busy}>
          {busy ? 'Starting…' : "Play today's challenge"}
        </Button>
      </div>
      {!cloud ? (
        <p className="fl-setup-note">The results table needs your account online; offline, the battle is the same but is not scored.</p>
      ) : table === undefined ? (
        <LoadingRows rows={3} label="Loading today's results" />
      ) : table === null ? (
        <p className="fl-setup-note">Today's results could not be loaded.</p>
      ) : table.top.length === 0 ? (
        <p className="fl-setup-note" data-testid="daily-empty">No results yet today. A finished attempt is scored when it is saved.</p>
      ) : (
        <>
          <table className="fl-daily-table" data-testid="daily-table">
            <caption className="fl-setup-note">
              {day}, {table.entries} commander{table.entries === 1 ? '' : 's'}. Score: seconds held plus a minute for each wave broken.
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Commander</th>
                <th scope="col">Score</th>
                <th scope="col">Waves</th>
                <th scope="col">Held</th>
              </tr>
            </thead>
            <tbody>
              {table.top.map((r, i) => (
                <tr key={i} data-you={r.you ? '1' : undefined}>
                  <td>{i + 1}</td>
                  <td>{r.username}{r.you ? ' (you)' : ''}</td>
                  <td>{r.score.toLocaleString('en-GB')}</td>
                  <td>{r.held}</td>
                  <td>{survivalTime(r.ticks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {table.mine && !table.top.some(r => r.you) && (
            <p className="fl-setup-note">Your best today: {table.mine.score.toLocaleString('en-GB')} ({table.mine.held} waves, {survivalTime(table.mine.ticks)}).</p>
          )}
          <p className="fl-setup-note">A friendly table: battles run in your browser, so scores are not independently checked.</p>
        </>
      )}
    </div>
  );
}

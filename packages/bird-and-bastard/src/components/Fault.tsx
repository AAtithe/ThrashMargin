/**
 * The game has fallen over. It says so, says how the dale stands, and offers the way back and the way to tell us: never a blank page. The dale is
 * opened again as it was last drawn, whatever was sent to the account after that (hooks/keeper.ts).
 */
import { Component, type ReactNode } from 'react';
import { Button } from '../lib/Kit';
import { fell } from '../hooks/unsaved';

export default class Fault extends Component<{ children: ReactNode }, { why: unknown; yes: boolean }> {
  state = { why: null as unknown, yes: false };
  static getDerivedStateFromError(why: unknown) { fell(); return { why, yes: true }; }
  render() {
    if (!this.state.yes) return this.props.children;
    const e = this.state.why;
    const what = e instanceof Error ? `${e.name}: ${e.message}\n${(e.stack ?? '').split('\n').slice(1, 5).join('\n')}` : String(e);
    const lobby = import.meta.env.BASE_URL;
    const inDale = window.location.pathname.startsWith(`${lobby}game/`);
    return (
      <main className="bb-page bb-fault" data-testid="fault">
        <h1>Something has broken</h1>
        <p role="alert">{inDale ? 'That was the game’s fault and nothing you did. Your dale is kept as you last saw it, or at worst as it was a quarter of a minute before, and can be opened again from there.' : 'That was the game’s fault and nothing you did. Your dales are as they were last saved.'}</p>
        <div className="bb-fault-acts">
          <Button tone="primary" onClick={() => window.location.reload()} data-testid="fault-again">{inDale ? 'Open the dale again' : 'Open the page again'}</Button>
          {inDale && <Button onClick={() => { window.location.href = lobby; }}>Your dales</Button>}
          <a className="kit-btn kit-btn--quiet" href="/thrash-margin/feedback" target="_blank" rel="noreferrer">Tell us about it</a>
        </div>
        <details>
          <summary>What it said, to copy into your message</summary>
          <pre tabIndex={0}>{what}</pre>
        </details>
      </main>
    );
  }
}

/**
 * The map editor (2026-12-10). Paint a two-sided standard battlefield, tile by tile, with the mirror
 * always on: every stroke is painted again on the far side, turned about the centre, so both
 * commanders always start with the same ground. The map is checked live against the rules every
 * generated map must pass (customMap.ts, customProblem), and only a map that passes can be played.
 * Saved maps live in this browser (lib/customMaps.ts); a battle carries its map in its setup.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PortalNav from '../components/PortalNav';
import { Button, Field, LiveRegion, SelectField } from '../lib/Kit';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import { asSpec, deleteMap, readMaps, saveMap, type SavedMap } from '../lib/customMaps';
import { readStoredSetup, storeSetup } from '../components/SkirmishSetup';
import { paintMiniTerrain } from '../game/terrain';
import { CUSTOM_NAME_MAX, ORE_STEP, ORE_STEPS, blankMap, cleanMapName, customProblem, fromGenerated, mirrorStart, oreAmount, paintTiles, type CustomTile } from '../sim/customMap';
import { generateSkirmishMap } from '../sim/maps';
import { seedFromString } from '../sim/rng';
import { MAP_H, RANDOM_MAP_TYPES, MAP_TYPE_NAMES, MAP_W, type CustomMapSpec, type MapType } from '../sim/rules';
import { FONT, TEAM, UI } from '../theme';

type Tool = CustomTile | 'ore' | 'clear' | 'yard';
const TOOLS: { id: Tool; name: string; blurb: string }[] = [
  { id: 'g', name: 'Grass', blurb: 'Open ground: units cross it and bases stand on it.' },
  { id: 'd', name: 'Dirt', blurb: 'Open ground, drawn bare.' },
  { id: 'w', name: 'Water', blurb: 'Blocks every ground unit.' },
  { id: 'r', name: 'Rock', blurb: 'Blocks every ground unit.' },
  { id: 't', name: 'Trees', blurb: 'Blocks every ground unit.' },
  { id: 'ore', name: 'Ore', blurb: 'Lays ore on open ground. Fields need five tiles or more.' },
  { id: 'clear', name: 'Clear ore', blurb: 'Takes ore off the ground.' },
  { id: 'yard', name: 'Your yard', blurb: "Places your Command Yard (bottom half); the enemy's mirrors it." },
];
const BRUSHES = [0, 1, 2, 3];
/** The editor's scale: eight pixels a tile, 512 square, shrunk by CSS on a phone. */
const S = 8;
const UNDO_MAX = 60;

const newId = () => `m${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

export default function MapEditor() {
  const user = getStoredUser();
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const [saved, setSaved] = useState<SavedMap[]>(() => readMaps());
  const [map, setMap] = useState<CustomMapSpec>(() => {
    const found = id ? readMaps().find(m => m.id === id) : undefined;
    return found ? asSpec(found) : fromGenerated(generateSkirmishMap(seedFromString('editor'), 'classic'), 'My battlefield');
  });
  const [mapId, setMapId] = useState<string>(() => (id && readMaps().some(m => m.id === id) ? id : newId()));
  const [tool, setTool] = useState<Tool>('g');
  const [brush, setBrush] = useState(1);
  const [oreSteps, setOreSteps] = useState(6);
  const [drawType, setDrawType] = useState<MapType>('classic');
  const [drawSeed, setDrawSeed] = useState('editor');
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const undo = useRef<CustomMapSpec[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const painting = useRef(false);

  useEffect(() => {
    if (!user || !hasGameAccess(user, 'fireline')) navigate('/', { replace: true });
  }, [user, navigate]);

  const problem = useMemo(() => customProblem(map), [map]);

  // Draw: the ground, the ore (brighter for richer), both yards, and the centre line.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(paintMiniTerrain(map.tiles, MAP_W, MAP_H), 0, 0, MAP_W * S, MAP_H * S);
    for (let k = 0; k < map.ore.length; k++) {
      if (map.ore[k] === '0') continue;
      const a = oreAmount(map.ore[k]) / (ORE_STEP * ORE_STEPS);
      ctx.fillStyle = `rgba(217, 178, 58, ${0.45 + 0.55 * a})`;
      ctx.fillRect((k % MAP_W) * S + 1, ((k / MAP_W) | 0) * S + 1, S - 2, S - 2);
    }
    [map.start, mirrorStart(map.start)].forEach((st, owner) => {
      const team = TEAM[owner as 0 | 1];
      ctx.fillStyle = team.main;
      ctx.fillRect(st.x * S, st.y * S, 3 * S, 3 * S);
      ctx.strokeStyle = team.light;
      ctx.lineWidth = 2;
      ctx.strokeRect(st.x * S + 1, st.y * S + 1, 3 * S - 2, 3 * S - 2);
    });
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(0, (MAP_H / 2) * S);
    ctx.lineTo(MAP_W * S, (MAP_H / 2) * S);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [map]);

  const change = useCallback((f: CustomMapSpec | ((prev: CustomMapSpec) => CustomMapSpec), remember: boolean) => {
    setMap(prev => {
      const next = typeof f === 'function' ? f(prev) : f;
      if (next === prev) return prev;
      if (remember) {
        undo.current.push(prev);
        if (undo.current.length > UNDO_MAX) undo.current.shift();
      }
      return next;
    });
    setDirty(true);
  }, []);

  const tileAt = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const c = canvas.current;
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * MAP_W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * MAP_H);
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H ? { x, y } : null;
  };

  const apply = (at: { x: number; y: number }, first: boolean) => {
    if (tool === 'yard') {
      const st = { x: Math.max(0, Math.min(MAP_W - 3, at.x - 1)), y: Math.max(0, Math.min(MAP_H - 3, at.y - 1)) };
      change(prev => ({ ...prev, start: st }), first);
      return;
    }
    const ks: number[] = [];
    for (let dy = -brush; dy <= brush; dy++)
      for (let dx = -brush; dx <= brush; dx++) {
        if (dx * dx + dy * dy > brush * brush + brush) continue;
        const x = at.x + dx;
        const y = at.y + dy;
        if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) ks.push(y * MAP_W + x);
      }
    const tile = tool === 'ore' || tool === 'clear' ? null : tool;
    const ore = tool === 'ore' ? oreSteps * ORE_STEP : tool === 'clear' ? 0 : null;
    change(prev => paintTiles(prev, ks, tile, ore), first);
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const at = tileAt(e);
    if (!at) return;
    painting.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    apply(at, true);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!painting.current || tool === 'yard') return;
    const at = tileAt(e);
    if (at) apply(at, false);
  };
  const onUp = () => {
    painting.current = false;
  };

  const doUndo = () => {
    const prev = undo.current.pop();
    if (prev) {
      setMap(prev);
      setDirty(true);
      setNote('Undone.');
    }
  };

  const store = (): boolean => {
    const ok = saveMap({ ...asSpec(map), name: cleanMapName(map.name), id: mapId, savedAt: Date.now() });
    setSaved(readMaps());
    if (ok) setDirty(false);
    setNote(ok ? `Saved "${cleanMapName(map.name)}" in this browser.` : 'This browser would not store the map: storage is blocked or full.');
    return ok;
  };

  const play = () => {
    if (problem || !store()) return;
    const setup = readStoredSetup();
    storeSetup({ ...setup, sides: 2, size: 'standard', custom: asSpec(map) });
    navigate('/');
  };

  const open = (m: SavedMap) => {
    undo.current = [];
    setMap(asSpec(m));
    setMapId(m.id);
    setDirty(false);
    setNote(`Opened "${m.name}".`);
    navigate(`/editor/${m.id}`, { replace: true });
  };

  const remove = (m: SavedMap) => {
    deleteMap(m.id);
    setSaved(readMaps());
    setNote(`Deleted "${m.name}".`);
    if (m.id === mapId) setMapId(newId());
  };

  const drawFresh = () => {
    const m = fromGenerated(generateSkirmishMap(seedFromString(drawSeed.trim() || 'editor'), drawType), map.name);
    change(prev => ({ ...m, name: prev.name }), true);
    setNote(`Drew a ${MAP_TYPE_NAMES[drawType]} map from seed "${drawSeed.trim() || 'editor'}". Paint over it as you like.`);
  };

  const startBlank = () => {
    change(prev => blankMap(prev.name), true);
    setNote('A blank field of grass. Add ore fields, cover and routes until the checks pass.');
  };

  if (!user) return null;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav />
      <main className="fl-editor" data-testid="map-editor">
        <header className="fl-editor-head">
          <Link to="/" style={{ textDecoration: 'none' }}>
            <Button tone="quiet">← Back to the lobby</Button>
          </Link>
          <h1 className="fl-editor-title">MAP EDITOR</h1>
          <p className="fl-small">
            Paint a battlefield for two. Every stroke is mirrored about the centre, so both sides start with the same ground. A map plays once it passes the same checks every generated map must.
          </p>
        </header>
        <div className="fl-editor-body">
          <div className="fl-editor-sheet">
            <canvas
              ref={canvas}
              width={MAP_W * S}
              height={MAP_H * S}
              className="fl-editor-canvas"
              role="img"
              aria-label={`${cleanMapName(map.name)}: map being edited`}
              data-testid="editor-canvas"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={onUp}
            />
            <p className={problem ? 'fl-editor-status fl-editor-bad' : 'fl-editor-status fl-editor-good'} data-testid="editor-status">
              {problem ? `Not playable yet. ${problem}` : 'Playable: this map passes every check.'}
            </p>
            <LiveRegion message={note} />
            {note && <p className="fl-small">{note}</p>}
          </div>
          <div className="fl-editor-tools">
            <Field label="Name" value={map.name} maxLength={CUSTOM_NAME_MAX} onChange={e => {
              const name = e.target.value;
              change(prev => ({ ...prev, name }), false);
            }} data-testid="editor-name" />
            <fieldset className="fl-editor-group">
              <legend className="fl-small">Paint</legend>
              <div className="fl-editor-tool-row" role="radiogroup" aria-label="Paint">
                {TOOLS.map(t => (
                  <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} className="fl-camp-btn fl-editor-tool" data-testid={`tool-${t.id}`} onClick={() => setTool(t.id)} title={t.blurb}>
                    {t.name}
                  </button>
                ))}
              </div>
              <p className="fl-small">{TOOLS.find(t => t.id === tool)!.blurb}</p>
            </fieldset>
            <div className="fl-editor-row">
              <SelectField label="Brush" value={String(brush)} onChange={e => setBrush(Number(e.target.value))} data-testid="editor-brush">
                {BRUSHES.map(b => (
                  <option key={b} value={b}>
                    {b === 0 ? 'One tile' : `${b * 2 + 1} tiles across`}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Ore per tile" value={String(oreSteps)} onChange={e => setOreSteps(Number(e.target.value))}>
                {Array.from({ length: ORE_STEPS }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>
                    {n * ORE_STEP}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="fl-editor-row">
              <Button onClick={doUndo} disabled={undo.current.length === 0} data-testid="editor-undo">
                Undo
              </Button>
              <Button onClick={store} data-testid="editor-save">
                Save{dirty ? '*' : ''}
              </Button>
              <Button tone="primary" onClick={play} disabled={!!problem} disabledReason="Fix the problem above first." data-testid="editor-play">
                Play this map
              </Button>
            </div>
            <fieldset className="fl-editor-group">
              <legend className="fl-small">Start again</legend>
              <div className="fl-editor-row">
                <SelectField label="Country" value={drawType} onChange={e => setDrawType(e.target.value as MapType)}>
                  {RANDOM_MAP_TYPES.map(t => (
                    <option key={t} value={t}>
                      {MAP_TYPE_NAMES[t]}
                    </option>
                  ))}
                </SelectField>
                <Field label="Seed" value={drawSeed} maxLength={64} onChange={e => setDrawSeed(e.target.value)} />
              </div>
              <div className="fl-editor-row">
                <Button onClick={drawFresh} data-testid="editor-draw">
                  Draw a map
                </Button>
                <Button tone="quiet" onClick={startBlank} data-testid="editor-blank">
                  Blank field
                </Button>
              </div>
            </fieldset>
            <fieldset className="fl-editor-group">
              <legend className="fl-small">Your maps, in this browser</legend>
              {saved.length === 0 ? (
                <p className="fl-small">None saved yet.</p>
              ) : (
                <ul className="fl-editor-list" data-testid="editor-maps">
                  {saved.map(m => (
                    <li key={m.id}>
                      <span>{m.name}</span>
                      <span className="fl-editor-row">
                        <Button size="small" onClick={() => open(m)}>
                          Open
                        </Button>
                        <Button size="small" tone="danger" onClick={() => remove(m)}>
                          Delete
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          </div>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

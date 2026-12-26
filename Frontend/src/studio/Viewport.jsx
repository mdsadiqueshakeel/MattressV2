import { Component, lazy, Suspense, useState, useRef } from 'react';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut, Scan, Layers } from 'lucide-react';
import { measure, swatch, height } from './model';
const Scene = lazy(() => import('./Scene'));
class Boundary extends Component {
  state = { failed: false };
  componentDidCatch() {
    this.props.onFailure();
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function Illustration({ d, c, select, unit }) {
  return (
    <div className="ns-flat">
      <small>Layer diagram · 3D unavailable</small>
      {d.layers.map((l, i) => (
        <button
          key={i}
          style={{ background: swatch(c.foams.findIndex((f) => f.id === l.foam)), flex: l.mm }}
          onClick={() => select(i)}
        >
          {c.foams.find((f) => f.id === l.foam)?.name} · {measure(l.mm, unit)}
        </button>
      ))}
    </div>
  );
}
export default function Viewport({ d, c, mode, setMode, select, index, unit, under, stage }) {
  const [action, act] = useState({}),
    [failed, fail] = useState(false);
  const labels = useRef();
  const [ready, setReady] = useState(false);
  const fallback = <Illustration {...{ d, c, select, unit }} />;
  const button = (type, Icon, label) => (
    <button type="button" aria-label={label} title={label} onClick={() => act({ type })}>
      <Icon size={17} />
      <span>{label}</span>
    </button>
  );
  if (!d.layers.length)
    return (
      <div className="ns-view ns-empty">
        <Layers />
        Add a layer to see your mattress
      </div>
    );
  return (
    <section className="ns-view" aria-label="Interactive mattress preview">
      {!failed && (
        <div className="ns-tools">
          <div className="ns-tabs">
            {['Assembled', 'Exploded', 'Cutaway'].map((m) => (
              <button key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>
                {m}
              </button>
            ))}
          </div>
          <div className="ns-camera">
            {button('spin', RotateCw, 'Orbit')}
            {button('reset', RotateCcw, 'Reset')}
            {button('in', ZoomIn, 'Zoom in')}
            {button('out', ZoomOut, 'Zoom out')}
          </div>
        </div>
      )}
      <div className="ns-scene">
        {failed ? (
          fallback
        ) : (
          <Boundary fallback={fallback} onFailure={() => fail(true)}>
            <Suspense fallback={null}>
              <Scene
                ready={setReady}
                {...{ c, d, mode, index, select, action, labels, under }}
                fallback={() => fail(true)}
              />
            </Suspense>
          </Boundary>
        )}
        {!ready && !failed && (
          <div role="status" className="ns-loading">
            <Layers size={28} /> Preparing your 3D preview…
          </div>
        )}
        {mode === 'Exploded' && !failed && ready && (
          <div className="ns-labels" ref={labels}>
            <button onClick={() => setMode('Assembled')}>Cover</button>
            {d.layers.map((l, i) => (
              <button key={i} onClick={() => select(i)} aria-pressed={i === index}>
                <strong>{c.foams.find((f) => f.id === l.foam)?.name}</strong>
                {measure(l.mm, unit)}
              </button>
            ))}
          </div>
        )}
        {stage === 0 && mode === 'Assembled' && !failed && (
          <div className="ns-dims">
            <span>{measure(d.width_mm, unit)} wide</span>
            <span>{measure(d.length_mm, unit)} long</span>
            <span>{measure(height(d.layers), unit)} thick</span>
          </div>
        )}
      </div>
      {!failed && stage === 1 && (
        <button
          className="ns-inspect"
          onClick={() => setMode(mode === 'Inspect' ? 'Exploded' : 'Inspect')}
        >
          <Scan size={16} />
          {mode === 'Inspect' ? 'Show stack' : 'Inspect layer ' + (index + 1)}
        </button>
      )}
    </section>
  );
}

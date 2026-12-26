import { useState, useRef } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  GripVertical,
  X,
  Plus,
  Minus,
  Check,
  ChevronRight,
  Pencil,
} from 'lucide-react';
import { height, units, toMM, measure, display, swatch, newLayer, money, surfaces } from './model';
import { resolveMediaUrl } from '../lib/format';
function Tile({ color, url }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="ns-tile" style={{ backgroundColor: color }}>
      {resolveMediaUrl(url) && !broken && (
        <img alt="" src={resolveMediaUrl(url)} onError={() => setBroken(true)} />
      )}
    </span>
  );
}
function Dimension({ label, value, unit, onChange }) {
  const [draft, set] = useState(null);
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={draft ?? display(value, unit)}
        onChange={(e) => {
          set(e.target.value);
          onChange(toMM(e.target.value, unit));
        }}
        onBlur={() => set(null)}
      />
    </label>
  );
}
export function Size({ c, d, update, unit, setUnit }) {
  const [custom, set] = useState(false);
  const match = c.sizes.find((s) => s.width_mm === d.width_mm && s.length_mm === d.length_mm);
  return (
    <>
      <h2>Choose size</h2>
      <h4>Standard sizes</h4>
      <div className="ns-choices">
        {c.sizes.map((s, i) => (
          <button
            key={i}
            aria-pressed={!custom && match === s}
            onClick={() => {
              set(false);
              update({ length_mm: s.length_mm, width_mm: s.width_mm });
            }}
          >
            {s.label}
          </button>
        ))}
        <button aria-pressed={custom || !match} onClick={() => set(true)}>
          Custom
        </button>
      </div>
      <div className="ns-line">
        <h4>Custom size</h4>
        <select aria-label="Measurement unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
          {Object.keys(units).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
      </div>
      <div className="ns-inputs">
        {['length', 'width'].map((k) => (
          <Dimension
            key={k + unit}
            label={(k === 'length' ? 'Length' : 'Width') + ' (' + unit + ')'}
            unit={unit}
            value={d[k + '_mm']}
            onChange={(v) => {
              set(true);
              update({ [k + '_mm']: v });
            }}
          />
        ))}
      </div>
      <div className="ns-note">
        <div className="ns-line">
          Current total thickness <b>{measure(height(d.layers), unit)}</b>
        </div>
        <small>{d.layers.map((l) => measure(l.mm, unit)).join(' + ')}</small>
      </div>
    </>
  );
}
export function Stack({ c, d, unit, select, index, update, setIndex, edit, quote, compact = false }) {
  const drag = useRef(null);
  function move(i, j) {
    if (i === j || j < 0 || j >= d.layers.length) return;
    const layers = d.layers.slice();
    layers.splice(j, 0, layers.splice(i, 1)[0]);
    update({ layers });
    setIndex(j);
  }
  const add = () => {
    const f = c.foams[0];
    update({ layers: [...d.layers, newLayer(f)] });
    select(d.layers.length);
  };
  return (
    <>
      <h2>{compact ? 'Foam stack' : 'Layer stack'}</h2>
      <p>Build your mattress from top to bottom.</p>
      <div className="ns-note ns-line">
        Total thickness <b>{measure(height(d.layers), unit)}</b>
      </div>
      {d.layers.map((l, i) => {
        const idx = c.foams.findIndex((f) => f.id === l.foam),
          f = c.foams[idx];
        return (
          <div className="ns-row" key={i} data-active={i === index && !compact} data-layer={i}>
            {!compact && (
              <button
                aria-label={'Move layer ' + (i + 1)}
                title="Drag or use arrow keys"
                className="ns-grip"
                onPointerDown={(e) => {
                  drag.current = i;
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerUp={(e) => {
                  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-layer]');
                  if (row && drag.current !== null) move(drag.current, +row.dataset.layer);
                  drag.current = null;
                }}
                onKeyDown={(e) => {
                  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
                    e.preventDefault();
                    move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
                  }
                }}
              >
                <GripVertical size={19} />
              </button>
            )}
            <button className="ns-pick" onClick={() => select(i)}>
              <Tile color={swatch(idx)} url={f?.texture} />
              <span>
                <b>
                  {i + 1}. {f?.name}
                </b>
                <small>{measure(l.mm, unit)}</small>
              </span>
              {quote?.layer_prices && (
                <small className="ns-layerprice">{money(quote.layer_prices[i], quote.currency)}</small>
              )}
              <ChevronRight size={16} />
            </button>
            {!compact && d.layers.length > 1 && (
              <button
                aria-label={'Remove layer ' + (i + 1)}
                onClick={() => {
                  update({ layers: d.layers.filter((_, j) => i !== j) });
                  setIndex(Math.min(i, d.layers.length - 2));
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
        );
      })}
      {!compact && (
        <>
          <button
            className="ns-wide"
            disabled={!c.foams.length || d.layers.length >= (c.policy?.max_layers || 10)}
            onClick={add}
          >
            <Plus size={19} /> Add layer
          </button>
          {c.policy?.stacks.length > 0 && (
            <details>
              <summary>Approved stacks</summary>
              {c.policy.stacks.map((stack, i) => {
                const list = stack.map((id) => c.foams.find((f) => f.id === id));
                return (
                  list.every(Boolean) && (
                    <button
                      className="ns-wide"
                      key={i}
                      onClick={() => {
                        update({ layers: list.map((f) => newLayer(f)) });
                        setIndex(0);
                        edit(false);
                      }}
                    >
                      {list.map((f) => f.name).join(' + ')}
                    </button>
                  )
                );
              })}
            </details>
          )}
        </>
      )}
    </>
  );
}
export function Properties({ c, d, unit, index, update, edit, setIndex, quote }) {
  const l = d.layers[index];
  if (!l) return null;
  const f = c.foams.find((x) => x.id === l.foam),
    o = f.options.find((x) => x.id === l.option);
  const values = o.thicknesses,
    pos = values.indexOf(l.mm);
  const patch = (change) =>
    update({ layers: d.layers.map((x, i) => (i === index ? { ...x, ...change } : x)) });
  const move = (by) => {
    const layers = d.layers.slice();
    layers.splice(index, 1);
    layers.splice(index + by, 0, l);
    update({ layers });
    setIndex(index + by);
  };
  return (
    <>
      <h2>
        <button className="ns-mobile" aria-label="Back to layers" onClick={() => edit(false)}>
          <ArrowLeft />
        </button>
        Layer properties
      </h2>
      <h3>{f.name}</h3>
      <p>{f.description || [f.category, c.policy?.foams[f.id]?.firmness].filter(Boolean).join(' · ')}</p>
      <h4>Material</h4>
      <div className="ns-grid">
        {c.foams.map((x, i) => (
          <button key={x.id} aria-pressed={f === x} onClick={() => patch(newLayer(x, l.mm))}>
            <Tile color={swatch(i)} url={x.texture} />
            {x.name}
          </button>
        ))}
      </div>
      <label className="ns-line">
        Grade
        <select
          value={l.option}
          onChange={(e) => {
            const v = f.options.find((x) => x.id === e.target.value);
            patch({ option: v.id, mm: v.thicknesses.includes(l.mm) ? l.mm : v.thicknesses[0] });
          }}
        >
          {f.options.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
      <h4>Thickness</h4>
      <div className="ns-stepper">
        <button
          aria-label="Decrease thickness"
          disabled={pos <= 0}
          onClick={() => patch({ mm: values[pos - 1] })}
        >
          <Minus />
        </button>
        <strong>{measure(l.mm, unit)}</strong>
        <button
          aria-label="Increase thickness"
          disabled={pos >= values.length - 1}
          onClick={() => patch({ mm: values[pos + 1] })}
        >
          <Plus />
        </button>
      </div>
      {values.length > 1 && (
        <input
          aria-label="Layer thickness"
          aria-valuetext={measure(l.mm, unit)}
          type="range"
          min={0}
          max={values.length - 1}
          value={pos}
          onChange={(e) => patch({ mm: values[e.target.value] })}
        />
      )}
      <div className="ns-line">
        <button disabled={!index} onClick={() => move(-1)}>
          <ArrowUp size={16} /> Move up
        </button>
        <button disabled={index === d.layers.length - 1} onClick={() => move(1)}>
          <ArrowDown size={16} /> Move down
        </button>
      </div>
      {quote?.layer_prices && (
        <div className="ns-note ns-line">
          Layer price <b>{money(quote.layer_prices[index], quote.currency)}</b>
        </div>
      )}
      <button className="ns-mobile ns-wide ns-dark" onClick={() => edit(false)}>
        Apply layer <Check size={17} />
      </button>
    </>
  );
}
export function Fabric({ c, d, update, surface, setSurface }) {
  const active = c.fabrics.find((f) => f.id === d.covers[surface]);
  const options = c.fabrics.filter((v, i, a) => a.findIndex((x) => x.fabric_id === v.fabric_id) === i);
  const choose = (id) => update({ covers: d.covers.map((v, i) => (i === surface ? id : v)) });
  return (
    <>
      <h2>Choose your fabric</h2>
      <p>Select fabric for each part of your cover.</p>
      <div className="ns-tabs">
        {surfaces.map((v, i) => (
          <button key={v} aria-pressed={surface === i} onClick={() => setSurface(i)}>
            {v}
          </button>
        ))}
      </div>
      <h3>{surfaces[surface]} fabric</h3>
      <div className="ns-grid">
        {options.map((f) => (
          <button
            key={f.id}
            aria-pressed={active?.fabric_id === f.fabric_id}
            onClick={() => choose(f.id)}
          >
            <Tile color={f.hex} url={f.texture} />
            {f.name}
          </button>
        ))}
      </div>
      {!active && <p>Select an available fabric color.</p>}
      <h3>Color</h3>
      <div className="ns-colors">
        {c.fabrics
          .filter((f) => f.fabric_id === active?.fabric_id)
          .map((f) => (
            <button key={f.id} onClick={() => choose(f.id)} aria-pressed={active === f}>
              <i style={{ background: f.hex }} />
              {f.color}
            </button>
          ))}
      </div>
      {c.policy?.covers.length > 0 && (
        <details>
          <summary>Approved combinations</summary>
          {c.policy.covers.map((set, i) => {
            const fabrics = set.map((id) => c.fabrics.find((f) => f.id === id));
            return (
              fabrics.every(Boolean) && (
                <button className="ns-wide" key={i} onClick={() => update({ covers: set })}>
                  {fabrics.map((f) => f.name + ' · ' + f.color).join(' / ')}
                </button>
              )
            );
          })}
        </details>
      )}
      <h3>Quilting & finish</h3>
      <div className="ns-grid">
        {c.policy?.finishes.map((f) => (
          <button
            key={f.name}
            aria-pressed={d.finish === f.name}
            onClick={() => update({ finish: f.name })}
          >
            <span className={'ns-pattern ' + f.quilt} />
            {f.name}
            {f.piping && <small>With piping</small>}
          </button>
        ))}
      </div>
      {!c.policy && <p>Preview textile only. Finishes are awaiting approval.</p>}
    </>
  );
}
export function Review({ d, c, unit, go, quote }) {
  const edit = (i) => (
    <button aria-label={'Edit ' + ['size', 'layers', 'fabric'][i]} onClick={() => go(i)}>
      <Pencil size={14} /> Edit
    </button>
  );
  return (
    <>
      <h2>Build summary</h2>
      <div className="ns-line">
        {measure(d.length_mm, unit)} × {measure(d.width_mm, unit)}
        {edit(0)}
      </div>
      <div className="ns-line">
        Total thickness<b>{measure(height(d.layers), unit)}</b>
      </div>
      <div className="ns-line">
        <h3>Foam stack</h3>
        {edit(1)}
      </div>
      {d.layers.map((l, i) => (
        <p key={i}>
          {c.foams.find((f) => f.id === l.foam)?.name} · {measure(l.mm, unit)}
        </p>
      ))}
      <div className="ns-line">
        <h3>Fabric</h3>
        {edit(2)}
      </div>
      {d.covers.map((id, i) => {
        const f = c.fabrics.find((x) => x.id === id);
        return (
          <p key={i}>
            {surfaces[i]} · {f ? [f.name, f.color].join(' / ') : 'Unselected'}
          </p>
        );
      })}
      <p>{d.finish}</p>
      {quote && (
        <>
          <h3>Price breakdown</h3>
          {[
            ['Foam layers', quote.foam_minor],
            ['Cover', quote.materials_minor - quote.foam_minor],
            ['Finishing & assembly', quote.price_minor - quote.materials_minor],
          ].map(([k, v]) => (
            <div className="ns-line" key={k}>
              {k}
              <b>{money(v, quote.currency)}</b>
            </div>
          ))}
          <div className="ns-line ns-note">
            Total<b>{money(quote.price_minor, quote.currency)}</b>
          </div>
        </>
      )}
    </>
  );
}

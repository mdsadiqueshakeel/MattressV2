import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { adminRequest } from '../services/admin/apiClient';
import '../styles/studio-admin.css';

const endpoint = '/api/v1/admin/studio';
const charges = ['labour', 'stitching', 'quilting', 'packaging', 'finishing'];
const initial = () => ({
  currency: 'INR',
  length_mm: [1500, 2400],
  width_mm: [700, 2200],
  height_mm: [1, null],
  max_layers: 10,
  sizes: [],
  foams: {},
  fabrics: {},
  finishes: [],
  stacks: [],
  covers: [],
  pricing: {
    ...Object.fromEntries(charges.map((k) => [k, { basis: 'fixed', amount: null }])),
    markup_bps: null,
    tax_bps: null,
  },
});
const title = (s) => s.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
export default function AdminStudioPage() {
  const { accessToken: token } = useAuth();
  const [state, set] = useState(),
    [message, say] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const get = (url) => adminRequest(url, {}, { token, signal: abort.signal });
    Promise.all([get(endpoint), get('/api/v1/customizer/materials')])
      .then(([settings, c]) => {
        set({
          c,
          purchasing: settings.purchasing,
          ...(settings.saved || { enabled: false, version: null, rules: initial() }),
        });
      })
      .catch((e) => {
        if (!abort.signal.aborted) say(e.message);
      });
    return () => abort.abort();
  }, [token]);
  if (!state) return <p>{message || 'Loading studio rules…'}</p>;
  const { rules: r, c, enabled, version, purchasing } = state;
  function change(fn) {
    const next = structuredClone(r);
    fn(next);
    set({ ...state, rules: next });
    say('');
  }
  function path(next, keys) {
    return keys.reduce((o, k) => o[k], next);
  }
  const field = (label, keys, options, optional = false) => {
    const v = path(r, keys),
      type = options === 'text' ? 'text' : 'number';
    const props = {
      value: v ?? '',
      required: !optional,
      onChange: (e) => {
        const raw = e.target.value;
        change((next) => {
          path(next, keys.slice(0, -1))[keys.at(-1)] = options ? raw : raw === '' ? null : +raw;
        });
      },
    };
    return (
      <label key={keys.join('.')}>
        {label}
        {Array.isArray(options) ? (
          <select {...props}>
            <option value="">Select…</option>
            {options.map((x) => (
              <option key={x.id || x} value={x.id || x}>
                {x.name || title(x)}
              </option>
            ))}
          </select>
        ) : (
          <input {...props} type={type} min={0} step={1} />
        )}
      </label>
    );
  };
  const add = (k, v, label) => (
    <button type="button" onClick={() => change((x) => x[k].push(v))}>
      + {label}
    </button>
  );
  const remove = (k, i) => (
    <button type="button" onClick={() => change((x) => x[k].splice(i, 1))}>
      Remove
    </button>
  );
  const fabrics = c.fabrics.filter((f, i, a) => a.findIndex((v) => v.fabric_id === f.fabric_id) === i);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      const saved = await adminRequest(
        endpoint,
        { method: 'POST', body: JSON.stringify({ version, enabled, rules: r }) },
        { token },
      );
      set({ ...state, version: saved.version });
      say('Studio settings saved.');
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form className="ns-admin" onSubmit={submit}>
      <h1>Studio settings</h1>
      <p>
        Enter approved amounts in minor units (paise for INR) and percentages in basis points (100 = 1%).
        Enter zero explicitly for no charge. Sizes use mm.
      </p>
      <fieldset disabled={busy}>
        <section>
          <h2>Dimensions</h2>
          <div>
            {field('Currency', ['currency'], 'text')}
            {field('Maximum layers (1–10)', ['max_layers'])}
          </div>
          {['length_mm', 'width_mm', 'height_mm'].map((k) => (
            <div key={k}>
              {field('Minimum ' + title(k), [k, 0])}
              {field('Maximum ' + title(k), [k, 1])}
            </div>
          ))}
          <h3>Additional standard sizes</h3>
          {r.sizes.map((s, i) => (
            <div key={i}>
              {field('Name', ['sizes', i, 'label'], 'text')}
              {field('Length', ['sizes', i, 'length_mm'])}
              {field('Width', ['sizes', i, 'width_mm'])}
              {remove('sizes', i)}
            </div>
          ))}
          {add('sizes', { label: '', length_mm: null, width_mm: null }, 'Add size')}
        </section>
        <section>
          <h2>Foam billing</h2>
          <p>
            Sheet methods use the grade and thickness rates in Foam Materials. An exact catalog density
            takes priority over the specified density.
          </p>
          {c.foams.map((f) => {
            const k = ['foams', f.id],
              b = [...k, 'billing'],
              rule = r.foams[f.id];
            const mm = f.options.flatMap((v) => v.thicknesses);
            return (
              <details key={f.id}>
                <summary>
                  {f.name} · {rule ? title(rule.billing.method) : 'Not configured'}
                </summary>
                {!rule ? (
                  <button
                    type="button"
                    onClick={() =>
                      change(
                        (x) =>
                          (x.foams[f.id] = {
                            sku: '',
                            firmness: '',
                            thickness_mm: [Math.min(...mm), Math.max(...mm)],
                            billing: { method: '', waste_bps: null },
                          }),
                      )
                    }
                  >
                    Configure foam
                  </button>
                ) : (
                  <>
                    <div>
                      {field('SKU', [...k, 'sku'], 'text')}
                      {field('Firmness', [...k, 'firmness'], 'text', true)}
                      {field('Minimum mm', [...k, 'thickness_mm', 0])}
                      {field('Maximum mm', [...k, 'thickness_mm', 1])}
                    </div>
                    <div>
                      {field(
                        'Billing',
                        [...b, 'method'],
                        ['proportional_area', 'whole_grid', 'volume', 'weight'],
                      )}
                      {field('Waste (bps)', [...b, 'waste_bps'])}
                      {['volume', 'weight'].includes(rule.billing.method) &&
                        field('Rate per ' + (rule.billing.method === 'weight' ? 'kg' : 'm³'), [
                          ...b,
                          'rate_minor',
                        ])}
                      {rule.billing.method === 'weight' &&
                        field('Density kg/m³ × 100', [...b, 'density_x100'], null, true)}
                      <button type="button" onClick={() => change((x) => delete x.foams[f.id])}>
                        Exclude
                      </button>
                    </div>
                  </>
                )}
              </details>
            );
          })}
        </section>
        <section>
          <h2>Fabric billing</h2>
          <p>
            Leave the square metre rate blank to use the linear metre rate in Fabrics. Seam allowance
            applies per edge. Quilting adds to both top dimensions. A zero repeat disables pattern
            matching.
          </p>
          {fabrics.map((f) => {
            const id = f.fabric_id,
              k = ['fabrics', id],
              b = [...k, 'billing'];
            return (
              <details key={id}>
                <summary>
                  {f.name} ·{' '}
                  {r.fabrics[id]
                    ? r.fabrics[id].billing.square_metre_rate_minor == null
                      ? 'Linear metre'
                      : 'Square metre'
                    : 'Not configured'}
                </summary>
                {!r.fabrics[id] ? (
                  <button
                    type="button"
                    onClick={() => change((x) => (x.fabrics[id] = { sku: '', billing: {} }))}
                  >
                    Configure fabric
                  </button>
                ) : (
                  <>
                    <div>
                      {field('SKU', [...k, 'sku'], 'text')}
                      {field('Rate per m² (optional)', [...b, 'square_metre_rate_minor'], null, true)}
                      {field('Face orientation', [...b, 'orientation'], ['lengthwise', 'crosswise'])}
                    </div>
                    <div>
                      {['seam_mm', 'quilt_mm', 'repeat_mm', 'round_mm', 'waste_bps'].map((v) =>
                        field(title(v), [...b, v]),
                      )}
                      <button type="button" onClick={() => change((x) => delete x.fabrics[id])}>
                        Exclude
                      </button>
                    </div>
                  </>
                )}
              </details>
            );
          })}
        </section>
        <section>
          <h2>Approved combinations</h2>
          <p>
            Empty lists allow any combination of configured materials. Enter foam layers from top to
            bottom.
          </p>
          {r.stacks.map((s, i) => (
            <div key={i}>
              {s.map((_, j) => field('Layer ' + (j + 1), ['stacks', i, j], c.foams))}
              <button
                type="button"
                disabled={s.length >= r.max_layers}
                onClick={() => change((x) => x.stacks[i].push(''))}
              >
                + Layer
              </button>
              <button
                type="button"
                disabled={s.length <= 1}
                onClick={() => change((x) => x.stacks[i].pop())}
              >
                Last layer −
              </button>
              {remove('stacks', i)}
            </div>
          ))}
          {add('stacks', [''], 'Allow stack')}
          {r.covers.map((_, i) => (
            <div key={i}>
              {['Top', 'Border', 'Bottom'].map((label, j) =>
                field(
                  label,
                  ['covers', i, j],
                  c.fabrics.map((f) => ({ ...f, name: f.name + ' / ' + f.color })),
                ),
              )}
              {remove('covers', i)}
            </div>
          ))}
          {add('covers', ['', '', ''], 'Allow cover')}
          <h3>Quilting and finishes</h3>
          {r.finishes.map((f, i) => (
            <div key={i}>
              {field('Finish name', ['finishes', i, 'name'], 'text')}
              {field(
                'Quilt',
                ['finishes', i, 'quilt'],
                ['plain', 'tufted', 'diamond', 'wave', 'channel'],
              )}
              {field('Extra charge', ['finishes', i, 'charge_minor'])}
              <label>
                <input
                  type="checkbox"
                  checked={f.piping}
                  onChange={() => change((x) => (x.finishes[i].piping = !f.piping))}
                />{' '}
                Piping
              </label>
              {remove('finishes', i)}
            </div>
          ))}
          {add('finishes', { name: '', quilt: '', piping: false, charge_minor: null }, 'Add finish')}
        </section>
        <section>
          <h2>Production charges</h2>
          <p>
            Per mattress. Material percentages use the combined foam and cover costs. Quilting applies to
            patterned finishes only. Markup precedes tax.
          </p>
          {charges.map((k) => (
            <div key={k}>
              {field(
                title(k),
                ['pricing', k, 'basis'],
                ['fixed', 'material_bps', 'layer', 'square_metre', 'perimeter_metre', 'cubic_metre'],
              )}
              {field('Amount or bps', ['pricing', k, 'amount'])}
            </div>
          ))}
          <div>
            {field('Markup (bps)', ['pricing', 'markup_bps'])}
            {field('Tax (bps)', ['pricing', 'tax_bps'])}
          </div>
        </section>
      </fieldset>
      <footer>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={enabled}
            onChange={() => set({ ...state, enabled: !enabled })}
          />{' '}
          Publish settings
        </label>
        <span role="status">
          {message ||
            (purchasing
              ? 'Published quotes can be purchased.'
              : 'Custom ordering is disabled on the server.')}
        </span>
        <button disabled={busy} type="submit">
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </footer>
    </form>
  );
}

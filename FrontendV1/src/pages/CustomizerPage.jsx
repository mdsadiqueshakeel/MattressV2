import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ShoppingBag,
  Check,
  Layers,
  Maximize2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import PageSkeleton from '../components/PageSkeleton';
import { adminRequest as request } from '../services/admin/apiClient';
import {
  customerCatalog,
  initial,
  restore,
  money,
  height,
  measure,
  display,
  layerIssue,
  sizeIssue,
} from '../studio/model';
import Viewport from '../studio/Viewport';
import { Size, Stack, Properties, Fabric, Review } from '../studio/Panels';
import '../styles/studio.css';

const key = 'nocte.design.v1';
const steps = ['Size', 'Layers', 'Fabric', 'Review'];
function read(storage) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}
export default function CustomizerPage() {
  const [catalog, set] = useState(null),
    [error, fail] = useState(''),
    [attempt, retry] = useState(0);
  const location = useLocation();
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const fresh = await request('/api/v1/customizer/materials', {}, { signal: abort.signal });
        if (!abort.signal.aborted) {
          set((old) => (JSON.stringify(old) === JSON.stringify(fresh) ? old : fresh));
          fail('');
        }
      } catch (e) {
        if (!abort.signal.aborted) fail(e.message);
      }
    }
    load();
    const reload = () => {
      if (!document.hidden) load();
    };
    const timer = setInterval(reload, 60000);
    document.addEventListener('visibilitychange', reload);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [attempt]);
  if (!catalog && !error) {
    return <PageSkeleton variant="studio" />;
  }
  if (error)
    return (
      <section className="page-hero" style={{ maxWidth: 640, margin: '80px auto', padding: '0 24px' }}>
        <span className="eyebrow">3D Studio</span>
        <h1 className="big-headline">
          Unable to load <em>studio</em>
        </h1>
        <p className="subtitle" role="alert">{error}</p>
        <div className="action-row">
          <button className="btn btn-primary" onClick={() => retry(attempt + 1)}>
            Retry
          </button>
          <Link to="/products" className="btn btn-google">
            Browse products
          </Link>
        </div>
      </section>
    );
  return (
    <Studio
      key={JSON.stringify(catalog)}
      c={customerCatalog(catalog)}
      fromBag={location.state?.design}
      reload={() => retry(attempt + 1)}
    />
  );
}
function Studio({ c, fromBag, reload }) {
  const { accessToken } = useAuth(),
    { itemCount, refreshCart, loading } = useCart(),
    navigate = useNavigate();
  const [saved, save] = useState(() => read(localStorage));
  const [previous] = useState(() => fromBag || read(sessionStorage) || saved);
  const [d, set] = useState(() => restore(c, previous) || initial(c));
  const [stage, setStage] = useState(() => {
    try {
      return sessionStorage.getItem('studio.return') ? 3 : 0;
    } catch {
      return 0;
    }
  });
  const [index, setIndex] = useState(0),
    [unit, setUnit] = useState('in'),
    [editing, edit] = useState(false),
    [surface, setSurface] = useState(0);
  const [mode, setMode] = useState('Assembled'),
    [expanded, expand] = useState(false);
  const [response, respond] = useState(null),
    [busy, wait] = useState(false),
    [message, say] = useState(
      previous && !restore(c, previous) ? 'Some materials changed. Review the refreshed selection.' : '',
    );
  const [details, show] = useState(false);
  const p = c.policy;
  const issue =
    sizeIssue(d, p) ||
    layerIssue(d, p) ||
    (!d.covers.every(Boolean) ? 'Select a fabric for each surface.' : '');
  const quote = response?.design === d ? response.quote : null;
  const problem = issue || (response?.design === d ? response.error : '');
  const value = quote
    ? money(quote.price_minor, quote.currency)
    : !p
      ? 'Preview'
      : problem
        ? 'Review'
        : '…';
  const same = JSON.stringify(saved) === JSON.stringify(d);
  const panel = useRef(),
    touch = useRef(0);
  useEffect(() => {
    try {
      sessionStorage.removeItem('studio.return');
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(d));
    } catch {}
    if (issue || !p) return;
    const abort = new AbortController();
    const timer = setTimeout(
      () =>
        request(
          '/api/v1/customizer/quote',
          { method: 'POST', body: JSON.stringify(d) },
          { signal: abort.signal },
        )
          .then((quote) => respond({ quote, design: d }))
          .catch((e) => {
            if (!abort.signal.aborted) respond({ design: d, error: e.message });
          }),
      260,
    );
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [d, p, issue]);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [stage, editing]);
  const update = (change) => {
    set({ ...d, ...change });
    say('');
  };
  function go(i) {
    setStage(i);
    edit(false);
    expand(false);
    show(false);
    setMode(i === 1 ? 'Exploded' : 'Assembled');
    say('');
  }
  function select(i) {
    setIndex(i);
    if (stage !== 1) go(1);
    edit(true);
  }
  function bookmark() {
    try {
      if (same) {
        localStorage.removeItem(key);
        save(null);
      } else {
        localStorage.setItem(key, JSON.stringify(d));
        save(d);
      }
    } catch {
      say('Storage unavailable. Enable site storage to save your design.');
    }
  }
  async function next() {
    if (stage < 3) {
      go(stage + 1);
      return;
    }
    if (!quote || !c.purchasing) return;
    if (!accessToken) {
      try {
        sessionStorage.setItem('studio.return', '1');
      } catch {}
      navigate('/login?next=/customizer');
      return;
    }
    wait(true);
    try {
      await request(
        '/api/v1/cart/studio',
        { method: 'POST', body: JSON.stringify(quote) },
        { token: accessToken },
      );
      await refreshCart();
      navigate('/cart');
    } catch (e) {
      say(e.message);
      reload();
    } finally {
      wait(false);
    }
  }
  const props = {
    c,
    d,
    update,
    index,
    setIndex,
    edit,
    select,
    unit,
    setUnit,
    surface,
    setSurface,
    go,
    quote,
  };
  const info =
    message ||
    problem ||
    (!p
      ? 'Preview only · Pricing pending approval'
      : !c.purchasing
        ? 'Estimate only · Ordering is not open yet'
        : '');
  const dim = display(d.length_mm, unit) + ' × ' + measure(d.width_mm, unit);
  const showRightPanel = stage === 1;
  return (
    <div
      className="ns"
      data-stage={stage}
      data-expanded={expanded}
      data-panels={showRightPanel ? 'dual' : 'single'}
    >
      {import.meta.env.VITE_STUDIO_FIXTURE === 'true' && (
        <div className="ns-fixture">
          Local preview · Test materials and prices · Orders are simulated
        </div>
      )}
      <header>
        <button
          aria-label="Go back"
          className="ns-mobile"
          onClick={() => (stage ? go(stage - 1) : navigate('/'))}
        >
          <ArrowLeft size={19} strokeWidth={1.6} />
        </button>
        <Link className="ns-brand" to="/">
          DIY Mattress
        </Link>
        <em>3D Studio</em>
        <nav aria-label="Design steps">
          {steps.map((name, i) => (
            <button key={name} aria-current={stage === i ? 'step' : undefined} onClick={() => go(i)}>
              <i>{stage > i ? <Check size={13} strokeWidth={2.2} /> : i + 1}</i>
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="ns-header-actions">
          <button
            className="ns-save"
            aria-label={same ? 'Unsave build' : 'Save build'}
            aria-pressed={same}
            onClick={bookmark}
          >
            <Bookmark size={16} strokeWidth={1.6} fill={same ? 'currentColor' : 'none'} />
            <span>{same ? 'Saved' : 'Save'}</span>
          </button>
          <Link className="ns-dark ns-cart" to="/cart" aria-label={'Bag with ' + itemCount + ' items'}>
            <ShoppingBag size={16} strokeWidth={1.6} />
            <span>Bag ({itemCount})</span>
          </Link>
        </div>
      </header>
      <div className="ns-work">
        <aside className="ns-left">
          {stage === 0 ? (
            <Size {...props} />
          ) : stage === 1 ? (
            <Stack {...props} />
          ) : stage === 2 ? (
            <Fabric {...props} />
          ) : (
            <Review {...props} />
          )}
        </aside>
        <Viewport
          {...{ c, d, index, select, mode, setMode, unit, stage }}
          under={stage === 2 && surface === 2}
        />
        {showRightPanel && (
          <aside className="ns-right">
            <Properties {...props} />
          </aside>
        )}
        <section className="ns-sheet" ref={panel}>
          <button
            className="ns-handle"
            aria-label={expanded ? 'Collapse panel' : 'Expand panel'}
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
            onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
            onTouchEnd={(e) => {
              const dy = e.changedTouches[0].clientY - touch.current;
              if (Math.abs(dy) > 20) expand(dy < 0);
            }}
          >
            <span />
          </button>
          {stage === 0 ? (
            <Size {...props} />
          ) : stage === 1 ? (
            editing ? (
              <Properties {...props} />
            ) : (
              <Stack {...props} />
            )
          ) : stage === 2 ? (
            <Fabric {...props} />
          ) : (
            <Review {...props} />
          )}
        </section>
      </div>
      <footer>
        {info && (
          <div role="status" className="ns-status">
            {info}
            {response?.error && (
              <button
                onClick={() => {
                  reload();
                  update({});
                }}
              >
                Refresh
              </button>
            )}
          </div>
        )}
        {stage > 0 ? (
          <button className="ns-back" onClick={() => go(stage - 1)}>
            <ArrowLeft size={19} />
            Back to {steps[stage - 1]}
          </button>
        ) : (
          <Link className="ns-back" to="/products">
            <ArrowLeft size={19} /> Products
          </Link>
        )}
        <div className="ns-summary ns-size">
          <Maximize2 />
          <span>
            Dimensions<b>{dim}</b>
          </span>
        </div>
        <div className="ns-summary">
          <Layers />
          <span>
            Total thickness<b>{measure(height(d.layers), unit)}</b>
          </span>
        </div>
        <button className="ns-total" aria-expanded={details} onClick={() => show(!details)}>
          <span>
            Total price<b aria-live="polite">{value}</b>
          </span>
          {details ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        <button
          className="ns-next ns-dark"
          disabled={
            busy ||
            (stage === 0 && !!sizeIssue(d, p)) ||
            (stage === 3 && (!quote || !c.purchasing || loading))
          }
          onClick={next}
        >
          {stage === 3 ? (
            busy ? (
              'Adding…'
            ) : !c.purchasing ? (
              'Preview only'
            ) : !accessToken ? (
              'Sign in to add'
            ) : (
              'Add to cart'
            )
          ) : (
            <>
              <span>Continue to {steps[stage + 1]}</span>
              <span className="ns-mobile">Next</span>
            </>
          )}
          {stage === 3 ? <ShoppingBag size={18} /> : <ArrowRight size={20} />}
        </button>
        {details && (
          <section className="ns-pop">
            <button className="ns-wide" onClick={() => show(false)}>
              Close summary
            </button>
            {saved && !same && restore(c, saved) && (
              <button
                className="ns-wide"
                onClick={() => {
                  set(saved);
                  setIndex(0);
                  go(0);
                }}
              >
                Restore saved build
              </button>
            )}
            <Review {...props} />
          </section>
        )}
      </footer>
    </div>
  );
}

export default function BuildSheet({ snapshot: s, admin = false, quantity = 1 }) {
  if (!s?.bom) return null;
  const { layers, panels, finish } = s.bom;
  function download() {
    const file = new Blob([JSON.stringify({ quantity, per_mattress: s }, null, 2)], {
      type: 'application/json',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'mattress-' + s.version + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <details style={{ whiteSpace: 'normal', minWidth: 145, marginBlock: 8, lineHeight: 1.5 }}>
      <summary style={{ cursor: 'pointer' }}>{admin ? 'Bill of materials' : 'Build details'}</summary>
      <strong>{s.selected_size}</strong>
      <ol style={{ paddingLeft: 20 }}>
        {layers.map((l) => (
          <li key={l.position}>
            {l.name} · {l.grade} · {l.mm} mm
            {admin && (
              <div>
                {l.sku} · {l.firmness} · {l.micro_units / 1e6} {l.unit}
                {l.density_x100 ? ' · ' + l.density_x100 / 100 + ' kg/m³' : ''}
              </div>
            )}
          </li>
        ))}
      </ol>
      {panels.map((p) => (
        <p key={p.surface}>
          {p.surface} · {p.name} / {p.color}
          {admin && (
            <>
              <br />
              {p.sku} · Cut {p.cut_length_mm} × {p.cut_width_mm} mm · Allow {p.consumption_mm} mm
            </>
          )}
        </p>
      ))}
      <p>
        {finish.name} · {finish.quilt}
        {finish.piping ? ' · Piping' : ''}
      </p>
      {admin && (
        <>
          <small>Per mattress · Make {quantity}</small>
          <br />
          <button type="button" className="adm-btn" onClick={download}>
            Download specifications
          </button>
        </>
      )}
    </details>
  );
}

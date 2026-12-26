export const units = { in: 25.4, cm: 10, mm: 1 };
export const display = (mm, unit) => +(mm / units[unit]).toFixed(2);
export const toMM = (value, unit) => Math.round(Number(value) * units[unit]);
export const measure = (mm, unit) => display(mm, unit) + ' ' + unit;
export const height = (layers) => layers.reduce((sum, l) => sum + l.mm, 0);
export const money = (amount, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount / 100);
export function customerCatalog(data) {
  const p = data.policy;
  if (!p) return data;
  // A configured material still needs an active, compatible grade in the admin catalog.
  const foams = data.foams
    .filter((f) => p.foams[f.id])
    .map((f) => ({
      ...f,
      options: f.options
        .map((o) => ({
          ...o,
          thicknesses: o.thicknesses.filter((v) => range(v, p.foams[f.id].thickness_mm)),
        }))
        .filter((o) => o.thicknesses.length),
    }))
    .filter((f) => f.options.length);
  return {
    ...data,
    foams,
    fabrics: data.fabrics.filter((f) => p.fabrics[f.fabric_id] && f.currency === p.currency),
  };
}
export const surfaces = ['Top', 'Border', 'Bottom'];
export const swatch = (idx) => ['#d4d7ae', '#f3d39f', '#d3bbdf', '#e8ddd3', '#a7cbd5'][idx % 5];
export const range = (v, [min, max]) => Number.isInteger(v) && v >= min && v <= max;

export function layout(layers, gap = 0) {
  const total = height(layers) + gap * Math.max(0, layers.length - 1);
  let top = total / 2;
  return layers.map(({ mm }) => {
    const center = top - mm / 2;
    top -= mm + gap;
    return center;
  });
}

export function newLayer(f, preferred = 50) {
  const o = f.options[0];
  return {
    foam: f.id,
    option: o.id,
    mm: o.thicknesses.includes(preferred) ? preferred : o.thicknesses[0],
  };
}

export function initial(c) {
  const p = c.policy;
  const size = c.sizes.find((s) => /queen/i.test(s.label)) || c.sizes[0];
  const stack =
    p?.stacks
      .find((s) => s.every((id) => c.foams.some((f) => f.id === id)))
      ?.map((id) => c.foams.find((f) => f.id === id)) ??
    c.foams.slice(0, Math.min(3, p?.max_layers || 10));
  return {
    length_mm: size?.length_mm ?? 1981,
    width_mm: size?.width_mm ?? 1524,
    layers: stack.map((f) => newLayer(f)),
    covers:
      p?.covers.find((s) => s.every((id) => c.fabrics.some((f) => f.id === id))) ||
      Array(3).fill(c.fabrics[0]?.id ?? null),
    finish: p?.finishes[0]?.name || '',
  };
}
export function restore(c, saved) {
  if (
    !saved ||
    !Array.isArray(saved.layers) ||
    saved.layers.length > 10 ||
    !Array.isArray(saved.covers) ||
    saved.covers.length !== 3 ||
    typeof saved.finish !== 'string' ||
    !saved.layers.every(
      (l) =>
        l &&
        c.foams
          .find((f) => f.id === l.foam)
          ?.options.some((o) => o.id === l.option && o.thicknesses.includes(l.mm)),
    ) ||
    !saved.covers.every((id) => !id || c.fabrics.some((f) => f.id === id)) ||
    !Number.isInteger(saved.width_mm) ||
    !Number.isInteger(saved.length_mm)
  )
    return null;
  return saved;
}
export function sizeIssue(d, p) {
  const length = p?.length_mm || [1500, 2400],
    width = p?.width_mm || [700, 2200];
  if (!range(d.length_mm, length) || !range(d.width_mm, width))
    return 'Length ' + length.join('–') + ' mm, width ' + width.join('–') + ' mm.';
  return '';
}
export function layerIssue(d, p) {
  if (!d.layers.length) return 'Add a foam layer to continue.';
  if (!p) return '';
  if (d.layers.length > p.max_layers) return 'Remove a layer to meet the limit.';
  if (
    p.stacks.length &&
    !p.stacks.some(
      (stack) => stack.length === d.layers.length && stack.every((id, i) => id === d.layers[i].foam),
    )
  )
    return 'Choose an approved stack or adjust the layer order.';
  if (!range(height(d.layers), p.height_mm))
    return 'Total thickness must be ' + p.height_mm.join('–') + ' mm.';
  if (d.layers.some((l) => !p.foams[l.foam] || !range(l.mm, p.foams[l.foam].thickness_mm)))
    return 'Check material availability and layer thickness.';
  return '';
}

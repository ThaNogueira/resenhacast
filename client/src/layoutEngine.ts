export type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
};
export type Axis = 'x' | 'y';
export type Pair = {
  axis: Axis;
  r: number;
  a: Tree;
  b: Tree;
};
export type Tree = string | Pair | null;
export type Shape = {
  tree: Tree;
  floats: Record<string, Box>;
};
export type Grip = {
  path: string;
  box: Box;
  axis: Axis;
  offset: number;
  ratio: number;
  min: number;
  max: number;
};
export const modes = {
  auto: 'Automático',
  grid: 'Grade',
  duo: 'Lado a lado',
  stack: 'Empilhadas',
  right: 'Lateral',
  bottom: 'Faixa embaixo',
  top: 'Faixa em cima',
  cinema: 'Cinema',
  multi: 'Multiview',
  pip: 'Flutuantes',
  mosaic: 'Mosaico',
  rows: 'Fileiras',
  free: 'Livre',
  custom: 'Personalizado'
};
export type Mode = keyof typeof modes;
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function keys(t: Tree): string[] {
  return !t ? [] : typeof t === 'string' ? [t] : [...keys(t.a), ...keys(t.b)];
}
export const allKeys = (s: Shape) => [...keys(s.tree), ...Object.keys(s.floats)];
export function join(a: Tree, b: Tree, axis: Axis = 'x', r = .5): Tree {
  return a && b ? {
    axis,
    r,
    a,
    b
  } : a || b;
}
export function mapTree(n: Tree, fn: (id: string) => Tree): Tree {
  return typeof n === 'string' ? fn(n) : n ? join(mapTree(n.a, fn), mapTree(n.b, fn), n.axis, n.r) : null;
}
export function resize(n: Tree, path: string, r: number): Tree {
  if (!n || typeof n === 'string') return n;
  if (!path) return {
    ...n,
    r
  };
  const k = path[0] as 'a' | 'b';
  return {
    ...n,
    [k]: resize(n[k], path.slice(1), r)
  };
}
function line(arr: Tree[], axis: Axis): Tree {
  if (arr.length <= 1) return arr[0] || null;
  const k = Math.ceil(arr.length / 2);
  return join(line(arr.slice(0, k), axis), line(arr.slice(k), axis), axis, k / arr.length);
}
function grid(ids: string[], cols: number) {
  cols = Math.max(1, Math.min(cols, ids.length));
  const rows = Math.ceil(ids.length / cols),
    group: Tree[] = [];
  for (let i = 0; i < rows; i++) group.push(line(ids.slice(i * cols, (i + 1) * cols), 'x'));
  return line(group, 'y');
}
function best(n: number, aspect: number) {
  let cols = 1,
    score = 0;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const q = Math.min(aspect / c * 9 / 16, 1 / rows) ** 2;
    if (q > score) {
      score = q;
      cols = c;
    }
  }
  return cols;
}
export function preset(mode: Mode, ids: string[], aspect: number, columns = 3, live = (id: string) => !id.startsWith('person:')): Shape {
  const n = ids.length,
    floats: Record<string, Box> = {};
  const screens = ids.filter(live),
    people = ids.filter(k => !live(k));
  const portrait = aspect < 1.08;
  let tree: Tree = null;
  if (!n) return {
    tree,
    floats
  };
  if (mode === 'free' || mode === 'pip') {
    const count = mode === 'free' ? n : n - 1;
    if (mode === 'pip') tree = ids[0];
    const cols = mode === 'free' ? best(n, aspect) : Math.max(1, Math.ceil(count / 3)),
      rows = Math.ceil(count / cols);
    const w = mode === 'free' ? .95 / cols : Math.min(.32, .88 / cols, .87 / rows * 16 / 9 / aspect);
    const h = mode === 'free' ? .94 / rows : Math.min(.87 / rows, w * aspect * 9 / 16);
    ids.slice(n - count).forEach((id, i) => {
      floats[id] = mode === 'free' ? {
        x: (i % cols + .025) / cols,
        y: (Math.floor(i / cols) + .03) / rows,
        w,
        h
      } : {
        x: 1 - (w + .012) * (1 + Math.floor(i / rows)),
        y: 1 - (h + .016) * (1 + i % rows),
        w,
        h
      };
    });
  } else if (mode === 'duo' || mode === 'stack' || mode === 'auto' && screens.length && people.length) {
    const axis = mode === 'duo' ? 'x' : mode === 'stack' ? 'y' : portrait ? 'y' : 'x';
    const primary = screens.length ? screens : ids;
    const main = primary.length <= 2 ? line(primary, axis) : grid(primary, best(primary.length, aspect));
    tree = screens.length && people.length ? join(main, grid(people, Math.min(people.length, portrait ? 3 : 6)), 'y', portrait ? .73 : .72) : main;
  } else if (['right', 'top', 'bottom', 'mosaic'].includes(mode)) {
    const side = mode === 'right' || mode === 'mosaic' && !portrait;
    const rest = ids.slice(1);
    const rail = side ? grid(rest, Math.ceil(rest.length / 4)) : grid(rest, Math.min(5, rest.length));
    const ratio = mode === 'mosaic' ? .63 : rest.length > 4 ? .64 : .744;
    tree = mode === 'top' ? join(rail, ids[0], 'y', 1 - ratio) : join(ids[0], rail, side ? 'x' : 'y', ratio);
  } else tree = grid(ids, mode === 'rows' ? columns : mode === 'grid' ? Math.ceil(Math.sqrt(n)) : best(n, aspect));
  return {
    tree,
    floats
  };
}
export function prune(s: Shape, ids: string[]): Shape {
  const allow = new Set(ids);
  return {
    tree: mapTree(s.tree, id => allow.has(id) ? id : null),
    floats: Object.fromEntries(Object.entries(s.floats).filter(([id]) => allow.has(id)))
  };
}
export function add(s: Shape, id: string, aspect: number): Shape {
  if (allKeys(s).includes(id)) return s;
  if (!s.tree) return {
    ...s,
    tree: id
  };
  const boxes = compute(s, aspect * 800, 800, 8).boxes;
  const target = keys(s.tree).sort((a, b) => boxes[b].w * boxes[b].h - boxes[a].w * boxes[a].h)[0];
  return {
    ...s,
    tree: mapTree(s.tree, k => k === target ? join(k, id, boxes[k].w > boxes[k].h * 1.6 ? 'x' : 'y') : k)
  };
}
export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom' | 'tl' | 'tr' | 'bl' | 'br';
export function zone(x: number, y: number): Zone {
  if (x < .2 && y < .23) return 'tl';
  if (x > .8 && y < .23) return 'tr';
  if (x < .2 && y > .77) return 'bl';
  if (x > .8 && y > .77) return 'br';
  return x < .26 ? 'left' : x > .74 ? 'right' : y < .28 ? 'top' : y > .72 ? 'bottom' : 'center';
}
export function dock(s: Shape, id: string, to: string, z: Zone): Shape {
  if (id === to || !allKeys(s).includes(to)) return s;
  const floats = {
    ...s.floats
  };
  if (z === 'center' || floats[to]) {
    const a = floats[id],
      b = floats[to];
    delete floats[id];
    delete floats[to];
    if (a) floats[to] = a;
    if (b) floats[id] = b;
    return {
      tree: mapTree(s.tree, k => k === id ? to : k === to ? id : k),
      floats
    };
  }
  delete floats[id];
  const removed = mapTree(s.tree, k => k === id ? null : k);
  const axis = z === 'left' || z === 'right' ? 'x' : 'y';
  return {
    tree: mapTree(removed, k => k !== to ? k : z === 'left' || z === 'top' ? join(id, to, axis) : join(to, id, axis)),
    floats
  };
}
export function compute(s: Shape, w: number, h: number, gap: number) {
  const boxes: Record<string, Box> = {},
    grips: Grip[] = [];
  const sizes = new Map<Tree, [number, number]>();
  function limits(t: Tree): [number, number] {
    if (!t || typeof t === 'string') return [110, 68];
    const [aw, ah] = limits(t.a),
      [bw, bh] = limits(t.b);
    const pair: [number, number] = t.axis === 'x' ? [aw + bw + gap, Math.max(ah, bh)] : [Math.max(aw, bw), ah + bh + gap];
    sizes.set(t, pair);
    return pair;
  }
  limits(s.tree);
  function part(t: Tree, b: Box, path: string) {
    if (!t) return;
    if (typeof t === 'string') {
      boxes[t] = b;
      return;
    }
    const hor = t.axis === 'x',
      i = hor ? 0 : 1,
      len = hor ? b.w : b.h;
    const a = sizes.get(t.a)?.[i] ?? (hor ? 110 : 68),
      c = sizes.get(t.b)?.[i] ?? (hor ? 110 : 68);
    const g = Math.min(gap, len * .14),
      room = len - g;
    const min = a / Math.max(room, a + c),
      max = 1 - c / Math.max(room, a + c);
    const ratio = clamp(t.r, min, max),
      p = ratio * room;
    grips.push({
      path,
      box: b,
      axis: t.axis,
      offset: p + g / 2,
      ratio,
      min,
      max
    });
    part(t.a, hor ? {
      ...b,
      w: p
    } : {
      ...b,
      h: p
    }, path + 'a');
    part(t.b, hor ? {
      ...b,
      x: b.x + p + g,
      w: room - p
    } : {
      ...b,
      y: b.y + p + g,
      h: room - p
    }, path + 'b');
  }
  part(s.tree, {
    x: 0,
    y: 0,
    w,
    h
  }, '');
  Object.entries(s.floats).forEach(([k, b]) => {
    const width = clamp(b.w * w, Math.min(118, w / 3), w),
      height = clamp(b.h * h, Math.min(76, h / 3), h);
    boxes[k] = {
      x: clamp(b.x * w, 0, w - width),
      y: clamp(b.y * h, 0, h - height),
      w: width,
      h: height
    };
  });
  return {
    boxes,
    grips
  };
}

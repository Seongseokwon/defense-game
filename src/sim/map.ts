// 맵 격자와 경로(흐름장). Phaser 의존 없음 (D-004).
// 문자: '#' 벽 · '.' 통로 · 'B' 건설 구역(비어 있으면 통과) · 'S' 스폰 · 'C' 수정 구슬(목표)

export interface MapDef {
  rows: string[];
  maze?: false; // false면 미로 불가 맵: 어떤 배치도 경로를 크게 늘리지 못해야 한다 (map.test.ts가 검사)
}

export interface Grid {
  w: number;
  h: number;
  cells: string[]; // 길이 w*h, 인덱스 = y*w + x
  spawn: number;
  goals: number[];
  zone: number[]; // 건설 구역 칸
}

export function parseMap(def: MapDef): Grid {
  const h = def.rows.length;
  const w = def.rows[0].length;
  const cells: string[] = [];
  const goals: number[] = [];
  const zone: number[] = [];
  let spawn = -1;
  def.rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`map row ${y} length ${row.length} != ${w}`);
    [...row].forEach((c, x) => {
      const i = y * w + x;
      cells.push(c);
      if (c === 'S') spawn = i;
      else if (c === 'C') goals.push(i);
      else if (c === 'B') zone.push(i);
    });
  });
  if (spawn < 0 || goals.length === 0) throw new Error('map needs S and C');
  return { w, h, cells, spawn, goals, zone };
}

const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

function walkable(g: Grid, i: number, blocked: Set<number>): boolean {
  return g.cells[i] !== '#' && !blocked.has(i);
}

// 8방향 이웃. 대각선은 양옆 직교 칸이 둘 다 열려 있어야 한다(타워 사이 틈으로 새지 않게).
export function* neighbors(g: Grid, i: number, blocked: Set<number>): Generator<[number, number]> {
  const x = i % g.w, y = (i - x) / g.w;
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
    const n = ny * g.w + nx;
    if (!walkable(g, n, blocked)) continue;
    if (dx && dy && (!walkable(g, y * g.w + nx, blocked) || !walkable(g, ny * g.w + x, blocked))) continue;
    yield [n, dx && dy ? Math.SQRT2 : 1];
  }
}

// 목표에서 역방향 Dijkstra 1회 (towers rule 1d). 모든 적이 이 거리장을 따라 내려간다.
export function flowField(g: Grid, blocked: Set<number>): Float64Array {
  const dist = new Float64Array(g.w * g.h).fill(Infinity);
  const heap: [number, number][] = [];
  const push = (d: number, i: number) => {
    heap.push([d, i]);
    for (let k = heap.length - 1; k > 0; ) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ; ) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  for (const gi of g.goals) { dist[gi] = 0; push(0, gi); }
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    for (const [n, c] of neighbors(g, i, blocked)) {
      if (d + c < dist[n]) { dist[n] = d + c; push(d + c, n); }
    }
  }
  return dist;
}

// 거리장에서 i 다음 칸 (거리 + 이동 비용이 가장 작은 이웃).
export function nextStep(g: Grid, dist: Float64Array, i: number, blocked: Set<number>): number {
  let best = -1, bestD = Infinity;
  for (const [n, c] of neighbors(g, i, blocked)) {
    if (dist[n] + c < bestD - 1e-9) { bestD = dist[n] + c; best = n; }
  }
  return best;
}

export const cellCenter = (g: Grid, i: number): [number, number] => [(i % g.w) + 0.5, Math.floor(i / g.w) + 0.5];

// 거리장을 따라 from에서 목표까지 칸 인덱스 목록. 막혔으면 null.
export function pathFrom(g: Grid, dist: Float64Array, from: number, blocked: Set<number>): number[] | null {
  if (!Number.isFinite(dist[from])) return null;
  const path = [from];
  let i = from;
  while (dist[i] > 0) {
    i = nextStep(g, dist, i, blocked);
    path.push(i);
  }
  return path;
}

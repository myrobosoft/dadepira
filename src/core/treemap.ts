// Squarified treemap (Bruls, Huizing, van Wijk): tiles with area proportional to value and aspect ratios near 1.
export interface TreeItem {
  key: string;
  value: number;
}
export interface TreeRect<T extends TreeItem = TreeItem> {
  item: T;
  x: number;
  y: number;
  w: number;
  h: number;
}

function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/** Lays items out inside w x h. Items with value <= 0 are dropped; tiles are ordered biggest first. */
export function squarify<T extends TreeItem>(items: T[], w: number, h: number): TreeRect<T>[] {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = list.reduce((a, b) => a + b.value, 0);
  if (list.length === 0 || w <= 0 || h <= 0 || total <= 0) return [];
  const scale = (w * h) / total;
  const areas = list.map((i) => i.value * scale);
  const out: TreeRect<T>[] = [];
  let x = 0;
  let y = 0;
  let rw = w;
  let rh = h;
  let i = 0;
  while (i < list.length) {
    const side = Math.min(rw, rh);
    let row = [areas[i]];
    let j = i + 1;
    while (j < list.length && worst([...row, areas[j]], side) <= worst(row, side)) {
      row.push(areas[j]);
      j++;
    }
    const sum = row.reduce((a, b) => a + b, 0);
    if (rw >= rh) {
      // lay the row as a column on the left
      const cw = sum / rh;
      let cy = y;
      row.forEach((a, k) => {
        const ch = a / cw;
        out.push({ item: list[i + k], x, y: cy, w: cw, h: ch });
        cy += ch;
      });
      x += cw;
      rw -= cw;
    } else {
      const ch = sum / rw;
      let cx = x;
      row.forEach((a, k) => {
        const cw = a / ch;
        out.push({ item: list[i + k], x: cx, y, w: cw, h: ch });
        cx += cw;
      });
      y += ch;
      rh -= ch;
    }
    i = j;
    row = [];
  }
  return out;
}

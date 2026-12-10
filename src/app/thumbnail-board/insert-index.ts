export interface RectLike {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly width: number;
}

/**
 * 折り返しのあるグリッドで、ポインター位置 (x, y)（ビューポート座標）に対応する挿入位置を求める。
 * 各要素の矩形は DOM の順に渡す。
 */
export function computeInsertIndex(rects: readonly RectLike[], x: number, y: number): number {
  if (rects.length === 0) {
    return 0;
  }

  // ポインターがある行の要素。
  const row: number[] = [];
  rects.forEach((r, i) => {
    if (y >= r.top && y <= r.bottom) {
      row.push(i);
    }
  });

  if (row.length > 0) {
    for (const i of row) {
      const r = rects[i];
      if (x < r.left + r.width / 2) {
        return i;
      }
    }
    return row[row.length - 1] + 1;
  }

  // ポインターが行と行の隙間、またはすべての要素より上か下にある場合。
  const next = rects.findIndex((r) => r.top > y);
  return next === -1 ? rects.length : next;
}

/** ドロップ領域内のサムネイルの矩形を読み取り、挿入位置を求める。 */
export function insertIndexInZone(zone: HTMLElement, clientX: number, clientY: number): number {
  const items = Array.from(zone.querySelectorAll<HTMLElement>('[data-thumb-index]'));
  return computeInsertIndex(
    items.map((el) => el.getBoundingClientRect()),
    clientX,
    clientY,
  );
}

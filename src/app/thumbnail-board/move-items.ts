import { Thumbnail, ThumbnailGroup } from './thumbnail.model';

/**
 * 複数の要素 (別々のグループにあってもよい) を、1 つのまとまりとして `targetGroupId` に移動する。
 *
 * `targetIndex` は、移動「前」の移動先グループの要素に対する挿入位置
 * (ドラッグ中の要素が元の位置に残った状態で、挿入位置の表示が出ていた位置)。
 * 移動した要素は画面上の順 (グループの順、次にグループ内の順) を保つ。
 *
 * 純粋関数: 新しい配列を返し、引数は書き換えない。
 */
export function moveItems(
  groups: readonly ThumbnailGroup[],
  ids: readonly string[],
  targetGroupId: string,
  targetIndex: number,
): ThumbnailGroup[] {
  const idSet = new Set(ids);
  const target = groups.find((g) => g.id === targetGroupId);
  if (!target || idSet.size === 0) {
    return [...groups];
  }

  const moving: Thumbnail[] = groups.flatMap((g) => g.items.filter((item) => idSet.has(item.id)));
  if (moving.length === 0) {
    return [...groups];
  }

  const clamped = Math.max(0, Math.min(targetIndex, target.items.length));
  // 挿入位置より前にある移動対象の要素は抜けるので、その分だけ挿入位置が前にずれる。
  const removedBefore = target.items.slice(0, clamped).filter((item) => idSet.has(item.id)).length;
  const insertAt = clamped - removedBefore;

  return groups.map((group) => {
    const remaining = group.items.filter((item) => !idSet.has(item.id));
    if (group.id !== targetGroupId) {
      return remaining.length === group.items.length ? group : { ...group, items: remaining };
    }
    return {
      ...group,
      items: [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)],
    };
  });
}

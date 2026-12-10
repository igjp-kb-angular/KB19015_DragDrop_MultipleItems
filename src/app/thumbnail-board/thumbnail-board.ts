import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { IgxCheckboxComponent } from '@infragistics/igniteui-angular/checkbox';
import {
  type IDragBaseEventArgs,
  type IDropBaseEventArgs,
  type IDropDroppedEventArgs,
  IgxDragDirective,
  IgxDropDirective,
} from '@infragistics/igniteui-angular/directives';
import { IgxIconComponent } from '@infragistics/igniteui-angular/icon';
import { insertIndexInZone } from './insert-index';
import { moveItems } from './move-items';
import { DropTarget, ThumbnailGroup } from './thumbnail.model';

interface PendingDrop extends DropTarget {
  readonly ids: readonly string[];
}

/*
 * 複数要素のまとめドラッグ
 * ------------------------------------------------------------------------------
 * チェックボックスで選択した複数のサムネイルを、1 回のドラッグでまとめて
 * 別のグループへ移動、または同じグループ内で並べ替えるサンプル。
 * igxDrag / igxDrop には複数要素をまとめて動かす API がないため、次のように実装している。
 *
 *   - 選択状態はアプリ側 (signal) で管理する
 *   - igxDrag で実際に動くのは掴んだ 1 要素だけ。ほかの選択要素は薄く表示する
 *   - ghostTemplate で「N 件を移動」と表示する
 *   - dropped で組み込みの DOM 移動を止め (`event.cancel = true`)、データ側でまとめて移動する
 *   - データの書き換えは `transitioned` まで遅らせる (pendingDrop)
 *   - 掴んだ要素が未選択なら、その 1 件だけをドラッグする
 *   - 挿入位置の計算と並び順の維持は insert-index.ts / move-items.ts で行う
 *   - Esc キーでドラッグをキャンセルできる (igxDrag の `cancelOnEscape`)
 */

@Component({
  selector: 'app-thumbnail-board',
  imports: [IgxDragDirective, IgxDropDirective, IgxCheckboxComponent, IgxIconComponent],
  templateUrl: './thumbnail-board.html',
  styleUrl: './thumbnail-board.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThumbnailBoard {
  private readonly view = inject(DOCUMENT).defaultView;

  protected readonly groups = signal<readonly ThumbnailGroup[]>(createSampleGroups());
  /**
   * 選択状態はアプリ側で管理する。
   * igxDrag 自身は選択の概念を持たない 
   */
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  /**
   * 今回のドラッグで運ぶ要素の ID (画面上の順)。ドラッグしていないときは空。
   * igxDrag の `data` は 1 要素分なので、まとめて運ぶ要素はここで保持する。
   */
  protected readonly draggedIds = signal<readonly string[]>([]);
  protected readonly dropTarget = signal<DropTarget | null>(null);
  protected readonly status = signal('');

  protected readonly draggedSet = computed(() => new Set(this.draggedIds()));
  protected readonly dragCount = computed(() => this.draggedIds().length);

  /** 選択中の ID を画面上の順に並べたもの。まとめて移動しても見た目の順が保たれる。 */
  private readonly orderedSelection = computed(() => {
    const selected = this.selected();
    return this.groups().flatMap((g) => g.items.filter((i) => selected.has(i.id)).map((i) => i.id));
  });

  /** `dropped` で記録し、igxDrag の後片付けが終わった `transitioned` で反映する。 */
  private pendingDrop: PendingDrop | null = null;

  // ---- 選択 ---------------------------------------------------------------

  protected setSelected(id: string, checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  protected toggle(id: string): void {
    this.setSelected(id, !this.selected().has(id));
  }

  // ---- ドラッグ (移動元側) ------------------------------------------------

  protected onDragStart(itemId: string): void {
    // igxDrag のジェスチャーは掴んだ 1 要素の 1 回だけ。
    // ここで「選択中の全要素」を今回の運搬対象として確定させる
    // 未選択の要素を掴んだ場合は、その 1 件だけを運ぶ。
    const ids = this.selected().has(itemId) ? this.orderedSelection() : [itemId];
    this.draggedIds.set(ids);
    this.pendingDrop = null;
  }

  /**
   * Esc キーでキャンセルされた場合 (`cancelOnEscape`)、igxDrag は igxDrop に `leave` を送ってから
   * `cancelled: true` 付きで dragEnd を発生させる。`dropped` は発生しない。
   */
  protected onDragEnd(event: IDragBaseEventArgs): void {
    if (event.cancelled) {
      this.pendingDrop = null;
      this.dropTarget.set(null);
      this.status.set('移動をキャンセルしました。');
      // ゴーストを元の位置へアニメーションで戻す。終了時に `transitioned` が発生する。
      event.owner.transitionToOrigin();
    }
  }

  /** ジェスチャーの最後のイベント。ゴーストが消えているので、ここで一覧を再描画しても安全。 */
  protected onTransitioned(): void {
    const drop = this.pendingDrop;
    this.pendingDrop = null;
    this.draggedIds.set([]);
    this.dropTarget.set(null);
    if (drop) {
      this.applyMove(drop.ids, drop.groupId, drop.index);
    }
  }

  // ---- ドロップ (移動先側) ------------------------------------------------

  protected onZoneOver(event: IDropBaseEventArgs, groupId: string, zone: HTMLElement): void {
    const { clientX, clientY } = this.toClient(event.pageX, event.pageY);
    const index = insertIndexInZone(zone, clientX, clientY);
    const current = this.dropTarget();
    if (current?.groupId !== groupId || current.index !== index) {
      this.dropTarget.set({ groupId, index });
    }
  }

  protected onZoneLeave(groupId: string): void {
    if (this.dropTarget()?.groupId === groupId) {
      this.dropTarget.set(null);
    }
  }

  /**
   * drop で選択中の全要素をデータ側でまとめて移動する。
   * `event.drag.data` には掴んだ 1 要素の ID しか入っていないため、`draggedIds` を使う。
   * `event.cancel = true` は組み込みの dropStrategy による
   * DOM 操作を止めて、移動をデータ (signal) の更新だけで行うためのもの。
   * 実際の書き換えは onTransitioned まで遅らせている (pendingDrop 参照)。
   */
  protected onZoneDropped(event: IDropDroppedEventArgs, groupId: string, zone: HTMLElement): void {
    event.cancel = true;
    const { clientX, clientY } = this.toClient(event.pageX, event.pageY);
    this.pendingDrop = {
      ids: this.draggedIds(),
      groupId,
      index: insertIndexInZone(zone, clientX, clientY),
    };
  }

  // ---- ヘルパー -----------------------------------------------------------

  private applyMove(ids: readonly string[], groupId: string, index: number): void {
    if (ids.length === 0) {
      return;
    }
    this.groups.update((groups) => moveItems(groups, ids, groupId, index));
    const name = this.groups().find((g) => g.id === groupId)?.name ?? '';
    this.status.set(`${ids.length} 件を「${name}」に移動しました。`);
  }

  private toClient(pageX: number, pageY: number): { clientX: number; clientY: number } {
    return {
      clientX: pageX - (this.view?.scrollX ?? 0),
      clientY: pageY - (this.view?.scrollY ?? 0),
    };
  }
}

function createSampleGroups(): ThumbnailGroup[] {
  const names = ['グループ１', 'グループ２'];
  let n = 0;
  return names.map((name, g) => ({
    id: `g${g + 1}`,
    name,
    items: Array.from({ length: 10 }, () => {
      n += 1;
      return { id: `t${n}`, label: `画像 ${String(n).padStart(2, '0')}`, hue: (n * 37) % 360 };
    }),
  }));
}

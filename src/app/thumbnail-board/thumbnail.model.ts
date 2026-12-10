export interface Thumbnail {
  readonly id: string;
  readonly label: string;
  /** 仮のプレビュー画像の描画に使う色相。 */
  readonly hue: number;
}

export interface ThumbnailGroup {
  readonly id: string;
  readonly name: string;
  readonly items: readonly Thumbnail[];
}

/** ドラッグ中の要素の挿入先。移動先グループの現在の要素のうち、`index` 番目の前に挿入する。 */
export interface DropTarget {
  readonly groupId: string;
  readonly index: number;
}

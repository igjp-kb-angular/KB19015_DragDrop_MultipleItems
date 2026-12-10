import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./thumbnail-board/thumbnail-board').then((m) => m.ThumbnailBoard),
  },
];

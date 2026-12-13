import { Routes } from '@angular/router';
import { LiveLobbyComponent } from './features/live-lobby/live-lobby.component';
import { PlayPlaceholderComponent } from './features/play-placeholder/play-placeholder.component';
import { QuickJoinComponent } from './features/quick-join/quick-join.component';

export const routes: Routes = [
  { path: '', component: QuickJoinComponent },
  { path: 'lobby/:roomId', component: LiveLobbyComponent },
  { path: 'play/:roomId', component: PlayPlaceholderComponent },
  { path: '**', redirectTo: '' }
];

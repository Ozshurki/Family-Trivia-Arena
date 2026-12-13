import { Routes } from '@angular/router';
import { GameArenaShellComponent } from './features/game-arena/game-arena-shell.component';
import { LiveLobbyComponent } from './features/live-lobby/live-lobby.component';
import { QuickJoinComponent } from './features/quick-join/quick-join.component';

export const routes: Routes = [
  { path: '', component: QuickJoinComponent },
  { path: 'lobby/:roomId', component: LiveLobbyComponent },
  { path: 'play/:roomId', component: GameArenaShellComponent },
  { path: '**', redirectTo: '' }
];

import { Routes } from '@angular/router';
import { CreateRoomComponent } from './features/create-room/create-room.component';
import { GameArenaShellComponent } from './features/game-arena/game-arena-shell.component';
import { LiveLobbyComponent } from './features/live-lobby/live-lobby.component';
import { NameEntryComponent } from './features/name-entry/name-entry.component';
import { RoomsListComponent } from './features/rooms-list/rooms-list.component';

export const routes: Routes = [
  { path: '', component: NameEntryComponent },
  { path: 'rooms', component: RoomsListComponent },
  { path: 'create-room', component: CreateRoomComponent },
  { path: 'lobby/:roomId', component: LiveLobbyComponent },
  { path: 'play/:roomId', component: GameArenaShellComponent },
  { path: '**', redirectTo: '' }
];

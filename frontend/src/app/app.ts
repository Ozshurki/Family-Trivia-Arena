import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

interface GameModePreview {
  readonly id: 'territories' | 'bomb' | 'monsters' | 'map_race';
  readonly title: string;
  readonly icon: string;
  readonly subtitle: string;
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('זירת הטריוויה המשפחתית');
  protected readonly selectedMode = signal<GameModePreview['id']>('territories');
  protected readonly gameModes = signal<readonly GameModePreview[]>([
    {
      id: 'territories',
      title: 'כיבוש הטריטוריות',
      icon: '🗺️',
      subtitle: 'קרב משבצות עם דו-קרב 1v1 ומגן זמני'
    },
    {
      id: 'bomb',
      title: 'הפצצה המתקתקת',
      icon: '💣',
      subtitle: 'רצף תשובות ומשימות פעולה לפני הפיצוץ'
    },
    {
      id: 'monsters',
      title: 'קרב המפלצות',
      icon: '👾',
      subtitle: 'שיקויי התקפה, מגן וריפוי עם דו-קרב מכפיל נזק'
    },
    {
      id: 'map_race',
      title: 'מרוץ המפה 2v2',
      icon: '⚡',
      subtitle: 'זירת אקשן בזמן אמת, יכולות וגמר אלופים'
    }
  ]);

  protected selectMode(modeId: GameModePreview['id']): void {
    this.selectedMode.set(modeId);
  }
}

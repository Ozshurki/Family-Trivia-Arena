import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-play-placeholder',
  imports: [RouterLink],
  template: `
    <main class="min-h-[100dvh] bg-[#0b1326] text-[#dae2fd] flex flex-col items-center justify-center px-4 text-center gap-4">
      <div class="text-5xl">🎮</div>
      <h1 class="text-2xl font-extrabold text-white">המשחק התחיל!</h1>
      <p class="text-sm text-[#bdc8d1]">חדר: {{ roomId }}</p>
      <a
        routerLink="/"
        class="min-h-[56px] px-6 rounded-2xl bg-[#38bdf8] text-[#00354a] font-bold flex items-center justify-center"
      >
        חזרה למסך הראשי
      </a>
    </main>
  `
})
export class PlayPlaceholderComponent {
  protected readonly roomId = inject(ActivatedRoute).snapshot.paramMap.get('roomId') ?? '';
}

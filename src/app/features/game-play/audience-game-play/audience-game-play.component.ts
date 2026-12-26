import { Component, DestroyRef, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { QuestionBoardComponent } from './question-board/question-board.component';
import { AnswersBoardComponent } from './answers-board/answers-board.component';
import { TeamsSummaryComponent } from './teams-summary/teams-summary.component';
import { PenaltyColumnComponent } from './penalty-column/penalty-column.component';
import { ActivatedRoute } from '@angular/router';
import { Store } from '@ngrx/store';
import { Observable, combineLatest, firstValueFrom } from 'rxjs';
import { map, startWith } from 'rxjs/operators';
import { sessionStateReceived } from '../../../core/store/session/session.actions';
import {
  selectRevealedQuestion,
  selectRevealedAnswers,
  selectCurrentRoundIndex,
  selectGameId,
  selectTeamNames,
  selectPenaltyPoints,
  selectTeamScores,
  selectRoundPool,
  selectSoundCue,
} from '../../../core/store/session/session.selectors';
import { selectGameById } from '../../../core/store/games/games.selectors';
import { gameReceivedFromSync } from '../../../core/store/games/games.actions';
import { RoomSyncService } from '../../../core/services/room-sync.service';
import { CrossTabSyncService } from '../../../core/services/cross-tab-sync.service';
import { SoundService } from '../../../core/services/sound.service';
import { Game, Round } from '../../../core/models/game.model';

/** Starsze sygnały dźwiękowe pomijamy (wejście w trakcie gry, odświeżenie). */
const SOUND_MAX_AGE_MS = 10_000;

@Component({
  selector: 'app-audience-game-play',
  standalone: true,
  imports: [CommonModule, QuestionBoardComponent, AnswersBoardComponent, TeamsSummaryComponent, PenaltyColumnComponent],
  templateUrl: './audience-game-play.component.html',
  styleUrl: './audience-game-play.component.scss',
})
export class AudienceGamePlayComponent implements OnInit, OnDestroy {
  game$!: Observable<Game | undefined>;
  revealedQuestion$!: Observable<boolean>;
  revealedAnswers$!: Observable<string[]>;
  currentRoundIndex$!: Observable<number>;
  gameId$!: Observable<string>;
  currentRound$!: Observable<Round | null>;
  teamNames$!: Observable<[string, string]>;
  penaltyPoints$!: Observable<[number, number]>;
  teamScores$!: Observable<[number, number]>;
  roundPool$!: Observable<number>;

  zoom = 1.5;
  private roomCode: string | null = null;
  private destroyRef = inject(DestroyRef);
  private lastSoundSeq = 0;

  increaseZoom(): void { this.zoom = Math.min(+(this.zoom + 0.1).toFixed(1), 3); }
  decreaseZoom(): void { this.zoom = Math.max(+(this.zoom - 0.1).toFixed(1), 0.1); }

  /**
   * Przeglądarka wymaga interakcji na stronie, żeby grać dźwięk — odblokowuje go
   * dowolny klawisz (np. OK/strzałka na pilocie TV), kliknięcie lub dotyk.
   */
  @HostListener('document:keydown')
  @HostListener('document:pointerdown')
  @HostListener('document:touchend')
  onUserInteraction(): void {
    if (!this.sound.unlocked) this.sound.unlock();
  }

  constructor(
    private route: ActivatedRoute,
    private store: Store,
    private crossTabSync: CrossTabSyncService,
    private roomSync: RoomSyncService,
    public sound: SoundService
  ) {}

  ngOnInit(): void {
    const gameId = this.route.snapshot.paramMap.get('id') ?? '';
    this.game$ = this.store.select(selectGameById(gameId));
    this.revealedQuestion$ = this.store.select(selectRevealedQuestion);
    this.revealedAnswers$ = this.store.select(selectRevealedAnswers);
    this.currentRoundIndex$ = this.store.select(selectCurrentRoundIndex);
    this.gameId$ = this.store.select(selectGameId);
    this.teamNames$ = this.store.select(selectTeamNames);
    this.penaltyPoints$ = this.store.select(selectPenaltyPoints);
    this.teamScores$ = this.store.select(selectTeamScores);
    this.roundPool$ = this.store.select(selectRoundPool).pipe(startWith(0));
    this.currentRound$ = combineLatest([this.game$, this.currentRoundIndex$]).pipe(
      map(([game, index]) => game?.rounds[index] ?? null)
    );

    // część przeglądarek (np. na TV) pozwala grać bez interakcji — próbujemy od razu
    this.sound.enableKeepAwake();
    this.sound.unlock();

    this.store.select(selectSoundCue)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(cue => {
        if (!cue || cue.seq === this.lastSoundSeq) return;
        this.lastSoundSeq = cue.seq;
        // świeży sygnał — po wejściu/odświeżeniu nie odgrywamy starych dźwięków
        if (Date.now() - cue.at < SOUND_MAX_AGE_MS) this.sound.play(cue.sound);
      });

    // Tryb online — stan sesji przychodzi z pokoju Firebase
    this.roomCode = this.route.snapshot.queryParamMap.get('room')?.toUpperCase() || null;
    if (this.roomCode) {
      this.joinRoom(this.roomCode);
      return;
    }

    // Restore persisted session if store has no active game (fallback)
    this.store.select(selectGameId).subscribe(id => {
      if (!id) {
        const persisted = this.crossTabSync.loadPersistedState();
        if (persisted?.gameId) {
          this.store.dispatch(sessionStateReceived({ state: persisted }));
        }
      }
    }).unsubscribe();
  }

  ngOnDestroy(): void {
    this.sound.disableKeepAwake();
    if (this.roomCode) this.roomSync.leave();
  }

  private async joinRoom(code: string): Promise<void> {
    this.roomSync.join(code);
    // widok TV na innym urządzeniu nie ma gry w localStorage
    if (await firstValueFrom(this.game$)) return;
    const game = await this.roomSync.loadGame(code).catch(() => null);
    if (game) this.store.dispatch(gameReceivedFromSync({ game }));
  }
}

import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../../shared/breadcrumb/breadcrumb.component';
import { Store } from '@ngrx/store';
import { Observable, combineLatest, firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  startRound, revealQuestion, hideQuestion, revealAnswer, hideAnswer,
  setTeamName, addPenaltyPoint, removePenaltyPoint,
  awardPoolToTeam, setTeamScore, playSound,
} from '../../../core/store/session/session.actions';
import {
  selectRevealedQuestion,
  selectRevealedAnswers,
  selectCurrentRoundIndex,
  selectTeamNames,
  selectPenaltyPoints,
  selectTeamScores,
  selectRoundPool,
} from '../../../core/store/session/session.selectors';
import { selectGameById } from '../../../core/store/games/games.selectors';
import { gameReceivedFromSync } from '../../../core/store/games/games.actions';
import { RoomSyncService } from '../../../core/services/room-sync.service';
import { RoomInviteComponent } from '../../../shared/room-invite/room-invite.component';
import { Game, Round } from '../../../core/models/game.model';
import { SoundName } from '../../../core/store/session/session.state';
import { SoundService } from '../../../core/services/sound.service';

type SoundOutput = 'audience' | 'host';
const SOUND_OUTPUT_KEY = 'familiada_sound_output';

@Component({
  selector: 'app-admin-game-play',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BreadcrumbComponent, RoomInviteComponent],
  templateUrl: './admin-game-play.component.html',
  styleUrl: './admin-game-play.component.scss',
})
export class AdminGamePlayComponent implements OnInit, OnDestroy {
  gameId = '';

  game$!: Observable<Game | undefined>;
  revealedQuestion$!: Observable<boolean>;
  revealedAnswers$!: Observable<string[]>;
  currentRoundIndex$!: Observable<number>;
  currentRound$!: Observable<Round | null>;
  teamNames$!: Observable<[string, string]>;
  penaltyPoints$!: Observable<[number, number]>;
  teamScores$!: Observable<[number, number]>;
  roundPool$!: Observable<number>;

  /** Kod pokoju online (`?room=`); null = tryb offline (karty jednej przeglądarki). */
  roomCode: string | null = null;
  roomStatus: 'ok' | 'loading' | 'not-found' | 'error' = 'ok';

  swapped = false;
  zoom = 1;
  soundEnabled = true;
  /** Gdzie grają dźwięki; wybór zapamiętany na tym urządzeniu. */
  soundOutput: SoundOutput = localStorage.getItem(SOUND_OUTPUT_KEY) === 'host' ? 'host' : 'audience';

  increaseZoom(): void { this.zoom = Math.min(+(this.zoom + 0.1).toFixed(1), 3); }
  decreaseZoom(): void { this.zoom = Math.max(+(this.zoom - 0.1).toFixed(1), 0.1); }

  toggleSound(): void {
    this.soundEnabled = !this.soundEnabled;
  }

  toggleSoundOutput(): void {
    this.soundOutput = this.soundOutput === 'audience' ? 'host' : 'audience';
    try {
      localStorage.setItem(SOUND_OUTPUT_KEY, this.soundOutput);
    } catch {
      // localStorage unavailable
    }
  }

  /** Domyślnie dźwięk gra widok graczy (sygnał w stanie sesji); opcjonalnie to urządzenie. */
  private playSound(sound: SoundName): void {
    if (!this.soundEnabled) return;
    if (this.soundOutput === 'host') {
      this.sound.playNow(sound);
    } else {
      this.store.dispatch(playSound(sound));
    }
  }

  get displayedIndices(): [0 | 1, 0 | 1] {
    return this.swapped ? [1, 0] : [0, 1];
  }

  swapTeams(): void {
    this.swapped = !this.swapped;
  }

  constructor(
    private route: ActivatedRoute,
    private store: Store,
    private roomSync: RoomSyncService,
    private sound: SoundService
  ) {}

  ngOnInit(): void {
    this.gameId = this.route.snapshot.paramMap.get('id') ?? '';
    this.game$ = this.store.select(selectGameById(this.gameId));
    this.revealedQuestion$ = this.store.select(selectRevealedQuestion);
    this.revealedAnswers$ = this.store.select(selectRevealedAnswers);
    this.currentRoundIndex$ = this.store.select(selectCurrentRoundIndex);
    this.currentRound$ = combineLatest([this.game$, this.currentRoundIndex$]).pipe(
      map(([game, index]) => game?.rounds[index] ?? null)
    );
    this.teamNames$ = this.store.select(selectTeamNames);
    this.penaltyPoints$ = this.store.select(selectPenaltyPoints);
    this.teamScores$ = this.store.select(selectTeamScores);
    this.roundPool$ = this.store.select(selectRoundPool);

    this.roomCode = this.route.snapshot.queryParamMap.get('room')?.toUpperCase() || null;
    if (this.roomCode) this.joinRoom(this.roomCode);
  }

  ngOnDestroy(): void {
    if (this.roomCode) this.roomSync.leave();
  }

  /** Link do widoku graczy — w trybie online z kodem pokoju. */
  get audienceUrl(): string {
    return this.appUrl(`play/${this.gameId}`);
  }

  private appUrl(path: string): string {
    const url = new URL(path, document.baseURI);
    if (this.roomCode) url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  private async joinRoom(code: string): Promise<void> {
    this.roomSync.join(code);

    // telefon nie ma gry w localStorage — pobieramy ją z pokoju
    if (await firstValueFrom(this.game$)) return;
    this.roomStatus = 'loading';
    try {
      const game = await this.roomSync.loadGame(code);
      if (game) {
        this.store.dispatch(gameReceivedFromSync({ game }));
        this.roomStatus = 'ok';
      } else {
        this.roomStatus = 'not-found';
      }
    } catch {
      this.roomStatus = 'error';
    }
  }

  onPlayIntro(): void {
    this.playSound('intro');
  }

  onStartRound(index: number): void {
    this.store.dispatch(startRound({ gameId: this.gameId, roundIndex: index }));
    this.playSound('round');
  }

  onToggleQuestion(isRevealed: boolean): void {
    this.store.dispatch(isRevealed ? hideQuestion() : revealQuestion());
  }

  onToggleAnswer(answerId: string, points: number, isRevealed: boolean): void {
    this.store.dispatch(isRevealed ? hideAnswer({ answerId, points }) : revealAnswer({ answerId, points }));
    if (!isRevealed) {
      this.playSound('correct');
    }
  }

  onSetTeamName(teamIndex: 0 | 1, name: string): void {
    this.store.dispatch(setTeamName({ teamIndex, name }));
  }

  onAddPenalty(teamIndex: 0 | 1): void {
    this.store.dispatch(addPenaltyPoint({ teamIndex }));
    this.playSound('wrong');
  }

  onRemovePenalty(teamIndex: 0 | 1): void {
    this.store.dispatch(removePenaltyPoint({ teamIndex }));
  }

  onAwardPool(teamIndex: 0 | 1): void {
    this.store.dispatch(awardPoolToTeam({ teamIndex }));
  }

  onSetTeamScore(teamIndex: 0 | 1, value: string): void {
    const score = parseInt(value, 10);
    if (!isNaN(score)) {
      this.store.dispatch(setTeamScore({ teamIndex, score }));
    }
  }
}

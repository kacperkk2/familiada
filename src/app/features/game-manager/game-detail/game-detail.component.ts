import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Observable, firstValueFrom } from 'rxjs';
import { Game } from '../../../core/models/game.model';
import { selectGameById } from '../../../core/store/games/games.selectors';
import { enterGame } from '../../../core/store/session/session.actions';
import { selectSessionState } from '../../../core/store/session/session.selectors';
import { RoomSyncService } from '../../../core/services/room-sync.service';
import { GameCodecService } from '../../../core/services/game-codec.service';
import { UrlShortenerService } from '../../../core/services/url-shortener.service';
import { BreadcrumbComponent } from '../../../shared/breadcrumb/breadcrumb.component';

const LAST_EMAIL_KEY = 'familiada_host_email';

function errorCode(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; message?: unknown };
    return String(e.code ?? e.message ?? '');
  }
  return String(err ?? '');
}

function loginErrorMessage(code: string): string {
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email') {
    return 'Nieprawidłowy e-mail lub hasło.';
  }
  if (code === 'auth/user-disabled') return 'To konto zostało zablokowane.';
  if (code === 'auth/too-many-requests') return 'Zbyt wiele prób — spróbuj za chwilę.';
  if (code === 'auth/network-request-failed' || code === 'timeout') return 'Brak połączenia z internetem.';
  return 'Nie udało się zalogować.';
}

@Component({
  selector: 'app-game-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, BreadcrumbComponent],
  templateUrl: './game-detail.component.html',
  styleUrl: './game-detail.component.scss',
})
export class GameDetailComponent implements OnInit {
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private codec = inject(GameCodecService);
  private urlShortener = inject(UrlShortenerService);
  private router = inject(Router);
  private roomSync = inject(RoomSyncService);

  game$!: Observable<Game | undefined>;

  onlineState: 'idle' | 'creating' | 'error' = 'idle';

  /** Formularz logowania prowadzącego — pokazywany, gdy „Graj online” wymaga zalogowania. */
  loginGame: Game | null = null;
  loginEmail = localStorage.getItem(LAST_EMAIL_KEY) ?? '';
  loginPassword = '';
  loginState: 'idle' | 'signing-in' | 'error' = 'idle';
  loginError = '';

  copiedState: 'idle' | 'copying' | 'copied' | 'error' = 'idle';
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.game$ = this.store.select(selectGameById(id));
  }

  /** Wejście w grę z menu — zakrywa pytanie i odpowiedzi (odświeżenie panelu ich nie zakrywa). */
  onPlay(gameId: string): void {
    this.store.dispatch(enterGame({ gameId }));
  }

  /** Tryb online — tworzy pokój w Firebase; to urządzenie prowadzi grę, widzowie wchodzą z linku. */
  async onPlayOnline(game: Game): Promise<void> {
    this.onlineState = 'creating';
    try {
      if (!(await this.roomSync.isSignedIn())) {
        this.onlineState = 'idle';
        this.openLogin(game);
        return;
      }
      this.store.dispatch(enterGame({ gameId: game.id }));
      const session = await firstValueFrom(this.store.select(selectSessionState));
      const room = await this.roomSync.createRoom(game, session);
      this.onlineState = 'idle';
      // to urządzenie jest hostem — panel prowadzącego z linkiem dla widzów
      this.router.navigate(['/admin/play', game.id], { queryParams: { room } });
    } catch (err) {
      // konto zablokowane lub usunięte w konsoli — wylogowujemy i prosimy o ponowne logowanie
      if (errorCode(err).toLowerCase().includes('permission')) {
        await this.roomSync.signOut().catch(() => undefined);
        this.onlineState = 'idle';
        this.openLogin(game, 'Brak uprawnień do gry online. Zaloguj się ponownie.');
        return;
      }
      this.onlineState = 'error';
      setTimeout(() => (this.onlineState = 'idle'), 3000);
    }
  }

  async onLogin(): Promise<void> {
    const game = this.loginGame;
    if (!game || !this.loginEmail.trim() || !this.loginPassword) return;
    this.loginState = 'signing-in';
    this.loginError = '';
    try {
      await this.roomSync.signIn(this.loginEmail, this.loginPassword);
      localStorage.setItem(LAST_EMAIL_KEY, this.loginEmail.trim());
      this.closeLogin();
      await this.onPlayOnline(game);
    } catch (err) {
      this.loginState = 'error';
      this.loginError = loginErrorMessage(errorCode(err));
    }
  }

  closeLogin(): void {
    this.loginGame = null;
    this.loginPassword = '';
    this.loginState = 'idle';
    this.loginError = '';
  }

  private openLogin(game: Game, message = ''): void {
    this.loginGame = game;
    this.loginState = message ? 'error' : 'idle';
    this.loginError = message;
  }

  async exportGame(game: Game): Promise<void> {
    this.copiedState = 'copying';
    try {
      const phrase = await this.codec.encode(game);
      const longUrl = `${location.origin}/familiada/import?data=${phrase}`;
      this.urlShortener.getShortUrl(longUrl).subscribe(res => {
        const toCopy = res?.shorturl ?? longUrl;
        navigator.clipboard.writeText(toCopy)
          .then(() => this.setFeedback('copied'))
          .catch(() => this.setFeedback('error'));
      });
    } catch {
      this.setFeedback('error');
    }
  }

  private setFeedback(state: 'copied' | 'error'): void {
    this.copiedState = state;
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.copiedState = 'idle';
      this.copiedTimer = null;
    }, 2000);
  }
}

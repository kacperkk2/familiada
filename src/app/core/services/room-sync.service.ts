import { Injectable } from '@angular/core';
import { BehaviorSubject, EMPTY, Observable } from 'rxjs';
import { filter, map, switchMap } from 'rxjs/operators';
import type { DataSnapshot, Database } from 'firebase/database';
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import { firebaseConfig } from '../firebase.config';
import { Game } from '../models/game.model';
import { GameSessionState, initialSessionState } from '../store/session/session.state';

type DbModule = typeof import('firebase/database');
type AuthModule = typeof import('firebase/auth');

// bez mylących znaków (0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;

/**
 * Synchronizacja sesji przez Firebase Realtime Database (tryb online, sterowanie z telefonu).
 * Struktura: rooms/{code}/game, rooms/{code}/session, rooms/{code}/owner, rooms/{code}/createdAt.
 * Zapis wymaga zalogowania (Firebase Auth, e-mail + hasło; konta zakłada właściciel w konsoli),
 * odczyt jest otwarty — widzowie wchodzą z linku bez logowania. Reguły: database.rules.json.
 * SDK Firebase ładowane dynamicznie — tryb offline go nie pobiera, widz nie pobiera modułu auth.
 */
@Injectable({ providedIn: 'root' })
export class RoomSyncService {
  private appPromise?: Promise<FirebaseApp>;
  private dbPromise?: Promise<{ db: Database; m: DbModule }>;
  private authPromise?: Promise<{ auth: Auth; m: AuthModule }>;
  private readonly activeRoom$ = new BehaviorSubject<string | null>(null);

  get activeRoom(): string | null {
    return this.activeRoom$.value;
  }

  /** Czy to urządzenie ma zapamiętane logowanie prowadzącego. */
  async isSignedIn(): Promise<boolean> {
    const { auth } = await withTimeout(this.loadAuth(), 10_000);
    return auth.currentUser !== null;
  }

  /** Rzuca błąd z kodem Firebase (np. auth/invalid-credential) przy złym e-mailu lub haśle. */
  async signIn(email: string, password: string): Promise<void> {
    const { auth, m } = await withTimeout(this.loadAuth(), 10_000);
    await withTimeout(m.signInWithEmailAndPassword(auth, email.trim(), password), 10_000);
  }

  async signOut(): Promise<void> {
    const { auth, m } = await this.loadAuth();
    await m.signOut(auth);
  }

  /** Bez internetu Firebase czeka w nieskończoność — przerywamy po 10 s. */
  createRoom(game: Game, session: GameSessionState): Promise<string> {
    return withTimeout(this.doCreateRoom(game, session), 10_000);
  }

  private async doCreateRoom(game: Game, session: GameSessionState): Promise<string> {
    const { auth } = await this.loadAuth();
    const user = auth.currentUser;
    if (!user) throw new Error('not-signed-in');
    const { db, m } = await this.loadDb();
    let code = this.randomCode();
    while ((await m.get(m.ref(db, `rooms/${code}/createdAt`))).exists()) {
      code = this.randomCode();
    }
    await m.set(m.ref(db, `rooms/${code}`), {
      game: toPlain(game),
      session: toPlain(session),
      owner: user.uid,
      createdAt: m.serverTimestamp(),
    });
    return code;
  }

  join(code: string): void {
    if (this.activeRoom$.value !== code) this.activeRoom$.next(code);
  }

  leave(): void {
    if (this.activeRoom$.value !== null) this.activeRoom$.next(null);
  }

  loadGame(code: string): Promise<Game | null> {
    return withTimeout(
      this.loadDb()
        .then(({ db, m }) => m.get(m.ref(db, `rooms/${code}/game`)))
        .then(snap => (snap.exists() ? normalizeGame(snap.val()) : null)),
      10_000
    );
  }

  publishState(state: GameSessionState): void {
    const code = this.activeRoom$.value;
    if (!code) return;
    // auth przed bazą — po odświeżeniu panelu zapis musi iść z tokenem prowadzącego
    this.loadAuth()
      .then(() => this.loadDb())
      .then(({ db, m }) => m.set(m.ref(db, `rooms/${code}/session`), toPlain(state)))
      .catch(err => console.warn('[room] zapis sesji odrzucony', err));
  }

  /** Zmiany sesji w aktywnym pokoju (łącznie z bieżącym stanem zaraz po dołączeniu). */
  stateChanges$(): Observable<GameSessionState> {
    return this.activeRoom$.pipe(
      switchMap(code =>
        code
          ? this.watch(`rooms/${code}/session`, snap => snap.val()).pipe(
              filter(Boolean),
              map(normalizeSession)
            )
          : EMPTY
      )
    );
  }

  /** onValue jako Observable (z dynamicznym ładowaniem SDK). */
  private watch<T>(path: string, project: (snap: DataSnapshot) => T): Observable<T> {
    return new Observable<T>(subscriber => {
      let unsubscribe: (() => void) | undefined;
      let closed = false;
      this.loadDb().then(({ db, m }) => {
        if (closed) return;
        unsubscribe = m.onValue(m.ref(db, path), snap => subscriber.next(project(snap)));
      });
      return () => {
        closed = true;
        unsubscribe?.();
      };
    });
  }

  private loadApp(): Promise<FirebaseApp> {
    return (this.appPromise ??= import('firebase/app').then(m => m.initializeApp(firebaseConfig)));
  }

  private loadDb(): Promise<{ db: Database; m: DbModule }> {
    return (this.dbPromise ??= Promise.all([this.loadApp(), import('firebase/database')]).then(
      ([app, m]) => ({ db: m.getDatabase(app), m })
    ));
  }

  /** Logowanie jest pamiętane między wizytami (IndexedDB); czekamy, aż Firebase je odtworzy. */
  private loadAuth(): Promise<{ auth: Auth; m: AuthModule }> {
    return (this.authPromise ??= Promise.all([this.loadApp(), import('firebase/auth')]).then(
      async ([app, m]) => {
        const auth = m.getAuth(app);
        await auth.authStateReady();
        return { auth, m };
      }
    ));
  }

  private randomCode(): string {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    return code;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

/** Firebase odrzuca `undefined` w zapisie. */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Firebase nie przechowuje pustych tablic — przywracamy je przy odczycie. */
function normalizeSession(raw: Partial<GameSessionState>): GameSessionState {
  return {
    ...initialSessionState,
    ...raw,
    revealedAnswers: raw.revealedAnswers ?? [],
  };
}

function normalizeGame(raw: Game): Game {
  return {
    ...raw,
    rounds: (raw.rounds ?? []).map(r => ({ ...r, answers: r.answers ?? [] })),
  };
}

import { Injectable } from '@angular/core';
import { BehaviorSubject, EMPTY, Observable } from 'rxjs';
import { filter, map, switchMap } from 'rxjs/operators';
import type { DataSnapshot, Database } from 'firebase/database';
import { firebaseConfig } from '../firebase.config';
import { Game } from '../models/game.model';
import { GameSessionState, initialSessionState } from '../store/session/session.state';

type DbModule = typeof import('firebase/database');

// bez mylących znaków (0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;

/**
 * Synchronizacja sesji przez Firebase Realtime Database (tryb online, sterowanie z telefonu).
 * Struktura: rooms/{code}/game, rooms/{code}/session, rooms/{code}/createdAt.
 * SDK Firebase ładowane dynamicznie — tryb offline go nie pobiera.
 */
@Injectable({ providedIn: 'root' })
export class RoomSyncService {
  private dbPromise?: Promise<{ db: Database; m: DbModule }>;
  private readonly activeRoom$ = new BehaviorSubject<string | null>(null);

  get activeRoom(): string | null {
    return this.activeRoom$.value;
  }

  /** Bez internetu Firebase czeka w nieskończoność — przerywamy po 10 s. */
  createRoom(game: Game, session: GameSessionState): Promise<string> {
    return withTimeout(this.doCreateRoom(game, session), 10_000);
  }

  private async doCreateRoom(game: Game, session: GameSessionState): Promise<string> {
    const { db, m } = await this.loadDb();
    let code = this.randomCode();
    while ((await m.get(m.ref(db, `rooms/${code}/createdAt`))).exists()) {
      code = this.randomCode();
    }
    await m.set(m.ref(db, `rooms/${code}`), {
      game: toPlain(game),
      session: toPlain(session),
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
    this.loadDb().then(({ db, m }) => m.set(m.ref(db, `rooms/${code}/session`), toPlain(state)));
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

  private loadDb(): Promise<{ db: Database; m: DbModule }> {
    return (this.dbPromise ??= Promise.all([import('firebase/app'), import('firebase/database')]).then(
      ([app, m]) => ({ db: m.getDatabase(app.initializeApp(firebaseConfig)), m })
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

export type SoundName = 'intro' | 'round' | 'correct' | 'wrong';

/**
 * Sygnał „zagraj dźwięk” dla widoku graczy; `seq` rośnie przy każdym odtworzeniu,
 * `at` (ms) pozwala nie odgrywać starych dźwięków po wejściu/odświeżeniu widoku.
 */
export interface SoundCue {
  sound: SoundName;
  seq: number;
  at: number;
}

export interface GameSessionState {
  gameId: string;
  currentRoundIndex: number;
  revealedQuestion: boolean;
  revealedAnswers: string[];
  teamNames: [string, string];
  penaltyPoints: [number, number];
  teamScores: [number, number];
  roundPool: number;
  soundCue: SoundCue | null;
}

export const initialSessionState: GameSessionState = {
  gameId: '',
  currentRoundIndex: 0,
  revealedQuestion: false,
  revealedAnswers: [],
  teamNames: ['Drużyna 1', 'Drużyna 2'],
  penaltyPoints: [0, 0],
  teamScores: [0, 0],
  roundPool: 0,
  soundCue: null,
};

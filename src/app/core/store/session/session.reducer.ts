import { createReducer, on } from '@ngrx/store';
import { GameSessionState, initialSessionState } from './session.state';
import {
  startRound, revealQuestion, hideQuestion, revealAnswer, hideAnswer,
  sessionStateReceived, setTeamName, addPenaltyPoint, removePenaltyPoint,
  awardPoolToTeam, setTeamScore, enterGame, playSound,
} from './session.actions';

export const sessionReducer = createReducer(
  initialSessionState,
  on(startRound, (state, { gameId, roundIndex }) => ({
    ...initialSessionState,
    gameId,
    currentRoundIndex: roundIndex,
    teamNames: state.teamNames,
    teamScores: state.teamScores,
    // seq musi rosnąć dalej, inaczej widok graczy pominie kolejny dźwięk
    soundCue: state.soundCue,
  })),
  on(enterGame, (state, { gameId }) => ({
    ...state,
    gameId,
    // inna gra niż w zapisanej sesji — runda z poprzedniej gry nie ma tu sensu
    currentRoundIndex: state.gameId === gameId ? state.currentRoundIndex : 0,
    revealedQuestion: false,
    revealedAnswers: [],
    roundPool: 0,
  })),
  on(playSound, (state, { sound, at }) => ({
    ...state,
    soundCue: { sound, seq: (state.soundCue?.seq ?? 0) + 1, at },
  })),
  on(revealQuestion, state => ({ ...state, revealedQuestion: true })),
  on(hideQuestion, state => ({ ...state, revealedQuestion: false })),
  on(revealAnswer, (state, { answerId, points }) => {
    if (state.revealedAnswers.includes(answerId)) return state;
    return {
      ...state,
      revealedAnswers: [...state.revealedAnswers, answerId],
      roundPool: state.roundPool + points,
    };
  }),
  on(hideAnswer, (state, { answerId, points }) => {
    if (!state.revealedAnswers.includes(answerId)) return state;
    return {
      ...state,
      revealedAnswers: state.revealedAnswers.filter(id => id !== answerId),
      roundPool: Math.max(0, state.roundPool - points),
    };
  }),
  on(sessionStateReceived, (_, { state }) => state),
  on(setTeamName, (state, { teamIndex, name }) => {
    const teamNames: [string, string] = [...state.teamNames] as [string, string];
    teamNames[teamIndex] = name;
    return { ...state, teamNames };
  }),
  on(addPenaltyPoint, (state, { teamIndex }) => {
    const penaltyPoints: [number, number] = [...state.penaltyPoints] as [number, number];
    penaltyPoints[teamIndex] = Math.min(3, penaltyPoints[teamIndex] + 1);
    return { ...state, penaltyPoints };
  }),
  on(removePenaltyPoint, (state, { teamIndex }) => {
    const penaltyPoints: [number, number] = [...state.penaltyPoints] as [number, number];
    penaltyPoints[teamIndex] = Math.max(0, penaltyPoints[teamIndex] - 1);
    return { ...state, penaltyPoints };
  }),
  on(awardPoolToTeam, (state, { teamIndex }) => {
    const teamScores: [number, number] = [...state.teamScores] as [number, number];
    teamScores[teamIndex] += state.roundPool;
    return { ...state, teamScores, roundPool: 0 };
  }),
  on(setTeamScore, (state, { teamIndex, score }) => {
    const teamScores: [number, number] = [...state.teamScores] as [number, number];
    teamScores[teamIndex] = Math.max(0, score);
    return { ...state, teamScores };
  }),
);

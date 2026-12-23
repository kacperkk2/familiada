import { Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { merge } from 'rxjs';
import { tap, withLatestFrom, map } from 'rxjs/operators';
import { CrossTabSyncService } from '../../services/cross-tab-sync.service';
import { RoomSyncService } from '../../services/room-sync.service';
import { revealAnswer, revealQuestion, hideAnswer, hideQuestion, startRound, sessionStateReceived, setTeamName, addPenaltyPoint, removePenaltyPoint, awardPoolToTeam, setTeamScore, enterGame, playSound } from './session.actions';
import { selectSessionState } from './session.selectors';

@Injectable()
export class SessionEffects {
  syncToOtherWindows$ = createEffect(
    () =>
      this.actions$.pipe(
        ofType(enterGame, revealAnswer, revealQuestion, hideAnswer, hideQuestion, startRound, setTeamName, addPenaltyPoint, removePenaltyPoint, awardPoolToTeam, setTeamScore, playSound),
        withLatestFrom(this.store.select(selectSessionState)),
        tap(([, state]) => {
          this.crossTabSync.publishState(state);
          this.roomSync.publishState(state); // no-op poza trybem online
        })
      ),
    { dispatch: false }
  );

  syncFromOtherWindows$ = createEffect(() =>
    merge(this.crossTabSync.stateChanges$(), this.roomSync.stateChanges$()).pipe(
      map(state => sessionStateReceived({ state }))
    )
  );

  constructor(
    private actions$: Actions,
    private store: Store,
    private crossTabSync: CrossTabSyncService,
    private roomSync: RoomSyncService
  ) {}
}

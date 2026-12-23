import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { Store } from '@ngrx/store';
import { MatDialog } from '@angular/material/dialog';
import { selectAllGames } from '../../../core/store/games/games.selectors';
import { deleteGame } from '../../../core/store/games/games.actions';
import { Game } from '../../../core/models/game.model';
import { BreadcrumbComponent } from '../../../shared/breadcrumb/breadcrumb.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../shared/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-game-manager',
  standalone: true,
  imports: [CommonModule, RouterModule, BreadcrumbComponent],
  templateUrl: './game-manager.component.html',
  styleUrl: './game-manager.component.scss',
})
export class GameManagerComponent {
  private store = inject(Store);
  private router = inject(Router);
  private dialog = inject(MatDialog);

  games$ = this.store.select(selectAllGames);

  navigateToNew(): void {
    this.router.navigate(['/games/new']);
  }

  deleteGame(game: Game): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data: {
          title: 'Usunąć grę?',
          message: `Gra „${game.name}” zostanie trwale usunięta. Tej operacji nie można cofnąć.`,
          confirmLabel: 'Usuń',
          cancelLabel: 'Anuluj',
        },
        width: '400px',
        maxWidth: 'calc(100vw - 32px)',
        panelClass: 'confirm-dialog-panel',
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.store.dispatch(deleteGame({ gameId: game.id }));
        }
      });
  }
}

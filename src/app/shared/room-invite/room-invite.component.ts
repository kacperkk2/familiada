import { Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UrlShortenerService } from '../../core/services/url-shortener.service';

/** Link do widoku graczy w pokoju online (dla TV / widzów) + kopiowanie. */
@Component({
  selector: 'app-room-invite',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './room-invite.component.html',
  styleUrl: './room-invite.component.scss',
})
export class RoomInviteComponent implements OnChanges {
  @Input({ required: true }) gameId!: string;
  @Input({ required: true }) roomCode!: string;

  private urlShortener = inject(UrlShortenerService);

  /** Skrócony przez is.gd, jeśli się uda (nie działa dla localhost). */
  link = '';
  copied = false;

  ngOnChanges(): void {
    const url = new URL(`play/${this.gameId}`, document.baseURI);
    url.searchParams.set('room', this.roomCode);
    this.link = url.toString();
    this.urlShortener.getShortUrl(this.link).subscribe(res => {
      if (res?.shorturl) this.link = res.shorturl;
    });
  }

  copy(): void {
    navigator.clipboard.writeText(this.link).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    });
  }
}

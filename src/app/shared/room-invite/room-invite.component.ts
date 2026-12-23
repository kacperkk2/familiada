import { Component, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UrlShortenerService } from '../../core/services/url-shortener.service';

/** QR + link do widoku graczy w pokoju online (dla TV / widzów). */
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

  qrDataUrl = '';
  /** Skrócony przez is.gd, jeśli się uda (nie działa dla localhost). */
  link = '';
  copied = false;

  async ngOnChanges(): Promise<void> {
    const url = new URL(`play/${this.gameId}`, document.baseURI);
    url.searchParams.set('room', this.roomCode);
    const fullUrl = url.toString();

    this.link = fullUrl;
    this.urlShortener.getShortUrl(fullUrl).subscribe(res => {
      if (res?.shorturl) this.link = res.shorturl;
    });

    const { toDataURL } = await import('qrcode');
    this.qrDataUrl = await toDataURL(fullUrl, { margin: 1, width: 320 });
  }

  copy(): void {
    navigator.clipboard.writeText(this.link).then(() => {
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    });
  }
}

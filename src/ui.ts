import type { GameUI, HudState, Stats } from './game';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function rankFor(score: number): string {
  if (score < 500) return 'Small Chops Rookie';
  if (score < 1200) return 'Jollof Courier';
  if (score < 2200) return 'Owambe Veteran';
  if (score < 3500) return 'Chairman of the Occasion';
  return 'Owambe Legend 👑';
}

/** Everything DOM: HUD, toasts, menus. The 3D side never touches the DOM directly. */
export class UI implements GameUI {
  private score = $('score');
  private time = $('time');
  private plates = $('plates');
  private streak = $('streak');
  private wad = $('wad');
  private meter = $('meter');
  private meterFill = $('meterFill');
  private toastEl = $('toast');
  private toastTimer = 0;
  private last: Partial<HudState> = {};
  lastStats: Stats | null = null;

  hud(s: HudState) {
    const L = this.last;
    if (L.score !== s.score) this.score.textContent = s.score.toLocaleString();
    const secs = Math.ceil(s.time);
    if (L.time === undefined || Math.ceil(L.time) !== secs) {
      this.time.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      this.time.classList.toggle('urgent', secs <= 10);
    }
    if (L.delivered !== s.delivered) this.plates.textContent = String(s.delivered);
    if (L.streak !== s.streak) {
      this.streak.textContent = s.streak > 1 ? `×${s.streak} streak` : '';
    }
    if (L.wad !== s.wad) this.wad.textContent = `₦${(s.wad * 1000).toLocaleString()}`;
    this.meter.classList.toggle('off', !s.carrying);
    const d = s.danger;
    this.meterFill.style.width = `${Math.round(d * 100)}%`;
    this.meterFill.style.background = d < 0.5 ? '#3ddc84' : d < 0.8 ? '#ffc83d' : '#ff4d4d';
    this.meter.classList.toggle('panic', d > 0.8);
    this.last = { ...s };
  }

  toast(text: string, kind: 'good' | 'bad' | 'info' = 'info') {
    const el = this.toastEl;
    el.textContent = text;
    el.className = `show ${kind}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (el.className = ''), 2200);
  }

  showHud(on: boolean) {
    $('hud').classList.toggle('hidden', !on);
    document.body.classList.toggle('playing', on);
    this.last = {};
  }

  showMenu(on: boolean) {
    $('menu').classList.toggle('hidden', !on);
    const best = Number(localStorage.getItem('owambe.best') || 0);
    $('menuBest').textContent = best ? `Your best: ${best.toLocaleString()}` : '';
  }

  over(s: Stats) {
    this.lastStats = s;
    this.showHud(false);
    $('overScore').textContent = s.score.toLocaleString();
    $('overRank').textContent = rankFor(s.score);
    $('overBest').textContent = s.newBest ? 'New personal best!' : `Best: ${s.best.toLocaleString()}`;
    $('overStats').innerHTML = [
      ['Plates delivered', s.delivered],
      ['Best streak', s.bestStreak],
      ['Snacks stacked', s.snacks],
      ['Times you sprayed', s.sprays],
      ['Plates spilled', s.spills],
    ]
      .map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`)
      .join('');
    $('over').classList.remove('hidden');
  }

  hideOver() {
    $('over').classList.add('hidden');
  }

  shareUrl(): string {
    const s = this.lastStats;
    const page = location.href.split('#')[0];
    const text = s
      ? `I delivered ${s.delivered} plate${s.delivered === 1 ? '' : 's'} of jollof at the Owambe and scored ${s.score.toLocaleString()} 🍛🎉\nRank: ${rankFor(s.score)}\n\nCan you beat me? Dodge the aunties 👇`
      : 'Deliver the jollof. Dodge the aunties. Don’t spill. 🍛🎉';
    return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(page)}`;
  }
}

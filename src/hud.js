// HUD en HTML/CSS superpuesto: tiempos, vueltas, splits, velocímetro, cuenta atrás y minimapa.
import * as TWEEN from '@tweenjs/tween.js';

export function fmt(ms) {
  const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor(ms % 1000);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(c).padStart(3, '0');
}
const fmtDelta = d => (d < 0 ? '-' : '+') + (Math.abs(d) / 1000).toFixed(3);

const CSS = `
#hud{position:fixed;inset:0;pointer-events:none;font-family:'Orbitron','Segoe UI',Consolas,monospace;color:#d8f8ff;text-shadow:0 0 8px #00e5ff;user-select:none}
#hud .panel{position:absolute;padding:10px 16px;border:1px solid #00e5ff;background:rgba(2,6,20,.55);box-shadow:0 0 14px rgba(0,229,255,.45),inset 0 0 12px rgba(0,229,255,.15);border-radius:4px}
#hud .lab{font-size:11px;letter-spacing:3px;color:#ff2bd6;text-shadow:0 0 8px #ff2bd6}
#hud .val{font-size:26px;font-weight:700;letter-spacing:1px}
#hud-tl{left:18px;top:18px;min-width:210px}
#hud-tr{right:18px;top:18px;text-align:right;min-width:170px}
#hud-tr .val{font-size:44px;line-height:1}
#hud-bar{height:6px;margin-top:8px;background:rgba(255,255,255,.12)}
#hud-barfill{height:100%;width:0;background:linear-gradient(90deg,#00e5ff,#ff2bd6);box-shadow:0 0 10px #00e5ff}
#hud-splits{right:18px;top:150px;min-width:260px;font-size:13px;display:none}
#hud-splits .row{display:flex;justify-content:space-between;gap:12px;padding:2px 0}
#hud-splits .best{color:#ffe600;text-shadow:0 0 8px #ffe600}
#hud-splits .up{color:#ff5a7a}#hud-splits .down{color:#5affb0}
#hud-map{left:18px;bottom:18px;padding:6px;width:170px;height:170px;box-sizing:content-box}
#hud #h-map{position:static!important;width:170px!important;height:170px!important;max-width:170px!important;display:block!important}
#hud-count{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);font-size:150px;font-weight:900;color:#ffe600;text-shadow:0 0 30px #ff2bd6,0 0 60px #ff2bd6;opacity:0;letter-spacing:4px}
#hud-msg{position:absolute;left:50%;top:22%;transform:translate(-50%,0);font-size:44px;font-weight:900;opacity:0;white-space:nowrap}
#hud-finish{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;display:none;pointer-events:auto;min-width:380px}
#hud-finish h1{margin:0 0 8px;font-size:40px;color:#ffe600;text-shadow:0 0 20px #ff2bd6}
#hud-help{position:absolute;right:18px;bottom:14px;font-size:11px;opacity:.65;text-align:right;line-height:1.6}
`;

export class HUD {
  constructor(track) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    const root = document.createElement('div'); root.id = 'hud';
    root.innerHTML =
      '<div id="hud-tl" class="panel"><div class="lab">VUELTA</div><div class="val" id="h-lap">1/3</div>' +
      '<div class="lab" style="margin-top:6px">TIEMPO TOTAL</div><div class="val" id="h-total">0:00.000</div>' +
      '<div class="lab" style="margin-top:6px">VUELTA ACTUAL</div><div class="val" id="h-cur">0:00.000</div></div>' +
      '<div id="hud-tr" class="panel"><div class="lab">KM/H</div><div class="val" id="h-speed">0</div>' +
      '<div id="hud-bar"><div id="hud-barfill"></div></div></div>' +
      '<div id="hud-splits" class="panel"><div class="lab">DIVISIONES</div><div id="h-rows"></div></div>' +
      '<div id="hud-map" class="panel"><canvas id="h-map" width="170" height="170"></canvas></div>' +
      '<div id="hud-count"></div><div id="hud-msg"></div>' +
      '<div id="hud-finish" class="panel"><h1>META</h1><div id="h-fin"></div>' +
      '<div class="lab" style="margin-top:14px">PULSA ENTER PARA REINICIAR</div></div>' +
      '<div id="hud-help">W/↑ acelerar · S/↓ frenar · A D/←→ girar<br>ESPACIO/SHIFT derrapar · R recolocar · B bloom</div>';
    document.body.appendChild(root);
    const q = id => root.querySelector(id);
    this.e = { lap: q('#h-lap'), total: q('#h-total'), cur: q('#h-cur'), speed: q('#h-speed'), fill: q('#hud-barfill'),
      splits: q('#hud-splits'), rows: q('#h-rows'), count: q('#hud-count'), msg: q('#hud-msg'),
      fin: q('#hud-finish'), finBody: q('#h-fin') };
    this.initMap(q('#h-map'), track.P);
  }

  initMap(canvas, P) {
    this.mapCtx = canvas.getContext('2d');
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    P.forEach(p => { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); minz = Math.min(minz, p.z); maxz = Math.max(maxz, p.z); });
    const W = canvas.width, pad = 12;
    const s = Math.min((W - 2 * pad) / (maxx - minx), (W - 2 * pad) / (maxz - minz));
    this.map = { minx: minx, minz: minz, s: s, ox: pad + ((W - 2 * pad) - (maxx - minx) * s) / 2, oz: pad + ((W - 2 * pad) - (maxz - minz) * s) / 2 };
    this.mapBase = document.createElement('canvas'); this.mapBase.width = this.mapBase.height = W;
    const g = this.mapBase.getContext('2d');
    g.lineWidth = 4; g.strokeStyle = '#00e5ff'; g.shadowColor = '#00e5ff'; g.shadowBlur = 6; g.beginPath();
    P.forEach((p, i) => { const x = this.mx(p.x), y = this.mz(p.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath(); g.stroke();
    g.fillStyle = '#ff2bd6'; g.fillRect(this.mx(P[0].x) - 4, this.mz(P[0].z) - 4, 8, 8);
  }
  mx(x) { return (x - this.map.minx) * this.map.s + this.map.ox; }
  mz(z) { return (z - this.map.minz) * this.map.s + this.map.oz; }
  drawMap(pos) {
    const g = this.mapCtx;
    g.clearRect(0, 0, 170, 170); g.drawImage(this.mapBase, 0, 0);
    g.fillStyle = '#ffe600'; g.shadowColor = '#ffe600'; g.shadowBlur = 8;
    g.beginPath(); g.arc(this.mx(pos.x), this.mz(pos.z), 4.5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
  }

  setSpeed(kmh, frac) { this.e.speed.textContent = Math.round(kmh); this.e.fill.style.width = Math.max(0, Math.min(1, frac)) * 100 + '%'; }
  setTimes(total, lap) { this.e.total.textContent = fmt(total); this.e.cur.textContent = fmt(lap); }
  setLap(cur, total) { this.e.lap.textContent = cur + '/' + total; }
  reset(totalLaps) {
    this.setLap(1, totalLaps); this.setTimes(0, 0);
    this.e.rows.innerHTML = ''; this.e.splits.style.display = 'none'; this.e.fin.style.display = 'none';
  }
  addSplit(n, lapMs, totalMs, delta, isBest) {
    this.e.splits.style.display = 'block';
    const row = document.createElement('div'); row.className = 'row' + (isBest ? ' best' : '');
    let d = '';
    if (delta !== null) d = ' <span class="' + (delta < 0 ? 'down' : 'up') + '">' + fmtDelta(delta) + '</span>';
    row.innerHTML = '<span>V' + n + '</span><span>' + fmt(lapMs) + d + '</span><span>Σ ' + fmt(totalMs) + '</span>';
    this.e.rows.appendChild(row);
  }

  showCount(text, go) { this.e.count.textContent = text; this.e.count.style.color = go ? '#5affb0' : '#ffe600'; }
  countAnim(t, lin, go) {
    const el = this.e.count, l = lin === undefined ? t : lin;
    const sc = go ? 1 + 2.2 * t : 2.6 - 1.6 * t;
    el.style.opacity = go ? 1 - l : (l < 0.75 ? 1 : (1 - l) / 0.25);
    el.style.transform = 'translate(-50%,-50%) scale(' + sc + ')';
  }
  hideCount() { this.e.count.style.opacity = 0; }

  flash(text, color) {
    const m = this.e.msg, o = { t: 0 };
    m.textContent = text; m.style.color = color || '#ffe600'; m.style.textShadow = '0 0 20px ' + (color || '#ffe600');
    if (this._tw) this._tw.stop();
    this._tw = new TWEEN.Tween(o).to({ t: 1 }, 1000).easing(TWEEN.Easing.Cubic.Out)
      .onUpdate(() => { m.style.opacity = 1 - o.t; m.style.transform = 'translate(-50%,0) scale(' + (1 + o.t * 0.5) + ')'; })
      .start();
  }

  showFinish(totalMs, best, splits) {
    let h = '<div class="val">' + fmt(totalMs) + '</div><div class="lab">TIEMPO TOTAL</div><div style="margin-top:10px">';
    splits.forEach((s, i) => { h += '<div>V' + (i + 1) + '  ' + fmt(s.lapMs) + '</div>'; });
    h += '</div><div class="lab" style="margin-top:10px">MEJOR VUELTA ' + fmt(best) + '</div>';
    this.e.finBody.innerHTML = h; this.e.fin.style.display = 'block';
  }
}

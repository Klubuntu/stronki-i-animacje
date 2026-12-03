/* audio.js – dźwięk strony odliczania do Nowego Roku
 *  - Sfx    : efekty syntezowane w Web Audio (gwizd rakiety, huk, sygnał, dzwon, „ting"); bez plików
 *  - Radio  : muzyka w tle ze strumienia (RADIO_URL); gra PRZED fajerwerkami i płynnie cichnie,
 *             gdy zaczynają się fajerwerki (strona ustawia Radio.allowed = false)
 *  - Przycisk #snd włącza/wyłącza wszystko (przeglądarki wymagają kliknięcia, zanim cokolwiek zagra)
 *  Wczytywany klasycznym <script src="audio.js">, wystawia globalne: Sfx, Radio, RADIO_URL.
 */

/* Adres samego strumienia audio (nie strony z odtwarzaczem). Można nadpisać w linku: ?radio=https://… */
const RADIO_URL = 'https://getradio.reconv.pl/openfm?s=100-hits';

const Sfx = (function(){
  let ctx=null, master=null, noise=null, on=false, lastBoom=0;
  function ensure(){
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain(); master.gain.value = .8; master.connect(comp); comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate*1.5, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
    return true;
  }
  function out(pan){
    if (!ctx.createStereoPanner) return master;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1,Math.min(1,pan||0)); p.connect(master); return p;
  }
  function env(g,t,a,peak,dec){ g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(peak,t+a);
    g.gain.exponentialRampToValueAtTime(.0001,t+a+dec); }
  function noiseHit(t,dst,dur,peak,f0,f1,type){
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type||'lowpass'; f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur);
    env(g,t,.005,peak,dur); s.connect(f); f.connect(g); g.connect(dst); s.start(t, Math.random()*.3, dur+.1);
  }
  const api = {
    get on(){ return on; },
    async toggle(){
      if (!on){ if (!ensure()) return false; try { await ctx.resume(); } catch(e){} on = true; api.chime(.4); }
      else on = false;
      return on;
    },
    whistle(pan){            // gwizd rakiety
      if (!on) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type='sine'; o.frequency.setValueAtTime(480,t); o.frequency.exponentialRampToValueAtTime(1900,t+.7);
      env(g,t,.05,.045,.7); o.connect(g); g.connect(out(pan)); o.start(t); o.stop(t+.85);
    },
    boom(vol,pan){           // wybuch: huk + dudnienie + trzask iskier
      if (!on) return; const t = ctx.currentTime; if (t-lastBoom < .07) return; lastBoom = t;
      const v = vol||1, dst = out(pan), o = ctx.createOscillator(), g = ctx.createGain();
      noiseHit(t,dst,1.1,.45*v,1500,110,'lowpass');
      o.type='sine'; o.frequency.setValueAtTime(130,t); o.frequency.exponentialRampToValueAtTime(38,t+.45);
      env(g,t,.005,.4*v,.5); o.connect(g); g.connect(dst); o.start(t); o.stop(t+.6);
      for (let k=0;k<9;k++) noiseHit(t+.15+Math.random()*.9,dst,.05,.05*v,4500,3000,'highpass');
    },
    tick(hi){                // sygnał w ostatnich sekundach
      if (!on) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type='sine'; o.frequency.value = hi ? 1568 : 988; env(g,t,.005,hi?.12:.08,.12);
      o.connect(g); g.connect(master); o.start(t); o.stop(t+.2);
    },
    chime(v){                // dzwon o północy
      if (!on) return; const t = ctx.currentTime;
      [523.25,659.25,783.99,1046.5,1318.5].forEach((f,i)=>{
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type='sine'; o.frequency.value = f;
        env(g,t+i*.09,.01,.07*(v||1),2.6); o.connect(g); g.connect(master); o.start(t+i*.09); o.stop(t+i*.09+2.8);
      });
    },
    ting(f){                 // delikatny dźwięk, gdy zapala się gwiazda konstelacji
      if (!on) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type='sine'; o.frequency.value = f||1400; env(g,t,.01,.022,.35); o.connect(g); g.connect(master); o.start(t); o.stop(t+.5);
    }
  };
  return api;
})();

const Radio = (function(){
  const q = new URLSearchParams(location.search).get('radio');
  const url = /^https:\/\//.test(q||'') ? q : RADIO_URL;
  const VOL = .35;
  const origin = /^https:\/\//.test(q||'') ? 'z linku (?radio=)' : 'domyślne (RADIO_URL w audio.js)';
  const log = (...m) => console.log('[audio]', ...m);
  log('źródło radia:', url || '(brak)', '| pochodzenie:', origin, '| głośność:', VOL);
  let a = null, allowed = true, fadeT = null;
  function fade(to, ms, done){
    clearInterval(fadeT);
    if (!a){ if (done) done(); return; }
    const from = a.volume, t0 = performance.now();
    fadeT = setInterval(()=>{
      const k = Math.min(1,(performance.now()-t0)/ms);
      a.volume = from + (to-from)*k;
      if (k >= 1){ clearInterval(fadeT); if (done) done(); }
    }, 50);
  }
  const api = {
    available: !!url,
    get playing(){ return !!a && !a.paused; },
    get allowed(){ return allowed; },
    set allowed(v){ v = !!v; if (allowed && !v) api.fadeOut(2500); allowed = v; },   // fajerwerki → radio cichnie
    async start(){
      if (!url || !allowed) return false;
      if (!a){
        a = new Audio(); a.preload = 'none';
        a.addEventListener('playing', () => log('radio gra:', url));
        a.addEventListener('waiting', () => log('radio buforuje…'));
        a.addEventListener('stalled', () => log('strumień zatrzymany (stalled):', url));
        a.addEventListener('error', () => { const e = a.error;
          log('BŁĄD strumienia:', url, e ? '(kod ' + e.code + (e.message ? ': ' + e.message : '') + ')' : ''); });
      }
      log('start radia →', url);
      a.volume = 0; a.src = url;
      try { await a.play(); } catch(e){ log('nie udało się odtworzyć:', (e && e.name) || e, '→ sprawdź adres/CORS/blokadę autoodtwarzania'); return false; }
      fade(VOL, 1500); return true;
    },
    fadeOut(ms){ log('radio cichnie (fajerwerki), ' + (ms||2000) + ' ms'); fade(0, ms||2000, api.stop); },
    stop(){ clearInterval(fadeT); if (a){ if (!a.paused) log('radio zatrzymane'); a.pause(); a.removeAttribute('src'); a.load(); } }
  };
  return api;
})();

/* przycisk „Dźwięk" */
(function(){
  const b = document.getElementById('snd'), txt = document.getElementById('sndTxt'), wave = document.getElementById('sndWave');
  if (!b) return;
  b.addEventListener('click', async ()=>{
    const on = await Sfx.toggle();
    let radio = false;
    if (on) radio = await Radio.start(); else Radio.stop();
    b.setAttribute('aria-pressed', on ? 'true':'false');
    txt.textContent = !on ? 'Dźwięk wył.' : radio ? 'Dźwięk + radio'
      : (Radio.available && Radio.allowed ? 'Dźwięk wł. (radio niedostępne)' : 'Dźwięk wł.');
    wave.style.display = on ? '' : 'none'; b.classList.remove('hint');
  });
})();

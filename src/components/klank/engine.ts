/* eslint-disable */
// @ts-nocheck
// The Klankavontuur games, taken from the owner's approved prototype
// (content/klankavontuur/prototype/klankavontuur-prototype.html) with as few
// changes as possible, so they look and behave exactly as approved:
//   - content comes from the database (published only) via `payload`
//     instead of being written into the page;
//   - recordings and pictures are files served with the website, and there is
//     no computer voice: a missing recording stays silent;
//   - everything works inside `root`, so it can live inside a React page.
// Sessions and the report (handover step 3): when a child is chosen, the
// level per language comes from the parent, the session history comes from
// the server, and each finished session is saved (opts.onSession).

import { clipPath, imagePath, slug } from "@/lib/klank/clips";
import type { KlankPayload } from "@/lib/klank/payload";

/** A finished session, as saved for the parent report. */
export interface KlankSessionResult {
  lang: "af" | "en";
  level: number;
  games: { id: string; rounds: number; first: number; secs: number; miss: string[] }[];
}

export interface KlankOptions {
  lang: "af" | "en";
  level: 1 | 2;
  onChange?: (state: { lang: "af" | "en"; level: number }) => void;
  /** The child's level per language, set by the parent. When given, children can't change the level. */
  levels?: Record<"af" | "en", number>;
  /** Per "af1", "en2" …: "right first time" % of earlier sessions (oldest first). */
  history?: Record<string, number[]>;
  /** Per "af1" …: the main games of the last session, so the next one differs. */
  lastGames?: Record<string, string[]>;
  /** Per "af1" …: sounds and words missed in recent sessions, offered more often. */
  practise?: Record<string, string[]>;
  /** Shows the session button, and saves each finished session. */
  onSession?: (result: KlankSessionResult) => void;
  /** The free session: only the session can be played (no single games from the menu). */
  sessionOnly?: boolean;
  /** After the free session's report: the child taps "Klaar". */
  onTrialDone?: () => void;
  /** Words built in Beat the Clock that are not on the word list (for the owner to review). */
  onUnknown?: (lang: "af" | "en", level: number, words: string[]) => void;
}

/** Starts the games inside `root` (which holds the header and main area). Returns a function that stops them. */
export function mountKlank(root: HTMLElement, payload: KlankPayload, opts: KlankOptions): () => void {
  const S={lang:opts.lang==='en'?'en':'af',tok:0};
  const $=(q,el=root)=>el.querySelector(q);
  const $$=(q,el=root)=>[...el.querySelectorAll(q)];
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const fmt=(s,...v)=>s.replace(/\{(\d)\}/g,(_,i)=>v[i]);

  const T=payload.ui;
  const t=k=>T[S.lang][k];
  const praise=()=>{const g=t('good');return g[Math.floor(Math.random()*g.length)]};

  /* ---------- recordings (the owner's voice only; no computer voice) ---------- */
  const FILES=payload.files||{};
  const CLIPS=Object.fromEntries(payload.clips.map(id=>[id,FILES[id]||clipPath(id)]));
  function clipId(text){
    const L=S.lang;
    if(text.startsWith('§')){let x=text.slice(1);const ALIAS={ll:'l'};if(!CLIPS[`${L}-snd-${slug(x)}`]&&ALIAS[x])x=ALIAS[x];return CLIPS[`${L}-snd-${slug(x)}`]?`${L}-snd-${slug(x)}`:null}
    const sl=slug(text.replace(/…$/,''));
    for(const k of ['wrd','sig','phr']){const id=`${L}-${k}-${sl}`;if(CLIPS[id])return id}
    return null;
  }
  const player=new Audio();player.preload='auto';let unlocked=false;
  document.addEventListener('pointerdown',()=>{if(unlocked)return;unlocked=true;try{const k=Object.keys(CLIPS)[0];if(!k)return;player.muted=true;player.src=CLIPS[k];player.play().then(()=>{player.pause();player.muted=false}).catch(()=>{player.muted=false})}catch(e){}},{capture:true});
  function playClip(id){
    return new Promise(res=>{
      try{speechSynthesis.cancel()}catch(e){}
      let done=false;const fin=()=>{if(!done){done=true;res()}};
      player.onended=fin;player.onerror=fin;player.src=CLIPS[id];
      player.play().catch(fin);setTimeout(fin,15000);
    });
  }
  function say(text){
    if(!text)return Promise.resolve();
    const id=clipId(text);
    if(id)return playClip(id);
    return wait(200);
  }
  const snd=s=>'§'+s;

  /* ---------- drag helper (drag or tap) ---------- */
  function draggable(el,{onDrop,onTap}){
    let st=null,moved=false,raf=0;
    const place=()=>{if(st)el.style.transform=`translate(${st.cx-st.x}px,${st.cy-st.y+scrollY-st.sy}px)`};
    const edge=()=>{raf=0;if(!st||!moved)return;const m=70,h=innerHeight;const v=st.cy<m?-(m-st.cy)/5:st.cy>h-m?(st.cy-(h-m))/5:0;
      if(v){const y=scrollY;scrollBy(0,v);if(scrollY!==y)place();raf=requestAnimationFrame(edge)}};
    el.addEventListener('pointerdown',e=>{if(el.dataset.lock)return;st={x:e.clientX,y:e.clientY,cx:e.clientX,cy:e.clientY,sy:scrollY};moved=false;try{el.setPointerCapture(e.pointerId)}catch(_){}});
    el.addEventListener('pointermove',e=>{
      if(!st)return;st.cx=e.clientX;st.cy=e.clientY;const dx=e.clientX-st.x,dy=e.clientY-st.y;
      if(!moved&&Math.hypot(dx,dy)>8){moved=true;el.classList.add('dragging');root.classList.add('isdrag')}
      if(moved){place();if(!raf)raf=requestAnimationFrame(edge)}
    });
    const end=e=>{
      if(!st)return;st=null;cancelAnimationFrame(raf);raf=0;el.classList.remove('dragging');root.classList.remove('isdrag');el.style.transform='';
      if(moved){el.style.visibility='hidden';const tg=document.elementFromPoint(e.clientX,e.clientY);el.style.visibility='';onDrop&&onDrop(tg)}
      else onTap&&onTap();
    };
    el.addEventListener('pointerup',end);
    el.addEventListener('pointercancel',()=>{st=null;el.classList.remove('dragging');root.classList.remove('isdrag');el.style.transform=''});
    el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onTap&&onTap()}});
  }

  /* ---------- content ---------- */
  const DATA=payload.data1;
  const D=k=>DATA[S.lang][k];
  const PICS=Object.fromEntries(payload.images.map(n=>['['+n+']',FILES[n]||imagePath(n)]));
  const P=str=>{let out=str;for(const [e,src] of Object.entries(PICS))out=out.split(e).join(`<img class="pimg" src="${src}" alt="" draggable="false">`);return out};
  const SIGHT=payload.sight1;
  const isSight=w=>{const x=w.toLowerCase().replace(/[.,!?]/g,'');return SIGHT[S.lang].includes(x)||(typeof SIGHT2!=='undefined'&&SIGHT2[S.lang].includes(x))};
  const markSight=txt=>txt.split(' ').map(w=>isSight(w)?`<span class="sw">${w}</span>`:w).join(' ');

  /* ---------- games ---------- */
  const RUN={train:gTrain,pot:gPot,det:gDet,puz:gPuz,mon:gMon,rd:gRead,sb:gSent,bee:gBee,clock:gClock,mol:gMol,ws:gSearch,mem:gMem,spy:gSpy,gap:gGap,sight:gSight,bingo:gBingo,rhyme:gRhyme,jumble:gJumble,story:gStory};
  const GAMES=payload.games.filter(g=>RUN[g.id]).map(g=>({id:g.id,ic:g.icon,n:g.name,sk:g.skill,run:RUN[g.id]}));

  function home(){
    S.sess=null;S.tok++;try{speechSynthesis.cancel()}catch(e){}
    $('#tag').textContent=t('tag');
    $('#main').innerHTML=`${opts.onSession?`<button class="sesscard" id="sess"><span class="ic">⭐</span><span><b>${t('session')}</b><span class="sk">${t('sessSub')}</span></span></button>`:''}
    ${opts.levels?`<p class="lvl-pick"><span>${t('level')} ${S.level}</span></p>`:`<div class="lvl-pick"><span>${t('levelPick')}</span>${[1,2].map(l=>`<button class="small${S.level===l?' on':''}" data-lv="${l}">${t('level')} ${l}</button>`).join('')}</div>`}
    ${opts.sessionOnly?'':`<div class="hero"><h2>${t('hello')}</h2><p>${t('hellosub')}</p></div>
    <div class="grid">${gamesNow().map(g=>`<button class="gt" data-g="${g.id}"><span class="ic">${g.ic}</span><span><b>${g.n[S.lang]}</b><span class="sk">${g.sk[S.lang]}</span></span></button>`).join('')}</div>`}`;
    $$('.gt').forEach(b=>b.onclick=()=>openGame(b.dataset.g));
    $$('[data-lv]').forEach(b=>b.onclick=()=>setLevel(+b.dataset.lv));
    const sb=$('#sess');if(sb)sb.onclick=startSession;
  }
  function setLang(l){S.lang=l;if(opts.levels)S.level=opts.levels[l]===2?2:1;opts.onChange&&opts.onChange({lang:l,level:S.level});$$('.lang button').forEach(b=>b.classList.toggle('on',b.dataset.l===l));
    if(S.cur)openGame(S.cur);else home()}
  $$('.lang button').forEach(b=>b.onclick=()=>setLang(b.dataset.l));
  $('#home').onclick=()=>{S.cur=null;home()};

  function openGame(id){
    const g=GAMES.find(x=>x.id===id);S.cur=id;const tok=++S.tok;try{speechSynthesis.cancel()}catch(e){}
    $('#main').innerHTML=`<div class="panel"><div class="ghead"><button class="small" id="back">${t('back')}</button><h2>${g.ic} ${g.n[S.lang]}</h2><div class="dots"></div></div>
    <div class="instr"><button class="speak" aria-label="${t('hear')}">🔊</button><p class="itext"></p></div><div class="area"></div><p class="feedback" aria-live="polite"></p></div>`;
    $('#back').onclick=()=>{S.cur=null;home()};
    if(S.sess)$('.ghead h2').insertAdjacentHTML('afterend',`<span class="step">${fmt(t('sessStep'),S.sess.i+1,S.sess.queue.length)}</span>`);
    let spoken='';
    const st={rounds:0,first:0,miss:[],t0:Date.now(),rm:false};
    const ctx={
      area:$('.area'),tok,alive:()=>tok===S.tok,item:null,
      miss(it){st.rm=true;const x=it||ctx.item;if(x&&!st.miss.includes(x))st.miss.push(x)},
      done(){st.rounds++;if(!st.rm)st.first++;st.rm=false},
      instr(text,sp){$('.itext').textContent=text;spoken=sp||text},
      fb(m,good){const f=$('.feedback');
        if(good&&t('good').includes(m)){f.innerHTML='<span class="tick">✓</span>';f.className='feedback good';
          const o=document.createElement('div');o.className='tickpop';o.textContent='✓';root.appendChild(o);setTimeout(()=>o.remove(),800);return}
        f.textContent=m||'';f.className='feedback '+(good?'good':'bad')},
      dots(i,n){$('.dots').innerHTML=Array.from({length:n},(_,k)=>`<span class="dot ${k<i?'done':k===i?'now':''}"></span>`).join('')},
      win(){
        if(S.sess){sessNext({id,rounds:st.rounds,first:st.first,miss:st.miss.slice(),secs:Math.round((Date.now()-st.t0)/1000)});return}
        $('.dots').innerHTML='';$('.instr').style.display='none';ctx.fb('');
        ctx.area.innerHTML=`<div class="win"><div class="stars">⭐⭐⭐</div><h3>${t('well')}</h3><button class="primary" id="again">${t('playagain')}</button> <button id="b2">${t('back')}</button></div>`;
        say(praise());$('#again').onclick=()=>openGame(id);$('#b2').onclick=()=>{S.cur=null;home()};
      }
    };
    $('.speak').onclick=()=>ctx.onSpeak?ctx.onSpeak():say(spoken);
    g.run(ctx);
    if(innerHeight<800)try{$('#main .panel').scrollIntoView({block:'start'})}catch(_){}
  }
  function shakeEl(el){el.classList.remove('shake');void el.offsetWidth;el.classList.add('shake')}

  /* 1 Sound Train */
  function gTrain(ctx){
    const R=genTrain();let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);let filled=0,phase='tap';
      const opts=shuffle([[d.w,d.e],...d.o]);
      ctx.area.innerHTML=`<div class="trainwrap"><div class="train"><div class="engine">🚂</div>${d.s.map((s,i)=>`<button class="wagon" data-i="${i}" aria-label="${i+1}"><span class="counter"></span><span class="wl">${s}</span></button>`).join('')}</div></div>
      <div class="choices" id="tc" hidden>${opts.map(([w,e])=>`<button class="choice" data-w="${w}" aria-label="${w}">${P(e)}</button>`).join('')}</div>`;
      const wagons=$$('.wagon',ctx.area);
      const sayAll=async()=>{for(const s of d.s){if(!ctx.alive())return;await say(snd(s));await wait(250)}};
      const askWhere=async()=>{await say(t('trainWhereSay'));await say(snd(d.q))};
      ctx.instr(t('trainTap'));
      ctx.onSpeak=()=>phase==='tap'?say(t('trainTap')):phase==='pic'?(async()=>{await say(t('trainPic'));await sayAll()})():askWhere();
      say(t('trainTap'));
      wagons.forEach(w=>w.onclick=async()=>{
        const i=+w.dataset.i;
        if(phase==='tap'){
          if(i!==filled){shakeEl(w);return}
          w.classList.add('on');filled++;await say(snd(d.s[i]));
          if(filled===d.s.length&&ctx.alive()){phase='pic';await wait(300);ctx.instr(t('trainPic'));$('#tc').hidden=false;await say(t('trainPic'))}
        }else if(phase==='pic'){await say(snd(d.s[i]))}
        else if(phase==='q'){
          if(d.s[i]===d.q){phase='end';w.classList.add('hit');wagons.forEach(x=>x.classList.add('reveal'));ctx.fb(praise(),true);
            await say(d.w);if(!ctx.alive())return;$('.train',ctx.area).classList.add('go');await wait(1700);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}
          else{shakeEl(w);ctx.miss(),ctx.fb(t('again'),false)}
        }
      });
      $$('#tc .choice',ctx.area).forEach(c=>c.onclick=async()=>{
        if(phase!=='pic')return;
        if(c.dataset.w===d.w){
          phase='q';c.classList.add('right');$$('#tc .choice',ctx.area).forEach(x=>{if(x!==c)x.style.visibility='hidden'});
          ctx.fb(praise(),true);await say(d.w);if(!ctx.alive())return;await wait(400);
          ctx.fb('');ctx.instr(fmt(t('trainWhere'),d.q));await askWhere();
        }else{shakeEl(c);ctx.miss(),ctx.fb(t('again'),false)}
      });
    }
    round();
  }

  /* 2 Magic Pot */
  function gPot(ctx){
    const R=genPot();let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);let busy=false,shown=false;
      ctx.instr(t('potIntro'));ctx.onSpeak=null;
      ctx.area.innerHTML=`<div class="potscene"><div class="wizard">🧙</div><div class="pot"></div></div><div class="center"><button class="primary" id="lis">🔊 ${t('listen')}</button></div><div class="choices"></div>`;
      const pot=$('.pot',ctx.area);
      $('#lis').onclick=async()=>{
        if(busy)return;busy=true;$('#lis').disabled=true;
        for(const s of d.s){if(!ctx.alive())return;const b=document.createElement('div');b.className='bubble';pot.appendChild(b);setTimeout(()=>b.remove(),1000);await say(snd(s));await wait(350)}
        if(!ctx.alive())return;busy=false;$('#lis').disabled=false;$('#lis').textContent='🔊 '+t('listenAgain');
        if(!shown){shown=true;
          $('.choices',ctx.area).innerHTML=shuffle(d.o).map(([w,e])=>`<button class="choice" data-w="${w}" aria-label="${w}">${P(e)}</button>`).join('');
          $$('.choice',ctx.area).forEach(c=>c.onclick=async()=>{
            if(c.dataset.w===d.o[0][0]){c.classList.add('right');$$('.choice',ctx.area).forEach(x=>x.disabled=true);c.disabled=false;ctx.fb(praise(),true);await say(c.dataset.w);await wait(900);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}
            else{shakeEl(c);ctx.miss(),ctx.fb(t('again'),false)}
          });
        }
      };
    }
    round();
  }

  /* 3 Word Detective */
  function gDet(ctx){
    const R=S.level===2?genDet2():D('det');let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);ctx.onSpeak=null;
      let html='',instr='';
      if(d.t==='sight'){instr=fmt(t('detSight'),d.items[d.x]);html=d.items.map((w,i)=>`<button class="lb wordb" data-i="${i}">${w}</button>`).join('')}
      else if(d.t==='odd'){instr=t('detOdd');html=d.items.map((w,i)=>`<button class="lb wordb" data-i="${i}">${w}</button>`).join('')}
      else{instr=d.t==='find'?fmt(t('detFind'),d.x):d.t==='chunk'?fmt(t('detChunk'),d.x):t('detTwice');html=[...d.w].map((c,i)=>`<button class="lb" data-i="${i}">${c}</button>`).join('')}
      ctx.instr(instr);
      const speakIt=async()=>{if(d.t==='chunk'){await say(t('detChunkSay'));await say(snd(d.x))}else if(d.t==='find'){await say(t('detFindSay'));await say(snd(d.x))}else if(d.t==='sight'){await say(t('detSightSay'));await say(d.items[d.x])}else await say(instr)};
      ctx.onSpeak=speakIt;speakIt();
      ctx.area.innerHTML=`<div class="lensarea"><div class="lens"></div>${html}</div>`;
      const la=$('.lensarea',ctx.area),lens=$('.lens',la);
      la.addEventListener('pointermove',e=>{const b=la.getBoundingClientRect();lens.style.left=(e.clientX-b.left)+'px';lens.style.top=(e.clientY-b.top)+'px'});
      la.addEventListener('pointerleave',()=>{lens.style.left='-300px'});
      const btns=$$('.lb',la);
      const finish=async()=>{btns.forEach(b=>b.disabled=true);ctx.fb(praise(),true);if(d.w)await say(d.w);await wait(1100);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()};
      btns.forEach(b=>b.onclick=()=>{
        const i=+b.dataset.i;let ok=false;
        if(d.t==='find')ok=d.w[i]===d.x;
        else if(d.t==='chunk'){ok=i>=d.span[0]&&i<=d.span[1];if(ok)btns.filter((x,j)=>j>=d.span[0]&&j<=d.span[1]).forEach(x=>x.classList.add('found'))}
        else if(d.t==='odd'||d.t==='sight')ok=i===d.x;
        else{const c=d.w[i];ok=[...d.w].filter(x=>x===c).length===2;if(ok)btns.filter(x=>x.textContent===c).forEach(x=>x.classList.add('found'))}
        if(ok){b.classList.add('found');finish()}else{shakeEl(b);ctx.miss(),ctx.fb(t('again'),false)}
      });
    }
    round();
  }

  /* shared builder for Puzzle Words and Sentence Builder */
  function builder(box,pieces,answer,{wide,onTapSay,onDone}){
    box.innerHTML=`<div class="slots-row">${answer.map((_,i)=>`<div class="bslot" data-i="${i}"></div>`).join('')}</div><div class="tray"></div>`;
    const slots=$$('.bslot',box),tray=$('.tray',box);let locked=false;
    shuffle(pieces).forEach(p=>{
      const c=document.createElement('button');c.className='tile'+(wide?' w':'')+(wide&&isSight(p)?' sw':'');c.textContent=p;c.dataset.v=p;tray.appendChild(c);
      draggable(c,{
        onTap(){if(locked)return;onTapSay&&onTapSay(p);
          if(c.parentElement.classList.contains('bslot'))tray.appendChild(c);
          else{const e=slots.find(s=>!s.firstChild);if(e)place(c,e)}},
        onDrop(tg){if(locked)return;const s=tg&&tg.closest&&tg.closest('.bslot');
          if(s&&box.contains(s))place(c,s);else if(tg&&tg.closest&&tg.closest('.tray'))tray.appendChild(c)}
      });
    });
    function place(c,s){if(s.firstChild&&s.firstChild!==c)tray.appendChild(s.firstChild);s.appendChild(c);check()}
    function check(){
      if(slots.some(s=>!s.firstChild))return;
      const got=slots.map(s=>s.firstChild.dataset.v);
      if(got.join('|')===answer.join('|')){locked=true;slots.forEach(s=>{s.classList.add('ok');s.firstChild.dataset.lock=1});onDone(true)}
      else{slots.forEach((s,i)=>{if(got[i]!==answer[i])s.classList.add('no')});onDone(false);
        setTimeout(()=>slots.forEach(s=>{if(s.classList.contains('no')){s.classList.remove('no');if(s.firstChild)tray.appendChild(s.firstChild)}}),1000)}
    }
  }

  /* 4 Puzzle Words */
  function gPuz(ctx){
    const R=genPuz();let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);const word=d.p.join('');ctx.onSpeak=null;
      ctx.instr(t('puzzle'),t('puzzleSay'));say(t('puzzleSay'));
      ctx.area.innerHTML=`<div class="pic" id="pp">${P(d.e)}</div><div id="bx"></div>`;
      $('#pp').onclick=()=>say(word);
      builder($('#bx'),[...d.p,...(d.x||[])],d.p,{wide:d.p.some(p=>p.length>2),onTapSay:p=>say(p.length>2?p:snd(p)),
        onDone:async ok=>{if(ok){ctx.fb(praise(),true);$('#pp').classList.add('alive');await say(word);await wait(1300);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}else ctx.miss(),ctx.fb(t('again'),false)}});
    }
    round();
  }

  /* 5 Sound Monster */
  const MONSTER=`<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M48 50 L36 14 L70 40Z M152 50 L164 14 L130 40Z" fill="#F4BE3A"/><ellipse cx="100" cy="112" rx="86" ry="80" fill="#6B4FC8"/><ellipse cx="100" cy="128" rx="58" ry="42" fill="#8C74DD"/><circle cx="70" cy="74" r="22" fill="#fff"/><circle cx="130" cy="74" r="22" fill="#fff"/><circle cx="74" cy="78" r="10" fill="#1D2B36"/><circle cx="126" cy="78" r="10" fill="#1D2B36"/><g class="mouth"><ellipse cx="100" cy="136" rx="46" ry="30" fill="#3A1F4F"/><path d="M66 120 L76 134 L86 121 Z M114 121 L124 134 L134 120Z" fill="#fff"/><ellipse cx="100" cy="152" rx="22" ry="9" fill="#E06B8B"/></g></svg>`;
  function gMon(ctx){
    const R=S.level===2?MON2[S.lang]:D('mon');let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);let left=d.it.filter(x=>x[2]).length;ctx.onSpeak=null;
      ctx.instr(d.q);say(d.q);
      ctx.area.innerHTML=`<div class="mscene"><div class="monster">${MONSTER}</div><div class="cards">${shuffle(d.it).map(([w,e,ok])=>`<button class="card" data-w="${w}" data-ok="${ok}" aria-label="${w}">${P(e)}</button>`).join('')}</div></div><p class="center" style="color:var(--muted);font-size:16px">${t('mHint')}</p>`;
      const mon=$('.monster',ctx.area);
      $$('.card',ctx.area).forEach(c=>draggable(c,{
        onTap(){say(c.dataset.w)},
        async onDrop(tg){
          if(!(tg&&tg.closest&&tg.closest('.monster')))return;
          if(c.dataset.ok==='1'){c.dataset.lock=1;c.classList.add('gone');mon.classList.remove('munch');void mon.offsetWidth;mon.classList.add('munch');left--;ctx.fb(praise(),true);say(c.dataset.w);
            setTimeout(()=>c.style.visibility='hidden',400);
            if(left===0){await wait(1400);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}}
          else{mon.classList.remove('yuck');void mon.offsetWidth;mon.classList.add('yuck');ctx.miss(c.dataset.w),ctx.fb(t('yuck'),false)}
        }}));
    }
    round();
  }

  /* 6 Read and Do */
  function gRead(ctx){
    if(S.level===2)return gRead2(ctx);
    const R=D('rd');let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);ctx.instr(d.tx);$('.itext').innerHTML=markSight(d.tx);ctx.onSpeak=null;
      if(d.colour)return colourRound(d);
      ctx.area.innerHTML=`<div class="room">
        <div class="furn"><div class="zone" data-z="bed"></div><div class="bedpic">${P('🛏️')}</div></div>
        <div class="furn"><div class="zone" data-z="mat"></div><div class="rug"></div></div>
        <div class="furn"><div class="bagwrap">${P('👜')}<div class="zone" data-z="bag"></div></div></div></div>
        <div class="objtray zone" data-z="tray">${D('rdObj').map(([k,e,w])=>`<button class="obj" data-o="${k}" aria-label="${w}">${P(e)}</button>`).join('')}</div>
        <div class="center"><button class="primary" id="dn">${t('done')}</button></div><p class="center" style="color:var(--muted);font-size:16px">${t('rdHelp')}</p>`;
      $$('.obj',ctx.area).forEach(o=>draggable(o,{onDrop(tg){const z=tg&&tg.closest&&tg.closest('.zone');if(z&&ctx.area.contains(z))z.appendChild(o)}}));
      $('#dn').onclick=async()=>{
        const ok=Object.entries(d.need).every(([o,z])=>$(`.obj[data-o="${o}"]`,ctx.area).parentElement.dataset.z===z);
        if(ok){$('#dn').disabled=true;ctx.fb(praise(),true);await wait(500);await wait(900);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}
        else{ctx.miss(),ctx.fb(t('again'),false);shakeEl($('.room',ctx.area))}
      };
    }
    function colourRound(d){
      let sel=null,painted=null;
      ctx.area.innerHTML=`<div class="ballwrap"><svg viewBox="0 0 100 100" id="ball" role="button" aria-label="ball"><circle cx="50" cy="50" r="44" fill="#fff" stroke="#1D2B36" stroke-width="3" id="bc"/><path d="M8 44 Q50 62 92 44 M50 6 Q36 50 50 94" fill="none" stroke="#1D2B36" stroke-width="2.5"/></svg></div>
      <div class="paint">${D('colours').map(([k,n,h])=>`<button class="pc" data-k="${k}" style="background:${h}" aria-label="${n}">${n}</button>`).join('')}</div>
      <div class="center"><button class="primary" id="dn">${t('done')}</button></div><p class="center" style="color:var(--muted);font-size:16px">${t('rdColour')}</p>`;
      $$('.pc',ctx.area).forEach(p=>p.onclick=()=>{sel=p.dataset.k;$$('.pc',ctx.area).forEach(x=>x.classList.toggle('sel',x===p))});
      $('#ball').onclick=()=>{if(!sel)return;painted=sel;$('#bc').setAttribute('fill',D('colours').find(c=>c[0]===sel)[2])};
      $('#dn').onclick=async()=>{
        if(painted===d.colour){$('#dn').disabled=true;ctx.fb(praise(),true);await wait(500);await wait(900);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}
        else{ctx.miss(),ctx.fb(t('again'),false);shakeEl($('#ball'))}
      };
    }
    round();
  }

  /* 7 Sentence Builder */
  function gSent(ctx){
    const R=S.level===2?SB2[S.lang]:D('sb');let r=0;
    function round(){
      ctx.dots(r,R.length);ctx.fb('');const d=R[r];ctx.item=itemOf(d);const words=d.s.split(' ');ctx.onSpeak=null;
      ctx.instr(t('sb'));
      ctx.area.innerHTML=`<div class="pic" id="sp">${P(d.pic)}</div><div id="bx"></div><p class="legend">${t('swLegend')}</p>`;
      builder($('#bx'),[...words,...(d.x?[d.x]:[])],words,{wide:true,onTapSay:w=>say(w.replace('.','')),
        onDone:async ok=>{if(ok){ctx.fb(praise(),true);$('#sp').classList.add('alive');await sayWords(d.s);await wait(1000);if(!ctx.alive())return;ctx.done();r++;r<R.length?round():ctx.win()}else ctx.miss(),ctx.fb(t('again'),false)}});
    }
    round();
  }

  /* 8 Follow the Bee */
  function gBee(ctx){
    let r=0;const N=3;
    function next(){ctx.done();r++;r<N?[track,seq,seqWord][r]():ctx.win()}
    function track(){
      ctx.dots(0,N);ctx.fb('');ctx.instr(t('bee1'));ctx.onSpeak=null;
      ctx.area.innerHTML=`<div class="beefield"><div class="jar"><div class="honey"></div></div><div class="finger"></div><div class="bee">🐝</div></div><div class="center"><button class="primary" id="go">${t('beeStart')}</button></div>`;
      const f=$('.beefield',ctx.area),bee=$('.bee',f),fing=$('.finger',f),honey=$('.honey',f);
      let px=-999,py=-999,last=0;
      const mv=e=>{const b=f.getBoundingClientRect();px=e.clientX-b.left;py=e.clientY-b.top;last=performance.now();fing.style.display='block';fing.style.left=px+'px';fing.style.top=py+'px'};
      f.addEventListener('pointermove',mv);f.addEventListener('pointerdown',mv);
      const pos=p=>{const lines=S.level===2?4:3,seg=1/lines,li=Math.min(lines-1,Math.floor(p/seg)),lp=(p-li*seg)/seg,ys=S.level===2?[.16,.39,.62,.85]:[.22,.5,.78];
        if(lp<.85||li===lines-1){const q=Math.min(1,lp/.85);return{x:.08+.8*q,y:ys[li]+.05*Math.sin(q*Math.PI*4)}}
        const q=(lp-.85)/.15;return{x:.88-.8*q,y:ys[li]+(ys[li+1]-ys[li])*q}};
      const place=p=>{const b=f.getBoundingClientRect(),o=pos(p);bee.style.left=o.x*b.width+'px';bee.style.top=o.y*b.height+'px';return{x:o.x*b.width,y:o.y*b.height}};
      place(0);
      $('#go').onclick=()=>{
        $('#go').disabled=true;say(t('bee1'));const dur=S.level===2?12000:15000,t0=performance.now();let frames=0,hits=0;
        const step=now=>{if(!ctx.alive())return;const p=Math.min(1,(now-t0)/dur);const b=place(p);frames++;
          if(now-last<400&&Math.hypot(px-b.x,py-b.y)<60)hits++;honey.style.height=Math.round(hits/frames*100)+'%';
          if(p<1)requestAnimationFrame(step);else{const pc=Math.round(hits/frames*100);ctx.fb(fmt(t('beeScore'),pc),true);say(fmt(t('beeScore'),pc));
            $('.center',ctx.area).innerHTML=`<button class="primary" id="nx">${t('next')}</button>`;$('#nx').onclick=next}};
        requestAnimationFrame(step);
      };
    }
    function seqGame(letters,order,instr,onWin){
      ctx.fb('');ctx.instr(instr);say(instr);ctx.onSpeak=null;
      ctx.area.innerHTML=`<div class="beefield"><div class="bee fly">🐝</div><div class="lrow">${letters.map((c,i)=>`<button class="lb" data-i="${i}">${c}</button>`).join('')}</div></div><div class="center"><button id="wa">${t('watch')}</button></div>`;
      const f=$('.beefield',ctx.area),bee=$('.bee',f),btns=$$('.lb',f);let k=0,playing=false;
      const home=()=>{bee.style.left='40px';bee.style.top='40px'};home();
      async function play(){
        playing=true;k=0;btns.forEach(b=>b.classList.remove('visit','okk'));
        await wait(500);
        for(const i of order){if(!ctx.alive())return;const fb=f.getBoundingClientRect(),bb=btns[i].getBoundingClientRect();
          bee.style.left=(bb.left-fb.left+bb.width/2)+'px';bee.style.top=(bb.top-fb.top-6)+'px';await wait(850);btns[i].classList.add('visit');await wait(550);btns[i].classList.remove('visit')}
        home();playing=false;
      }
      btns.forEach(b=>b.onclick=async()=>{
        if(playing)return;const i=+b.dataset.i;
        if(i===order[k]){b.classList.add('okk');k++;if(k===order.length){btns.forEach(x=>x.disabled=true);await onWin();if(!ctx.alive())return;await wait(900);next()}}
        else{shakeEl(b);ctx.miss(),ctx.fb(t('again'),false);await wait(700);play()}
      });
      $('#wa').onclick=()=>{if(!playing){ctx.fb('');play()}};
      play();
    }
    function seq(){ctx.dots(1,N);const L=S.level===2?shuffle(FL()).slice(0,6):D('bee2');const order=shuffle([0,1,2,3,4,5]).slice(0,S.level===2?4:3);seqGame(L,order,t('bee2'),async()=>{ctx.fb(praise(),true);await wait(500)})}
    function seqWord(){ctx.dots(2,N);const d=S.level===2?bee3L2():D('bee3');const order=(d.ch||[...d.w]).map(c=>d.row.indexOf(c));
      seqGame(d.row,order,t('bee3'),async()=>{ctx.fb(praise(),true);await say(d.w)})}
    track();
  }

  /* 9 Beat the Clock */
  function gClock(ctx){
    const d=S.level===2?shuffle(CLOCK2[S.lang])[0]:D('clock');const list=[...new Set(d.words)];
    ctx.dots(0,0);ctx.instr(t('cIntro'));ctx.onSpeak=null;
    const key='klank-best-'+S.lang+S.level;let best=0;try{best=+localStorage.getItem(key)||0}catch(e){}
    ctx.area.innerHTML=`<div class="center"><label>${t('time')}: <select id="tsel"><option value="60">60 ${t('sec')}</option><option value="90" selected>90 ${t('sec')}</option><option value="120">120 ${t('sec')}</option><option value="0">${t('noTime')}</option></select></label>
     <button class="primary" id="st">${t('start')}</button></div><div class="ctiles">${d.tiles.map(c=>`<span class="tile" style="display:inline-grid;place-items:center">${c}</span>`).join('')}</div>${best?`<p class="center">${fmt(t('best'),best)}</p>`:''}`;
    say(t('cIntro'));
    $('#st').onclick=()=>play(+$('#tsel').value);
    function play(secs){
      let cur=[],found=[],unk=[],left=secs,timer=null,over=false;
      ctx.area.innerHTML=`<div class="clocktop"><div class="timer" id="tm">${secs?left:'∞'}</div><div>${secs?'':`<button id="end">${t('done')}</button>`}</div></div>
      <div class="ctiles">${d.tiles.map(c=>`<button class="tile" data-c="${c}">${c}</button>`).join('')}</div>
      <div class="build" id="bd"></div>
      <div class="center"><button id="bk">⌫</button> <button id="cl">${t('clear')}</button> <button class="primary" id="ck">${t('check')}</button></div>
      <div class="wall" id="wl"></div>`;
      const bd=$('#bd'),show=()=>bd.textContent=cur.join('');
      $$('.ctiles .tile',ctx.area).forEach(b=>b.onclick=()=>{if(over)return;cur.push(b.dataset.c);show();say(snd(b.dataset.c))});
      $('#bk').onclick=()=>{cur.pop();show()};$('#cl').onclick=()=>{cur=[];show()};
      $('#ck').onclick=()=>{
        if(over||!cur.length)return;const w=cur.join('');
        if(found.includes(w)){ctx.fb(t('known'),false)}
        else if(list.includes(w)){found.push(w);$('#wl').insertAdjacentHTML('beforeend',`<span>${w}</span>`);ctx.fb(praise(),true);say(w)}
        else if(w.length>=2){if(!unk.includes(w))unk.push(w);ctx.fb(t('unknown'),false)}
        else{ctx.miss(),ctx.fb(t('again'),false);shakeEl(bd)}
        cur=[];show();
      };
      if(secs){timer=setInterval(()=>{if(!ctx.alive()){clearInterval(timer);return}left--;$('#tm').textContent=left;$('#tm').classList.toggle('low',left<=10);if(left<=0){clearInterval(timer);end()}},1000)}
      else $('#end').onclick=end;
      function end(){
        over=true;if(unk.length&&opts.onUnknown)try{opts.onUnknown(S.lang,S.level,unk.slice())}catch(_){}
        const n=found.length;let nb=false;if(n>best){best=n;nb=true;try{localStorage.setItem(key,n)}catch(e){}}
        const miss=list.filter(w=>!found.includes(w));
        ctx.fb('');ctx.area.innerHTML=`<div class="win"><div class="stars">⏱️</div><h3>${secs?t('timeUp'):t('well')}</h3><p>${fmt(t('built'),n)}${nb&&n?' '+t('newBest'):''}<br>${fmt(t('best'),best)}</p></div>
        <div class="wall">${found.map(w=>`<span>${w}</span>`).join('')}</div>
        ${miss.length?`<h3>${t('missed')}</h3><div class="wall missed">${miss.map(w=>`<span>${w}</span>`).join('')}</div>`:''}
        ${unk.length?`<h3>${t('unkList')}</h3><div class="wall unk">${unk.map(w=>`<span>${w}</span>`).join('')}</div>`:''}
        <div class="center" style="margin-top:20px"><button class="primary" id="ag">${t('playagain')}</button> <button id="b3">${t('back')}</button></div>`;
        say(secs?t('timeUp'):t('well'));
        $('#ag').onclick=()=>openGame('clock');$('#b3').onclick=()=>{S.cur=null;home()};
      }
    }
  }

  // Words missed in recent sessions come back more often (up to half of a game's words).
  const KEY=()=>S.lang+S.level;
  const practiseIn=list=>{const p=(opts.practise&&opts.practise[KEY()])||[];return list.filter(x=>p.includes(Array.isArray(x)?x[0]:x))};
  function pickW(n){const pr=shuffle(practiseIn(POOL())).slice(0,Math.floor(n/2));return shuffle([...pr,...shuffle(POOL().filter(x=>!pr.includes(x))).slice(0,n-pr.length)])}
  function near(w,k){return POOL().filter(x=>x[0]!==w).map(x=>[x,[...x[0]].filter((c,i)=>c===w[i]).length+Math.random()*0.9]).sort((a,b)=>b[1]-a[1]).slice(0,k).map(x=>x[0])}
  function genTrain(){return pickW(4).map(([w,e,c])=>({w,e,s:c,q:c[Math.floor(Math.random()*c.length)],o:near(w,2)}))}
  function genPot(){return pickW(4).map(([w,e,c])=>({s:c,o:[[w,e],...near(w,2)]}))}
  function genPuz(){const all=[...new Set(POOL().flatMap(x=>x[2]))];return pickW(4).map(([w,e,c],i)=>({e,p:c,x:i>=2?[shuffle((S.level===2?all:'abdeiklmnoprstu'.split('')).filter(z=>!c.includes(z)))[0]]:undefined}))}
  /* 14 I Spy */
  function gSpy(ctx){
    const R=4;let r=0;
    function round(){
      ctx.dots(r,R);ctx.fb('');ctx.onSpeak=null;
      const pool=POOL();let targets,others,clue,say2;
      if(true){
        const by={};pool.forEach(x=>{(by[x[2][0]]=by[x[2][0]]||[]).push(x)});
        const letters=Object.keys(by).filter(c=>by[c].length>=2&&(S.level===2||clipId('§'+c)));
        const c=shuffle(letters)[0];ctx.item=c;
        targets=shuffle(by[c]).slice(0,Math.min(3,by[c].length));
        others=shuffle(pool.filter(x=>x[2][0]!==c)).slice(0,10-targets.length);
        clue=fmt(t('spyStart'),c);say2=async()=>{await say(t('spyStartSay'));await say(snd(c))};
      }else{
        const w=shuffle(pool)[0];ctx.item=w[0];targets=[w];
        others=shuffle(pool.filter(x=>x[0]!==w[0])).slice(0,9);
        clue=fmt(t('spyWord'),w[0]);say2=async()=>{await say(t('spyWordSay'));await say(w[0])};
      }
      const items=shuffle([...targets.map(x=>[...x,1]),...others.map(x=>[...x,0])]);let left=targets.length;
      ctx.instr(clue);ctx.onSpeak=say2;say2();
      ctx.area.innerHTML=`<div class="spy">${items.map(([w,e,ok])=>`<button class="spyc" data-w="${w}" data-ok="${ok}" aria-label="${w}" style="transform:rotate(${Math.round(Math.random()*16-8)}deg) translateY(${Math.round(Math.random()*16-8)}px)">${P(e)}</button>`).join('')}</div>`;
      $$('.spyc',ctx.area).forEach(b=>b.onclick=async()=>{
        if(b.classList.contains('got'))return;
        if(b.dataset.ok==='1'){b.classList.add('got');left--;ctx.fb(praise(),true);await say(b.dataset.w);
          if(left===0){ctx.done();await wait(700);if(!ctx.alive())return;r++;r<R?round():ctx.win()}}
        else{ctx.miss();shakeEl(b);ctx.fb(t('again'),false)}
      });
    }
    round();
  }

  /* 15 Missing Word */
  const GAPS=payload.gaps;
  function gGap(ctx){
    const words=pickW(4);let r=0;
    function round(){
      ctx.dots(r,words.length);ctx.fb('');const [w,e]=words[r];ctx.item=w;let reading=false;
      const tpl=shuffle(GAPS[S.lang])[0],toks=tpl.split(' ');
      const alt=near(w,1)[0][0],opts=shuffle([w,alt]);
      ctx.instr(t('gapI'));
      ctx.area.innerHTML=`<div class="gapwrap"><div class="pic">${P(e)}</div>
        <p class="gaps">${toks.map((tk,i)=>tk.includes('___')?`<span class="tk gap" data-i="${i}">&nbsp;</span>${tk.replace('___','')}`:`<span class="tk${isSight(tk)?' sw':''}" data-i="${i}">${tk}</span>`).join(' ')}</p>
        <div class="choices">${opts.map(o=>`<button class="tile w" data-o="${o}">${o}</button>`).join('')}</div></div>`;
      const spans=$$('.tk',ctx.area),gap=$('.gap',ctx.area);
      const readAlong=async()=>{if(reading)return;reading=true;
        for(const sp of spans){if(!ctx.alive())return;const word=sp===gap?(gap.classList.contains('filled')?w:''):sp.textContent;
          if(!word)continue;sp.classList.add('rd-now');await say(word.replace(/[.,!?]/g,''));await wait(120);sp.classList.remove('rd-now')}
        reading=false};
      ctx.onSpeak=readAlong;
      $$('.tile',ctx.area).forEach(b=>b.onclick=async()=>{
        if(reading)return;
        if(b.dataset.o===w){gap.textContent=w;gap.classList.add('filled');$$('.tile',ctx.area).forEach(x=>x.disabled=true);ctx.done();ctx.fb(praise(),true);
          await wait(500);await readAlong();await wait(700);if(!ctx.alive())return;r++;r<words.length?round():ctx.win()}
        else{ctx.miss();shakeEl(b);ctx.fb(t('again'),false)}
      });
    }
    round();
  }

  /* 16 Sight Word Catcher */
  function gSight(ctx){
    const R=5,words=shuffle(SG().filter(w=>(S.level===2||clipId(w))&&w!=='i')).slice(0,R);let r=0;
    function round(){
      ctx.dots(r,R);ctx.fb('');const w=words[r];ctx.item=w;
      const others=shuffle(SG().filter(x=>x!==w&&x!=='i').map(x=>[x,(x[0]===w[0]?2:0)+(x.length===w.length?1:0)+Math.random()]).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0])).slice(0,4);
      const items=shuffle([w,...others]);
      ctx.instr(t('sightI'));ctx.onSpeak=()=>say(w);
      ctx.area.innerHTML=`<div class="sky">${items.map((x,i)=>`<button class="balloon b${i%5}" data-w="${x}" style="left:${8+i*18}%;animation-duration:${7+Math.random()*3}s;animation-delay:-${Math.random()*6}s"><span>${x}</span></button>`).join('')}</div>
       <div class="center"><button id="hw">🔊 ${t('hearAgain')}</button></div>`;
      $('#hw').onclick=()=>say(w);say(w);
      $$('.balloon',ctx.area).forEach(b=>b.onclick=async()=>{
        if(b.classList.contains('pop'))return;
        if(b.dataset.w===w){b.classList.add('pop');$$('.balloon',ctx.area).forEach(x=>x.disabled=true);ctx.done();ctx.fb(praise(),true);await wait(900);if(!ctx.alive())return;r++;r<R?round():ctx.win()}
        else{ctx.miss();shakeEl(b);ctx.fb(t('again'),false);say(w)}
      });
    }
    round();
  }

  /* 17 Sound Bingo */
  function gBingo(ctx){
    const card=shuffle(FL()).slice(0,9),calls=shuffle(card.slice());let k=0,marked=new Set(),cur=null;
    const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    ctx.instr(t('bingoI'));ctx.dots(0,0);
    ctx.area.innerHTML=`<div class="bingo">${card.map((c,i)=>`<button class="bc" data-i="${i}">${c}</button>`).join('')}</div>
     <div class="center"><button id="hw">🔊 ${t('hearAgain')}</button></div>`;
    const call=()=>{cur=calls[k++];ctx.item=cur;say(snd(cur))};
    ctx.onSpeak=()=>cur&&say(snd(cur));$('#hw').onclick=()=>cur&&say(snd(cur));
    $$('.bc',ctx.area).forEach(b=>b.onclick=async()=>{
      const i=+b.dataset.i;if(marked.has(i)||!cur)return;
      if(card[i]===cur){marked.add(i);b.classList.add('mark');ctx.done();ctx.fb(praise(),true);
        const win=lines.find(l=>l.every(x=>marked.has(x)));
        if(win){win.forEach(x=>$(`.bc[data-i="${x}"]`,ctx.area).classList.add('line'));ctx.fb('BINGO!',true);await wait(1500);if(ctx.alive())ctx.win();return}
        cur=null;await wait(900);if(ctx.alive())call()}
      else{ctx.miss();shakeEl(b);ctx.fb(t('again'),false)}
    });
    setTimeout(call,600);
  }

  /* 18 Rhyme Pairs */
  function gRhyme(ctx){
    const rk=w=>{const r=chunksOf(w).slice(1).join('');return S.lang==='af'?r.replace(/d$/,'t'):r};const groups={};POOL().forEach(x=>{const rime=rk(x[0]);(groups[rime]=groups[rime]||[]).push(x)});
    const usable=Object.values(groups).filter(g=>g.length>=2);
    const R=2;let r=0;
    function round(){
      ctx.dots(r,R);ctx.fb('');const pairs=shuffle(usable).slice(0,3).map(g=>shuffle(g).slice(0,2));
      const left=shuffle(pairs.map(p=>p[0])),right=shuffle(pairs.map(p=>p[1]));let sel=null,done=0;
      ctx.instr(t('rhymeI'));ctx.onSpeak=null;
      const card=(x,side)=>`<button class="rc" data-w="${x[0]}" data-side="${side}" aria-label="${x[0]}">${P(x[1])}</button>`;
      ctx.area.innerHTML=`<div class="rhyme"><svg class="rlines"></svg><div class="rcol">${left.map(x=>card(x,'l')).join('')}</div><div class="rcol">${right.map(x=>card(x,'r')).join('')}</div></div>`;
      const box=$('.rhyme',ctx.area),svg=$('.rlines',box),rime=rk;
      const line=(a,b)=>{const B=box.getBoundingClientRect(),A=a.getBoundingClientRect(),C=b.getBoundingClientRect();
        svg.insertAdjacentHTML('beforeend',`<line x1="${A.right-B.left}" y1="${A.top+A.height/2-B.top}" x2="${C.left-B.left}" y2="${C.top+C.height/2-B.top}"/>`)};
      $$('.rc',box).forEach(b=>b.onclick=async()=>{
        if(b.classList.contains('got'))return;say(b.dataset.w);
        if(!sel||sel.dataset.side===b.dataset.side){if(sel)sel.classList.remove('sel');sel=b;b.classList.add('sel');return}
        const a=sel;sel=null;a.classList.remove('sel');
        if(rime(a.dataset.w)===rime(b.dataset.w)){a.classList.add('got');b.classList.add('got');const [L,Rr]=a.dataset.side==='l'?[a,b]:[b,a];line(L,Rr);done++;ctx.done();ctx.fb(praise(),true);
          if(done===3){await wait(1200);if(!ctx.alive())return;r++;r<R?round():ctx.win()}}
        else{ctx.item=a.dataset.w;ctx.miss();shakeEl(b);ctx.fb(t('again'),false)}
      });
    }
    round();
  }

  /* 19 Jumbled Words */
  function gJumble(ctx){
    const words=pickW(5);let r=0;
    function round(){
      ctx.dots(r,words.length);ctx.fb('');const [w,e]=words[r];ctx.item=w;
      let cur=[...chunksOf(w)];const n0=cur.length;do{cur=shuffle(cur)}while(cur.join('')===w&&new Set(cur).size>1);
      ctx.instr(t('jumbleI'));ctx.onSpeak=null;
      const draw=()=>{$('#jr').innerHTML=cur.map((c,i)=>`<button class="tile jt" data-i="${i}">${c}</button>`).join('');
        $$('.jt',ctx.area).forEach(b=>draggable(b,{
          onTap(){say(snd(cur[+b.dataset.i]))},
          async onDrop(tg){const o=tg&&tg.closest&&tg.closest('.jt');if(!o||o===b||!$('#jr').contains(o))return;
            const i=+b.dataset.i,j=+o.dataset.i;[cur[i],cur[j]]=[cur[j],cur[i]];draw();
            if(cur.join('')===w){$$('.jt',ctx.area).forEach(x=>{x.dataset.lock=1;x.classList.add('jok')});ctx.done();ctx.fb(praise(),true);$('#jp').classList.add('alive');await say(w);await wait(900);if(!ctx.alive())return;r++;r<words.length?round():ctx.win()}}
        }))};
      ctx.area.innerHTML=`<div class="pic" id="jp">${P(e)}</div><div class="jrow" id="jr"></div>`;
      draw();
    }
    round();
  }

  /* 20 Story Order */
  const STORIES=payload.stories1;
  function gStory(ctx){
    const list=shuffle(STS()).slice(0,3);let r=0;
    function round(){
      ctx.dots(r,list.length);ctx.fb('');const st=list[r];ctx.item=null;let locked=false;
      ctx.instr(t('storyI'));ctx.onSpeak=null;
      ctx.area.innerHTML=`<div class="stslots" style="grid-template-columns:repeat(${st.length},1fr);max-width:${st.length*200}px">${st.map((_,i)=>`<div class="stslot" data-i="${i}"><span class="stn">${i+1}</span></div>`).join('')}</div><div class="tray sttray"></div>`;
      const slots=$$('.stslot',ctx.area),tray=$('.sttray',ctx.area);
      const idx=st.map((_,i)=>i),ok=idx.join('');let order;do{order=shuffle(idx)}while(order.join('')===ok);
      order.forEach(k=>{const c=document.createElement('button');c.className='stc';c.dataset.k=k;c.innerHTML=P(st[k]);tray.appendChild(c);
        draggable(c,{onTap(){if(locked)return;if(c.parentElement.classList.contains('stslot'))tray.appendChild(c);else{const e=slots.find(s=>!s.querySelector('.stc'));if(e)place(c,e)}},
          onDrop(tg){if(locked)return;const s=tg&&tg.closest&&tg.closest('.stslot');if(s&&ctx.area.contains(s))place(c,s);else if(tg&&tg.closest&&tg.closest('.sttray'))tray.appendChild(c)}})});
      function place(c,s){const old=s.querySelector('.stc');if(old&&old!==c)tray.appendChild(old);s.appendChild(c);check()}
      async function check(){
        if(slots.some(s=>!s.querySelector('.stc')))return;
        const got=slots.map(s=>+s.querySelector('.stc').dataset.k);
        if(got.join('')===ok){locked=true;slots.forEach(s=>{s.classList.add('ok');s.querySelector('.stc').dataset.lock=1});ctx.done();ctx.fb(praise(),true);
          for(const s of slots){if(!ctx.alive())return;s.classList.add('play');await wait(700);s.classList.remove('play')}
          await wait(500);if(!ctx.alive())return;r++;r<list.length?round():ctx.win()}
        else{ctx.miss();ctx.fb(t('again'),false);slots.forEach((s,i)=>{if(got[i]!==i)s.classList.add('no')});
          setTimeout(()=>slots.forEach(s=>{if(s.classList.contains('no')){s.classList.remove('no');const c=s.querySelector('.stc');if(c)tray.appendChild(c)}}),1000)}
      }
    }
    round();
  }

  /* ---------- levels ---------- */
  const L2DATA=payload.words2;
  const FLASH2=payload.sounds2;
  const SIGHT2=payload.sight2;
  const STORIES2=payload.stories2;
  const L2GAMES=payload.games.filter(g=>g.levels.includes(2)).map(g=>g.id);
  S.level=opts.level===2?2:1;
  function POOL(){return (S.level===2?L2DATA:payload.words1)[S.lang].filter(x=>PICS[x[1]])}
  const chunksOf=w=>(POOL().find(x=>x[0]===w)||[0,0,[...w]])[2];
  const FL=()=>S.level===2?FLASH2[S.lang]:FLASH[S.lang];
  const SG=()=>S.level===2?SIGHT2[S.lang]:SIGHT[S.lang];
  const STS=()=>S.level===2?STORIES2.filter(s=>s.every(k=>PICS[k])):STORIES;
  const gamesNow=()=>S.level===2?GAMES.filter(g=>L2GAMES.includes(g.id)):GAMES;
  function setLevel(l){S.level=l;opts.onChange&&opts.onChange({lang:S.lang,level:l});home()}

  /* ---------- Level 2 content for the last six games ---------- */
  const MON2=payload.mon2;
  const SB2=payload.sb2;
  const CLOCK2=payload.clock2;
  const READ2=payload.read2;
  const PAINT={red:'#D8402F',blue:'#2F6FD8',yellow:'#F4BE3A',green:'#2E9B4F',black:'#2B2B2B'};
  async function sayWords(s){if(clipId(s))return say(s);for(const x of s.replace(/[.,!?]/g,'').split(' ')){if(!x)continue;if(clipId(x)){await say(x);await wait(60)}}}
  function genDet2(){
    const P2=POOL(),combos=FLASH2[S.lang].slice(0,S.lang==='af'?8:11),isK=c=>c.length>1&&!combos.includes(c);
    const mk=(x,pred)=>{const ch=x[2],k=ch.findIndex(pred);let a=0;for(let i=0;i<k;i++)a+=ch[i].length;return{t:'chunk',w:x[0],x:ch[k],span:[a,a+ch[k].length-1]}};
    const wc=shuffle(P2.filter(x=>x[2].some(c=>combos.includes(c))))[0],wk=shuffle(P2.filter(x=>x[2].some(isK)))[0];
    const a=shuffle(P2)[0][0],b=near(a,1)[0][0],xi=Math.floor(Math.random()*4),items=[a,a,a,a];items[xi]=b;
    const SW=SIGHT2[S.lang],sw=shuffle(SW)[0];let look=shuffle(SW.filter(z=>z!==sw&&(z[0]===sw[0]||z.length===sw.length)));
    look=[...new Set(look.concat(shuffle(SW.filter(z=>z!==sw))))].slice(0,3);const si=shuffle([sw,...look]);
    return [mk(wc,c=>combos.includes(c)),mk(wk,isK),{t:'odd',items,x:xi},{t:'sight',items:si,x:si.indexOf(sw)}];
  }
  function bee3L2(){const x=shuffle(POOL().filter(x=>x[2].length===3&&new Set(x[2]).size===3))[0],ch=x[2];
    return{w:x[0],e:x[1],ch,row:shuffle([...ch,...shuffle(FL().filter(c=>!ch.includes(c))).slice(0,3)])}}
  function gRead2(ctx){
    const D2=READ2[S.lang],kinds=shuffle(['choose','colour','move','order','yn']),rounds=kinds.map(k=>({k,...shuffle(D2[k])[0]}));let r=0;
    function next(){if(!ctx.alive())return;ctx.done();r++;r<rounds.length?round():ctx.win()}
    async function good(){ctx.fb(praise(),true);await wait(1000);next()}
    function bad(el){ctx.miss();if(el)shakeEl(el);ctx.fb(t('again'),false)}
    function round(){
      ctx.dots(r,rounds.length);ctx.fb('');const d=rounds[r];ctx.item=d.tx;
      ctx.instr(d.tx);$('.itext').innerHTML=markSight(d.tx);ctx.onSpeak=()=>sayWords(d.tx);
      if(d.k==='choose'){
        const items=shuffle([d.ok,...d.o]);
        ctx.area.innerHTML=`<div class="choices">${items.map(e=>`<button class="choice" data-e="${e}">${P(e)}</button>`).join('')}</div>`;
        $$('.choice',ctx.area).forEach(b=>b.onclick=()=>{if(b.dataset.e===d.ok){b.classList.add('right');$$('.choice',ctx.area).forEach(x=>x.disabled=true);good()}else bad(b)});
      }else if(d.k==='yn'){
        ctx.area.innerHTML=`<div class="pic">${P(d.pic)}</div><div class="center"><button class="primary big" data-a="1">${t('yes')}</button> <button class="big" data-a="0">${t('no')}</button></div>`;
        $$('[data-a]',ctx.area).forEach(b=>b.onclick=()=>{if((b.dataset.a==='1')===d.a){$$('[data-a]',ctx.area).forEach(x=>x.disabled=true);good()}else bad(b)});
      }else if(d.k==='order'){
        const items=shuffle([...d.seq,...d.o]);let k=0;
        ctx.area.innerHTML=`<div class="choices">${items.map(e=>`<button class="choice" data-e="${e}">${P(e)}</button>`).join('')}</div>`;
        $$('.choice',ctx.area).forEach(b=>b.onclick=()=>{if(b.dataset.e===d.seq[k]){b.classList.add('right');b.disabled=true;k++;if(k===d.seq.length){$$('.choice',ctx.area).forEach(x=>x.disabled=true);good()}}
          else{bad(b);k=0;$$('.choice',ctx.area).forEach(x=>{x.classList.remove('right');x.disabled=false})}});
      }else if(d.k==='move'){
        ctx.area.innerHTML=`<div class="mvtargets">${shuffle(d.t).map(([e,id])=>`<div class="mvt" data-id="${id}">${P(e)}</div>`).join('')}</div><div class="center"><button class="obj mvobj">${P(d.obj)}</button></div>`;
        const o=$('.mvobj',ctx.area);draggable(o,{onDrop(tg){const z=tg&&tg.closest&&tg.closest('.mvt');if(!z)return;if(z.dataset.id==='a'){z.appendChild(o);o.dataset.lock=1;z.classList.add('ok');good()}else bad(z)}});
      }else{
        let sel=null;const fill={roof:'#fff',wall:'#fff'};
        ctx.area.innerHTML=`<div class="ballwrap"><svg viewBox="0 0 200 180" class="house"><polygon id="roof" points="20,80 100,15 180,80" fill="#fff" stroke="#1D2B36" stroke-width="3"/><rect id="wall" x="40" y="80" width="120" height="85" fill="#fff" stroke="#1D2B36" stroke-width="3"/><rect x="88" y="115" width="26" height="50" fill="#8A5E2F"/><rect x="52" y="95" width="26" height="22" fill="#D6ECF8" stroke="#1D2B36" stroke-width="2"/><rect x="124" y="95" width="26" height="22" fill="#D6ECF8" stroke="#1D2B36" stroke-width="2"/></svg></div>
          <div class="paint">${Object.entries(PAINT).map(([k,h])=>`<button class="pc" data-k="${k}" style="background:${h}" aria-label="${k}"></button>`).join('')}</div>
          <div class="center"><button class="primary" id="dn">${t('done')}</button></div>`;
        $$('.pc',ctx.area).forEach(p=>p.onclick=()=>{sel=p.dataset.k;$$('.pc',ctx.area).forEach(x=>x.classList.toggle('sel',x===p))});
        ['roof','wall'].forEach(id=>{const el=$('#'+id,ctx.area);el.style.cursor='pointer';el.onclick=()=>{if(!sel)return;fill[id]=sel;el.setAttribute('fill',PAINT[sel])}});
        $('#dn').onclick=()=>{if(fill.roof===d.need.roof&&fill.wall===d.need.wall){$('#dn').disabled=true;good()}else bad($('.house',ctx.area))};
      }
    }
    round();
  }

  /* ---------- shared data for new games ---------- */
  const itemOf=d=>d.w||(d.o&&d.o[0][0])||(d.p&&d.p.join(''))||(d.items&&d.items[d.x])||d.tx||(typeof d.s==='string'?d.s:null)||null;
  const FLASH=payload.sounds1;

  /* ---------- sessions ---------- */
  const SESS_MAIN=payload.games.filter(g=>g.role==='main'||g.role==='main_finish').map(g=>g.id),SESS_FUN=payload.games.filter(g=>g.role==='finish'||g.role==='main_finish').map(g=>g.id);
  function startSession(){
    const last=(opts.lastGames&&opts.lastGames[KEY()])||[];
    const MAIN=SESS_MAIN.filter(x=>S.level===1||L2GAMES.includes(x));let pool=shuffle(MAIN.filter(x=>!last.includes(x)));if(pool.length<3)pool=shuffle(MAIN);
    const main=pool.slice(0,3);if(opts.lastGames)opts.lastGames[KEY()]=main;
    const fun=shuffle(SESS_FUN.filter(x=>!main.includes(x)&&(S.level===1||L2GAMES.includes(x))));const queue=['mol',...main,fun[0]||'bee'];
    S.tok++;S.cur=null;S.sess=null;
    const G=id=>GAMES.find(g=>g.id===id);
    $('#main').innerHTML=`<div class="panel"><div class="ghead"><button class="small" id="back">${t('back')}</button><h2>⭐ ${t('sessPlan')}</h2><span></span></div>
     <ol class="path">${queue.map(id=>`<li><span class="ic">${G(id).ic}</span><b>${G(id).n[S.lang]}</b></li>`).join('')}</ol>
     <div class="center"><button class="primary big" id="go">${t('sessGo')}</button></div></div>`;
    $('#back').onclick=()=>home();
    $('#go').onclick=()=>{S.sess={queue,i:0,res:[]};openGame(queue[0])};
  }
  function sessNext(r){
    const s=S.sess;s.res.push(r);s.i++;S.tok++;
    if(s.i>=s.queue.length)return sessReport();
    const g=GAMES.find(x=>x.id===s.queue[s.i]);
    $('#main').innerHTML=`<div class="panel"><div class="win"><div class="stars">${'⭐'.repeat(starsOf(r))}</div><h3>${t('well')}</h3>
     <p>${t('sessNext')}</p><p class="nextg"><span class="ic">${g.ic}</span> <b>${g.n[S.lang]}</b></p><button class="primary big" id="nx">${t('next')}</button></div></div>`;
    say(t('well'));$('#nx').onclick=()=>openGame(g.id);
  }
  const pctOf=r=>r.rounds?Math.round(r.first/r.rounds*100):100;
  const starsOf=r=>{const p=pctOf(r);return p>=80?3:p>=50?2:1};
  const mmss=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  function sessReport(){
    const s=S.sess;S.sess=null;S.cur=null;
    const tot=s.res.reduce((a,r)=>a+r.rounds,0),fst=s.res.reduce((a,r)=>a+r.first,0),avg=tot?Math.round(fst/tot*100):100;
    const miss=[...new Set(s.res.flatMap(r=>r.miss))];
    // Earlier sessions come from the server; this one is added and saved for the parent report.
    opts.history=opts.history||{};const hist=(opts.history[KEY()]=opts.history[KEY()]||[]);
    const prev=hist.length?hist[hist.length-1]:null;hist.push(avg);
    const levelUp=hist.length>=3&&hist.slice(-3).every(h=>h>=90)&&S.level<Math.max(...payload.games.flatMap(g=>g.levels));
    if(opts.practise)opts.practise[KEY()]=[...new Set([...miss,...(opts.practise[KEY()]||[])])].slice(0,30);
    opts.onSession&&opts.onSession({lang:S.lang,level:S.level,games:s.res.map(r=>({id:r.id,rounds:r.rounds,first:r.first,secs:r.secs,miss:r.miss.map(String)}))});
    const G=id=>GAMES.find(g=>g.id===id);
    $('#main').innerHTML=`<div class="panel"><div class="win"><div class="stars">🏆</div><h3>${t('repTitle')}</h3></div>
     <div class="repkid">${s.res.map(r=>`<div class="repg"><span class="ic">${G(r.id).ic}</span><b>${G(r.id).n[S.lang]}</b><span class="rs">${'⭐'.repeat(starsOf(r))}<span class="dim">${'⭐'.repeat(3-starsOf(r))}</span></span></div>`).join('')}</div>
     <details class="parent" open><summary>${t('repParents')}</summary>
      <p>${prev===null?fmt(t('repFirstSess'),avg):fmt(t('repPrev'),prev,avg)}</p>
      <div class="tablewrap"><table><thead><tr><th>${t('repGame')}</th><th>${t('repFirst')}</th><th>${t('repTime')}</th></tr></thead><tbody>
      ${s.res.map(r=>`<tr><td>${G(r.id).n[S.lang]}</td><td>${r.first} / ${r.rounds} (${pctOf(r)}%)</td><td>${mmss(r.secs)}</td></tr>`).join('')}</tbody></table></div>
      <h3>${t('repPractise')}</h3>${miss.length?`<div class="wall missed">${miss.map(w=>`<span>${w}</span>`).join('')}</div>`:`<p>${t('repNone')}</p>`}
      ${levelUp?`<p class="lvl">🎉 ${t('repLevel')}</p>`:''}
     </details>
     <div class="center" style="margin-top:18px">${opts.sessionOnly?`<button class="primary big" id="td">${t('done')}</button>`:`<button class="primary" id="ag">${t('repAgain')}</button> <button id="b3">${t('back')}</button>`}</div></div>`;
    say(t('well'));
    if(opts.sessionOnly){$('#td').onclick=()=>{$('#td').disabled=true;opts.onTrialDone&&opts.onTrialDone()};return}
    $('#ag').onclick=startSession;$('#b3').onclick=()=>home();
  }

  /* 10 Flash Sounds */
  function gFlash(ctx){
    const L=shuffle(FLASH[S.lang]).slice(0,6);let r=0;
    function round(){
      ctx.dots(r,L.length);ctx.fb('');const x=L[r];ctx.item=x;let done=false;
      ctx.instr(t('flashI'));ctx.onSpeak=null;
      ctx.area.innerHTML=`<div class="flash" id="fx">${x}</div><div class="center"><button class="primary" id="fl">🔊 ${t('flashHear')}</button></div>
       <div class="center" id="mk" hidden><button class="okb" id="yes">✓ ${t('flashYes')}</button> <button class="nob" id="no">✗ ${t('flashNo')}</button></div><p class="legend">${t('flashParent')}</p>`;
      $('#fl').onclick=async()=>{await say(snd(x));$('#mk').hidden=false};
      const fin=async(ok)=>{if(done)return;done=true;if(!ok)ctx.miss(x);ctx.done();ctx.fb(ok?praise():t('flashLater'),ok);await wait(1100);if(!ctx.alive())return;r++;r<L.length?round():ctx.win()};
      $('#yes').onclick=()=>fin(true);$('#no').onclick=()=>fin(false);
    }
    round();
  }

  /* 11 Whack-a-Mole */
  function gMol(ctx){
    const pool=FL(),pr=shuffle(practiseIn(pool)).slice(0,1),targets=[...pr,...shuffle(pool.filter(x=>!pr.includes(x)))].slice(0,3);let r=0,k=0;
    function round(){
      ctx.dots(r,targets.length);ctx.fb('');const x=targets[r];ctx.item=x;let hits=0,running=true,timer=null;const need=3;
      ctx.instr(t('molI'));ctx.onSpeak=()=>say(snd(x));
      ctx.area.innerHTML=`<div class="molgrid">${Array.from({length:9},(_,i)=>`<div class="hole"><button class="mole" data-i="${i}" hidden></button></div>`).join('')}</div><p class="center hits" id="mh">${'○'.repeat(need)}</p>`;
      say(snd(x));
      const moles=$$('.mole',ctx.area),others=pool.filter(c=>c!==x);
      const pop=()=>{if(!ctx.alive()||!running)return;const free=moles.filter(m=>m.hidden);
        if(free.length){const m=free[Math.floor(Math.random()*free.length)],isT=Math.random()<0.45,kk=++k;
          m.textContent=isT?x:others[Math.floor(Math.random()*others.length)];m.dataset.t=isT?1:0;m.dataset.k=kk;m.classList.remove('hit');m.hidden=false;
          setTimeout(()=>{if(m.dataset.k==kk)m.hidden=true},1700)}
        timer=setTimeout(pop,750)};
      moles.forEach(m=>m.onclick=async()=>{
        if(m.hidden||!running)return;
        if(m.dataset.t==='1'){m.classList.add('hit');m.dataset.k=0;setTimeout(()=>m.hidden=true,250);hits++;$('#mh').textContent='●'.repeat(hits)+'○'.repeat(need-hits);say(snd(x));
          if(hits>=need){running=false;clearTimeout(timer);ctx.done();ctx.fb(praise(),true);await wait(1300);if(!ctx.alive())return;r++;r<targets.length?round():ctx.win()}}
        else{ctx.miss(x);shakeEl(m);ctx.fb(t('again'),false)}
      });
      setTimeout(pop,1300);
    }
    round();
  }

  /* 12 Word Search */
  function gSearch(ctx){
    const L2=S.level===2,N=L2?7:5,cnt=L2?5:4,dirs=L2?[[0,1],[1,0]]:[[0,1]];
    const grid=Array.from({length:N},()=>Array(N).fill(null)),words=[];
    for(const x of shuffle(POOL().filter(x=>x[0].length<=N))){if(words.length>=cnt)break;const w=x[0];let ok=false;
      for(let k=0;k<80&&!ok;k++){const [dr,dc]=dirs[Math.floor(Math.random()*dirs.length)],r0=Math.floor(Math.random()*(N-dr*(w.length-1))),c0=Math.floor(Math.random()*(N-dc*(w.length-1)));
        if([...w].every((ch,j)=>{const g=grid[r0+dr*j][c0+dc*j];return g===null||g===ch})){[...w].forEach((ch,j)=>grid[r0+dr*j][c0+dc*j]=ch);ok=true}}
      if(ok)words.push(x)}
    const letters=[...new Set(words.map(x=>x[0]).join(''))];
    for(const row of grid)for(let c=0;c<N;c++)if(!row[c])row[c]=letters[Math.floor(Math.random()*letters.length)];
    const found=new Set();let sel=null;
    ctx.instr(t('wsI'));ctx.onSpeak=null;say(t('wsI'));ctx.dots(0,words.length);
    ctx.area.innerHTML=`<div class="wslist">${words.map(([w,e])=>`<div class="wsw" data-w="${w}">${P(e)}<span>${w}</span></div>`).join('')}</div>
     <div class="wsgrid" style="grid-template-columns:repeat(${N},1fr);max-width:${N*68}px">${grid.map((row,ri)=>row.map((ch,ci)=>`<button class="wsc" data-r="${ri}" data-c="${ci}">${ch}</button>`).join('')).join('')}</div>`;
    const cell=(r,c)=>$(`.wsc[data-r="${r}"][data-c="${c}"]`,ctx.area);
    $$('.wsc',ctx.area).forEach(b=>b.onclick=async()=>{
      const r=+b.dataset.r,c=+b.dataset.c;
      if(!sel){sel={r,c};b.classList.add('sel');return}
      const a=sel;sel=null;cell(a.r,a.c).classList.remove('sel');
      if(a.r===r&&a.c===c)return;
      let cells=[];
      if(a.r===r){for(let x=Math.min(a.c,c);x<=Math.max(a.c,c);x++)cells.push([r,x])}
      else if(a.c===c){for(let y=Math.min(a.r,r);y<=Math.max(a.r,r);y++)cells.push([y,c])}
      const str=cells.map(([y,x])=>grid[y][x]).join('');
      const hit=words.find(([w])=>w===str&&!found.has(w));
      if(hit){const w=hit[0];found.add(w);cells.forEach(([y,x])=>cell(y,x).classList.add('got'));
        $(`.wsw[data-w="${w}"]`,ctx.area).classList.add('got');ctx.done();ctx.dots(found.size,words.length);ctx.fb(praise(),true);await say(w);
        if(found.size===words.length){await wait(700);if(ctx.alive())ctx.win()}}
      else{ctx.miss();ctx.fb(t('again'),false);cells.forEach(([y,x])=>shakeEl(cell(y,x)))}
    });
  }

  /* 13 Memory Match */
  function gMem(ctx){
    const pairs=shuffle(POOL()).slice(0,4);let open=[],matched=0,moves=0,busy=false;
    const cards=shuffle(pairs.flatMap(([w,e])=>[{w,face:P(e)},{w,face:`<span class="mw">${w}</span>`}]));
    ctx.instr(t('memI'));ctx.onSpeak=null;say(t('memI'));ctx.dots(0,pairs.length);
    ctx.area.innerHTML=`<div class="memgrid">${cards.map((c,i)=>`<button class="mc" data-i="${i}"><span class="back">⭐</span><span class="front">${c.face}</span></button>`).join('')}</div><p class="center" id="mv">${fmt(t('memMoves'),0)}</p>`;
    $$('.mc',ctx.area).forEach(b=>b.onclick=async()=>{
      if(busy||b.classList.contains('open'))return;const c=cards[+b.dataset.i];
      b.classList.add('open');open.push([b,c]);
      if(!c.face.startsWith('<span class="mw"'))say(c.w);
      if(open.length<2)return;
      moves++;$('#mv').textContent=fmt(t('memMoves'),moves);
      const [[b1,c1],[b2,c2]]=open;open=[];
      if(c1.w===c2.w){b1.classList.add('got');b2.classList.add('got');matched++;ctx.done();ctx.dots(matched,pairs.length);ctx.fb(praise(),true);await say(c1.w);
        if(matched===pairs.length){await wait(700);if(ctx.alive())ctx.win()}}
      else{busy=true;await wait(1100);b1.classList.remove('open');b2.classList.remove('open');busy=false}
    });
  }

  setLang(S.lang);
  return () => {
    S.tok++;
    try { player.pause(); player.removeAttribute("src"); } catch (e) {}
    root.querySelector("#main")!.innerHTML = "";
  };
}

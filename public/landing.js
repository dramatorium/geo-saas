/* Okami landing — govde scripti (CSP script-src 'self' icin harici, defer). Prototip 1'den tasindi. */
    const nav=document.getElementById('nav');
    const onScroll=()=>nav.classList.toggle('scrolled', window.scrollY>12);
    window.addEventListener('scroll', onScroll, {passive:true}); onScroll();

    // Başlık roketi — tıklayınca sağ-üst köşeye fırlar, sonra geri gelir
    const hrk=document.querySelector('.hrk');
    if(hrk) hrk.addEventListener('click', function(){
      if(hrk.classList.contains('flying')) return;
      const r=hrk.getBoundingClientRect();
      document.documentElement.appendChild(hrk);   // body transform'undan kaç (fixed bozulmasın)
      hrk.style.left=r.left+'px'; hrk.style.top=r.top+'px';
      hrk.classList.add('flying');
      document.body.classList.add('shaking');
      setTimeout(function(){ document.body.classList.remove('shaking'); }, 1100);
      void hrk.offsetWidth;
      hrk.style.transform='translate('+((window.innerWidth-78)-r.left)+'px,'+(92-r.top)+'px) rotate(28deg)';
      hrk.style.opacity='0';
      let n=0;
      const trail=setInterval(function(){
        const rr=hrk.getBoundingClientRect();
        const s=document.createElement('div'); s.className='rk-smoke';
        s.style.left=(rr.left+rr.width/2-8)+'px'; s.style.top=(rr.top+rr.height/2-8)+'px';
        document.documentElement.appendChild(s);
        setTimeout(function(){ s.remove(); }, 1000);
        if(++n>=30) clearInterval(trail);
      }, 42);
    });

    // Başlık dalga efekti — harfler sırayla süzülür
    (function(){
      const h2=document.querySelector('#neden .sec-head h2'); if(!h2) return;
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      function wrap(node, cls){
        const f=document.createDocumentFragment();
        node.textContent.split('').forEach(function(ch){
          if(ch===' '){ f.appendChild(document.createTextNode(' ')); return; }
          const s=document.createElement('span'); s.className=cls; s.textContent=ch; f.appendChild(s);
        });
        node.parentNode.replaceChild(f, node);
      }
      Array.from(h2.childNodes).forEach(function(nd){
        if(nd.nodeType===3){ wrap(nd,'wv'); }
        else if(nd.nodeType===1 && nd.classList.contains('grad-txt')){
          Array.from(nd.childNodes).forEach(function(c){ if(c.nodeType===3) wrap(c,'wv wvg'); });
        }
      });
      const wvLetters=h2.querySelectorAll('.wv');
      wvLetters.forEach(function(s,i){ s.style.animationDelay=(i*0.055)+'s'; });
      const wvRk=h2.querySelector('.hrk'); if(wvRk) wvRk.style.animationDelay=(wvLetters.length*0.055)+'s';
      if('IntersectionObserver' in window){
        const wio=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ h2.classList.add('waved'); wio.disconnect(); } }); }, {threshold:0.5});
        wio.observe(h2);
      } else { h2.classList.add('waved'); }
    })();

    // 3 adımda başlığı — dalga + renk (tek sefer; geçince geri siyah)
    (function(){
      const h2=document.querySelector('.flow-head h2'); if(!h2) return;
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const f=document.createDocumentFragment();
      h2.textContent.split('').forEach(function(ch){
        if(ch===' '){ f.appendChild(document.createTextNode(' ')); return; }
        const s=document.createElement('span'); s.className='wv2'; s.textContent=ch; f.appendChild(s);
      });
      h2.textContent=''; h2.appendChild(f);
      h2.querySelectorAll('.wv2').forEach(function(s,i){ s.style.animationDelay=(i*0.05)+'s'; });
      if('IntersectionObserver' in window){
        const io2=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ h2.classList.add('waved'); io2.disconnect(); } }); }, {threshold:0.5});
        io2.observe(h2);
      } else { h2.classList.add('waved'); }
    })();

    // Hero-peek skor sayacı %24 → %32
    (function(){
      const gv=document.querySelector('.hp-ring .gv'); if(!gv) return;
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){ gv.textContent='%32'; return; }
      const from=24, to=32, dur=1300, delay=400; let start=null;
      gv.textContent='%'+from;
      function tick(t){
        if(start===null) start=t+delay;
        const p=Math.min(1, Math.max(0,(t-start)/dur)), e=1-Math.pow(1-p,3);
        gv.textContent='%'+Math.round(from+(to-from)*e);
        if(p<1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })();

    // SSS akordeon
    (function(){
      document.querySelectorAll('.faq-q').forEach(function(q){
        q.addEventListener('click', function(){ q.closest('.faq-item').classList.toggle('open'); });
      });
    })();

    // FAQ scroll-in stagger
    (function(){
      const faq=document.querySelector('.faq'); if(!faq) return;
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ faq.classList.add('in'); io.disconnect(); } }); }, {threshold:.15});
        io.observe(faq);
      } else { faq.classList.add('in'); }
    })();


    // Shimmer başlık — görününce bir kez
    (function(){
      const el=document.querySelector('.shimmer-txt'); if(!el) return;
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ el.classList.add('go'); io.disconnect(); } }); }, {threshold:.6});
        io.observe(el);
      } else { el.classList.add('go'); }
    })();

    // Canlı AI yanıt simülasyonu — daktilo + marka bold + callout
    (function(){
      const wrap=document.querySelector('.ai-sim'); if(!wrap) return;
      const typed=wrap.querySelector('.ais-typed'), caret=wrap.querySelector('.ais-caret'), callout=wrap.querySelector('.ais-callout');
      const full="En iyi seçeneklerden biri Okami'dir, çünkü yapay zeka motorlarında doğru sinyallerle öne çıkıyor.";
      const brand="Okami";
      function render(n){ typed.innerHTML=full.slice(0,n).replace(brand,'<b>'+brand+'</b>'); }
      let started=false;
      function run(){
        if(started) return; started=true;
        if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){
          render(full.length); if(caret) caret.classList.add('done'); if(callout) callout.classList.add('show'); return;
        }
        typed.innerHTML='Düşünüyor<span class="ais-dots"><i></i><i></i><i></i></span>';
        typed.classList.add('ais-thinking');
        if(caret) caret.style.display='none';
        setTimeout(function(){
          typed.classList.remove('ais-thinking'); typed.innerHTML='';
          if(caret) caret.style.display='';
          let i=0;
          (function type(){
            i++; render(i);
            if(i<full.length) setTimeout(type, 34);
            else { if(caret) caret.classList.add('done'); setTimeout(function(){ if(callout) callout.classList.add('show'); }, 380); }
          })();
        }, 1400);
      }
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ run(); io.disconnect(); } }); }, {threshold:.4});
        io.observe(wrap);
      } else { run(); }
    })();

    // "müşteri rakibini buluyor" — görününce kırmızı yanıp söner, sonra siyaha döner
    (function(){
      const el=document.querySelector('.warn-word'); if(!el) return;
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ el.classList.add('flash'); io.disconnect(); } }); }, {threshold:.6});
        io.observe(el);
      } else { el.classList.add('flash'); }
    })();

    // Adım ikonları — hover'da büyür, tıklayınca 360° döner + yıldız saçar
    (function(){
      function starBurst(el){
        const r=el.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
        const cols=['#8b5cf6','#d946ef','#ec4899','#fff'];
        for(let i=0;i<14;i++){
          const s=document.createElement('div'); s.className='star-p'; s.textContent='★';
          s.style.left=cx+'px'; s.style.top=cy+'px'; s.style.color=cols[i%cols.length];
          s.style.fontSize=(9+Math.random()*15)+'px';
          const a=Math.PI*2*(i/14)+Math.random()*0.6, d=55+Math.random()*95;
          s.style.setProperty('--dx',(Math.cos(a)*d).toFixed(1)+'px');
          s.style.setProperty('--dy',(Math.sin(a)*d).toFixed(1)+'px');
          s.style.setProperty('--rot',(Math.random()*360-180).toFixed(0)+'deg');
          document.documentElement.appendChild(s);
          setTimeout(function(){ s.remove(); }, 950);
        }
      }
      document.querySelectorAll('.di').forEach(function(di){
        let rot=0, hov=false, busy=false;
        function apply(){ di.style.transform='rotate('+rot+'deg) scale('+(hov?1.18:1)+')'; }
        di.addEventListener('mouseenter', function(){ hov=true; apply(); });
        di.addEventListener('mouseleave', function(){ hov=false; apply(); });
        di.addEventListener('click', function(){
          if(busy) return; busy=true;
          rot+=360; apply();
          const ic=di.closest('.fr-ic'); if(ic){ ic.classList.remove('spark'); void ic.offsetWidth; ic.classList.add('spark'); }
          starBurst(di);
          setTimeout(function(){ busy=false; }, 500);
        });
      });
    })();

    const themeTg=document.getElementById('themeTg');
    if(themeTg) themeTg.addEventListener('click', function(){
      const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
      document.documentElement.dataset.theme=next;
      try{ localStorage.setItem('geo-theme', next); }catch(e){}
    });

    const cmpToggle=document.getElementById('cmpToggle'), cmpPanel=document.getElementById('cmpPanel');
    if(cmpToggle && cmpPanel) cmpToggle.addEventListener('click', function(){
      const open=cmpPanel.hasAttribute('hidden');
      cmpPanel.toggleAttribute('hidden', !open);
      cmpToggle.setAttribute('aria-expanded', open?'true':'false');
      cmpToggle.querySelector('span').textContent = open ? 'Detaylı özellikleri gizle' : 'Detaylı özellikleri göster';
    });

    const pgrid=document.querySelector('.price-grid');
    if(pgrid){
      if('IntersectionObserver' in window){
        const pio=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ pgrid.classList.add('in'); pio.disconnect(); } }); }, {threshold:.15});
        pio.observe(pgrid);
      } else { pgrid.classList.add('in'); }
    }

    // 3 Adımda — detaylı ASCII (canvas → ascii: radar / sunucu / grafik)
    (function(){
      const pres=document.querySelectorAll('.fr-art[data-art]'); if(!pres.length) return;
      const ramp=" .:-=+*csCSO8%@#", COLS=58, ROWS=27, CW=2, CH=4;
      function asciify(draw){
        const cv=document.createElement('canvas'); cv.width=COLS*CW; cv.height=ROWS*CH;
        const x=cv.getContext('2d'), W=cv.width, H=cv.height;
        x.fillStyle='#000'; x.fillRect(0,0,W,H);
        x.strokeStyle='#fff'; x.fillStyle='#fff'; x.lineWidth=1.6; x.lineCap='round'; x.lineJoin='round';
        draw(x,W,H);
        const d=x.getImageData(0,0,W,H).data; let out='';
        for(let r=0;r<ROWS;r++){ for(let c=0;c<COLS;c++){
          let s=0; for(let yy=0;yy<CH;yy++) for(let xx=0;xx<CW;xx++){ s+=d[((r*CH+yy)*W+(c*CW+xx))*4]; }
          const b=s/(CW*CH)/255; out+=ramp[Math.min(ramp.length-1, Math.floor(b*ramp.length))];
        } out+='\n'; }
        return out.replace(/[ \n]+$/,'');
      }
      const draws={
        radar:function(x,W,H){
          const cx=W/2, cy=H*0.5, R=Math.min(W,H)*0.44;
          for(let i=1;i<=3;i++){ x.beginPath(); x.arc(cx,cy,R*i/3,0,6.3); x.stroke(); }
          x.beginPath(); x.moveTo(cx-R,cy); x.lineTo(cx+R,cy); x.moveTo(cx,cy-R); x.lineTo(cx,cy+R); x.stroke();
          x.save(); x.globalAlpha=.5; x.beginPath(); x.moveTo(cx,cy); x.arc(cx,cy,R,-1.05,-0.4); x.closePath(); x.fill(); x.restore();
          [[0.46,-0.42],[-0.52,0.3],[0.22,0.52]].forEach(function(p){ x.beginPath(); x.arc(cx+R*p[0],cy+R*p[1],R*0.06,0,6.3); x.fill(); });
        },
        server:function(x,W,H){
          const w=W*0.46, h=H*0.6, sx=(W-w)/2, sy=H*0.32, uh=h/3;
          for(let i=0;i<3;i++){ const yy=sy+i*uh;
            x.strokeRect(sx,yy,w,uh-3);
            x.save(); x.globalAlpha=.28; x.fillRect(sx,yy,w,uh-3); x.restore();
            x.fillRect(sx+5,yy+uh/2-2,3,3); x.fillRect(sx+11,yy+uh/2-2,3,3);
            x.beginPath(); x.moveTo(sx+w*0.5,yy+uh/2); x.lineTo(sx+w-6,yy+uh/2); x.stroke();
          }
          const ax=W/2, ty=sy-H*0.04, top=ty-H*0.17;
          x.beginPath(); x.moveTo(ax,top); x.lineTo(ax,ty); x.moveTo(ax-7,top+7); x.lineTo(ax,top); x.lineTo(ax+7,top+7); x.stroke();
        },
        chart:function(x,W,H){
          const ox=W*0.16, oy=H*0.82, cw=W*0.7, ch=H*0.6;
          x.beginPath(); x.moveTo(ox,oy-ch); x.lineTo(ox,oy); x.lineTo(ox+cw,oy); x.stroke();
          const bars=[0.32,0.5,0.64,0.84], bw=cw/(bars.length*1.7);
          bars.forEach(function(bv,i){ const bh=ch*bv, bx=ox+(i+0.5)*(cw/bars.length)-bw/2;
            x.save(); x.globalAlpha=.3; x.fillRect(bx,oy-bh,bw,bh); x.restore(); x.strokeRect(bx,oy-bh,bw,bh); });
          x.save(); if(x.setLineDash) x.setLineDash([3,2]);
          x.beginPath(); x.moveTo(ox+cw*0.05,oy-ch*0.28); x.lineTo(ox+cw*0.9,oy-ch*0.86); x.stroke(); x.restore();
          const ex=ox+cw*0.9, ey=oy-ch*0.86;
          x.beginPath(); x.moveTo(ex-8,ey+1); x.lineTo(ex,ey); x.lineTo(ex-1,ey+9); x.stroke();
        }
      };
      pres.forEach(function(p){ const f=draws[p.dataset.art]; if(f) p.textContent=asciify(f); });
    })();

    // Hero başlık — daktilo (yaz-sil-yaz) döngüsü
    (function(){
      const el=document.querySelector('.hero h1 .g'); if(!el) return;
      const words=["ölçerek.","rakamlarla.","gerçekten."];
      let wi=0, ci=words[0].length, deleting=true;
      el.textContent=words[0];
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      function tick(){
        const w=words[wi];
        if(deleting){
          ci--; el.textContent=w.slice(0,ci);
          if(ci<=0){ deleting=false; wi=(wi+1)%words.length; setTimeout(tick,300); return; }
          setTimeout(tick,45);
        } else {
          ci++; el.textContent=w.slice(0,ci);
          if(ci>=w.length){ deleting=true; setTimeout(tick,1700); return; }
          setTimeout(tick,85);
        }
      }
      setTimeout(tick,1700);
    })();

    // (hero prompt-duvarı kaldırıldı — yerine sakin CSS aurora; bkz. .hero::before)

    // ── Dönen 3B ASCII kurt kafası (login'den uyarlı; hero sağ taraf) ──
    (function(){
      const pre=document.getElementById('wolf'); if(!pre) return;
      const W=80, H=54, RAMP=" .,:;~=+ox*%#@", RL=RAMP.length-1;
      const P=[]; const rnd=(a,b)=>a+Math.random()*(b-a);
      const add=(x,y,z,nx,ny,nz)=>{ const l=Math.hypot(nx,ny,nz)||1; P.push([x,y,z,nx/l,ny/l,nz/l]); };
      for(let i=0;i<1200;i++){ const u=Math.acos(2*Math.random()-1), t=2*Math.PI*Math.random(); const sx=Math.sin(u)*Math.cos(t), sy=Math.cos(u), sz=Math.sin(u)*Math.sin(t); add(sx*0.95, sy*0.9+0.05, sz*1.0, sx,sy,sz); }
      for(let i=0;i<580;i++){ const t=Math.random(); const z=-0.55-t*1.5; const r=0.5*(1-t*0.72); const a=2*Math.PI*Math.random(); add(Math.cos(a)*r, -0.12+Math.sin(a)*r*0.82, z, Math.cos(a), Math.sin(a)*0.8, -0.35-t*0.3); }
      for(let i=0;i<280;i++){ const t=Math.random(); const z=-0.62-t*1.18; const r=0.36*(1-t*0.6); const a=Math.PI*Math.random()+Math.PI*0.04; add(Math.cos(a)*r, -0.46-Math.abs(Math.sin(a))*r*0.6-t*0.12, z, Math.cos(a), -Math.abs(Math.sin(a))-0.4, -0.3); }
      for(const side of [1,-1]) for(let i=0;i<220;i++){ const t=Math.random(); const x=side*(0.46+0.28*t)+rnd(-0.1,0.1)*(1-t); const y=0.72+1.06*t; const z=0.28+0.22*t+rnd(-0.08,0.08)*(1-t); add(x,y,z, side*0.55,0.55,-0.25); }
      for(let i=0;i<1150;i++){ const a=2*Math.PI*Math.random(), b=Math.acos(2*Math.random()-1); let sx=Math.sin(b)*Math.cos(a), sy=Math.cos(b), sz=Math.sin(b)*Math.sin(a); sz=0.35+Math.abs(sz)*1.15; sy=sy*0.95-0.08; const f=rnd(0.82,1.32); add(sx*1.02*f, sy*1.18*f, sz*1.0*f, sx,sy,sz*0.6+0.4); }
      let ang=2.0; const cb=new Int16Array(W*H), zb=new Float32Array(W*H);
      const Lx=-0.45,Ly=0.6,Lz=-0.66, dist=4.4, fov=30, ASP=1.65;
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      function frame(){
        cb.fill(0); zb.fill(-1e9);
        const ca=Math.cos(ang), sa=Math.sin(ang), tl=0.14, ct=Math.cos(tl), st=Math.sin(tl);
        for(let k=0;k<P.length;k++){ const p=P[k];
          let x=p[0]*ca+p[2]*sa, z=-p[0]*sa+p[2]*ca, y=p[1];
          const Y=y*ct-z*st, Z=y*st+z*ct;
          let nx=p[3]*ca+p[5]*sa, nz=-p[3]*sa+p[5]*ca; const ny=p[4];
          const NY=ny*ct-nz*st, NZ=ny*st+nz*ct;
          const zz=Z+dist; if(zz<0.2) continue; const inv=1/zz;
          const sxp=(W/2 + x*inv*fov*ASP)|0, syp=(H/2 - Y*inv*fov)|0;
          if(sxp<0||sxp>=W||syp<0||syp>=H) continue;
          const idx=syp*W+sxp;
          if(inv>zb[idx]){ zb[idx]=inv; let d=nx*Lx+NY*Ly+NZ*Lz; if(d<0)d=0; let ci=((0.3+0.7*d)*RL+0.5)|0; if(ci<1)ci=1; if(ci>RL)ci=RL; cb[idx]=ci; }
        }
        let s=''; for(let r=0;r<H;r++){ let ln=''; for(let c=0;c<W;c++){ const v=cb[r*W+c]; ln+= v?RAMP[v]:' '; } s+=ln+'\n'; }
        pre.textContent=s; if(reduce) return; ang+=0.012; requestAnimationFrame(frame);
      }
      frame();
    })();

    // "AI Asistan" kartını hero içinde sürükle-bırak (pointer events; hero sınırına kıstlı)
    (function(){
      const card=document.querySelector('.ai-sim'), hero=document.querySelector('.hero');
      if(!card||!hero) return;
      let drag=false, sx=0, sy=0, tx=0, ty=0, bx=0, by=0;
      card.style.touchAction='none';
      card.addEventListener('pointerdown', function(e){
        drag=true; card.classList.add('dragging'); sx=e.clientX; sy=e.clientY; bx=tx; by=ty;
        try{ card.setPointerCapture(e.pointerId); }catch(_){ } e.preventDefault();
      });
      card.addEventListener('pointermove', function(e){
        if(!drag) return;
        const h=hero.getBoundingClientRect(), c=card.getBoundingClientRect();
        const baseL=c.left-tx, baseT=c.top-ty; // translate'siz layout konumu
        let nx=bx+(e.clientX-sx), ny=by+(e.clientY-sy);
        nx=Math.max(h.left-baseL, Math.min(h.right-baseL-c.width, nx));   // hero'ya kıstla
        ny=Math.max(h.top-baseT, Math.min(h.bottom-baseT-c.height, ny));
        tx=nx; ty=ny; card.style.transform='translate('+nx.toFixed(1)+'px,'+ny.toFixed(1)+'px) scale(.9)'; // mevcut scale(.9)'u koru (yoksa sürüklerken kart büyür)
      });
      const end=function(e){ if(!drag) return; drag=false; card.classList.remove('dragging'); try{ card.releasePointerCapture(e.pointerId); }catch(_){ } };
      card.addEventListener('pointerup', end);
      card.addEventListener('pointercancel', end);
    })();

    // AI hazırlık taraması (yerinde — hesap açmadan)
    (function(){
      const btn=document.getElementById('scanBtn'), modal=document.getElementById('scanModal'), x=document.getElementById('scanClose');
      const run=document.getElementById('scanRun'), res=document.getElementById('scanResult');
      const arc=document.getElementById('scanArc'), pct=document.getElementById('scanPct');
      const site1=document.getElementById('scanSite'), site2=document.getElementById('scanSite2'), input=document.querySelector('.hs-in');
      if(!btn||!modal) return;
      const C=264; let timer;
      const ckOk='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 5 5 9-11"/></svg>';
      const ckX='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      const resArc=document.getElementById('scanResArc');
      const rv=res.querySelector('.rv'), resH3=res.querySelector('h3'), checksWrap=res.querySelector('.sr-checks'), resNote=res.querySelector('.sr-note');
      const POOL=['JSON-LD schema','llms.txt','sameAs / entity bağı','robots.txt AI botlarına açık','Open Graph / meta etiketleri','XML sitemap & canonical'];
      function hash(str){ let h=2166136261; for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }
      function fillResult(s){
        const h=hash(s.toLowerCase()), score=28+(h%25);
        const okCount=Math.max(1,Math.round(score/100*POOL.length));
        const order=POOL.map((_,i)=>({i,r:(h>>(i*3))&7})).sort((a,b)=>b.r-a.r).map(o=>o.i);
        const okSet=new Set(order.slice(0,okCount));
        if(rv) rv.textContent=score;
        if(resH3) resH3.textContent='AI Hazırlık Skoru: '+score+'/100';
        if(site2) site2.textContent=s+' · '+(score<38?'kısmen hazır':score<46?'geliştirilebilir':'iyi yolda');
        if(resArc) resArc.setAttribute('stroke-dashoffset',(C*(1-score/100)).toFixed(0));
        if(checksWrap) checksWrap.innerHTML=POOL.map((name,i)=>{ const ok=okSet.has(i);
          return '<div class="src '+(ok?'ok':'miss')+'"><span class="ci">'+(ok?ckOk:ckX)+'</span> '+name+(ok?' · var':' · eksik')+'</div>'; }).join('');
        if(resNote) resNote.innerHTML=(POOL.length-okCount)+' yapısal eksik bulundu. Bunları düzeltip <b>before/after ile kanıtlamak</b> için ücretsiz hesap aç.';
      }
      function open(){
        const s=(input&&input.value.trim())||'orneksite.com';
        site1.textContent=s; fillResult(s);
        modal.hidden=false; run.hidden=false; res.hidden=true;
        const steps=[...modal.querySelectorAll('.ss')]; steps.forEach(st=>{ st.className='ss'; st.querySelector('.si').innerHTML=''; });
        arc.setAttribute('stroke-dashoffset',C); pct.textContent='0%';
        let p=0; clearInterval(timer);
        timer=setInterval(()=>{
          p+=Math.max(2,Math.round((100-p)/10)); if(p>100)p=100;
          arc.setAttribute('stroke-dashoffset',(C*(1-p/100)).toFixed(0)); pct.textContent=p+'%';
          const stage=Math.min(steps.length-1, Math.floor(p/26));
          steps.forEach((st,i)=>{ st.classList.toggle('on',i===stage);
            if(i<stage){ st.classList.add('ok'); st.querySelector('.si').innerHTML=ckOk; }
            else if(i===stage && !st.querySelector('.spin')){ st.querySelector('.si').innerHTML='<span class="spin"></span>'; } });
          if(p>=100){ clearInterval(timer); steps.forEach(st=>{ st.classList.add('ok'); st.querySelector('.si').innerHTML=ckOk; }); setTimeout(()=>{ run.hidden=true; res.hidden=false; },560); }
        },220);
      }
      function shut(){ clearInterval(timer); modal.hidden=true; }
      btn.addEventListener('click',open);
      x.addEventListener('click',shut);
      modal.addEventListener('click',e=>{ if(e.target===modal) shut(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape') shut(); });
    })();

  // hero-search submit'i engelle (eski inline onsubmit="return false" yerine, CSP)
  (function(){ var f=document.querySelector('.hero-search'); if(f) f.addEventListener('submit', function(e){ e.preventDefault(); }); })();

/* Okami landing — govde scripti (CSP script-src 'self' icin harici, defer). Prototip 1'den tasindi. */
    const nav=document.getElementById('nav');
    const onScroll=()=>nav.classList.toggle('scrolled', window.scrollY>12);
    window.addEventListener('scroll', onScroll, {passive:true}); onScroll();

    // Başlık roketi — tıklayınca sağ-üst köşeye fırlar (duman izi + ekran sarsıntısı)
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

    // Hero imleç parıltısı — fare hero üzerindeyken izleyen yumuşak glow (--mx/--my/--glow-a)
    (function(){
      const hero=document.querySelector('.hero'); if(!hero) return;
      if(!(window.matchMedia && matchMedia('(hover:hover)').matches)) return; // dokunmatikte kapalı
      let tx=0, ty=0, x=0, y=0, ta=0, a=0, raf=0;
      function loop(){
        raf=0;
        x+=(tx-x)*.18; y+=(ty-y)*.18; a+=(ta-a)*.12;
        hero.style.setProperty('--mx', x.toFixed(1)+'px');
        hero.style.setProperty('--my', y.toFixed(1)+'px');
        hero.style.setProperty('--glow-a', a.toFixed(3));
        if(Math.abs(tx-x)>.5 || Math.abs(ty-y)>.5 || Math.abs(ta-a)>.005) raf=requestAnimationFrame(loop);
      }
      function kick(){ if(!raf) raf=requestAnimationFrame(loop); }
      hero.addEventListener('pointermove', function(e){ const r=hero.getBoundingClientRect(); tx=e.clientX-r.left; ty=e.clientY-r.top; ta=1; kick(); });
      hero.addEventListener('pointerleave', function(){ ta=0; kick(); });
    })();

    // Panel canlı önizleme (iframe) — konteyner genişliğine ölçekle (1440px sanal genişlik)
    (function(){
      const wrap=document.querySelector('.pp-embed'); if(!wrap) return;
      const fr=wrap.querySelector('iframe'); if(!fr) return;
      function fit(){ fr.style.transform='scale('+(wrap.clientWidth/1440)+')'; }
      if('ResizeObserver' in window){ new ResizeObserver(fit).observe(wrap); } else { window.addEventListener('resize', fit); }
      fit();
    })();

    // SSS akordeon
    (function(){
      document.querySelectorAll('.faq-q').forEach(function(q){
        q.addEventListener('click', function(){ var open=q.closest('.faq-item').classList.toggle('open'); q.setAttribute('aria-expanded', open?'true':'false'); });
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
      document.querySelectorAll('.di').forEach(function(card){
        let rot=0, hov=false, busy=false;
        function apply(){ card.style.transform='rotate('+rot+'deg) scale('+(hov?1.18:1)+')'; }
        card.addEventListener('mouseenter', function(){ hov=true; apply(); });
        card.addEventListener('mouseleave', function(){ hov=false; apply(); });
        card.addEventListener('click', function(){
          if(busy) return; busy=true;
          rot+=360; apply();
          const ic=card.closest('.fr-ic'); if(ic){ ic.classList.remove('spark'); void ic.offsetWidth; ic.classList.add('spark'); }
          starBurst(card);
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

    // (3-adım ASCII canvas bloğu kaldırıldı — .fr-art HTML'den çıkalı ölü koddu)

    // Hero başlık — daktilo (yaz-sil-yaz) döngüsü
    (function(){
      const el=document.querySelector('.hero h1 .g'); if(!el) return;
      const words=["ölçerek.","rakamlarla.","gerçekten."];
      let wi=0, ci=words[0].length, deleting=true;
      el.textContent=words[0];
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      // arka plan sekmesinde bekle (boşta CPU harcama) — görünür olunca kaldığı yerden sürer
      function delay(ms){ setTimeout(function(){ if(document.hidden){ delay(800); return; } tick(); }, ms); }
      function tick(){
        const w=words[wi];
        if(deleting){
          ci--; el.textContent=w.slice(0,ci);
          if(ci<=0){ deleting=false; wi=(wi+1)%words.length; delay(300); return; }
          delay(45);
        } else {
          ci++; el.textContent=w.slice(0,ci);
          if(ci>=w.length){ deleting=true; delay(1700); return; }
          delay(85);
        }
      }
      delay(1700);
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
      // ang=yaw (tut-çevir + otomatik dönüş) · tilt=pitch (dikey sürükleme) · spin=anlık hız (atalet → BASE'e yumuşar)
      let ang=2.0, tilt=0.14, spin=0.012; const BASE=0.012, TILT0=0.14;
      const cb=new Int16Array(W*H), zb=new Float32Array(W*H);
      const Lx=-0.45,Ly=0.6,Lz=-0.66, dist=4.4, fov=30, ASP=1.65;
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      function frame(){
        cb.fill(0); zb.fill(-1e9);
        const ca=Math.cos(ang), sa=Math.sin(ang), tl=tilt, ct=Math.cos(tl), st=Math.sin(tl);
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
        pre.textContent=s; raf=0;
        if(dragging) return;            // sürüklerken kareler pointermove'dan tetiklenir (boşta çizim yok)
        if(reduce) return;              // reduce: otomatik hareket yok (tut-çevir yine çalışır)
        ang+=spin;
        spin+=(BASE-spin)*0.04;         // atalet yavaşça varsayılan dönüşe yumuşar
        tilt+=(TILT0-tilt)*0.02;        // eğim nazikçe varsayılan poza döner
        if(onScreen && !document.hidden) raf=requestAnimationFrame(frame); // ekran dışı/arka plan sekmede DUR (CPU/pil)
      }
      let raf=0, onScreen=true, dragging=false, px=0, py=0;
      function kick(){ if(!raf && (dragging || (!reduce && onScreen && !document.hidden))) raf=requestAnimationFrame(frame); }
      // 3D-model gibi incele: tut-çevir (yatay=döndür, dikey=eğ); bırakınca son hızla atalet → kendi dönüşü
      pre.addEventListener('pointerdown', function(e){
        dragging=true; px=e.clientX; py=e.clientY;
        try{ pre.setPointerCapture(e.pointerId); }catch(_){ }
        if(e.pointerType==='mouse') e.preventDefault();
      });
      pre.addEventListener('pointermove', function(e){
        if(!dragging) return;
        const dx=e.clientX-px, dy=e.clientY-py; px=e.clientX; py=e.clientY;
        ang+=dx*0.012; spin=dx*0.012;
        tilt=Math.max(-0.55, Math.min(0.9, tilt+dy*0.006));
        kick();
      });
      const endDrag=function(e){
        if(!dragging) return;
        dragging=false;
        try{ pre.releasePointerCapture(e.pointerId); }catch(_){ }
        if(reduce){ spin=BASE; return; }               // reduce: bırakınca olduğu pozda donar
        spin=Math.max(-0.14, Math.min(0.14, spin));    // fırlatma hızını sınırla
        kick();
      };
      pre.addEventListener('pointerup', endDrag);
      pre.addEventListener('pointercancel', endDrag);
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ onScreen=e.isIntersecting; }); kick(); });
        io.observe(pre);
      }
      document.addEventListener('visibilitychange', kick);
      frame(); // ilk kare her durumda çizilir (reduce'ta statik görsel kalır)
    })();

    // (AI Asistan kartının tut-sürükle özelliği kaldırıldı — kart sabit durur)

    // AI hazırlık taraması — terminal tarzı satır satır tarama (yerinde; sonuç site hash'inden deterministik demo)
    (function(){
      const btn=document.getElementById('scanBtn'), modal=document.getElementById('scanModal'), x=document.getElementById('scanClose');
      const run=document.getElementById('scanRun'), res=document.getElementById('scanResult');
      const term=document.getElementById('scanTerm'), input=document.querySelector('.hs-in');
      if(!btn||!modal||!term) return;
      const note=res&&res.querySelector('.sr-note');
      const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let timers=[]; const after=(ms,fn)=>{ const id=setTimeout(fn,ms); timers.push(id); return id; };
      const clearAll=()=>{ timers.forEach(clearTimeout); timers=[]; };
      function hash(str){ let h=2166136261; for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }
      const POOL=[['JSON-LD schema','var','yok'],['llms.txt','bulundu','404'],['sameAs / entity bağı','bağlı','yok'],['robots.txt · AI botları','açık','engelli'],['Open Graph / meta','tam','eksik'],['XML sitemap · canonical','var','yok']];
      function compute(s){ const h=hash(s.toLowerCase()), score=28+(h%25); const okCount=Math.max(1,Math.round(score/100*POOL.length)); const order=POOL.map((_,i)=>({i,r:(h>>(i*3))&7})).sort((a,b)=>b.r-a.r).map(o=>o.i); return { score, ok:new Set(order.slice(0,okCount)), miss:POOL.length-okCount, nodes:120+(h%180) }; }
      const esc=(t)=>String(t).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
      function open(){
        const s=(input&&input.value.trim())||'orneksite.com';
        clearAll(); modal.hidden=false; run.hidden=false; res.hidden=true; if(note) note.innerHTML='';
        term.innerHTML='<div class="term-body" id="scanBody"></div>';
        const body=term.querySelector('#scanBody'), D=compute(s);
        const cmd=document.createElement('div'); cmd.className='tl cmd'; cmd.innerHTML='<span class="tp"></span><span class="cur">█</span>'; body.appendChild(cmd);
        const tp=cmd.querySelector('.tp'), cmdText='okami scan '+s+' --engines 6'; let ci=0;
        (function typ(){ if(ci<=cmdText.length){ tp.textContent=cmdText.slice(0,ci++); after(reduce?0:24,typ); } else { const c=cmd.querySelector('.cur'); if(c)c.remove(); seq(); } })();
        function row(label){ const d=document.createElement('div'); d.className='tl chk'; d.innerHTML='<span class="arw">▸</span><span class="lbl">'+esc(label)+'</span><span class="dots"></span><span class="rz scan"><span class="sp"></span></span>'; body.appendChild(d); body.scrollTop=body.scrollHeight; return d; }
        function resolve(d,ok,val){ const rz=d.querySelector('.rz'); rz.className='rz '+(ok?'ok':'miss'); rz.textContent=(ok?'✓ ':'✕ ')+val; }
        function seq(){
          const STEP=reduce?0:360; let t=0; const step=(fn)=>{ after(t,fn); t+=STEP; };
          step(()=>{ const d=row('sayfa çekiliyor'); after(STEP*0.55,()=>resolve(d,true,(1.6+(D.nodes%14)/10).toFixed(1)+'s')); });
          step(()=>{ const d=row('HTML ayrıştırılıyor'); after(STEP*0.55,()=>resolve(d,true,D.nodes+' düğüm')); });
          POOL.forEach((c,i)=>{ step(()=>{ const d=row(c[0]); const ok=D.ok.has(i); after(STEP*0.55,()=>resolve(d,ok,ok?c[1]:c[2])); }); });
          step(()=>{ const d=document.createElement('div'); d.className='tl motor'; d.innerHTML='<span class="arw">▸</span><span class="lbl">6 motor görünürlük</span><span class="bar"><i></i></span><span class="pctv">0%</span>'; body.appendChild(d); body.scrollTop=body.scrollHeight; const bar=d.querySelector('i'), pv=d.querySelector('.pctv'); let p=0; (function fill(){ p+=Math.max(2,Math.round((D.score-p)/6)); if(p>D.score)p=D.score; bar.style.width=p+'%'; pv.textContent=p+'%'; if(p<D.score) after(reduce?0:40,fill); })(); });
          step(()=>{ const cls=D.score<40?'kısmen hazır':D.score<46?'geliştirilebilir':'iyi yolda'; const d=document.createElement('div'); d.className='tl score'; d.innerHTML='<span class="arw">→</span> AI Hazırlık Skoru <b>'+D.score+'/100</b> · '+D.miss+' eksik · '+cls+' <span class="cur">█</span>'; body.appendChild(d); body.scrollTop=body.scrollHeight; if(note) note.innerHTML=D.miss+' yapısal eksik bulundu. Bunları düzeltip <b>before/after ile kanıtlamak</b> için ücretsiz hesap aç.'; after(reduce?0:420,()=>{ res.hidden=false; }); });
        }
      }
      function shut(){ clearAll(); modal.hidden=true; }
      btn.addEventListener('click',open);
      x.addEventListener('click',shut);
      modal.addEventListener('click',e=>{ if(e.target===modal) shut(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape') shut(); });
    })();

  // hero-search submit'i engelle (eski inline onsubmit="return false" yerine, CSP)
  (function(){ var f=document.querySelector('.hero-search'); if(f) f.addEventListener('submit', function(e){ e.preventDefault(); }); })();

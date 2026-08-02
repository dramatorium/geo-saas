/* Okami landing — govde scripti (CSP script-src 'self' icin harici, defer). Prototip 1'den tasindi. */

    const nav=document.getElementById('nav');
    // 07-26 kullanıcı "navigasyon çubuğu gözüksün": eşik 12px'e GERİ ALINDI. (07-25'te hero pisti boyunca
    // saydam kalsın diye hero yüksekliğine bağlanmıştı; sonuç 2 ekran boyunca çubuksuz nav oluyordu.)
    // Artık: sayfa tepesinde saydam (kadraj temiz), ilk kaydırmada Clay levhası gelir.
    const onScroll=()=>nav.classList.toggle('scrolled', window.scrollY>12);
    window.addEventListener('scroll', onScroll, {passive:true});
    window.addEventListener('resize', onScroll, {passive:true}); onScroll();

    // (07-30 "roketi kaldır": .hrk roketi ve tıklama animasyonu — uçma + duman izi
    //  + ekran sarsıntısı — söküldü. Markup/CSS de kaldırıldı.)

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

    // (Hero imleç glow efekti kaldırıldı)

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

    // (AI Asistan kartı + daktilo simülasyonu kaldırıldı — hero: başlık → panel demo → tarama)

    // (warn-word flash bloğu kaldırıldı — hedefi pastel CTA kartıyla birlikte silindi; yerine AKT6 gece perdesi)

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

    // 07-26 KARANLIK TEMA KALDIRILDI (kullanıcı isteği). Buradaki blok tamamen SİLİNDİ:
    //   toggleTheme + View-Transition iris + #themeTg listener  (tema özelliğinin kendisi),
    //   syncHeroVideos / placeOrb / placeWolfDay / petWolf      (zaten ölüydü — .hero-video,
    //   #skyOrb, #heroWolfDay markup'ı 07-25 hero yenilemesinde kalkmıştı).
    // Tema bootstrap'ı da sadeleşti: landing-theme.js artık yalnız html.js sınıfını ekliyor.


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

    /* ★ HERO DAKTİLO DÖNGÜSÜ KAPATILDI — 07-28, kullanıcı: "dönen kelime olmasın".
       Başlığın son satırı artık HTML'de sabit: "ölçerek.". Sözcük döndükçe satır genişliği
       oynuyordu (ölçerek. 430px ↔ rakamlarla. 496px) ve ortalı blokta kenarlar kayıyordu.
       Geri açmak için yorumu kaldır; .g yine landing.js'in hedefi olur.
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

    */

    // (hero prompt-duvarı kaldırıldı — yerine sakin CSS aurora; bkz. .hero::before)

    // ── 3B low-poly kurt (AKT2 gece sahnesi) — Meshy OBJ, canvas flat-shaded (terrakota); backface-cull + painter's sort.
    //    DÖNÜŞ ARTIK SCROLL-SÜRÜMLÜ: perdenin --p ilerlemesi (scrolly.js yazar) hedef açıyı sürer
    //    ("kaydıra kaydıra dönsün") — 0→1 arası 2 tam tur; tut-çevir dragOff olarak üstüne biner. ──
    (function(){
      const el=document.getElementById('wolf'); if(!el || !el.getContext) return;
      const act=document.querySelector('.act-problem');
      const ctx=el.getContext('2d');
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const DPR=Math.min(window.devicePixelRatio||1, 2);
      const dist=4.4, Lx=-0.42, Ly=0.66, Lz=-0.62;
      // ang=yaw (scroll hedefini yumuşak takip) · tilt=pitch (dikey sürükleme) · dragOff=tut-çevir ofseti
      let ang=2.5, tilt=0.02, dragOff=0; const ANG0=2.5, TILT0=0.02;
      let CW=300, CH=340, F=510, cx0=150, cy0=170;
      function size(){ CW=el.clientWidth||300; CH=el.clientHeight||340; el.width=Math.round(CW*DPR); el.height=Math.round(CH*DPR); ctx.setTransform(DPR,0,0,DPR,0,0); cx0=CW*0.5; cy0=CH*0.5; F=CW*1.5; } /* 1.7→1.5: model canvas'a tam sığar (tepe kırpılmasın) */
      size(); window.addEventListener('resize', size);
      // terrakota flat-shade renk kademeleri (ambient + diffuse): gölge kahve → sıcak highlight
      const LV=20, COL=new Array(LV);
      for(let i=0;i<LV;i++){ const t=i/(LV-1); const R=(96+t*(240-96))|0, G=(50+t*(156-50))|0, B=(34+t*(112-34))|0; COL[i]='rgb('+R+','+G+','+B+')'; }
      // mesh durumu (OBJ yüklenince dolar)
      let VX=null, VY=null, VZ=null, FI=null, FNx=null, FNy=null, FNz=null, NF=0, NV=0, ready=false;
      let sx=null, sy=null, vz=null, favg=null, order=null;
      const cmp=(a,b)=>favg[b]-favg[a]; // uzak(büyük Z)→yakın: painter sırası
      function loadOBJ(txt){
        const vs=[], fs=[], lines=txt.split('\n');
        for(let li=0; li<lines.length; li++){ const ln=lines[li];
          if(ln.charCodeAt(0)===118 && ln.charCodeAt(1)===32){ const p=ln.split(/\s+/); vs.push(+p[1],+p[2],+p[3]); }        // 'v '
          else if(ln.charCodeAt(0)===102 && ln.charCodeAt(1)===32){ const p=ln.trim().split(/\s+/); const idx=[]; for(let i=1;i<p.length;i++) idx.push(parseInt(p[i],10)-1); for(let i=2;i<idx.length;i++) fs.push(idx[0],idx[i-1],idx[i]); } // 'f ' (üçgene böl)
        }
        NV=vs.length/3;
        let mnx=1e9,mny=1e9,mnz=1e9,mxx=-1e9,mxy=-1e9,mxz=-1e9;
        for(let i=0;i<vs.length;i+=3){ const x=vs[i],y=vs[i+1],z=vs[i+2]; if(x<mnx)mnx=x; if(y<mny)mny=y; if(z<mnz)mnz=z; if(x>mxx)mxx=x; if(y>mxy)mxy=y; if(z>mxz)mxz=z; }
        const ccx=(mnx+mxx)/2, ccy=(mny+mxy)/2, ccz=(mnz+mxz)/2, span=Math.max(mxx-mnx,mxy-mny,mxz-mnz)||1, s=2.4/span; // merkeze al + normalize
        VX=new Float32Array(NV); VY=new Float32Array(NV); VZ=new Float32Array(NV);
        for(let i=0;i<NV;i++){ VX[i]=(vs[3*i]-ccx)*s; VY[i]=(vs[3*i+1]-ccy)*s; VZ[i]=(vs[3*i+2]-ccz)*s; }
        NF=fs.length/3; FI=new Int32Array(fs);
        FNx=new Float32Array(NF); FNy=new Float32Array(NF); FNz=new Float32Array(NF);
        for(let f=0;f<NF;f++){ const a=FI[3*f],b=FI[3*f+1],c=FI[3*f+2];
          const e1x=VX[b]-VX[a],e1y=VY[b]-VY[a],e1z=VZ[b]-VZ[a], e2x=VX[c]-VX[a],e2y=VY[c]-VY[a],e2z=VZ[c]-VZ[a];
          let nx=e1y*e2z-e1z*e2y, ny=e1z*e2x-e1x*e2z, nz=e1x*e2y-e1y*e2x; const l=Math.hypot(nx,ny,nz)||1;
          FNx[f]=nx/l; FNy[f]=ny/l; FNz[f]=nz/l;
        }
        sx=new Float32Array(NV); sy=new Float32Array(NV); vz=new Float32Array(NV); favg=new Float32Array(NF);
        order=new Array(NF); for(let f=0;f<NF;f++) order[f]=f;
        ready=true;
      }
      function frame(){
        if(!dragging){ // boşta otomatik dönüşü ~30fps'e throttle et; sürüklerken tam akıcı
          const now=performance.now();
          if(now-lastDraw<MINDT){ raf=(onScreen && !document.hidden)?requestAnimationFrame(frame):0; return; }
          lastDraw=now;
        }
        raf=0;
        if(ready){
          const ca=Math.cos(ang), sa=Math.sin(ang), ct=Math.cos(tilt), st=Math.sin(tilt);
          for(let i=0;i<NV;i++){ const X=VX[i],Y0=VY[i],Z0=VZ[i];
            const x=X*ca+Z0*sa, z=-X*sa+Z0*ca; const Y=Y0*ct-z*st, Z=Y0*st+z*ct;
            const zz=Z+dist; const inv=zz>0.2?1/zz:0.0001;
            sx[i]=cx0+x*inv*F; sy[i]=cy0-Y*inv*F; vz[i]=Z;
          }
          for(let f=0;f<NF;f++){ const a=FI[3*f],b=FI[3*f+1],c=FI[3*f+2]; favg[f]=(vz[a]+vz[b]+vz[c])*0.3333333; }
          order.sort(cmp);
          ctx.clearRect(0,0,CW,CH);
          for(let m=0;m<NF;m++){ const f=order[m];
            const nx0=FNx[f], ny0=FNy[f], nz0=FNz[f];
            const nx=nx0*ca+nz0*sa, nz=-nx0*sa+nz0*ca, NY=ny0*ct-nz*st, NZ=ny0*st+nz*ct; // yüz normalini döndür
            if(NZ>0.02) continue;                                    // backface: kameradan uzağa bakan yüzü atla
            let d=nx*Lx+NY*Ly+NZ*Lz; if(d<0)d=0; const sh=0.28+0.72*d; let qi=(sh*(LV-1)+0.5)|0; if(qi>LV-1)qi=LV-1; // flat shade
            const a=FI[3*f],b=FI[3*f+1],c=FI[3*f+2];
            ctx.fillStyle=COL[qi];
            ctx.beginPath(); ctx.moveTo(sx[a],sy[a]); ctx.lineTo(sx[b],sy[b]); ctx.lineTo(sx[c],sy[c]); ctx.closePath(); ctx.fill();
          }
        }
        if(dragging) return;            // sürüklerken kareler pointermove'dan tetiklenir
        // scroll-scrub dönüşü: --p (0..1) → 2 tam tur; drag ofseti üstüne biner; hedefe yumuşak yaklaş
        const p=act?(parseFloat(act.style.getPropertyValue('--p'))||0):0;
        const hedef=ANG0 + p*Math.PI*4 + dragOff;
        ang+=(hedef-ang)*0.14; tilt+=(TILT0-tilt)*0.06;
        if((Math.abs(hedef-ang)>0.0006 || Math.abs(TILT0-tilt)>0.0006) && onScreen && !document.hidden) raf=requestAnimationFrame(frame); // hedefe oturunca kendi kendine durur
      }
      let raf=0, onScreen=true, dragging=false, px=0, py=0, lastDraw=0; const MINDT=1000/30;
      function kick(){ if(!raf && (dragging || (onScreen && !document.hidden))) raf=requestAnimationFrame(frame); }
      // tut-çevir: yatay=dragOff (scroll hedefinin üstüne biner), dikey=eğ; bırakınca eğim nazikçe döner
      el.addEventListener('pointerdown', function(e){
        dragging=true; px=e.clientX; py=e.clientY;
        try{ el.setPointerCapture(e.pointerId); }catch(_){ }
        if(e.pointerType==='mouse') e.preventDefault();
      });
      el.addEventListener('pointermove', function(e){
        if(!dragging) return;
        const dx=e.clientX-px, dy=e.clientY-py; px=e.clientX; py=e.clientY;
        dragOff+=dx*0.012; ang+=dx*0.012;
        tilt=Math.max(-0.55, Math.min(0.9, tilt+dy*0.006));
        kick();
      });
      const endDrag=function(e){
        if(!dragging) return;
        dragging=false;
        try{ el.releasePointerCapture(e.pointerId); }catch(_){ }
        kick();
      };
      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){ es.forEach(function(e){ onScreen=e.isIntersecting; }); kick(); });
        io.observe(el);
      }
      document.addEventListener('visibilitychange', kick);
      window.addEventListener('scroll', kick, {passive:true}); // scrub ilerledikçe kurdu uyandır (hedefe oturunca durur)
      fetch('/wolf-model.obj').then(function(r){ return r.text(); }).then(function(t){ loadOBJ(t); size(); kick(); frame(); }).catch(function(){}); // OBJ mesh'i yükle → çiz
    })();

    // ── AKT2 FİLM SCRUB (astronot deseni, scrollytelling.ai dersi): scroll videoyu SÜRER.
    //    scrolly.js perdeye --p (0..1) yazar; hedef zaman = p*süre, currentTime yumuşak lerp'le takip eder
    //    (seek kuyruğu: 'seeked' beklenir, ara seek'ler atlanır — kaynak g=4 keyframe'li 1080p türev, seek akıcı).
    //    REDUCE-MOTION'DA DA ÇALIŞIR (07-12 kararı): scrub scroll-orantılıdır, otonom animasyon değil —
    //    kullanıcının Mac'inde Reduce Motion açık, eski guard yüzünden filmi hiç göremiyordu. JS'siz: poster durur. ──
    (function(){
      const v=document.getElementById('npFilm'); if(!v) return;
      const act=document.querySelector('.act-problem'); if(!act) return;
      // yüksek-çözünürlüklü ekrana 4K türev (retina 1440 masaüstü ≈ 2880 cihaz-px genişlik): kurt yüzü
      // final yakın planda kadrajı kapladığı için fark belirgin. Telefon/1080p ekran 1080p türevde kalır
      // (boşa ~5.5MB inmesin; kapak-kırpımda zaten 4K'nın karşılığı yok).
      // 07-26: alfa (seffaf) surumde iki <source> var (mov+webm) -> tek v.src yazmak alfayi bozardi;
      // bunun yerine iki kaynagin da adi -4k turevine cevrilir ve load() ile yeniden secilir.
      try{ if((window.innerWidth||0)*(window.devicePixelRatio||1)>=2200){
        var sw=0; v.querySelectorAll('source').forEach(function(s){
          var u=s.getAttribute('src')||''; if(u.indexOf('-alpha.')>-1){ s.setAttribute('src', u.replace('-alpha.','-alpha-4k.')); sw++; } });
        if(sw) v.load();
      } }catch(_){ }
      let raf=0, seeking=false, cur=0;
      const prog=function(){ return Math.max(0, Math.min(1, parseFloat(act.style.getPropertyValue('--p'))||0)); };
      function apply(){
        raf=0;
        if(!v.duration) return;                        // metadata henüz yok — loadedmetadata kick'ler
        // FİLM SONU 4.65s'E SABİT (07-18 "video bu kısımda dursun"): p=1'de kamera aşırı yakın plana
        // (burun-dolu son ~0.35s) girmez, TAM YÜZ kadrajında durur — kulaklar+gözler+ağız ekranda.
        // 4.65 ölçüldü: kullanıcının ekran görüntüsüyle kare eşleme (yüz genişliği ~%37). İki türev de
        // (1080p/4K) 5.0s olduğundan sabit saniye güvenli; min() kısa/farklı süreye sigorta.
        const hedef=prog()*Math.min(4.65, v.duration-0.06);
        cur+=(hedef-cur)*0.22;                         // yumuşak takip: scroll durunca kamera süzülerek oturur
        if(Math.abs(hedef-cur)>0.004) raf=requestAnimationFrame(apply);
        if(seeking) return;                            // önceki seek sürüyor — 'seeked' sıradakini ister
        if(Math.abs(v.currentTime-cur)<1/45) return;   // kare-altı fark: seek'e değmez
        seeking=true; v.currentTime=cur;
      }
      const kick=function(){ if(!raf) raf=requestAnimationFrame(apply); };
      v.addEventListener('seeked', function(){ seeking=false; kick(); });
      v.addEventListener('loadedmetadata', kick);
      window.addEventListener('scroll', kick, {passive:true});
      // yarış sigortası: ani sıçramada scrolly --p'yi bir kare SONRA yazar (IO kapısı async) — döngü eski
      // değeri okuyup uyuyabilir. Her --p yazımı (style attr) motoru uyandırır → film asla geride kalmaz.
      if(window.MutationObserver) new MutationObserver(kick).observe(act, {attributes:true, attributeFilter:['style']});
      // 2.6MB'ı erkenden indirme: perde 1 ekran kala tam preload'a geç (pin başlamadan tampon dolar)
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){
          if(es.some(function(e){ return e.isIntersecting; })){ v.preload='auto'; try{ v.load(); }catch(_){ } io.disconnect(); kick(); }
        }, {rootMargin:'100% 0px'});
        io.observe(act);
      } else { v.preload='auto'; }
      kick();
    })();

    // ── AKT1 HERO SCRUB — scroll zemin videosunu SÜRER (AKT2/AKT3 deseninin aynısı).
    //    Videoda YALNIZ bulut hareketi var; yakınlaştırma videoda DEĞİL, .hero-scene'in CSS transform'unda
    //    (aynı --p). Böylece kurt katmanı zoom'u birebir paylaşır, hiza kaymaz.
    //    Reduce-motion'da da çalışır (scroll-orantılı, otonom değil); JS'siz: poster karesi durur. ──
    (function(){
      const v=document.getElementById('heroFilm'); if(!v) return;
      const act=document.querySelector('.hero'); if(!act) return;
      let raf=0, seeking=false, cur=0;
      const prog=function(){ return Math.max(0, Math.min(1, parseFloat(act.style.getPropertyValue('--p'))||0)); };
      function apply(){
        raf=0;
        if(!v.duration) return;
        const hedef=prog()*(v.duration-0.06);
        cur+=(hedef-cur)*0.22;
        if(Math.abs(hedef-cur)>0.004) raf=requestAnimationFrame(apply);
        if(seeking) return;
        if(Math.abs(v.currentTime-cur)<1/45) return;
        seeking=true; v.currentTime=cur;
      }
      const kick=function(){ if(!raf) raf=requestAnimationFrame(apply); };
      v.addEventListener('seeked', function(){ seeking=false; kick(); });
      v.addEventListener('loadedmetadata', kick);
      window.addEventListener('scroll', kick, {passive:true});
      if(window.MutationObserver) new MutationObserver(kick).observe(act, {attributes:true, attributeFilter:['style']});
      v.preload='auto'; try{ v.load(); }catch(_){ }
      kick();
    })();

    // ── AKT3 ÜRÜN REVEAL SCRUB (07-23 kullanıcı "scrollytelling olsa"): AKT2 kurt deseninin AYNISI —
    //    scroll act-reveal videosunu (ürün ekranları) SÜRER. Kaydırdıkça paneller döner. Film-sonu sabiti YOK
    //    (8sn video tam oynar). Reduce-motion'da da çalışır (scrub scroll-orantılı, otonom değil); JS'siz: poster durur. ──
    (function(){
      const v=document.getElementById('arFilm'); if(!v) return;
      const act=document.querySelector('.act-reveal'); if(!act) return;
      let raf=0, seeking=false, cur=0;
      const prog=function(){ return Math.max(0, Math.min(1, parseFloat(act.style.getPropertyValue('--p'))||0)); };
      function apply(){
        raf=0;
        if(!v.duration) return;
        const hedef=prog()*(v.duration-0.06);
        cur+=(hedef-cur)*0.22;
        if(Math.abs(hedef-cur)>0.004) raf=requestAnimationFrame(apply);
        if(seeking) return;
        if(Math.abs(v.currentTime-cur)<1/45) return;
        seeking=true; v.currentTime=cur;
      }
      const kick=function(){ if(!raf) raf=requestAnimationFrame(apply); };
      v.addEventListener('seeked', function(){ seeking=false; kick(); });
      v.addEventListener('loadedmetadata', kick);
      window.addEventListener('scroll', kick, {passive:true});
      if(window.MutationObserver) new MutationObserver(kick).observe(act, {attributes:true, attributeFilter:['style']});
      if('IntersectionObserver' in window){
        const io=new IntersectionObserver(function(es){
          if(es.some(function(e){ return e.isIntersecting; })){ v.preload='auto'; try{ v.load(); }catch(_){ } io.disconnect(); kick(); }
        }, {rootMargin:'100% 0px'});
        io.observe(act);
      } else { v.preload='auto'; }
      kick();
    })();

    // ── PANEL VİDEOLARI (07-27) — [data-panel]: hero altındaki kanıt kartı + #demo derinlik sahnesi.
    //    Üç iş yapar:
    //    1) TEMBEL YÜKLEME — markup'ta preload="none"; görüşe ~%25 kala preload='auto'+load(). Hero zaten
    //       3,0MB scrub videosu çekiyor, panel videoları onunla yarışmasın (ilk ekranda yalnız 68KB poster iner).
    //    2) REDUCE-MOTION — açıksa HİÇ oynatmaz, poster karesi kalır. Otonom döngü tam da reduce'un kıstığı şey;
    //       scroll-scrub farklıdır ve kalır (07-12 kararı). Bu yüzden markup'ta autoplay özniteliği YOK.
    //    3) GÖRÜŞTEN ÇIKINCA DURAKLAT — arka planda boşuna kare çözülmesin (pil/CPU).
    //    4) DÖNGÜ (07-28 "video döngü içinde oynasın") — markup'ta artık `loop` var, klipler kendi kendine
    //       başa sarıyor. Aşağıdaki `v.ended` → currentTime=0 dalı BİLEREK DURUYOR: loop'lu videoda hiç
    //       tetiklenmez (ended olmazlar), ama loop'suz bir [data-panel] eklenirse o klip yine görüşe
    //       girişte baştan oynar. Yani kural tek satırla hem döngülü hem tek-seferlik klibi doğru yönetiyor.
    //       (07-27'deki "tek sefer + girişte baştan" davranışı bu satır sayesinde kayıpsız korunuyor.)
    //    JS'siz veya IO'suz tarayıcı: hiçbir şey olmaz, poster durur — sayfa bozulmaz.
    (function(){
      const vids=Array.prototype.slice.call(document.querySelectorAll('video[data-panel]'));
      if(!vids.length || !('IntersectionObserver' in window)) return;
      // ⚠️ anim-gate.js kapısına SAYGI: ?anim=1 → html.anim-on (reduce'a rağmen oynat, önizleme),
      // ?anim=0 → html.anim-off (zorla kapat). Kapı bugüne dek YALNIZ CSS'te tüketiliyordu; landing.js'teki
      // diğer 6 reduce kontrolü hâlâ ham matchMedia (JS animasyonları ?anim=1 ile açılmıyor — ayrı iş).
      const root=document.documentElement;
      const prefersReduce=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const reduce = root.classList.contains('anim-off') || (prefersReduce && !root.classList.contains('anim-on'));
      const io=new IntersectionObserver(function(es){
        es.forEach(function(e){
          const v=e.target;
          if(e.isIntersecting){
            if(v.preload!=='auto'){ v.preload='auto'; try{ v.load(); }catch(_){ } }
            if(!reduce){
              if(v.ended){ try{ v.currentTime=0; }catch(_){ } }
              const p=v.play(); if(p && p.catch) p.catch(function(){});
            }
          } else if(!v.paused){ v.pause(); }
        });
      }, {rootMargin:'25% 0px'});
      vids.forEach(function(v){ io.observe(v); });
    })();

    // (AI Asistan kartının tut-sürükle özelliği kaldırıldı — kart sabit durur)

    // AI hazırlık taraması — GERÇEK tarama: kullanıcının URL'i POST /api/audit ile canlı çekilir; gerçek GEO skoru + yapısal KPI'lar gösterilir (uydurma yok, hash yok)
    (function(){
      const btn=document.getElementById('scanBtn'), modal=document.getElementById('scanModal'), x=document.getElementById('scanClose');
      const form=document.getElementById('scanForm'), urlInput=document.getElementById('scanUrl'), goBtn=document.getElementById('scanGo'), errEl=document.getElementById('scanErr');
      const run=document.getElementById('scanRun'), term=document.getElementById('scanTerm'), res=document.getElementById('scanResult');
      if(!btn||!modal||!form||!urlInput||!term) return;
      const note=res&&res.querySelector('.sr-note'), cta=res&&res.querySelector('.sr-cta');
      const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let timers=[], ctrl=null;
      const after=(ms,fn)=>{ const id=setTimeout(fn,ms); timers.push(id); return id; };
      const clearAll=()=>{ timers.forEach(clearTimeout); timers=[]; };
      const esc=(t)=>String(t).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
      const pct=(n)=>Math.max(0,Math.min(100,Math.round(Number(n)||0)));
      function normalize(raw){
        let s=(raw||'').trim(); if(!s) return null;
        if(!/^https?:\/\//i.test(s)) s='https://'+s;
        let u; try{ u=new URL(s); }catch{ return null; }
        if(u.protocol!=='http:'&&u.protocol!=='https:') return null;
        if(!u.hostname||u.hostname.indexOf('.')<0) return null;
        return { url:u.href, host:u.hostname.replace(/^www\./,'') };
      }
      function abort(){ if(ctrl){ try{ ctrl.abort(); }catch(_){ } ctrl=null; } }
      function reset(){ clearAll(); abort(); form.hidden=false; run.hidden=true; res.hidden=true; errEl.hidden=true; errEl.textContent=''; goBtn.disabled=false; }
      function open(){ modal.hidden=false; reset(); setTimeout(()=>{ try{ urlInput.focus(); }catch(_){ } },40); }
      function shut(){ abort(); clearAll(); modal.hidden=true; goBtn.disabled=false; }
      function formError(msg){ clearAll(); abort(); form.hidden=false; run.hidden=true; res.hidden=true; goBtn.disabled=false; errEl.textContent=msg; errEl.hidden=false; setTimeout(()=>{ try{ urlInput.focus(); }catch(_){ } },40); }

      form.addEventListener('submit', function(e){
        e.preventDefault(); errEl.hidden=true;
        const n=normalize(urlInput.value);
        if(!n){ errEl.textContent='Geçerli bir adres girin — ör. siteniz.com'; errEl.hidden=false; try{ urlInput.focus(); }catch(_){ } return; }
        scan(n);
      });

      function scan(n){
        form.hidden=true; res.hidden=true; run.hidden=false; goBtn.disabled=true; clearAll();
        term.innerHTML='<div class="term-body" id="scanBody"></div>';
        const body=term.querySelector('#scanBody');
        const rowEl=(label)=>{ const d=document.createElement('div'); d.className='tl chk'; d.innerHTML='<span class="arw">▸</span><span class="lbl">'+esc(label)+'</span><span class="dots"></span><span class="rz scan"><span class="sp"></span></span>'; body.appendChild(d); body.scrollTop=body.scrollHeight; return d; };
        const settle=(d,ok,val)=>{ const rz=d.querySelector('.rz'); rz.className='rz '+(ok?'ok':'miss'); rz.textContent=(ok?'✓ ':'✕ ')+val; };

        // typewriter (komut) + fetch paralel; ikisi de bitince tek sefer render
        let typed=false, payload=null, errMsg=null, done=false, fetchRow=null;
        function finish(){
          if(done || !typed || modal.hidden) return;
          if(errMsg!=null){ done=true; formError(errMsg); return; }
          if(payload!=null){ done=true; render(payload); }
        }
        const cmd=document.createElement('div'); cmd.className='tl cmd'; cmd.innerHTML='<span class="tp"></span><span class="cur">█</span>'; body.appendChild(cmd);
        const tp=cmd.querySelector('.tp'), cmdText='okami scan '+n.host+' --engines 6'; let ci=0;
        (function typ(){ if(ci<=cmdText.length){ tp.textContent=cmdText.slice(0,ci++); after(reduce?0:22,typ); } else { const c=cmd.querySelector('.cur'); if(c) c.remove(); fetchRow=rowEl('sitenize bağlanılıyor'); typed=true; finish(); } })();

        ctrl=new AbortController();
        const to=after(20000,()=>{ abort(); });
        fetch('/api/audit',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ companyName:n.host, websiteUrl:n.url }), signal:ctrl.signal })
          .then(function(r){ return r.json().catch(()=>({})).then(function(j){ return { ok:r.ok, status:r.status, j:j||{} }; }); })
          .then(function(out){
            clearTimeout(to); if(modal.hidden) return;
            if(!out.ok){
              errMsg = out.status===429 ? 'Çok fazla istek — birkaç dakika sonra tekrar deneyin.'
                     : (out.status>=400 && out.status<500) ? (out.j.message || 'Bu adres taranamadı. Adresi kontrol edin.')
                     : 'Tarama şu an yapılamadı. Az sonra tekrar deneyin.';
            } else if(!out.j.fetched){
              errMsg = (out.j.note ? out.j.note+' ' : 'Sitenize ulaşamadık. ')+'Adresi kontrol edip tekrar deneyin.';
            } else { payload=out.j; }
            finish();
          })
          .catch(function(){
            clearTimeout(to); if(modal.hidden) return;
            errMsg = (ctrl && ctrl.signal && ctrl.signal.aborted) ? 'Tarama zaman aşımına uğradı. Tekrar deneyin.' : 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.';
            finish();
          });

        function render(d){
          if(fetchRow) settle(fetchRow,true,'bağlandı');
          const rep=d.report||{}, k=rep.kpis||{};
          const rows=[ ['JSON-LD yapısal veri',pct(k.jsonLdSchemaDepth)], ['AI tarama-okunabilirliği',pct(k.llmScannabilityIndex)], ['anlamsal içerik netliği',pct(k.semanticFluffDensity)] ];
          const STEP=reduce?0:320; let t=reduce?0:220;
          rows.forEach(function(rw){ after(t,function(){ const dd=rowEl(rw[0]); after(reduce?0:STEP*0.5,function(){ settle(dd, rw[1]>=60, '%'+rw[1]); }); }); t+=STEP; });
          after(t,function(){
            const gs=pct(rep.globalScore), gr=rep.grade||'—';
            const sd=document.createElement('div'); sd.className='tl score'; sd.innerHTML='<span class="arw">→</span> AI Hazırlık Skoru <b>'+gs+'/100</b> · not <b>'+esc(gr)+'</b>';
            body.appendChild(sd); body.scrollTop=body.scrollHeight;
            if(note) note.innerHTML='Bu gerçek bir yapısal tarama — sitenizin canlı sayfası okundu. <b>6 AI motorunda alıntılanma oranını</b>, rakip kıyasını ve before/after kanıtını görmek için ücretsiz hesap açın.';
            if(cta){ try{ cta.href='/register?site='+encodeURIComponent(n.host); }catch(_){ } }
            after(reduce?0:340,function(){ res.hidden=false; });
          });
        }
      }

      // ★ 08-02 HERO ARAMA ÇUBUĞU (#scanBar) — adres artık modaldan ÖNCE, hero'da soruluyor.
      // ⚠️ Boş ya da geçersiz girdide open() ile ESKİ akışa düşülüyor (modal adresi kendi sorar)
      //    — hero'ya ikinci bir hata yüzeyi kurmaya değmez, modalın #scanErr'i aynı doğrulamayı
      //    (normalize) zaten yapıp mesajı basıyor.
      // ⚠️ open() DEĞİL, modal.hidden+reset()+scan(): open() formu gösterip focus'u modalın
      //    inputuna alırdı — kullanıcı adresi ZATEN yazmışken onu tekrar sormak olurdu.
      const bar=document.getElementById('scanBar'), barUrl=document.getElementById('scanBarUrl'), barErr=document.getElementById('scanBarErr');
      // ★ 08-02 (2) MODAL FORMU ARTIK HİÇBİR YOLDA GÖSTERİLMİYOR (kullanıcı: "ücretsiz taraya
      // çıkınca bu çıkmasın"). Adres TEK yerde soruluyor: hero çubuğu. Modal yalnız iki şey
      // gösteriyor — çalışan tarama terminali ve sonuç.
      // ⚠️ #scanForm markup'tan SİLİNMEDİ: reset()/scan() onu hidden'layarak yönetiyor ve
      //    çubuğun bulunmadığı bir sayfada (ya da JS'in bu bloğu atladığı halde) hâlâ tek
      //    çalışan giriş yolu o. Silmek için önce o bağımlılıkları sökmek gerekir.
      function barError(msg){
        if(!barErr){ open(); return; }           // güvenlik ağı: hata yüzeyi yoksa eski akış
        barErr.textContent=msg; barErr.hidden=false;
        try{ barUrl.focus(); }catch(_){ }
      }
      function barClear(){ if(barErr){ barErr.hidden=true; barErr.textContent=''; } }
      // ⚠️ Tarama HATASI da modalı açık bırakıp formu göstermemeli — aynı gerekçe: modalı
      //    kapatıp mesajı çubuğun altına basıyoruz, kullanıcı adresi düzeltip tekrar deniyor.
      const modalFormError=formError;
      formError=function(msg){ if(bar&&barErr){ shut(); barError(msg); } else { modalFormError(msg); } };
      if(bar&&barUrl){
        barUrl.addEventListener('input',barClear);
        bar.addEventListener('submit',function(e){
          e.preventDefault(); barClear();
          const n=normalize(barUrl.value);
          if(!n){ barError(barUrl.value.trim() ? 'Geçerli bir adres girin — ör. siteniz.com' : 'Önce sitenizin adresini yazın — ör. siteniz.com'); return; }
          urlInput.value=barUrl.value;           // modal formu da dolu kalsın (başka yoldan açılırsa)
          modal.hidden=false; reset(); scan(n);
        });
      } else {
        btn.addEventListener('click',open);      // çubuk yoksa (eski markup) eski davranış
      }
      // ⚠️ #scanBtn'e AYRI bir click bağı YOK: buton artık formun submit'i, ikisi birden
      //    bağlanırsa tek tıkta önce open() (form görünür + focus çalınır) sonra submit çalışır.
      // ★ 08-02 (2) Sayfa altındaki iki "Ücretsiz tara" ([data-scan]) artık MODALI AÇMIYOR:
      //   hero çubuğuna kaydırıp odaklıyor. Kendi adres girişleri yok, modalı açsalar
      //   kaldırdığımız ikinci input geri gelirdi.
      document.querySelectorAll('[data-scan]').forEach(function(t){ t.addEventListener('click',function(){
        if(!bar||!barUrl){ open(); return; }
        bar.scrollIntoView({block:'center', behavior:reduce?'auto':'smooth'});
        setTimeout(function(){ try{ barUrl.focus({preventScroll:true}); }catch(_){ barUrl.focus(); } }, reduce?0:420);
      }); });
      x.addEventListener('click',shut);
      modal.addEventListener('click',function(e){ if(e.target===modal) shut(); });
      document.addEventListener('keydown',function(e){ if(e.key==='Escape' && !modal.hidden) shut(); });
    })();

  // hero-search submit'i engelle (eski inline onsubmit="return false" yerine, CSP)
  (function(){ var f=document.querySelector('.hero-search'); if(f) f.addEventListener('submit', function(e){ e.preventDefault(); }); })();

  // ── İLETİŞİM FORMU (08-02) — #iletisim → POST /api/contact
  //    Sunucu doğrulaması TEK OTORİTE (controllers/contactController.js); buradaki kontrol
  //    yalnız gidiş-dönüşü boşa harcamamak için. Hata metinleri de sunucudan geliyor —
  //    iki yerde iki ayrı Türkçe cümle tutmuyoruz.
  //    ⚠️ Form `novalidate`: tarayıcının kendi balonları ziyaretçinin tarayıcı dilinde çıkıyor
  //    ve bizim .cf-msg satırımızla iki ayrı dil konuşuyordu.
  //    ⚠️ JS'siz tarayıcıda form POST etmez (action yok) — kabul edilen bedel: e-posta ve
  //    telefon aynı bölümde, sol kolonda, bağlantı olarak duruyor.
  (function(){
    var form=document.getElementById('cfForm'); if(!form) return;
    var out=document.getElementById('cfMsgOut'), btn=document.getElementById('cfSend');
    var busy=false;

    function say(text, kind){
      if(!out) return;
      out.textContent=text;
      out.className='cf-msg'+(kind?' '+kind:'');
    }

    form.addEventListener('submit', function(e){
      e.preventDefault();
      if(busy) return;

      var fd=new FormData(form);
      var body={
        name:(fd.get('name')||'').trim(),
        email:(fd.get('email')||'').trim(),
        company:(fd.get('company')||'').trim(),
        website:(fd.get('website')||'').trim(),
        website2:(fd.get('website2')||'').trim(),   // honeypot
        topic:fd.get('topic')||'diger',
        message:(fd.get('message')||'').trim(),
        consent:form.querySelector('#cfConsent').checked
      };

      // Ucuz ön kontrol — sunucudakiyle aynı eşikler.
      if(body.name.length<2){ say('Adını yazar mısın?','err'); form.querySelector('#cfName').focus(); return; }
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)){ say('E-posta adresi geçerli görünmüyor.','err'); form.querySelector('#cfEmail').focus(); return; }
      if(body.message.length<10){ say('Mesaj çok kısa — birkaç cümle yazabilir misin?','err'); form.querySelector('#cfMsg').focus(); return; }
      if(!body.consent){ say('Devam etmek için KVKK aydınlatma metnini onaylaman gerekiyor.','err'); form.querySelector('#cfConsent').focus(); return; }

      busy=true; if(btn) btn.disabled=true;
      say('Gönderiliyor…','');

      var ctrl=('AbortController' in window)?new AbortController():null;
      var timer=setTimeout(function(){ if(ctrl) ctrl.abort(); }, 15000);

      fetch('/api/contact',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body),
        signal:ctrl?ctrl.signal:undefined
      }).then(function(r){
        return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, j:j}; });
      }).then(function(res){
        clearTimeout(timer);
        if(!res.ok){
          say(res.j && res.j.message ? res.j.message : 'Mesaj gönderilemedi. info@okamihub.com adresine doğrudan yazabilirsin.','err');
          return;
        }
        form.reset();
        say('Aldık — en kısa sürede dönüş yapacağız.','ok');
      }).catch(function(){
        clearTimeout(timer);
        say('Bağlantı kurulamadı. info@okamihub.com adresine doğrudan yazabilirsin.','err');
      }).then(function(){
        busy=false; if(btn) btn.disabled=false;
      });
    });
  })();

  // sekmeli ürün demosu: sekme → panel görseli + alt-yazı değişir
  (function(){
    var tabs=document.querySelectorAll('.demo-tab'); if(!tabs.length) return;
    var shot=document.getElementById('demoShot'), sub=document.getElementById('demoSub');
    tabs.forEach(function(t){ t.addEventListener('click', function(){
      tabs.forEach(function(x){ x.classList.remove('is-active'); x.setAttribute('aria-selected','false'); });
      t.classList.add('is-active'); t.setAttribute('aria-selected','true');
      if(shot && t.dataset.shot){ shot.src='/img/panel-'+t.dataset.shot+'.webp'; }
      if(sub && t.dataset.sub){ sub.textContent=t.dataset.sub; }
    }); });
  })();

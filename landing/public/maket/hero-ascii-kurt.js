    (function(){
      const pre=document.getElementById('hero-ascii-kurt'); if(!pre) return;
      const W=80, H=54, RAMP=" .,:;~=+ox*%#@", RL=RAMP.length-1;
      const P=[]; const rnd=(a,b)=>a+Math.random()*(b-a);
      const add=(x,y,z,nx,ny,nz)=>{ const l=Math.hypot(nx,ny,nz)||1; P.push([x,y,z,nx/l,ny/l,nz/l]); };
      for(let i=0;i<1200;i++){ const u=Math.acos(2*Math.random()-1), t=2*Math.PI*Math.random(); const sx=Math.sin(u)*Math.cos(t), sy=Math.cos(u), sz=Math.sin(u)*Math.sin(t); add(sx*0.95, sy*0.9+0.05, sz*1.0, sx,sy,sz); }
      for(let i=0;i<580;i++){ const t=Math.random(); const z=-0.55-t*1.5; const r=0.5*(1-t*0.72); const a=2*Math.PI*Math.random(); add(Math.cos(a)*r, -0.12+Math.sin(a)*r*0.82, z, Math.cos(a), Math.sin(a)*0.8, -0.35-t*0.3); }
      for(let i=0;i<280;i++){ const t=Math.random(); const z=-0.62-t*1.18; const r=0.36*(1-t*0.6); const a=Math.PI*Math.random()+Math.PI*0.04; add(Math.cos(a)*r, -0.46-Math.abs(Math.sin(a))*r*0.6-t*0.12, z, Math.cos(a), -Math.abs(Math.sin(a))-0.4, -0.3); }
      for(const side of [1,-1]) for(let i=0;i<220;i++){ const t=Math.random(); const x=side*(0.46+0.28*t)+rnd(-0.1,0.1)*(1-t); const y=0.72+1.06*t; const z=0.28+0.22*t+rnd(-0.08,0.08)*(1-t); add(x,y,z, side*0.55,0.55,-0.25); }
      for(let i=0;i<1150;i++){ const a=2*Math.PI*Math.random(), b=Math.acos(2*Math.random()-1); let sx=Math.sin(b)*Math.cos(a), sy=Math.cos(b), sz=Math.sin(b)*Math.sin(a); sz=0.35+Math.abs(sz)*1.15; sy=sy*0.95-0.08; const f=rnd(0.82,1.32); add(sx*1.02*f, sy*1.18*f, sz*1.0*f, sx,sy,sz*0.6+0.4); }
      let ang=2.0; const tilt=0.14;
      const cb=new Int16Array(W*H), zb=new Float32Array(W*H);
      const Lx=-0.45,Ly=0.6,Lz=-0.66, dist=4.4, fov=30, ASP=1.65;
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

      /* ⚠️⚠️ ZAYIF CIHAZ KAPISI (2026-10-03, kullanici bildirimi: "landing page
         bazi cihazlarda donmalara sebep oluyormus").
         OLCULEN YUK: kare basina 3.650 nokta x ~20 aritmetik islem + 4.320
         hucrelik metin uretimi + `pre.textContent` ile tam metin degisimi
         (layout + paint). 60 fps'de saniyede ~4,4 milyon islem ve 60 tam
         yeniden cizim, HEPSI ANA IS PARCACIGINDA. Guclu masaustunde gorunmez,
         zayif telefonda sayfayi kilitler.
         ⚠️ KAPI OLCUYE DAYALI, TARAYICI ADINA DEGIL: `hardwareConcurrency`
            (cekirdek) ve `deviceMemory` (GB) ikisi de desteklenmeyen
            tarayicida `undefined` doner ve kapi ACIK kalir, yani bilmedigimiz
            bir cihazi cezalandirmiyoruz.
         ⚠️ ANIMASYON KAPANINCA SAHNE KAYBOLMUYOR: tek kare cizilip
            birakiliyor, yani kurt duruyor ama DURUYOR. Bosaltmak, zayif
            cihaza "bir sey yuklenemedi" izlenimi verirdi. */
      const cekirdek = navigator.hardwareConcurrency;
      const bellek = navigator.deviceMemory;
      const zayifCihaz = (typeof cekirdek === 'number' && cekirdek <= 4)
        || (typeof bellek === 'number' && bellek <= 4);

      /* ⚠️⚠️ KARE BUTCESI: 60 degil 24 fps. ASCII bir sahnede 24 kare akici
         gorunuyor (karakter izgarasi zaten kaba) ama is %60 azaliyor.
         Olcum: 60 fps'de kare basina ~16,7ms butce vardi ve bu dongu zayif
         cihazda onu asiyordu; 24 fps'de butce 41,7ms. */
      const KARE_ARALIGI = 1000 / 24;
      let sonCizim = 0;

      let raf=0, onScreen=false, previous=0;
      function frame(now){
        raf=0;
        /* Butce dolmadiysa hesap YAPILMADAN bir sonraki kareye geciliyor:
           `requestAnimationFrame` ekranin hizinda cagriliyor, isi kisan sey
           bu kapi. */
        if (now && sonCizim && (now - sonCizim) < KARE_ARALIGI) {
          if (onScreen && !document.hidden && !motion.matches && !zayifCihaz) raf=requestAnimationFrame(frame);
          return;
        }
        sonCizim = now || 0;
        if (!motion.matches && previous && now) ang += Math.min(now-previous, 80) * .00038;
        previous=now || 0;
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
        /* ⚠️ DIZI + `join`, ARD ARDA `+=` DEGIL: 4.320 karakterlik metin her
           karede yeniden kuruluyordu ve string birlestirme her adimda yeni bir
           dize ayiriyor. Dizi tek ayirma yapiyor. */
        const satirlar = new Array(H);
        for(let r=0;r<H;r++){ const h=new Array(W); for(let c=0;c<W;c++){ const v=cb[r*W+c]; h[c]= v?RAMP[v]:' '; } satirlar[r]=h.join(''); }
        pre.textContent=satirlar.join('\n');
        /* ⚠️ ZAYIF CIHAZDA DONGU DEVAM ETMIYOR: bu kare cizildi, kurt ekranda
           duruyor ve ana is parcacigi serbest kaliyor. */
        if (!motion.matches && onScreen && !document.hidden && !zayifCihaz) raf=requestAnimationFrame(frame);
      }
      function update(){
        if (raf) cancelAnimationFrame(raf);
        raf=0; previous=0;
        if (onScreen && !document.hidden && !motion.matches && !zayifCihaz) raf=requestAnimationFrame(frame);
      }
      new IntersectionObserver(function(entries){
        onScreen=entries[0].isIntersecting; update();
      }).observe(pre);
      document.addEventListener('visibilitychange', update);
      motion.addEventListener('change', update);
      frame();
    })();

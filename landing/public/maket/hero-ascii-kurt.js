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
      let raf=0, onScreen=false, previous=0;
      function frame(now){
        raf=0;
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
        let s=''; for(let r=0;r<H;r++){ let ln=''; for(let c=0;c<W;c++){ const v=cb[r*W+c]; ln+= v?RAMP[v]:' '; } s+=ln+'\n'; }
        pre.textContent=s;
        if (!motion.matches && onScreen && !document.hidden) raf=requestAnimationFrame(frame);
      }
      function update(){
        if (raf) cancelAnimationFrame(raf);
        raf=0; previous=0;
        if (onScreen && !document.hidden && !motion.matches) raf=requestAnimationFrame(frame);
      }
      new IntersectionObserver(function(entries){
        onScreen=entries[0].isIntersecting; update();
      }).observe(pre);
      document.addEventListener('visibilitychange', update);
      motion.addEventListener('change', update);
      frame();
    })();

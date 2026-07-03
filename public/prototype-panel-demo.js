    // Profil menüsü
    const pb=document.getElementById('profileBtn'), pm=document.getElementById('pmenu');
    pb.addEventListener('click',e=>{ e.stopPropagation(); pm.classList.toggle('open'); });
    document.addEventListener('click',()=>pm.classList.remove('open'));
    pm.addEventListener('click',e=>e.stopPropagation());
    // Segment toggle'ları
    document.querySelectorAll('[data-seg]').forEach(seg=>{
      seg.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
        seg.querySelectorAll('button').forEach(x=>x.classList.remove('on')); b.classList.add('on');
      }));
    });
    // Tema
    const tb=document.getElementById('themeBtn');
    tb.addEventListener('click',()=>{ const h=document.documentElement; const d=h.getAttribute('data-theme')==='dark'; h.setAttribute('data-theme',d?'light':'dark'); tb.textContent=d?'☾':'☀'; });
    // KPI sayaç animasyonu
    const animate=(el)=>{ const to=+el.dataset.to; let s=null; const dur=900;
      const step=t=>{ if(!s)s=t; const p=Math.min((t-s)/dur,1); el.textContent=Math.round(p*to); if(p<1)requestAnimationFrame(step); };
      requestAnimationFrame(step); };
    const io=new IntersectionObserver((es)=>es.forEach(e=>{ if(e.isIntersecting){ animate(e.target); io.unobserve(e.target);} }),{threshold:.5});
    document.querySelectorAll('.count').forEach(el=>io.observe(el));

    // Dropdown'lar (zil + tenant) — dış tıklama kapatır
    function wireDD(btn, dd){ if(!btn||!dd) return;
      btn.addEventListener('click',e=>{ e.stopPropagation(); document.querySelectorAll('.dd.open').forEach(x=>{ if(x!==dd) x.classList.remove('open'); }); dd.classList.toggle('open'); });
      dd.addEventListener('click',e=>e.stopPropagation());
    }
    wireDD(document.getElementById('bellBtn'), document.getElementById('notifDD'));
    wireDD(document.getElementById('tenantBtn'), document.getElementById('tenantDD'));
    document.addEventListener('click',()=>document.querySelectorAll('.dd.open').forEach(x=>x.classList.remove('open')));

    // ⌘K komut paleti
    const kbar=document.getElementById('kbar'), kinput=document.getElementById('kinput'), klist=document.getElementById('klist');
    const openK=()=>{ kbar.classList.add('open'); kinput.value=''; filterK(''); setTimeout(()=>kinput.focus(),30); };
    const closeK=()=>kbar.classList.remove('open');
    document.getElementById('kbarOpen').addEventListener('click',openK);
    kbar.addEventListener('click',e=>{ if(e.target===kbar) closeK(); });
    document.addEventListener('keydown',e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){ e.preventDefault(); kbar.classList.contains('open')?closeK():openK(); }
      if(e.key==='Escape') closeK();
    });
    function filterK(q){ q=q.toLowerCase().trim();
      klist.querySelectorAll('.kitem').forEach(it=>{ const hit=!q||(it.dataset.k||'').includes(q)||it.textContent.toLowerCase().includes(q); it.classList.toggle('hide',!hit); });
      klist.querySelectorAll('.kcat').forEach(c=>{ let n=c.nextElementSibling,any=false; while(n&&n.classList&&n.classList.contains('kitem')){ if(!n.classList.contains('hide')) any=true; n=n.nextElementSibling; } c.style.display=any?'':'none'; });
    }
    kinput.addEventListener('input',()=>filterK(kinput.value));
    klist.querySelectorAll('.kitem').forEach(it=>it.addEventListener('click',()=>{ closeK(); if((it.dataset.k||'').includes('tema')) document.getElementById('themeBtn').click(); }));

    // Etkileşimli grafik — imleç-takipli crosshair + canlı tooltip
    (function(){
      const svg=document.querySelector('.areawrap svg'), tip=document.getElementById('chartTip');
      const cross=document.getElementById('chartCross'), hot=document.getElementById('chartHot');
      if(!svg||!tip) return;
      const VBW=760, VBH=280;
      const pts=[
        {x:40,y:190,l:'01 Nis',sc:'%24',ci:'4'},{x:116,y:170,l:'15 Nis',sc:'%27',ci:'5'},
        {x:192,y:196,l:'29 Nis',sc:'%25',ci:'4'},{x:268,y:150,l:'13 May',sc:'%30',ci:'6'},
        {x:344,y:96,l:'12 Haz',sc:'%38',ci:'7'},{x:420,y:150,l:'26 Haz',sc:'%30',ci:'6'},
        {x:496,y:176,l:'10 Tem',sc:'%27',ci:'5'},{x:572,y:130,l:'24 Tem',sc:'%33',ci:'6'},
        {x:648,y:150,l:'07 Ağu',sc:'%30',ci:'6'},{x:720,y:108,l:'21 Ağu',sc:'%35',ci:'7'}
      ];
      function show(p){
        cross.setAttribute('x1',p.x); cross.setAttribute('x2',p.x); cross.setAttribute('opacity','.55');
        hot.setAttribute('cx',p.x); hot.setAttribute('cy',p.y); hot.setAttribute('opacity','1');
        tip.style.left=(p.x/VBW*100)+'%'; tip.style.top=(p.y/VBH*100)+'%'; tip.style.transform='translate(-50%,-135%)';
        tip.innerHTML=p.l+' · '+p.ci+' atıf <span class="d">'+p.sc+'</span>';
      }
      svg.addEventListener('mousemove',e=>{ const r=svg.getBoundingClientRect(); const vx=(e.clientX-r.left)/r.width*VBW;
        let best=pts[0],bd=1e9; pts.forEach(p=>{ const d=Math.abs(p.x-vx); if(d<bd){bd=d;best=p;} }); show(best); });
      show(pts[4]); // varsayılan: tepe (12 Haz)
    })();

    // ── Batch 2 ──
    // Donut arc + SoV barları (yüklenince animasyon)
    setTimeout(()=>{
      const arc=document.getElementById('gaugeArc');
      if(arc){ const C=2*Math.PI*52; arc.setAttribute('stroke-dasharray',C.toFixed(1)); arc.setAttribute('stroke-dashoffset',(C*(1-0.32)).toFixed(1)); }
      document.querySelectorAll('.sovbar > i').forEach(i=>{ i.style.width=(i.dataset.w||0)+'%'; });
    },140);

    // Aksiyon onay kutuları (tıkla → tamamlandı)
    document.querySelectorAll('.act .chk').forEach(c=>c.addEventListener('click',()=>c.closest('.act').classList.toggle('done')));

    // Önizleme durumu: Dolu / Yükleniyor / Boş
    const fullV=document.getElementById('fullView'), skV=document.getElementById('skeletonView'), emV=document.getElementById('emptyView');
    document.querySelectorAll('.stateseg button').forEach(b=>b.addEventListener('click',()=>{
      document.querySelectorAll('.stateseg button').forEach(x=>x.classList.remove('on')); b.classList.add('on');
      const s=b.dataset.state;
      if(fullV) fullV.style.display = s==='full' ? '' : 'none';
      if(skV) skV.style.display = s==='loading' ? '' : 'none';
      if(emV) emV.style.display = s==='empty' ? '' : 'none';
      { const tb=document.getElementById('tenantBtn'); if(tb) tb.style.display = s==='empty' ? 'none' : '';
        const sf=document.getElementById('ovSubFull'), se=document.getElementById('ovSubEmpty'); if(sf) sf.hidden = s==='empty'; if(se) se.hidden = s!=='empty'; }
      window.scrollTo({top:0, behavior:'smooth'});
    }));

    // Mobil drawer
    const drawer=document.getElementById('drawer'), drawerBd=document.getElementById('drawerBd'), hamb=document.getElementById('hambBtn');
    function closeDrawer(){ if(drawer)drawer.classList.remove('open'); if(drawerBd)drawerBd.classList.remove('open'); }
    if(hamb) hamb.addEventListener('click',()=>{ drawer.classList.add('open'); drawerBd.classList.add('open'); });
    if(drawerBd) drawerBd.addEventListener('click',closeDrawer);
    if(drawer) drawer.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeDrawer));

    // ── Batch 3: ekran geçişi (nav/drawer/profil/palet) ──
    function gotoScreen(name,label,el){
      document.querySelectorAll('#screens > .screen').forEach(s=>{ s.style.display = (s.dataset.screen===name)?'':'none'; });
      document.querySelectorAll('.nav a').forEach(a=>a.classList.remove('active'));
      if(el && el.closest && el.closest('.nav')){ el.classList.add('active'); }
      else { const m=document.querySelector('.nav a[data-screen="'+name+'"]'); if(m) m.classList.add('active'); }
      if(name==='soon' && label){ const t=document.getElementById('soonTitle'); if(t) t.textContent=label; }
      if(name==='overview'){ if(fullV)fullV.style.display=''; if(skV)skV.style.display='none'; if(emV)emV.style.display='none'; { const tb2=document.getElementById('tenantBtn'); if(tb2) tb2.style.display=''; const sf2=document.getElementById('ovSubFull'), se2=document.getElementById('ovSubEmpty'); if(sf2) sf2.hidden=false; if(se2) se2.hidden=true; }
        document.querySelectorAll('.stateseg button').forEach(x=>x.classList.toggle('on', x.dataset.state==='full')); }
      if(typeof closeK==='function') closeK();
      closeDrawer();
      document.querySelectorAll('.dd.open').forEach(x=>x.classList.remove('open'));
      window.scrollTo({top:0, behavior:'smooth'});
    }
    document.querySelectorAll('[data-screen]:not(.screen)').forEach(el=>el.addEventListener('click',e=>{ e.preventDefault(); e.stopPropagation(); gotoScreen(el.dataset.screen, (el.textContent||'').trim(), el);
      if(el.dataset.sub){ const scr=document.querySelector('#screens > .screen[data-screen="'+el.dataset.screen+'"]'); const sb=scr&&scr.querySelector('.subnav-item[data-sub="'+el.dataset.sub+'"]'); if(sb) sb.click(); }
    }));

    // ── Batch 3: Prompt × Motor ısı haritası ──
    (function(){
      const grid=document.getElementById('heatgrid'); if(!grid) return;
      const engs=['Gem','OAI','Plx','Cla','xAI','Co'];
      const rows=[
        ['en iyi yapı market',[80,70,30,60,20,40]],
        ['boya ve dekorasyon',[90,45,55,70,15,35]],
        ['laminat parke fiyatları',[35,55,65,25,40,20]],
        ['İstanbul tadilat firması',[15,60,25,45,5,55]],
        ['ev boyama maliyeti',[60,35,40,80,20,15]]
      ];
      let h='<div class="hh"></div>'+engs.map(e=>'<div class="hh">'+e+'</div>').join('');
      rows.forEach(r=>{ h+='<div class="hq" title="'+r[0]+'">'+r[0]+'</div>';
        r[1].forEach(v=>{ const c=v>=50?'#fff':'var(--sub)'; h+='<div class="cell" style="background:color-mix(in srgb, var(--accent) '+v+'%, var(--inset)); color:'+c+'">'+v+'</div>'; }); });
      grid.innerHTML=h;
    })();

    // ── Batch 3: Faturalandırma (plan/period/özet) ──
    (function(){
      let period='monthly';
      const fmt=n=>'₺'+Number(n).toLocaleString('tr-TR');
      function update(){
        const sel=document.querySelector('.plan.sel'); if(!sel) return;
        document.querySelectorAll('.plan').forEach(p=>{ const a=period==='yearly'?p.dataset.y:p.dataset.m; const amt=p.querySelector('.pamt'); if(amt) amt.textContent=Number(a).toLocaleString('tr-TR'); });
        const base=Number(period==='yearly'?sel.dataset.y:sel.dataset.m);
        const kdv=Math.round(base*0.2), total=base+kdv, name=sel.querySelector('.pname').textContent;
        const sp=document.getElementById('sumPlan'), sk=document.getElementById('sumKdv'), st=document.getElementById('sumTotal');
        if(sp){ sp.textContent=fmt(base); sp.parentNode.firstChild.textContent='Plan ('+name+', '+(period==='yearly'?'yıllık':'aylık')+')'; }
        if(sk) sk.textContent=fmt(kdv); if(st) st.textContent=fmt(total);
      }
      document.querySelectorAll('.plan[data-plan]').forEach(p=>p.addEventListener('click',()=>{ document.querySelectorAll('.plan').forEach(x=>x.classList.remove('sel')); p.classList.add('sel'); update(); }));
      document.querySelectorAll('#billtoggle button').forEach(b=>b.addEventListener('click',()=>{ document.querySelectorAll('#billtoggle button').forEach(x=>x.classList.remove('on')); b.classList.add('on'); period=b.dataset.period; update(); }));
      document.querySelectorAll('.pay').forEach(p=>p.addEventListener('click',()=>{ document.querySelectorAll('.pay').forEach(x=>x.classList.remove('sel')); p.classList.add('sel'); }));
      update();
    })();

    // ── Batch 3 devamı: Kurulum (kanal seçimi + kod kopyala) ──
    document.querySelectorAll('.chan-card').forEach(c=>c.addEventListener('click',()=>{ document.querySelectorAll('.chan-card').forEach(x=>x.classList.remove('sel')); c.classList.add('sel'); }));
    document.querySelectorAll('.copybtn').forEach(b=>b.addEventListener('click',()=>{ const code=b.parentNode.innerText.replace(/^\s*Kopyala\s*/,'').trim(); if(navigator.clipboard) navigator.clipboard.writeText(code); const o=b.textContent; b.textContent='Kopyalandı ✓'; setTimeout(()=>{ b.textContent=o; },1400); }));

    // ── Çok-tenant demo: switcher tıklanınca panel verisi değişir ──
    const ENG={ OpenAI:['#10a37f','A'], Gemini:['#4285f4','G'], Perplexity:['#20808d','P'], Claude:['#d97757','C'], 'AI Overview':['#6e6e73','AI'], Copilot:['#6e6e73','Co'], Grok:['#1d1d1f','X'] };
    const STB={ ok:['ok','Atıf var'], mid:['mid','Kısmi'], no:['no','Yok'] };
    const TEN={
      orneksite:{ name:'orneksite.com', score:32, target:45, prev:28, sdelta:['up','4.2'], kpi:[24,7,12], act:['%38','up','3.45%'], gap:'−12 açık',
        nudge:'<b>Rakip "Northwind" 3 promptta seni geçti.</b> <span>Perplexity + AI Overviews\'ta görünürlük düştü.</span>',
        cites:[['en iyi yapı market İstanbul','Değerlendirme','OpenAI','ok','#2','12 Haz 2026','+3.1','pos'],['boya ve dekorasyon önerisi','Karar','Gemini','ok','#1','12 Haz 2026','+4.0','pos'],['laminat parke fiyatları','Keşif','Perplexity','mid','#6','11 Haz 2026','+0.8','warn'],['İstanbul tadilat firması','Karar','AI Overview','no','—','11 Haz 2026','0','faint'],['ev boyama maliyeti 2026','Keşif','Claude','ok','#3','10 Haz 2026','+2.4','pos']],
        sov:[['orneksite.com',1,32,'%32',0],['Northwind Yapı',0,44,'%44',1],['XYZ Dekorasyon',0,24,'%24',0],['Usta Boya',0,18,'%18',0]] },
      sputnikedu:{ name:'sputnikedu.com', score:41, target:50, prev:36, sdelta:['up','2.1'], kpi:[31,11,4], act:['%44','up','2.10%'], gap:'−4 açık',
        nudge:'<b>Rakip "EduPro" Karar sorgularında öne geçti.</b> <span>ChatGPT + Gemini\'de yurt dışı eğitim sorgularında.</span>',
        cites:[['yurt dışı eğitim danışmanlığı','Karar','OpenAI','ok','#1','12 Haz 2026','+4.6','pos'],['Almanya üniversite başvuru','Değerlendirme','Gemini','ok','#2','12 Haz 2026','+3.4','pos'],['dil okulu mu üniversite mi','Keşif','Perplexity','ok','#3','11 Haz 2026','+2.1','pos'],['IELTS hazırlık kursu fiyatı','Karar','AI Overview','mid','#5','11 Haz 2026','+1.0','warn'],['Erasmus başvuru süreci','Keşif','Claude','ok','#2','10 Haz 2026','+2.8','pos']],
        sov:[['sputnikedu.com',1,41,'%41',0],['EduPro',0,45,'%45',1],['GlobalEdu',0,33,'%33',0],['Yurtdışı Akademi',0,28,'%28',0]] },
      demoklinik:{ name:'demoklinik.com', score:27, target:40, prev:29, sdelta:['down','1.3'], kpi:[18,5,16], act:['%31','down','2.0%'], gap:'−18 açık',
        nudge:'<b>Rakip "MediCheck" tüm motorlarda önde.</b> <span>Sağlık sorgularında görünürlük zayıf — boost öner.</span>',
        cites:[['Ankara özel klinik önerisi','Karar','Gemini','mid','#5','12 Haz 2026','+1.2','warn'],['check-up paketi fiyatları','Karar','OpenAI','no','—','11 Haz 2026','0','faint'],['cilt bakımı uzmanı Ankara','Değerlendirme','Perplexity','ok','#3','11 Haz 2026','+2.0','pos'],['diş implantı nasıl yapılır','Keşif','AI Overview','mid','#7','10 Haz 2026','+0.6','warn'],['göz çizdirme güvenli mi','Keşif','Claude','no','—','10 Haz 2026','0','faint']],
        sov:[['demoklinik.com',1,27,'%27',0],['MediCheck',0,45,'%45',1],['SağlıkPlus',0,38,'%38',1],['AnkaraMed',0,22,'%22',0]] }
    };
    const $id=id=>document.getElementById(id);
    function setDelta(id,dir,val){ const el=$id(id); if(!el)return; el.className='delta '+dir; el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="'+(dir==='up'?'m6 15 6-6 6 6':'m6 9 6 6 6-6')+'"/></svg>'+val; }
    function setTxt(id,v){ const el=$id(id); if(el) el.textContent=v; }
    function applyTenant(key){
      const t=TEN[key]; if(!t) return;
      setTxt('tnGreet',t.name); setTxt('tnPill',t.name); setTxt('tnScore',t.score);
      document.querySelectorAll('.tn-name').forEach(el=>{ el.textContent=t.name; });
      setTxt('gCur','%'+t.score); setTxt('gTarget','%'+t.target); setTxt('gPrev','%'+t.prev);
      setTxt('kpiPrompt',t.kpi[0]); setTxt('kpiAtif',t.kpi[1]); setTxt('kpiGap',t.kpi[2]);
      setTxt('actBig',t.act[0]); setDelta('actDelta',t.act[1],t.act[2]); setDelta('scoreDelta',t.sdelta[0],t.sdelta[1]);
      const nt=$id('nudgeText'); if(nt) nt.innerHTML=t.nudge;
      const sg=$id('sovGap'); if(sg) sg.innerHTML='<span class="pt"></span>'+t.gap;
      const arc=$id('gaugeArc'); if(arc){ const C=2*Math.PI*52; arc.setAttribute('stroke-dashoffset',(C*(1-t.score/100)).toFixed(1)); }
      const cb=$id('citeBody'); if(cb) cb.innerHTML=t.cites.map(c=>{ const e=ENG[c[2]]||['#6e6e73','?'], b=STB[c[3]];
        return '<tr><td><div class="qcell"><span class="qi">💬</span><div><b>'+c[0]+'</b><span>'+c[1]+'</span></div></div></td>'+
        '<td><span class="eng"><span class="b" style="background:'+e[0]+'">'+e[1]+'</span>'+c[2]+'</span></td>'+
        '<td><span class="badge '+b[0]+'"><span class="pt"></span>'+b[1]+'</span></td>'+
        '<td>'+c[4]+'</td><td>'+c[5]+'</td><td class="right-num" style="color:var(--'+c[7]+')">'+c[6]+'</td></tr>'; }).join('');
      const sb=$id('sovBody'); if(sb) sb.innerHTML=t.sov.map(s=>'<div class="sovrow"><span class="sl'+(s[1]?' you':'')+'">'+s[0]+'</span><div class="sovbar'+(s[1]?' you':'')+'"><i style="width:'+s[2]+'%"></i></div><span class="sv">'+s[3]+(s[4]?'<small>▲ önde</small>':'')+'</span></div>').join('');
    }
    (function(){ const keys=['orneksite','sputnikedu','demoklinik'];
      document.querySelectorAll('#tenantDD .trow').forEach((row,i)=>{ row.style.cursor='pointer';
        row.addEventListener('click',e=>{ e.stopPropagation(); applyTenant(keys[i]); const dd=$id('tenantDD'); if(dd) dd.classList.remove('open'); window.scrollTo({top:0,behavior:'smooth'}); }); });
    })();

    // ── Öncelikli Aksiyonlar: onay + ilerleme ──
    (function(){
      const open=document.getElementById('actOpen'); if(!open) return;
      const base=4, total=9;
      function upd(){ const checked=open.querySelectorAll('.action-card.done').length; const done=base+checked;
        const bar=document.getElementById('aprogBar'), lbl=document.getElementById('aprogLbl');
        if(bar) bar.style.width=Math.round(done/total*100)+'%'; if(lbl) lbl.textContent=done+' / '+total; }
      open.querySelectorAll('.action-card .ack').forEach(a=>a.addEventListener('click',()=>{ a.closest('.action-card').classList.toggle('done'); upd(); }));
    })();

    // ── Geri bildirim modalı ──
    (function(){
      const ov=document.getElementById('fbov'); if(!ov) return;
      const form=document.getElementById('fbForm'), thanks=document.getElementById('fbThanks'), txt=document.getElementById('fbText');
      const open=()=>{ ov.classList.add('open'); setTimeout(()=>txt&&txt.focus(),30); };
      const close=()=>{ ov.classList.remove('open'); setTimeout(()=>{ if(form)form.hidden=false; if(thanks)thanks.hidden=true; if(txt)txt.value=''; },200); };
      document.getElementById('fbOpen').addEventListener('click',open);
      document.getElementById('fbCancel').addEventListener('click',close);
      document.getElementById('fbClose2').addEventListener('click',close);
      ov.addEventListener('click',e=>{ if(e.target===ov) close(); });
      document.addEventListener('keydown',e=>{ if(e.key==='Escape' && ov.classList.contains('open')) close(); });
      document.querySelectorAll('#fbTypes .fbtype').forEach(b=>b.addEventListener('click',()=>{
        document.querySelectorAll('#fbTypes .fbtype').forEach(x=>x.classList.remove('on','pos'));
        b.classList.add('on'); if(b.dataset.t==='oneri'||b.dataset.t==='ovgu') b.classList.add('pos');
      }));
      document.getElementById('fbSend').addEventListener('click',()=>{ if(form)form.hidden=true; if(thanks)thanks.hidden=false; });
    })();

    // ── AI Görünürlük: alt-sidebar (alt-bölüm geçişi) ──
    document.querySelectorAll('.subnav-item').forEach(b=>b.addEventListener('click',()=>{
      const sub=b.dataset.sub, layout=b.closest('.vis-layout'); if(!layout) return;
      layout.querySelectorAll('.subnav-item').forEach(x=>x.classList.toggle('active', x===b));
      layout.querySelectorAll('.vis-sub').forEach(s=>{ s.hidden=(s.dataset.sub!==sub); });
    }));
    // Ayarlar: toggle switch'leri
    document.querySelectorAll('[data-switch]').forEach(s=>s.addEventListener('click',()=>s.classList.toggle('on')));
    // Profil biyografi karakter sayacı
    (function(){ const bio=document.getElementById('bioField'), bc=document.getElementById('bioCount'); if(!bio||!bc) return; const upd=()=>bc.textContent=(160-bio.value.length)+' karakter kaldı'; bio.addEventListener('input',upd); upd(); })();
    // Hesap silme: 15 sn geri sayım + geri al
    (function(){
      const t=document.getElementById('delToast'); if(!t) return;
      const delBtn=document.querySelector('.btn-danger'), undo=document.getElementById('delUndo');
      const numEl=document.getElementById('delCount'), titleEl=document.getElementById('delTitle'), subEl=document.getElementById('delSub');
      let timer=null, left=15, hideTo=null;
      function show(){
        clearTimeout(hideTo); clearInterval(timer); left=15;
        numEl.textContent=15; titleEl.textContent='Hesap siliniyor…'; subEl.textContent='Geri almazsan 15 sn sonra kalıcı silinecek'; undo.style.display='';
        t.hidden=false; t.classList.remove('run'); void t.offsetWidth; t.classList.add('run');
        timer=setInterval(()=>{ left--; numEl.textContent=Math.max(left,0); if(left<=0){ clearInterval(timer); finish(); } },1000);
      }
      function cancel(){ clearInterval(timer); t.classList.remove('run'); t.hidden=true; }
      function finish(){ t.classList.remove('run'); titleEl.textContent='Hesap silindi'; subEl.textContent='Demo — gerçek silme yapılmadı'; undo.style.display='none'; hideTo=setTimeout(()=>{ t.hidden=true; },2500); }
      const cf=document.getElementById('delConfirm'), cfYes=document.getElementById('delConfirmYes'), cfNo=document.getElementById('delConfirmNo');
      const openCf=()=>{ if(cf) cf.hidden=false; }, closeCf=()=>{ if(cf) cf.hidden=true; };
      if(delBtn) delBtn.addEventListener('click',openCf);
      if(cfNo) cfNo.addEventListener('click',closeCf);
      if(cfYes) cfYes.addEventListener('click',()=>{ closeCf(); show(); });
      if(cf) cf.addEventListener('click',e=>{ if(e.target===cf) closeCf(); });
      if(undo) undo.addEventListener('click',cancel);
    })();
    // Çıkış yap onayı → login ekranı
    (function(){
      const lc=document.getElementById('logoutConfirm'); if(!lc) return;
      const link=document.getElementById('logoutLink'), lyes=document.getElementById('logoutYes'), lno=document.getElementById('logoutNo');
      if(link) link.addEventListener('click',e=>{ e.preventDefault(); e.stopPropagation(); lc.hidden=false; });
      if(lno) lno.addEventListener('click',()=>{ lc.hidden=true; });
      if(lyes) lyes.addEventListener('click',()=>{ window.location.href='prototype-login.html'; });
      lc.addEventListener('click',e=>{ if(e.target===lc) lc.hidden=true; });
    })();

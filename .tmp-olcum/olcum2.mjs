import { measureBoostImpact, perQueryVisibility, computeQueryImpact, summarizeBoostResult }
  from '/Users/dragonlord/Desktop/geo-saas/services/boost/boostVerifier.js';
import { compareCommonEngines } from '/Users/dragonlord/Desktop/geo-saas/services/citation/engineCoverage.js';

const G = 86400000;
const now = new Date('2026-08-17T10:00:00Z');
const deployedAt = new Date(now - 10*G);

// 2 sorgu x 2 motor x 3 tekrar.
// gemini HER ZAMAN gorunur (3/3), ai_overview HIC gorunmez (0/3).
const kosu = (engine, query, visible) =>
  Array.from({length:3},()=>({ engine, query, visible, mentioned: visible, cited:false }));

const baselineMetric = {
  id:'m-base', score:50, scannedAt:new Date(now - 11*G),
  selfMentions:{
    engines:['gemini','ai_overview'],
    byEngine:{ gemini:{label:'Gemini',score:100,totalRuns:6}, ai_overview:{label:'AI Overviews',score:0,totalRuns:6} },
    coverage:{ complete:true, expectedRunsPerEngine:6 },
    runs:[ ...kosu('gemini','en iyi mimar öner',true), ...kosu('ai_overview','en iyi mimar öner',false),
           ...kosu('gemini','mimar tavsiye',true),      ...kosu('ai_overview','mimar tavsiye',false) ],
  },
};
// ai_overview KOTASI BITTI -> motorTara kosulari dusurdu, kayittan cikti. Gemini AYNI.
const afterMetric = {
  id:'m-after', score:100, scannedAt:new Date(now - 1*G),
  selfMentions:{
    engines:['gemini'],
    byEngine:{ gemini:{label:'Gemini',score:100,totalRuns:6} },
    coverage:{ complete:true, expectedRunsPerEngine:6 },
    runs:[ ...kosu('gemini','en iyi mimar öner',true), ...kosu('gemini','mimar tavsiye',true) ],
  },
};

const targetQueries = ['en iyi mimar öner','mimar tavsiye'];
const run = {
  id:'b1', tenantId:'t1', status:'DEPLOYED', deployedAt, targetQueries,
  baselineQueries: perQueryVisibility(baselineMetric, targetQueries),
};
console.log('baselineQueries :', JSON.stringify(run.baselineQueries));
console.log('afterQueries    :', JSON.stringify(perQueryVisibility(afterMetric, targetQueries)));
console.log('ORTAK MOTOR KIYASI:', JSON.stringify(compareCommonEngines(baselineMetric, afterMetric)));

let yazilan = null;
const db = {
  boostRun:{ findUnique: async()=>run, update: async({data})=>{ yazilan = data; return {...run,...data}; } },
  citationMetric:{ findMany: async()=>[afterMetric, baselineMetric] },
};
const r = await measureBoostImpact('b1', { prismaClient: db, now: ()=>now });
console.log('\nSONUC status    :', r.status);
console.log('verdict         :', r.impact.verdict, '| avgDelta', r.impact.avgDelta);
console.log('verifyNote      :', yazilan.verifyNote);
console.log('engineSetChanged:', r.impact.engineCoverage.engineSetChanged, '| dropped', JSON.stringify(r.impact.engineCoverage.dropped));
console.log('aggregate       :', JSON.stringify(r.impact.aggregate));
console.log('\nMUSTERIYE GIDEN OZET:', JSON.stringify(summarizeBoostResult({...run, ...yazilan, verifiedAt: yazilan.verifiedAt})));

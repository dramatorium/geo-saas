import { measureBoostImpact, perQueryVisibility, summarizeBoostResult }
  from '/Users/dragonlord/Desktop/geo-saas/services/boost/boostVerifier.js';
import { assessGuarantee } from '/Users/dragonlord/Desktop/geo-saas/services/growth/guarantee.js';

const G=86400000, now=new Date('2026-08-17T10:00:00Z'), deployedAt=new Date(now-10*G);
const Q = ['q1','q2','q3','q4','q5'];
const kosu=(engine,query,visible,n)=>Array.from({length:n},()=>({engine,query,visible,mentioned:visible,cited:false}));

// 5 sorgu x 3 tekrar = 15 kosu/motor. gemini hep gorunur, ai_overview hic gormez.
const runsBase = Q.flatMap(q=>[...kosu('gemini',q,true,3), ...kosu('ai_overview',q,false,3)]);
const runsAfter= Q.flatMap(q=>[...kosu('gemini',q,true,3)]);          // ai_overview KOTA -> dustu
const mk=(runs,engines,byEngine,score,at)=>({score,scannedAt:at,selfMentions:{engines,byEngine,coverage:{complete:true,expectedRunsPerEngine:15},runs}});

const baselineMetric=mk(runsBase,['gemini','ai_overview'],{gemini:{label:'Gemini',score:100,totalRuns:15},ai_overview:{label:'AI Overviews',score:0,totalRuns:15}},50,new Date(now-11*G));
const afterMetric   =mk(runsAfter,['gemini'],{gemini:{label:'Gemini',score:100,totalRuns:15}},100,new Date(now-1*G));

const run={id:'b1',tenantId:'t1',status:'DEPLOYED',deployedAt,targetQueries:Q,
  baselineQueries:perQueryVisibility(baselineMetric,Q)};
let yazilan=null;
const db={boostRun:{findUnique:async()=>run,update:async({data})=>{yazilan=data;return data;}},
          citationMetric:{findMany:async()=>[afterMetric,baselineMetric]}};
const r=await measureBoostImpact('b1',{prismaClient:db,now:()=>now});
console.log('status          :', r.status, '| verdict', r.impact.verdict);
console.log('aggregate       :', JSON.stringify(r.impact.aggregate));
const ozet=summarizeBoostResult({...run,...yazilan,verifiedAt:yazilan.verifiedAt});
console.log('boostResult     :', JSON.stringify(ozet));
console.log('GARANTI         :', JSON.stringify(assessGuarantee(ozet),null,1));

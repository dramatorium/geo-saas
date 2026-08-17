import { test, mock } from 'node:test';
import prisma from '../services/db/prisma.js';

// Gemini %20 gorunur (5 kosudan 1'i), openai kota ile TAMAMEN duser.
mock.module('../services/citation/engines/index.js', {
  namedExports: {
    getEnabledEngines: () => [],
    runBrandScan: async ({ queries, runsPerQuery }) => {
      const runs = []; let k = 0;
      for (const q of queries) for (let i=0;i<runsPerQuery;i++) {
        const gorunur = (k++ % 5) === 0;              // 15 kosudan 3'u -> %20
        runs.push({ engineId:'gemini', engineLabel:'Gemini', query:q, cited:false,
                    mentioned:gorunur, visible:gorunur, competitorsFound:[], sources:[] });
      }
      const n = queries.length*runsPerQuery, v = runs.filter(r=>r.visible).length;
      return { enabledEngineIds:['gemini','openai'], runs, byEngine:{
        gemini:{ label:'Gemini', totalRuns:n, cited:0, mentioned:v, visible:v, visibilityRate:v/n, score:Math.round(v/n*100) },
        openai:{ label:'OpenAI', totalRuns:0, cited:0, mentioned:0, visible:0, error:'openai: 429 insufficient_quota', visibilityRate:0, score:0 },
      }};
    },
  },
});
const { processCitationScan } = await import('../services/queue/processors/citationScannerProcessor.js');

test('GECEN HAFTA 2 MOTOR (skor 60) -> BU HAFTA openai kota (skor 20)', async () => {
  prisma.__reset();
  const t = await prisma.tenant.create({ data:{ name:'Lagant', url:'https://lagant.com.tr',
    businessType:'mimarlik', industryKeywords:['mimar'], trackedQueries:['q1','q2','q3','q4','q5'], isActive:true }});

  // GECEN HAFTANIN TAM OLCUMU: gemini %20 + openai %100 -> havuz %60
  await prisma.citationMetric.create({ data:{ tenantId:t.id, score:60,
    scannedAt:new Date(Date.now()-7*86400000), competitorMentions:{},
    selfMentions:{ engines:['gemini','openai'], totalRuns:30, visibilityRate:0.6,
      byEngine:{ gemini:{label:'Gemini',totalRuns:15,score:20}, openai:{label:'OpenAI',totalRuns:15,score:100} },
      coverage:{ complete:true, expectedRunsPerEngine:15 }, runs:[] }}});

  const r = await processCitationScan({ data:{ tenantId:t.id }, opts:{attempts:5}, attemptsMade:0 });
  console.log('\n>> BU HAFTAKI SKOR      :', r.score, '(gecen hafta 60)');
  console.log('>> GEMINI GERCEKTE      : %20 -> %20  (DEGISMEDI)');
  const a = await prisma.anomalyLog.findMany({ where:{ tenantId:t.id }});
  console.log('>> MUSTERIYE GIDEN ALARM:', JSON.stringify(a.map(x=>({s:x.severity,d:x.description})), null, 1));
  const { comparableScoreSeries } = await import('../services/citation/measurement.js');
  const ms = await prisma.citationMetric.findMany({ where:{tenantId:t.id}, orderBy:{scannedAt:'desc'} });
  console.log('>> comparableScoreSeries:', JSON.stringify(comparableScoreSeries(ms)));
});

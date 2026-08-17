import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../services/db/prisma.js';

// GERCEK isleyiciyi calistir; YALNIZ motor kayit defterini sahtele.
// Senaryo: 2 motor etkin; openai insufficient_quota ile TAMAMEN dustu, gemini tamam.
mock.module('../services/citation/engines/index.js', {
  namedExports: {
    getEnabledEngines: () => [],
    runBrandScan: async ({ queries, runsPerQuery }) => {
      const runs = [];
      for (const q of queries) for (let i=0;i<runsPerQuery;i++) {
        runs.push({ engineId:'gemini', engineLabel:'Gemini', query:q, cited:false, mentioned:true,
                    visible:true, competitorsFound:[], sources:[] });
      }
      const n = queries.length * runsPerQuery;
      return {
        enabledEngineIds: ['gemini','openai'],
        runs,
        byEngine: {
          gemini: { label:'Gemini', totalRuns:n, cited:0, mentioned:n, visible:n, visibilityRate:1, score:100 },
          // motorTara hata yolunun BIREBIR ciktisi
          openai: { label:'OpenAI', totalRuns:0, cited:0, mentioned:0, visible:0,
                    error:'openai: 429 insufficient_quota', visibilityRate:0, score:0 },
        },
      };
    },
  },
});

const { processCitationScan } = await import('../services/queue/processors/citationScannerProcessor.js');

test('KISMI KAPSAM: openai kota ile dustu, gemini tamam', async () => {
  prisma.__reset();
  const t = await prisma.tenant.create({ data: {
    name:'Lagant', url:'https://lagant.com.tr', businessType:'mimarlik',
    industryKeywords:['mimar','Ankara'], trackedQueries:['q1','q2','q3','q4','q5'], isActive:true,
  }});

  const job = { data:{ tenantId: t.id }, opts:{ attempts: 5 }, attemptsMade: 0 };
  const r = await processCitationScan(job);
  console.log('\n>> is SONUCU (firlatti mi?) :', JSON.stringify({score:r.score}));

  const metrics = await prisma.citationMetric.findMany({ where:{ tenantId: t.id }});
  const m = metrics[0];
  console.log('>> KAYDEDILEN engines       :', JSON.stringify(m.selfMentions.engines));
  console.log('>> KAYDEDILEN byEngine ids  :', JSON.stringify(Object.keys(m.selfMentions.byEngine)));
  console.log('>> KAYDEDILEN coverage      :', JSON.stringify(m.selfMentions.coverage));
  console.log('>> openai HATASI kayitta mi?:', JSON.stringify(m.selfMentions.byEngine.openai ?? null));

  const { isCompleteMetric, summarizeMetricCoverage } = await import('../services/citation/measurement.js');
  console.log('>> isCompleteMetric         :', isCompleteMetric(m));
  console.log('>> summarizeMetricCoverage  :', JSON.stringify(summarizeMetricCoverage(m)));

  const anomalies = await prisma.anomalyLog.findMany({ where:{ tenantId: t.id }});
  console.log('>> YAZILAN ANOMALI SAYISI   :', anomalies.length, JSON.stringify(anomalies.map(a=>a.description)));
});

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const execute = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/impacto-disec.py', import.meta.url));
const maxRows = 10000, maxInput = 2 * 1024 * 1024;
const routes = ['Converter','Desenvolver','Conectar','Nutrir'];
const pillars = ['maturity','alignment','readiness'];
// Static Python launcher: no shell, no user-provided code, no inherited secrets.
const launcher = 'import resource,runpy,sys; resource.setrlimit(resource.RLIMIT_AS,(536870912,536870912)); resource.setrlimit(resource.RLIMIT_CPU,(3,3)); sys.argv=sys.argv[1:]; runpy.run_path(sys.argv[0],run_name="__main__")';
let active = 0;
const count = n => Number.isSafeInteger(n) && n >= 0;
const score = n => Number.isFinite(n) && n >= 0 && n <= 100 ? n : '';
const csv = value => '"' + String(value ?? '').replaceAll('"','""') + '"';
const signature = m => JSON.stringify([m.model,pillars.map(p=>m.weights?.[p]),m.evidenceAboveScore,m.scale.map(s=>s.value),m.criteria.map(c=>[c.id,c.pillar,c.weight,c.required])]);
export const changesCalculation = (baseline, config) => signature(baseline) !== signature(config);

export async function runPortfolioImpact({baseVersion,baseline,config,rows,cutoffsOnly=false,advanced=false,semanticChange=false}) {
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 1 || !Array.isArray(rows) || typeof cutoffsOnly !== 'boolean') throw Error('IMPACT_INVALID');
  if (rows.length > (advanced ? 500 : maxRows)) throw Error('IMPACT_LIMIT');
  if (active >= 2) throw Error('IMPACT_BUSY');
  if ([baseline,config].some(m=>!m || pillars.some((p,i)=>m.weights?.[p] !== [40,40,20][i]))) throw Error('IMPACT_INVALID');
  const changed = changesCalculation(baseline, config);
  if (!advanced && changed && !cutoffsOnly) throw Error('IMPACT_REQUIRES_CUTOFFS_ONLY');
  const partial = advanced ? cutoffsOnly && (changed || semanticChange) : changed;
  const method = {baseVersion,baseline,config};
  const proposal = JSON.stringify(advanced ? {
    proposal:method,cutoffsOnly,semanticChange,
    rows:rows.map(r=>({
      id:r.resultStatus==='PUBLISHED' ? r.evaluationId : null,
      version:r.methodVersion,publication:r.resultStatus,status:r.route,
      notes:r.pillars,officialScore:r.score,criteria:r.criteria,sector:r.sector,vertical:r.vertical,
    })),
  } : method);
  const records = advanced ? '' : [['Avaliação','Versão','Estado','Trilha','Maturidade','Alinhamento'], ...rows.map(r=>[r.evaluationId,r.methodVersion,r.resultStatus,r.route,score(r.pillars?.maturity),score(r.pillars?.alignment)])].map(r=>r.map(csv).join(';')).join('\n');
  if (Buffer.byteLength(proposal) + Buffer.byteLength(records) > maxInput) throw Error('IMPACT_LIMIT');
  active++;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(),'adtis-impact-'));
    const jsonPath=join(dir,'proposal.json'), csvPath=join(dir,'portfolio.csv');
    await writeFile(jsonPath,proposal,{mode:0o600,flag:'wx'});
    if (!advanced) await writeFile(csvPath,records,{mode:0o600,flag:'wx'});
    const args = advanced ? ['--servico',jsonPath] : [jsonPath,csvPath,...(cutoffsOnly?['--somente-cortes']:[])];
    const {stdout} = await execute('python3',['-I','-B','-c',launcher,script,...args],{env:{PATH:process.env.PATH||'/usr/bin:/bin',LANG:'C.UTF-8'},timeout:5000,killSignal:'SIGKILL',maxBuffer:advanced ? 524288 : 65536,encoding:'utf8',shell:false,cwd:dir});
    const report=JSON.parse(stdout), matrix=report.matriz_trilha_atual_para_simulada;
    const cells=routes.flatMap(from=>routes.map(to=>matrix?.[from]?.[to]));
    const comparable=report.avaliacoes_comparaveis, changed=report.avaliacoes_com_mudanca_de_trilha;
    const skipped=Object.values(report.registros_excluidos||{});
    if (report.versao_referencia!==baseVersion || report.registros_lidos!==rows.length || report.ha_mudancas_de_calculo_fora_da_simulacao!==partial || !cells.every(count) || !skipped.every(count) || !count(comparable) || !count(changed) || cells.reduce((a,b)=>a+b,0)!==comparable || comparable+skipped.reduce((a,b)=>a+b,0)!==rows.length || changed!==routes.reduce((sum,from)=>sum+routes.filter(to=>from!==to).reduce((s,to)=>s+matrix[from][to],0),0) || report.avaliacoes_sem_mudanca_de_trilha!==comparable-changed) throw Error('IMPACT_OUTPUT_INVALID');
    if (advanced) {
      const ids = new Set(rows.map(r=>r.evaluationId));
      const details = report.mudancas;
      const groups = report.grupos;
      if (!Array.isArray(details) || details.length > comparable || new Set(details.map(r=>r.id)).size !== details.length ||
          !details.every(r=>ids.has(r.id) && routes.includes(r.trilha_atual) && routes.includes(r.trilha_simulada) &&
            [r.nota_atual,r.nota_simulada,r.variacao].every(Number.isFinite)) ||
          !count(report.avaliacoes_com_mudanca_de_nota) || report.avaliacoes_com_mudanca_de_nota > comparable ||
          !['setor','vertical','faixa_maturidade'].every(k=>Array.isArray(groups?.[k]) &&
            groups[k].every(g=>typeof g.nome==='string' && count(g.avaliacoes) && count(g.mudaram_trilha) &&
              g.mudaram_trilha<=g.avaliacoes && Number.isFinite(g.variacao_media)) &&
            groups[k].reduce((n,g)=>n+g.avaliacoes,0)===comparable) ||
          !Array.isArray(report.sensibilidade) ||
          !report.sensibilidade.every(r=>config.criteria.some(c=>c.id===r.id && c.pillar===r.pilar) && Number.isFinite(r.amplitude_pontos))) {
        throw Error('IMPACT_OUTPUT_INVALID');
      }
    }
    return report;
  } catch { throw Error('IMPACT_EXECUTION_FAILED'); }
  finally { try { if(dir) await rm(dir,{recursive:true,force:true}); } finally { active--; } }
}

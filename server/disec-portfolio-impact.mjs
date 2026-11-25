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
const signature = m => JSON.stringify([pillars.map(p=>m.aggregation[p]),m.scale.map(s=>s.value),m.criteria.map(c=>[c.id,c.pillar,c.weight,c.required]).sort((a,b)=>a[0].localeCompare(b[0]))]);

export async function runPortfolioImpact({baseVersion,baseline,config,rows,cutoffsOnly=false}) {
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 1 || !Array.isArray(rows) || typeof cutoffsOnly !== 'boolean') throw Error('IMPACT_INVALID');
  if (rows.length > maxRows) throw Error('IMPACT_LIMIT');
  if (active >= 2) throw Error('IMPACT_BUSY');
  if ([baseline,config].some(m=>!m || pillars.some((p,i)=>m.weights?.[p] !== [40,40,20][i]))) throw Error('IMPACT_INVALID');
  const partial = signature(baseline) !== signature(config);
  if (partial && !cutoffsOnly) throw Error('IMPACT_REQUIRES_CUTOFFS_ONLY');
  const proposal = JSON.stringify({baseVersion,baseline,config});
  const records = [['Avaliação','Versão','Estado','Trilha','Maturidade','Alinhamento'], ...rows.map(r=>[r.evaluationId,r.methodVersion,r.resultStatus,r.route,score(r.pillars?.maturity),score(r.pillars?.alignment)])].map(r=>r.map(csv).join(';')).join('\n');
  if (Buffer.byteLength(proposal) + Buffer.byteLength(records) > maxInput) throw Error('IMPACT_LIMIT');
  active++;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(),'adtis-impact-'));
    const jsonPath=join(dir,'proposal.json'), csvPath=join(dir,'portfolio.csv');
    await writeFile(jsonPath,proposal,{mode:0o600,flag:'wx'});
    await writeFile(csvPath,records,{mode:0o600,flag:'wx'});
    const {stdout} = await execute('python3',['-I','-B','-c',launcher,script,jsonPath,csvPath,...(cutoffsOnly?['--somente-cortes']:[])],{env:{PATH:process.env.PATH||'/usr/bin:/bin',LANG:'C.UTF-8'},timeout:5000,killSignal:'SIGKILL',maxBuffer:65536,encoding:'utf8',shell:false,cwd:dir});
    const report=JSON.parse(stdout), matrix=report.matriz_trilha_atual_para_simulada;
    const cells=routes.flatMap(from=>routes.map(to=>matrix?.[from]?.[to]));
    const comparable=report.avaliacoes_comparaveis, changed=report.avaliacoes_com_mudanca_de_trilha;
    const skipped=Object.values(report.registros_excluidos||{});
    if (report.versao_referencia!==baseVersion || report.registros_lidos!==rows.length || report.ha_mudancas_de_calculo_fora_da_simulacao!==partial || !cells.every(count) || !skipped.every(count) || !count(comparable) || !count(changed) || cells.reduce((a,b)=>a+b,0)!==comparable || comparable+skipped.reduce((a,b)=>a+b,0)!==rows.length || changed!==routes.reduce((sum,from)=>sum+routes.filter(to=>from!==to).reduce((s,to)=>s+matrix[from][to],0),0) || report.avaliacoes_sem_mudanca_de_trilha!==comparable-changed) throw Error('IMPACT_OUTPUT_INVALID');
    return report;
  } catch { throw Error('IMPACT_EXECUTION_FAILED'); }
  finally { try { if(dir) await rm(dir,{recursive:true,force:true}); } finally { active--; } }
}

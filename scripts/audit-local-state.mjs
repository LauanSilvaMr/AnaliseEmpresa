import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Local inspection only. No fetch, reset, checkout, stash, migration or secret values.
export function auditLocalState(cwd=process.cwd()) {
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
  const optional=(...args)=>{try{return git(...args).trim();}catch{return null;}};
  const countZ=s=>s.split('\0').filter(Boolean).length;
  const head=git('rev-parse','--verify','HEAD').trim();
  const branch=optional('symbolic-ref','--short','HEAD');
  const upstream=branch?optional('rev-parse','--abbrev-ref','--symbolic-full-name','@{upstream}'):null;
  const upstreamHead=upstream?git('rev-parse','--verify','@{upstream}').trim():null;
  const [ahead,behind]=upstream?git('rev-list','--left-right','--count','HEAD...@{upstream}').trim().split(/\s+/).map(Number):[null,null];
  const staged=countZ(git('diff','--cached','--name-only','-z'));
  const unstaged=countZ(git('diff','--name-only','-z'));
  const untracked=countZ(git('ls-files','--others','--exclude-standard','-z'));
  const conflicts=countZ(git('diff','--name-only','--diff-filter=U','-z'));
  const clean=git('status','--porcelain=v1','-z','--untracked-files=all').length===0;
  const stashes=git('stash','list','--format=%H').split('\n').filter(Boolean).length;
  const reflogEntries=git('reflog','show','--all','--format=%H').split('\n').filter(Boolean).length;
  const worktrees=git('worktree','list','--porcelain','-z').split('\0').filter(x=>x.startsWith('worktree ')).length;
  return {head,branch,upstream,upstreamHead,ahead,behind,clean,staged,unstaged,untracked,conflicts,stashes,reflogEntries,worktrees,remoteFreshness:'NOT_CHECKED'};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(auditLocalState(),null,2)); }
  catch { console.error('AUDIT_LOCAL_STATE_UNAVAILABLE');process.exitCode=1; }
}

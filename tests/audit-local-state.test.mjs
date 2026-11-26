import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditLocalState } from '../scripts/audit-local-state.mjs';

function fixture(t) {
  const cwd=mkdtempSync(join(tmpdir(),'adtis-audit-test-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b','audit-test');git('config','user.name','Test');git('config','user.email','test@example.invalid');
  writeFileSync(join(cwd,'tracked.txt'),'initial');git('add','tracked.txt');git('commit','-m','initial');
  return {cwd,git,head:git('rev-parse','HEAD')};
}
test('reports a clean checkout but cannot claim freshness from a cached or absent remote',t=>{
  const {cwd,head}=fixture(t);
  const r=auditLocalState(cwd);
  assert.equal(r.head,head);assert.equal(r.branch,'audit-test');assert.equal(r.clean,true);
  assert.equal(r.upstream,null);assert.equal(r.remoteFreshness,'NOT_CHECKED');assert.equal(r.worktrees,1);
});
test('counts staged, unstaged, untracked and stash without exposing file contents or names',t=>{
  const {cwd,git}=fixture(t);
  writeFileSync(join(cwd,'tracked.txt'),'secret-stash');git('stash','push','-m','secret-message');
  writeFileSync(join(cwd,'tracked.txt'),'secret-staged');git('add','tracked.txt');
  writeFileSync(join(cwd,'tracked.txt'),'secret-unstaged');writeFileSync(join(cwd,'private-key-name'),'secret-untracked');
  const r=auditLocalState(cwd);assert.equal(r.clean,false);assert.equal(r.staged,1);assert.equal(r.unstaged,1);assert.equal(r.untracked,1);assert.equal(r.stashes,1);
  assert.doesNotMatch(JSON.stringify(r),/secret-|private-key-name/);
  assert.equal(git('status','--porcelain').split('\n').length,2);
});
test('reports local divergence and detached HEAD without mutating refs',t=>{
  const {cwd,git,head}=fixture(t);
  git('update-ref','refs/remotes/origin/audit-test',head);git('config','branch.audit-test.remote','origin');git('config','branch.audit-test.merge','refs/heads/audit-test');git('config','remote.origin.url','https://example.invalid/repo');git('config','remote.origin.fetch','+refs/heads/*:refs/remotes/origin/*');
  writeFileSync(join(cwd,'tracked.txt'),'next');git('commit','-am','next');
  const next=git('rev-parse','HEAD');const r=auditLocalState(cwd);assert.equal(r.ahead,1);assert.equal(r.behind,0);assert.equal(r.upstream,'origin/audit-test');
  git('checkout','--detach',next);const detached=auditLocalState(cwd);assert.equal(detached.branch,null);assert.equal(detached.head,next);assert.equal(git('rev-parse','HEAD'),next);
});

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { disposableTarget } from './disposable-target.mjs';
import { migrateAnalytics } from '../scripts/migrate-analytics.mjs';
const target=disposableTarget(process.argv[2]);
target.inspect();
const root=await target.client();
try{await migrateAnalytics(root);}finally{await root.end();}
const binary=resolve('.local/homologation-2026-12-02/go-storage-test');
execFileSync(resolve(process.env.HOME,'.local/go/bin/go'),['test','-c','-o',binary,'./internal/storage'],{cwd:resolve('services/analytics-go'),env:{...process.env,CGO_ENABLED:'0'},stdio:'inherit'});
target.inspect();
execFileSync('docker',['cp',binary,`${process.argv[2]}:/tmp/go-storage-test`],{stdio:'inherit'});
for(const phase of ['write','recover']){
 target.inspect();
 execFileSync('docker',['exec','-e','ADTIS_GO_TEST_DISPOSABLE=1','-e',`ADTIS_GO_TEST_PHASE=${phase}`,'-e','ANALYTICS_GO_DATABASE_URL=postgres://app_api@127.0.0.1/adtis_v2_test?sslmode=disable&application_name=adtis-go-isolated','-e','ANALYTICS_GO_DB_SSL_DISABLE=1',process.argv[2],'/tmp/go-storage-test','-test.v','-test.run',phase==='recover'?'TestProcessRestartRecovery':'TestPostgres|TestProcessRestartRecovery'],{stdio:'inherit'});
}
console.log('PASS GO_POSTGRES_DURABILITY: transaction rollback, duplicate, timeout, connection recovery, process restart');

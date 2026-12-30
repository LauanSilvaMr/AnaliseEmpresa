import test from 'node:test';
import assert from 'node:assert/strict';
import {connection, workerConnection} from '../server/config.mjs';
test('standalone worker shares API database target with and without explicit port',()=>{
 const saved={...process.env};
 try {
  Object.assign(process.env,{DB_HOST:'localhost',DB_NAME:'synthetic',DB_WORKER_PASSWORD:'synthetic'});
  for(const port of [undefined,'55434']){
   if(port)process.env.DB_PORT=port;else delete process.env.DB_PORT;
   const api=connection(),worker=workerConnection();
   for(const key of ['host','port','database'])assert.equal(worker[key],api[key],key);
   assert.equal(worker.user,'app_worker');
  }
 } finally {process.env=saved;}
});

import pg from 'pg';
import { connection } from '../server/config.mjs';
import { migrate } from './migrate.mjs';
import { migrateAnalytics } from './migrate-analytics.mjs';
const password=process.env.DB_WORKER_PASSWORD;
if(!/^[a-f0-9]{64}$/.test(password||''))throw Error('DB_WORKER_PASSWORD must be a generated 32-byte hexadecimal secret');
const client=new pg.Client(connection(true));
await client.connect();
try{
 await migrate(client,{appPassword:process.env.DB_APP_PASSWORD,authPassword:process.env.DB_AUTH_PASSWORD});
 await migrateAnalytics(client);
 const {rows}=await client.query("SELECT rolcanlogin FROM pg_roles WHERE rolname='app_worker'");
 // First provisioning only. Existing worker credentials are never rotated by reload/migration.
 if(rows[0]?.rolcanlogin===false)await client.query(`ALTER ROLE app_worker LOGIN PASSWORD '${password}'`);
 console.log('Core, analytics and worker prerequisites ready.');
}finally{await client.end();}

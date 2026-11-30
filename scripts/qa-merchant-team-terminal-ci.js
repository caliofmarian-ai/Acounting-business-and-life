/** Disposable CI entrypoint for actual owner/worker HTTP and canonical Orders. */
import pg from 'pg';
import {assertTerminal863Safety,runMerchantTeamTerminal863Acceptance} from '../qa-merchant-team-terminal-863.js';
const base='http://127.0.0.1:'+Number(process.env.PORT||3000);
assertTerminal863Safety({base});
if(process.env.STAFF_TERMINAL_HTTP_CI!=='1'||process.env.PGDATABASE!=='abl_terminal_http_ci'||process.env.DATABASE_URL)
 throw new Error('This bootstrap is restricted to the disposable terminal CI database.');
await import('./qa-merchant-team-terminal-http.js');
const pool=new pg.Pool();
try{console.log(JSON.stringify(await runMerchantTeamTerminal863Acceptance({pool,base,ownerAccountId:1})))}
finally{await pool.end()}

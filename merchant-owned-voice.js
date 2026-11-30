import {createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID} from 'node:crypto';

const providerBase = 'https://api.elevenlabs.io/v1/convai';
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const toolName = 'set_pickup_draft';
const error = (status,message) => Object.assign(new Error(message), {status,forMerchant:true});
const scope = ctx => [ctx.accountId,ctx.businessId];

export function ensureOwnedVoiceSchema(db) {
  return db.query(`CREATE TABLE IF NOT EXISTS merchant_owned_voice_agents (
    account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    business_id BIGINT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    connection_id UUID NOT NULL, agent_id TEXT NOT NULL, agent_name TEXT NOT NULL, credential BYTEA NOT NULL,
    PRIMARY KEY (account_id,business_id))`);
}

export function credentialKey(env) {
  const secret = env.MERCHANT_VOICE_CONNECTION_KEY || env.TOKEN_SECRET;
  if (!secret || Buffer.byteLength(secret)<32) return null;
  return hkdfSync('sha256',secret,'Business & Life','merchant-owned-voice/elevenlabs/v1',32);
}

function aad(ctx,id,agent) {
  return Buffer.from(JSON.stringify(['elevenlabs',...scope(ctx),id,agent]));
}

async function providerRead(resource,key,request) {
  let response;
  try {
    response=await request(providerBase+resource,{headers:{'xi-api-key':key},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(response.ok)return await response.json();
  } catch {throw error(503,'ElevenLabs could not be reached. Try again.');}
  if([401,403,404].includes(response.status))throw error(422,'ElevenLabs could not verify access. Check the Agent ID and API key permissions.');
  throw error(503,'ElevenLabs is unavailable. Try again.');
}

const validTool = tool => tool?.name===toolName && tool.type==='client' && tool.expects_response===true &&
  tool.parameters?.properties?.order_json?.type==='string';

async function verifyAgent(agent,key,request) {
  const details=await providerRead('/agents/'+agent,key,request);
  if(details.agent_id!==agent || details.platform_settings?.auth?.enable_auth!==true)
    throw error(422,'Enable authentication on your private ElevenLabs agent.');
  const config=details.conversation_config;
  if(config?.asr?.user_input_audio_format!=='pcm_16000' || !pcmRate(config?.tts?.agent_output_audio_format))
    throw error(422,'Set your agent to PCM 16 kHz microphone input and PCM speaker output.');
  const prompt=config.agent?.prompt;
  let found=prompt?.tools?.some(validTool);
  if(!found){
    for(const id of (prompt?.tool_ids||[]).filter(id=>idPattern.test(id)).slice(0,32)){
      const tool=await providerRead('/tools/'+id,key,request);
      if(validTool(tool.tool_config)){found=true;break;}
    }
  }
  if(!found)throw error(422,'Attach the set_pickup_draft client tool from Agent setup and enable Wait for response.');
  return String(details.name || 'My agent').slice(0,100);
}

async function signedCallUrl(agent,credential,request) {
  const response=await providerRead('/conversation/get-signed-url?agent_id='+agent+'&include_conversation_id=true',credential,request);
  let url;
  try {url=new URL(response.signed_url);}catch{}
  if(!url || url.protocol!=='wss:' || url.host!=='api.elevenlabs.io' || url.pathname!=='/v1/convai/conversation' ||
    url.username || url.password || url.searchParams.get('agent_id')!==agent || !url.searchParams.get('conversation_signature'))
    throw error(503,'ElevenLabs returned an invalid call address.');
  return url.href;
}

export function pcmRate(format) {
  const match=/^pcm_(8000|16000|22050|24000|32000|44100|48000)$/.exec(format||'');
  return match?Number(match[1]):0;
}

export function ownedVoiceStore(db,env,request=fetch) {
  const key=credentialKey(env);
  async function summary(ctx) {
    const {rows}=await db.query('SELECT connection_id,agent_name FROM merchant_owned_voice_agents WHERE account_id=$1 AND business_id=$2',scope(ctx));
    return rows[0] || null;
  }
  return {
    available:!!key,summary,
    async connect(ctx,agent,credential,expected){
      if(!key)throw error(503,'Agent connections are unavailable.');
      if(typeof agent!=='string'||!idPattern.test(agent)||typeof credential!=='string'||!/^[!-~]{12,256}$/.test(credential))
        throw error(400,'Enter the Agent ID and its scoped ElevenLabs API key.');
      const name=await verifyAgent(agent,credential,request);
      await signedCallUrl(agent,credential,request);
      const id=randomUUID(),iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,iv);
      cipher.setAAD(aad(ctx,id,agent));
      const encrypted=Buffer.concat([cipher.update(credential,'utf8'),cipher.final()]);
      const params=[...scope(ctx),id,agent,name,Buffer.concat([iv,cipher.getAuthTag(),encrypted])];
      const result=expected
        ? await db.query('UPDATE merchant_owned_voice_agents SET connection_id=$3,agent_id=$4,agent_name=$5,credential=$6 WHERE account_id=$1 AND business_id=$2 AND connection_id=$7', [...params,expected])
        : await db.query('INSERT INTO merchant_owned_voice_agents(account_id,business_id,connection_id,agent_id,agent_name,credential) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',params);
      if(result.rowCount!==1)throw error(409,'This connection changed. Refresh Orders and try again.');
      return {connection_id:id,agent_name:name};
    },
    async disconnect(ctx,expected) {
      const result=await db.query('DELETE FROM merchant_owned_voice_agents WHERE account_id=$1 AND business_id=$2 AND connection_id=$3',[...scope(ctx),expected]);
      if(!result.rowCount)throw error(409,'This connection changed. Refresh Orders and try again.');
    },
    async callUrl(ctx,expected) {
      const {rows}=await db.query('SELECT agent_id,credential FROM merchant_owned_voice_agents WHERE account_id=$1 AND business_id=$2 AND connection_id=$3',[...scope(ctx),expected]);
      if(!rows.length||!key)throw error(409,'Reconnect your agent before calling.');
      const {agent_id,credential}=rows[0];
      const cipher=createDecipheriv('aes-256-gcm',key,credential.subarray(0,12));
      cipher.setAAD(aad(ctx,expected,agent_id));cipher.setAuthTag(credential.subarray(12,28));
      const providerKey=Buffer.concat([cipher.update(credential.subarray(28)),cipher.final()]);
      try {
        return await signedCallUrl(agent_id,providerKey.toString(),request);
      } finally {providerKey.fill(0);}
    }
  };
}

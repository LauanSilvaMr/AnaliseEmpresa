import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createApp } from "../server/app.mjs";
import { createResendTransport } from "../server/integrations/resend.mjs";
import { createBrevoTransport, brevoIdempotencyKey } from "../server/integrations/brevo.mjs";
import { configuredDeliveryWorker } from "../server/delivery-worker.mjs";
import { createSmtpTransport } from "../server/smtp.mjs";

const key = "re_" + "a".repeat(32);
const from = "ADTIS <acesso@example.com>";
const dedupe = "a".repeat(64);
const details = {
  to: "usuario@example.org",
  subject: "Convite ADTIS",
  url: "https://adtis.example.org/#acesso/invite/" + "b".repeat(64),
  dedupe,
  code: "00412837",
};

test("transport calls the real Resend API contract with provider deduplication", async () => {
  const calls = [];
  const send = createResendTransport({
    apiKey: key, from,
    fetchImpl: async (url, options) => {
      calls.push({url,options});
      return {ok:true,status:200,json:async()=>({id:"4d38c01b-1111-4111-8111-bdd21ad25e3f"})};
    },
  });
  assert.deepEqual(await send(details), {accepted:true,providerMessageId:"4d38c01b-1111-4111-8111-bdd21ad25e3f"});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url,"https://api.resend.com/emails");
  assert.equal(calls[0].options.method,"POST");
  assert.equal(calls[0].options.headers.Authorization, "Bearer " + key);
  assert.equal(calls[0].options.headers["Idempotency-Key"], dedupe);
  assert.equal(calls[0].options.redirect,"error");
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.from,"ADTIS <acesso@example.com>");
  assert.deepEqual(payload.to,["usuario@example.org"]);
  assert.match(payload.text,/00412837/);
  assert.ok(payload.text.includes(details.url));
  assert.equal(payload.subject,details.subject);
  assert.match(payload.text,/ADTIS/);
  assert.match(payload.html,/ADTIS/);
  assert.match(payload.html,/00412837/);
  assert.ok(payload.tags.some(tag => tag.name === 'adtis_correlation' && /^[a-f0-9]{32}$/.test(tag.value)));
});

test("rejects missing credentials, unverified address shape and malicious input", async () => {
  assert.throws(()=>createResendTransport({apiKey:"",from}),/RESEND_API_KEY_REQUIRED/);
  assert.throws(()=>createResendTransport({apiKey:key,from:"noreply@localhost"}),/RESEND_FROM_REQUIRED/);
  const send=createResendTransport({apiKey:key,from,fetchImpl:async()=>({ok:true,json:async()=>({id:"email-12345678"})})});
  await assert.rejects(send({...details,to:"user@example.com\r\nBCC:bad@example.com"}),/INVALID_VERIFICATION_EMAIL/);
  await assert.rejects(send({...details,code:"1234567"}),/INVALID_VERIFICATION_EMAIL/);
  await assert.rejects(send({...details,url:"http://evil.example.org/link"}),/INVALID_VERIFICATION_EMAIL/);
  await assert.rejects(send({...details,subject:"Convite\r\nBcc"}),/INVALID_VERIFICATION_EMAIL/);
});

test("provider errors do not claim success or disclose error responses", async () => {
  const send=createResendTransport({
    apiKey:key,from,
    fetchImpl:async()=>({ok:false,status:403,json:async()=>({message:"SECRET_PROVIDER_DETAILS"})}),
  });
  await assert.rejects(send(details),error=>error.message==="RESEND_DELIVERY_REJECTED");
  const malformed=createResendTransport({apiKey:key,from,fetchImpl:async()=>({ok:true,json:async()=>({})})});
  await assert.rejects(malformed(details),/RESEND_RESPONSE_INVALID/);
  const network=createResendTransport({apiKey:key,from,fetchImpl:async()=>{throw Error("token: " + key);}});
  await assert.rejects(network(details),error=>error.message==="RESEND_NETWORK_FAILURE"&&!error.message.includes(key));
});

test("real delivery worker refuses missing API key and unsupported providers", () => {
  assert.throws(()=>configuredDeliveryWorker(async()=>{},{
    EMAIL_PROVIDER:"resend",RESEND_FROM:from,APP_ORIGIN:"https://adtis.example.org",
  }),/RESEND_API_KEY_REQUIRED/);
  assert.throws(()=>configuredDeliveryWorker(async()=>{},{
    EMAIL_PROVIDER:"unknown",APP_ORIGIN:"https://adtis.example.org",
  }),/EMAIL_PROVIDER_UNSUPPORTED/);
  const worker=configuredDeliveryWorker(async()=>({rows:[{item:null}]}),{
    EMAIL_PROVIDER:"resend",RESEND_API_KEY:key,RESEND_FROM:from,
    APP_ORIGIN:"https://adtis.example.org",ADTIS_DELIVERY_KEY:"1".repeat(64),
  });
  assert.equal(typeof worker,"function");
});

test('Brevo sends branded verification mail with stable provider idempotency key',async()=>{
 const calls=[],apiKey='synthetic-test-key-no-network';
 const send=createBrevoTransport({apiKey,fromEmail:'acesso@example.com',fromName:'ADTIS',fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,status:201,json:async()=>({messageId:'<synthetic@example.com>'})};}});
 assert.deepEqual(await send(details),{accepted:true});assert.deepEqual(await send(details),{accepted:true});
 assert.equal(calls[0].url,'https://api.brevo.com/v3/smtp/email');assert.equal(calls[0].options.headers['api-key'],apiKey);assert.equal(calls[0].options.redirect,'error');
 const body=JSON.parse(calls[0].options.body),second=JSON.parse(calls[1].options.body);
 assert.deepEqual(body.sender,{email:'acesso@example.com',name:'ADTIS'});assert.deepEqual(body.to,[{email:details.to}]);assert.equal(body.subject,details.subject);
 assert.match(body.htmlContent,/ADTIS/);
 assert.match(body.textContent,/00412837/);
 assert.match(body.htmlContent,/00412837/);assert.match(body.headers.idempotencyKey,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.equal(body.headers.idempotencyKey,second.headers.idempotencyKey);assert.notEqual(brevoIdempotencyKey(dedupe),brevoIdempotencyKey('b'.repeat(64)));
});
test('Brevo does not leak secrets or mark malformed or rejected requests accepted',async()=>{
 const apiKey='synthetic-test-key-no-network',fromEmail='acesso@example.com';
 assert.throws(()=>createBrevoTransport({apiKey:'',fromEmail}),/BREVO_API_KEY_REQUIRED/);
 assert.throws(()=>createBrevoTransport({apiKey,fromEmail:'localhost'}),/BREVO_FROM_REQUIRED/);
 const fake=result=>createBrevoTransport({apiKey,fromEmail,fetchImpl:async()=>result});
 await assert.rejects(fake({ok:false,json:async()=>({code:'unauthorized',message:apiKey})})(details),e=>e.message==='BREVO_DELIVERY_REJECTED');
 await assert.rejects(fake({ok:true,json:async()=>({})})(details),/BREVO_RESPONSE_INVALID/);
 await assert.rejects(fake({ok:false,json:async()=>({code:'duplicate_parameter',message:'duplicate contact'})})(details),/BREVO_DELIVERY_REJECTED/);
 assert.deepEqual(await fake({ok:false,json:async()=>({code:'duplicate_parameter',message:'idempotency key already processed'})})(details),{accepted:true});
 const network=createBrevoTransport({apiKey,fromEmail,fetchImpl:async()=>{throw Error(apiKey);}});
 await assert.rejects(network(details),e=>e.message==='BREVO_NETWORK_FAILURE');
 await assert.rejects(network({...details,url:'http://evil.example.org/x'}),/INVALID_VERIFICATION_EMAIL/);
});
test('Brevo is an explicitly selectable real delivery provider',async()=>{
 assert.throws(()=>configuredDeliveryWorker(async()=>{},{EMAIL_PROVIDER:'brevo',BREVO_FROM_EMAIL:'acesso@example.com'}),/BREVO_API_KEY_REQUIRED/);
 const worker=configuredDeliveryWorker(async()=>({rows:[{item:null}]}),{EMAIL_PROVIDER:'brevo',BREVO_API_KEY:'synthetic-test-key-no-network',BREVO_FROM_EMAIL:'acesso@example.com',APP_ORIGIN:'https://adtis.example.org',ADTIS_DELIVERY_KEY:'1'.repeat(64)});
 assert.equal(await worker(),false);
});

test("a delivery worker with an invalid encryption key fails before claiming messages",()=>{
 assert.throws(()=>configuredDeliveryWorker(async()=>assert.fail("queue accessed"),{
   EMAIL_PROVIDER:"resend",RESEND_API_KEY:key,RESEND_FROM:from,
   APP_ORIGIN:"https://adtis.example.org",ADTIS_DELIVERY_KEY:"invalid",
 }),/DELIVERY_KEY_REQUIRED/);
});

test("SMTP uses the authorized address in the envelope and ADTIS in the message", async () => {
  let dataMode = false;
  const envelope = [];
  const body = [];
  const server = createServer(socket => {
    socket.write("220 smtp.example.org\r\n");
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (dataMode && line !== ".") {
          body.push(line);
        } else if (line === "DATA") {
          dataMode = true;
          socket.write("354 Continue\r\n");
        } else if (line === "QUIT") {
          socket.end("221 Bye\r\n");
        } else {
          dataMode = false;
          envelope.push(line);
          socket.write("250 OK\r\n");
        }
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const send = createSmtpTransport({ host:"127.0.0.1",port:server.address().port,secure:false,from });
    await send({...details,subject:"Convite ADTIS"});
    assert.ok(envelope.includes("MAIL FROM:<acesso@example.com>"));
    assert.ok(body.includes("From: ADTIS <acesso@example.com>"));
    const parts=body.join("\r\n").split("Content-Transfer-Encoding: base64\r\n\r\n").slice(1).map(value=>Buffer.from(value.split("\r\n--")[0].replaceAll("\r\n",""),"base64").toString("utf8"));
    assert.equal(parts.length,2);
    assert.ok(parts[0].includes("ADTIS — acesso seguro"));
    assert.match(parts[1],/lang="pt-BR"/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});


test("the Resend webhook accepts a signed receipt without a browser session or origin", async () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    AUTH_MODE: process.env.AUTH_MODE,
    DEMO_MODE: process.env.DEMO_MODE,
    RESEND_WEBHOOK_SECRET: process.env.RESEND_WEBHOOK_SECRET,
  };
  const secret = randomBytes(32);
  Object.assign(process.env, {
    NODE_ENV: "test", AUTH_MODE: "", DEMO_MODE: "true",
    RESEND_WEBHOOK_SECRET: "whsec_" + secret.toString("base64"),
  });
  const receipts = [];
  const app = createApp({ services: {
    recordResendReceipt: async (receipt) => { receipts.push(receipt); return true; },
  } });
  try {
    app.listen(0, "127.0.0.1");
    await once(app, "listening");
    const emailId = "4d38c01b-1111-4111-8111-bdd21ad25e3f";
    const createdAt = new Date().toISOString();
    const body = Buffer.from(JSON.stringify({
      type: "email.delivered", created_at: createdAt,
      data: { email_id: emailId, tags: { adtis_transactional: "1" }, to: ["test@example.invalid"] },
    }) + "\n");
    const id = "msg_adtis_test_delivery";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secret)
      .update(id + "." + timestamp + ".").update(body).digest("base64");
    const response = await fetch("http://127.0.0.1:" + app.address().port + "/api/webhooks/resend", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json", "svix-id": id,
        "svix-timestamp": timestamp, "svix-signature": "v1," + signature,
      },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(receipts, [{ eventId:id, payloadHash:createHash('sha256').update(body).digest('hex'), emailId, state: "DELIVERED", createdAt }]);
  } finally {
    await new Promise((resolve) => app.close(resolve));
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

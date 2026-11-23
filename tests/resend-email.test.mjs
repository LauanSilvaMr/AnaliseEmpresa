import test from "node:test";
import assert from "node:assert/strict";
import { createResendTransport } from "../server/integrations/resend.mjs";
import { configuredDeliveryWorker } from "../server/delivery-worker.mjs";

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
  assert.deepEqual(await send(details), {accepted:true});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url,"https://api.resend.com/emails");
  assert.equal(calls[0].options.method,"POST");
  assert.equal(calls[0].options.headers.Authorization, "Bearer " + key);
  assert.equal(calls[0].options.headers["Idempotency-Key"], dedupe);
  assert.equal(calls[0].options.redirect,"error");
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.from,from);
  assert.deepEqual(payload.to,["usuario@example.org"]);
  assert.match(payload.text,/00412837/);
  assert.ok(payload.text.includes(details.url));
  assert.equal(payload.subject,details.subject);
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

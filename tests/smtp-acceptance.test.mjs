import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createSmtpTransport } from '../server/smtp.mjs';

const message = {to:'user@example.invalid',subject:'Verificação',url:'https://example.invalid/#teste',dedupe:'a'.repeat(64),code:'12345678'};

async function smtp(t, {dataReply=250, quitReply=221, closeAfterData=false} = {}) {
  let accepted = 0;
  const sockets = new Set();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.on('close',()=>sockets.delete(socket));
    socket.on('error',()=>{});
    socket.write('220 local test\r\n');
    let buffer='', data=false;
    socket.on('data',chunk=>{
      buffer+=chunk.toString();
      const lines=buffer.split('\r\n');buffer=lines.pop();
      for(const line of lines) {
        if(data) {
          if(line!=='.') continue;
          data=false;
          if(dataReply===250) accepted++;
          const reply=dataReply+' data result\r\n';
          if(closeAfterData) socket.end(reply); else socket.write(reply);
        } else if(line==='DATA') { data=true;socket.write('354 continue\r\n'); }
        else if(line==='QUIT') socket.end(quitReply+' quit result\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{for(const socket of sockets) socket.destroy();await new Promise(resolve=>server.close(resolve));});
  const send=createSmtpTransport({host:'127.0.0.1',port:server.address().port,secure:false,from:'sender@example.invalid',timeout:300});
  return {send,accepted:()=>accepted};
}

test('SMTP aceito após DATA não vira falha quando QUIT é rejeitado', {timeout:3000}, async t=>{
  const relay=await smtp(t,{quitReply:500});
  await relay.send(message);
  assert.equal(relay.accepted(),1);
});

test('SMTP aceito após DATA permanece aceito quando conexão fecha antes de QUIT', {timeout:3000}, async t=>{
  const relay=await smtp(t,{closeAfterData:true});
  await relay.send(message);
  assert.equal(relay.accepted(),1);
});

test('SMTP rejeitado após DATA continua sendo falha de envio', {timeout:3000}, async t=>{
  const relay=await smtp(t,{dataReply:451});
  await assert.rejects(relay.send(message),/SMTP_REJECTED/);
  assert.equal(relay.accepted(),0);
});

test('SMTP aceito e encerrado normalmente', {timeout:3000}, async t=>{
  const relay=await smtp(t);
  await relay.send(message);
  assert.equal(relay.accepted(),1);
});

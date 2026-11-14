import net from 'node:net';
import tls from 'node:tls';
const address = value => {
  if (typeof value !== 'string' || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value)) throw Error('INVALID_MAIL_ADDRESS');
  return value;
};
// No shell, log, disk spool, disabled certificate checks or raw token in an API response.
export function createSmtpTransport({host,port=465,secure=true,starttls=false,user,password,from,timeout=10000,ca}) {
  address(from);
  const local=['127.0.0.1','localhost','::1'].includes(host);
  if (!host || (!secure && !starttls && !local)) throw Error('SMTP_TLS_REQUIRED');
  if (user && !secure && !starttls) throw Error('SMTP_AUTH_REQUIRES_TLS');
  return async ({to,subject,url,dedupe,code}) => {
    address(to);
    if (/[\r\n]/.test(subject) || !/^[a-f0-9]{64}$/.test(dedupe) || (code !== undefined && !/^\d{8}$/.test(code))) throw Error('INVALID_MAIL');
    let socket,buffer='',pending=[],responses=[];
    const bind = s => {
      s.setTimeout(timeout,()=>s.destroy(Error('SMTP_TIMEOUT')));
      s.on('data',chunk=>{
        buffer+=chunk.toString('utf8');
        if(buffer.length>65536) return s.destroy(Error('SMTP_RESPONSE_LIMIT'));
        const lines=buffer.split('\r\n');buffer=lines.pop();
        for(const line of lines) if(/^\d{3} /.test(line)) {
          const code=Number(line.slice(0,3)), waiter=pending.shift();
          if(waiter) waiter.resolve(code);else responses.push(code);
        }
      });
      s.on('error',()=>{for(const w of pending.splice(0)) w.reject(Error('SMTP_FAILED'));});
      s.on('close',()=>{for(const w of pending.splice(0)) w.reject(Error('SMTP_CLOSED'));});
    };
    const response = () => responses.length ? Promise.resolve(responses.shift()) : new Promise((resolve,reject)=>pending.push({resolve,reject}));
    const command = async (line,expected) => {
      socket.write(line+'\r\n');
      const code=await response();
      if(!(Array.isArray(expected)?expected:[expected]).includes(code)) throw Error('SMTP_REJECTED');
    };
    try {
      socket=secure?tls.connect({host,port,servername:net.isIP(host)?undefined:host,rejectUnauthorized:true,...(ca?{ca}:{})}):net.connect({host,port});bind(socket);
      if(await response()!==220) throw Error('SMTP_GREETING_REJECTED');
      await command('EHLO adtis.local',250);
      if(starttls && !secure) {
        await command('STARTTLS',220);socket.removeAllListeners('data');
        socket=tls.connect({socket,servername:net.isIP(host)?undefined:host,rejectUnauthorized:true,...(ca?{ca}:{})});buffer='';responses=[];bind(socket);
        await new Promise((resolve,reject)=>{socket.once('secureConnect',resolve);socket.once('error',reject);});
        await command('EHLO adtis.local',250);
      }
      if(user) await command('AUTH PLAIN '+Buffer.from('\0'+user+'\0'+password).toString('base64'),235);
      await command('MAIL FROM:<'+from+'>',250);await command('RCPT TO:<'+to+'>',[250,251]);await command('DATA',354);
      const instructions=code
        ? ['Código de verificação: '+code,'O código expira em poucos minutos e só pode ser usado uma vez.','',url]
        : [url];
      const content=['From: '+from,'To: '+to,'Subject: =?UTF-8?B?'+Buffer.from(subject).toString('base64')+'?=',
        'Message-ID: <'+dedupe+'@adtis.local>','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','',
        'Use este link de acesso pessoal. Não encaminhe a terceiros.',...instructions,''].join('\r\n').replace(/(^|\r\n)\./g,'$1..');
      await command(content+'\r\n.',250);await command('QUIT',221);
    } finally {socket?.destroy();}
  };
}

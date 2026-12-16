// Bounded per-process fixed-window admission control. Never evict a live limit.
export function createRequestLimiter({clock=Date.now,capacity=2000,maxRequests=240}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1||!Number.isSafeInteger(maxRequests)||maxRequests<1)throw Error('INVALID_REQUEST_LIMITS');
 const counts=new Map();let window=null;
 return {allow(key){
  const current=Math.floor(clock()/60000);
  if(current!==window){counts.clear();window=current;}
  const id=key||'unknown';
  if(!counts.has(id)&&counts.size>=capacity)return false;
  const count=counts.get(id)||0;
  if(count>=maxRequests)return false;
  counts.set(id,count+1);return true;
 }};
}

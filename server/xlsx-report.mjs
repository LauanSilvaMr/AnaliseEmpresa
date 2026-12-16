// Minimal OOXML workbook, stored ZIP entries, no third-party dependency.
// Strings use inlineStr rather than formulas, including strings starting with "=".
import { Buffer } from 'node:buffer';
const table=Array.from({length:256},(_,i)=>{let n=i;for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
export function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=(n>>>8)^table[(n^b)&255];return (n^0xffffffff)>>>0;}
function zip(entries){
 const chunks=[],directory=[];let offset=0,total=0;
 for(const [filename,source] of entries){
  const name=Buffer.from(filename,'utf8'),data=Buffer.from(source,'utf8'),crc=crc32(data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
  const entry=Buffer.alloc(46);entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(0x800,8);entry.writeUInt16LE(33,14);entry.writeUInt32LE(crc,16);entry.writeUInt32LE(data.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(name.length,28);entry.writeUInt32LE(offset,42);
  chunks.push(local,name,data);directory.push(entry,name);offset+=local.length+name.length+data.length;total+=entry.length+name.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(total,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,...directory,end]);
}
const xml=s=>String(s).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const col=index=>{let s='',n=index+1;while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;};
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export function workbook(rows,sheetName="DISEC"){
 if(!Array.isArray(rows)||rows.length>20001||rows.some(r=>!Array.isArray(r)||r.length>64))throw Error('EXPORT_LIMIT');
 const records=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>{
  if(value==null||value==='')return '';
  const ref=col(j)+(i+1);
  if(typeof value==='number'&&Number.isFinite(value))return '<c r="'+ref+'"><v>'+value+'</v></c>';
  const v=value instanceof Date?value.toISOString():String(value);
  return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v.slice(0,32767))+'</t></is></c>';
 }).join('')+'</row>').join('');
 const last=col(Math.max(0,(rows[0]?.length||1)-1))+(Math.max(1,rows.length));
 return zip([
  ['[Content_Types].xml',header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
  ['_rels/.rels',header+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml',header+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="'+xml(sheetName==='Inteligência'?sheetName:'DISEC')+'" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels',header+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
  ['xl/worksheets/sheet1.xml',header+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="4" width="28" customWidth="1"/><col min="5" max="15" width="19" customWidth="1"/></cols><sheetData>'+records+'</sheetData><autoFilter ref="A1:'+last+'"/></worksheet>']
 ]);
}

import test from 'node:test';import assert from 'node:assert/strict';import {workbook,crc32} from '../server/xlsx-report.mjs';
test('XLSX is a valid stored ZIP with expected parts and safe inline strings',()=>{
 assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
 const b=workbook([['Nome','Nota','Pendente'],['=1+1 & Saúde',0,null],['Empresa',60.25,undefined]]);
 const entries=new Map();let offset=0;
 while(b.readUInt32LE(offset)===0x04034b50){const crc=b.readUInt32LE(offset+14),size=b.readUInt32LE(offset+18),n=b.readUInt16LE(offset+26),extra=b.readUInt16LE(offset+28),start=offset+30+n+extra,name=b.subarray(offset+30,offset+30+n).toString();const data=b.subarray(start,start+size);assert.equal(crc32(data),crc);entries.set(name,data.toString());offset=start+size;}
 assert.equal(b.readUInt32LE(offset),0x02014b50);assert.equal(b.readUInt32LE(b.length-22),0x06054b50);assert.equal(b.readUInt16LE(b.length-12),5);assert.equal(b.readUInt32LE(b.length-6),offset);assert.equal(entries.size,5);
 const sheet=entries.get('xl/worksheets/sheet1.xml');assert.match(sheet,/<c r="A2" t="inlineStr"><is><t xml:space="preserve">=1\+1 &amp; Saúde/);assert.match(sheet,/<c r="B2"><v>0<\/v>/);assert.match(sheet,/<c r="B3"><v>60\.25<\/v>/);assert.doesNotMatch(sheet,/<f>|r="C2"|r="C3"/);assert.match(sheet,/<autoFilter ref="A1:C3"/);
});
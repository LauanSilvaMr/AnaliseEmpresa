// Quote every field; never let untrusted spreadsheet text become a formula.
export function csvCell(value){
 let text=value==null?'':String(value);
 if(typeof value==='string'&&(/^[\s\u0000-\u001f\uFEFF]*[=+\-@]/u.test(text)||/^[\t\r\n]/.test(text)))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
export function strategicCsv(headers,rows){
 return '\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
}

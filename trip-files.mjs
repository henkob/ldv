const profileColumns = {förnamn:'first_name',efternamn:'last_name',smeknamn:'nickname',telefon:'phone',presentation:'who_is_who'};
export function csvRows(text){
 text=text.replace(/^\uFEFF/,'');
 const delimiter=text.split(/\r?\n/,1)[0].includes(';')?';':',';
 const rows=[];let row=[],field='',quoted=false,closed=false;
 function finish(){row.push(field);field='';closed=false}
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch!=='"'){field+=ch;continue}
   if(text[i+1]==='"'){field+='"';i++;continue}
   quoted=false;closed=true;continue;
  }
  if(ch===delimiter){finish();continue}
  if(ch==='\n'||ch==='\r'){
   if(ch==='\r' && text[i+1]==='\n')i++;
   finish();if(row.some(value=>value.trim()))rows.push(row);row=[];continue;
  }
  if(closed)throw Error('Ogiltigt tecken efter ett citerat fält.');
  if(ch==='"'){if(field)throw Error('Ogiltigt citattecken.');quoted=true;continue}
  field+=ch;
 }
 if(quoted)throw Error('Ett citerat fält är inte avslutat.');
 finish();if(row.some(value=>value.trim()))rows.push(row);
 return rows;
}
export function importRows(matrix, csv){
 const headers=(matrix[0]||[]).map(v=>String(v??'').trim().toLowerCase());
 if(!headers.includes('person_id'))throw Error('Kolumnen person_id saknas. Utgå från en export av deltagare.');
 if(new Set(headers).size!==headers.length)throw Error('Två kolumner har samma rubrik.');
 const seen=new Set(),rows=[];
 for(const [index,cells] of matrix.slice(1).entries()){
  if(!cells.some(v=>String(v??'').trim()))continue;
  const person_id=String(cells[headers.indexOf('person_id')]??'').trim().toLowerCase();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(person_id))throw Error('Kontrollera person_id på rad '+(index+2)+'. Lägg till nya personer i registret först.');
  if(seen.has(person_id))throw Error('Dubbelt person_id på rad '+(index+2)+'.');
  seen.add(person_id);const row={person_id};
  headers.forEach((name,i)=>{
   if(!Object.hasOwn(profileColumns,name))return;
   let value=String(cells[i]??'').trim();
   if(csv && /^'[=+@-]/.test(value))value=value.slice(1);
   if(value)row[profileColumns[name]]=value;
  });
  rows.push(row);
 }
 if(!rows.length || rows.length>1000)throw Error('Importera mellan 1 och 1 000 deltagare åt gången.');
 return rows;
}
export async function readImport(file){
 if(file.size>5*1024*1024)throw Error('Filen överstiger 5 MB.');
 if(/\.csv$/i.test(file.name))return importRows(csvRows(await file.text()),true);
 if(!/\.xlsx$/i.test(file.name))throw Error('Välj en CSV- eller XLSX-fil.');
 const {readSheet}=await import('./trip-xlsx.mjs');
 return importRows(await readSheet(file,1),false);
}
export async function exportExcel(matrix,name){
 const {writeWorkbook}=await import('./trip-xlsx.mjs');
 const cells=matrix.map(row=>row.map(value=>({type:String,value:String(value??'')})));
 await writeWorkbook(cells,{sheet:'Deltagare'}).toFile(name+'.xlsx');
}

// Each entry is a small, self-contained observation. The voyage and photo keys
// used by earlier releases retain their original shapes.
const kinds=['lamp','loupe','receiver','compass','atlas'];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const jpeg=s=>typeof s==='string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
export function thumbnail(source){
  if(!source)return '';
  const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
  if(!w||!h)return '';
  const frame=document.createElement('canvas'),scale=Math.min(1,224/w,168/h);
  frame.width=Math.max(1,Math.round(w*scale));frame.height=Math.max(1,Math.round(h*scale));
  frame.getContext('2d').drawImage(source,0,0,frame.width,frame.height);
  return frame.toDataURL('image/jpeg',.75);
}
export function fieldNotes({read,write,strings,ruby,sheet,restore,onChange}){
  function entries(){
    const value=read('observations-v1',[]);
    if(!Array.isArray(value))return [];
    return value.filter(n=>n&&kinds.includes(n.kind)&&typeof n.conditions==='string'&&typeof n.result==='string'&&n.settings&&typeof n.settings==='object'&&Number.isFinite(n.date)&&Math.abs(n.date)<=8.64e15);
  }
  const t=k=>ruby(strings[k]);
  function attach(container,measure){
    const row=document.createElement('div');row.className='field-note-tools';
    const save=document.createElement('button');save.type='button';save.dataset.noteSave='';save.innerHTML=t('record');
    const status=document.createElement('output');status.setAttribute('aria-live','polite');
    row.append(save,status);container.append(row);
    save.onclick=()=>{
      const entry=measure();if(!entry){status.innerHTML=t('measureFirst');return;}
      const notes=entries();
      const identical=n=>n.kind===entry.kind&&JSON.stringify(n.settings)===JSON.stringify(entry.settings)&&n.result===entry.result&&n.image===entry.image;
      const next=[{...entry,date:Date.now()},...notes.filter(n=>!identical(n))];
      if(write('observations-v1',next)){status.innerHTML=t('recorded');onChange();}
      else status.innerHTML=t('noSpace');
    };
    return save;
  }
  function list(back){
    sheet('fieldNotes','fieldNotes','<p>'+t('journalIntro')+'</p><div id="note-list"></div><div class="obs-actions"><button id="notes-back">'+t('back')+'</button></div>');
    const records=entries(),host=document.getElementById('note-list');document.getElementById('notes-back').onclick=back;
    if(!records.length){host.innerHTML='<p>'+t('emptyNotes')+'</p>';return;}
    const names={lamp:'lampName',loupe:'loupeName',receiver:'receiver',compass:'compass',atlas:'atlas'};
    const date=new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    for(const note of records){
      const row=document.createElement('article');row.className='field-note';
      row.innerHTML='<header><b>'+t(names[note.kind])+'</b><small>'+esc(date.format(note.date))+'</small></header>'+
        '<p>'+ruby(esc(note.conditions))+'</p><p>'+ruby(esc(note.result))+'</p>';
      if(jpeg(note.image)){const image=new Image();image.src=note.image;image.alt='';row.prepend(image);}
      const again=document.createElement('button');again.type='button';again.innerHTML=t('repeat');again.dataset.repeat=note.kind;
      again.onclick=()=>restore(note,()=>list(back));row.append(again);host.append(row);
    }
  }
  return {attach,list,count:()=>entries().length};
}

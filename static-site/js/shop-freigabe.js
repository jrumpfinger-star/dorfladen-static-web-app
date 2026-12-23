(function(){
  'use strict';
  var articles=[], approvals={}, drafts={}, selected=new Set(), detail='', page=0, saving=false;
  var images={}, requested=new Set(), imageQueue=Promise.resolve(), imageCode='', imageData=null;
  var $=function(id){return document.getElementById(id);};
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function icon(name){return '<i data-lucide="'+name+'" aria-hidden="true"></i>';}
  function icons(){if(window.lucide) lucide.createIcons();}
  function notify(text,error){$('message').textContent=text;$('message').className='notice'+(error?' error':'');$('message').hidden=!text;}
  function request(url,options){
    return fetch(url,options).then(function(response){
      return response.json().then(function(data){
        if(!response.ok||data.success!==true) throw new Error(data.error||'Der Dienst konnte die Anfrage nicht ausführen.');
        return data;
      });
    });
  }
  function current(code){return Object.assign({strichcode:code,aktiv:false,kurzfristig:false,gueltig_bis:'',verfuegbare_tage:''},approvals[code]||{},drafts[code]||{});}
  function draft(code,patch){
    drafts[code]=Object.assign({},drafts[code]||{},patch);
    var base=Object.assign({aktiv:false,kurzfristig:false,gueltig_bis:'',verfuegbare_tage:''},approvals[code]||{});
    Object.keys(drafts[code]).forEach(function(key){
      if(String(base[key]||'').slice(0,key==='gueltig_bis'?10:Infinity)===String(drafts[code][key]||'')) delete drafts[code][key];
    });
    if(!Object.keys(drafts[code]).length) delete drafts[code];
    controls();
  }
  function matches(){
    var term=$('search').value.trim().toLocaleLowerCase('de'), filter=$('filter').value;
    return articles.filter(function(a){
      var f=current(a.strichcode);
      return (!term||[a.bezeichnung,a.strichcode,a.edeka_nr,a.warengruppe].join(' ').toLocaleLowerCase('de').includes(term))
        &&(filter!=='enabled'||f.aktiv)&&(filter!=='disabled'||!f.aktiv)&&(filter!=='kurz'||f.kurzfristig);
    }).sort(function(a,b){return (a.warengruppe||'').localeCompare(b.warengruppe||'','de')||a.bezeichnung.localeCompare(b.bezeichnung,'de');});
  }
  function photo(a,large){
    return '<span data-photo="'+esc(a.strichcode)+'" class="'+(large?'detail-photo':'thumb')+'">'+
      (images[a.strichcode]?'<img class="'+(large?'detail-photo':'')+'" src="'+esc(images[a.strichcode])+'" alt="'+esc(a.bezeichnung)+'">':icon('package'))+'</span>';
  }
  function controls(){
    var count=Object.keys(drafts).length;
    $('btn-save').disabled=saving||!count;
    $('btn-save').textContent=saving?'Speichert …':count?'Speichern ('+count+')':'Speichern';
    $('discard').disabled=saving||!count;
    $('bulk-open').disabled=saving||!selected.size;
    $('bulk-open').textContent='Sammelaktion ('+selected.size+')';
    $('stats').textContent=articles.filter(function(a){return current(a.strichcode).aktiv;}).length+' freigegeben / '+articles.length+' Stammartikel';
  }
  function renderList(){
    var list=matches(), groups={};
    page=Math.min(page,Math.max(0,Math.ceil(list.length/50)-1));
    var visible=list.slice(page*50,page*50+50);
    visible.forEach(function(a){var group=a.warengruppe||'Sonstige';(groups[group]||(groups[group]=[])).push(a);});
    $('article-list').innerHTML='<div class="row between"><small>'+list.length+' Treffer</small><button data-action="select-matches">Treffer markieren</button></div>'+
      Object.keys(groups).map(function(name){
        return '<details class="group" open><summary>'+esc(name)+'</summary><div><div class="group-tools"><small>Auswahl ≠ Freigabestatus</small><button data-action="select-group" data-group="'+esc(name)+'">Gruppe markieren</button></div>'+
          groups[name].map(function(a){
            var code=a.strichcode,f=current(code);
            return '<div class="article-row'+(selected.has(code)?' selected':'')+'"><label class="select-check"><input type="checkbox" data-select="'+esc(code)+'" aria-label="Markieren: '+esc(a.bezeichnung)+'" '+(selected.has(code)?'checked':'')+'></label>'+
              '<button class="item-summary" data-action="detail" data-code="'+esc(code)+'">'+photo(a,false)+'<span class="copy"><b>'+esc(a.bezeichnung)+'</b><small>'+Number(a.preis).toLocaleString('de-DE',{style:'currency',currency:'EUR'})+' · '+(f.aktiv?'Freigegeben':'Gesperrt')+(drafts[code]?' · Entwurf':'')+'</small></span></button>'+
              '<button class="icon" data-action="toggle" data-code="'+esc(code)+'" aria-pressed="'+!!f.aktiv+'" aria-label="'+(f.aktiv?'Sperren: ':'Freigeben: ')+esc(a.bezeichnung)+'">'+icon(f.aktiv?'check':'plus')+'</button></div>';
          }).join('')+'</div></details>';
      }).join('')+(!list.length?'<div class="empty"><h2>Keine passenden Artikel</h2><p>Ändern Sie Filter oder Suche.</p></div>':'')+
      '<div class="pagination"><button class="icon" data-action="prev" aria-label="Vorherige Seite" '+(!page?'disabled':'')+'>'+icon('chevron-left')+'</button><span>Seite '+(page+1)+' / '+Math.max(1,Math.ceil(list.length/50))+'</span><button class="icon" data-action="next" aria-label="Nächste Seite" '+((page+1)*50>=list.length?'disabled':'')+'>'+icon('chevron-right')+'</button></div>';
    loadImages(visible);
  }
  function renderDetail(){
    var a=articles.find(function(item){return item.strichcode===detail;});
    if(!a){$('article-detail').innerHTML='<div class="empty">'+icon('mouse-pointer-2')+'<h2>Artikel auswählen</h2><p>Alle Freigabe-, Tages- und Bildfunktionen bleiben erhalten.</p></div>';return;}
    var f=current(detail),disabled=f.aktiv?'':' disabled',days=f.verfuegbare_tage?f.verfuegbare_tage.split(','):['1','2','3','4','5','6'];
    $('article-detail').innerHTML='<fieldset class="stack" '+(saving?'disabled':'')+'><button class="detail-back" data-action="back">'+icon('arrow-left')+' Artikelliste</button>'+
      '<div><h2>'+esc(a.bezeichnung)+'</h2><small>'+esc(a.warengruppe)+' · '+esc(a.strichcode)+'</small></div>'+
      '<details class="group" open><summary>Freigabe</summary><div class="stack"><label class="check"><input id="field-aktiv" type="checkbox" data-release="aktiv" '+(f.aktiv?'checked':'')+'>Im Shop freigeben</label><p class="muted">Änderungen wirken erst nach „Speichern“.</p></div></details>'+
      '<details class="group" open><summary>Verfügbarkeit</summary><div class="stack"><label class="check"><input id="field-kurzfristig" type="checkbox" data-release="kurzfristig" '+(f.kurzfristig?'checked':'')+disabled+'>Nur kurz verfügbar</label>'+
      '<label class="field" for="field-gueltig_bis">Gültig bis (leer = unbegrenzt)<input id="field-gueltig_bis" data-release="gueltig_bis" type="date" value="'+esc((f.gueltig_bis||'').slice(0,10))+'"'+disabled+'></label>'+
      '<div><p>Verfügbare Wochentage</p><div class="days">'+['Mo','Di','Mi','Do','Fr','Sa'].map(function(label,index){
        return '<label class="day-check"><input type="checkbox" data-day="'+(index+1)+'" '+(days.includes(String(index+1))?'checked':'')+disabled+'>'+label+'</label>';
      }).join('')+'</div></div></div></details>'+
      '<details class="group" open><summary>Produktbild</summary><div class="stack">'+photo(a,true)+'<div class="row"><button data-action="image">'+icon('image-up')+' Bild verwalten</button></div><small>Datei, Kamera, Einfügen und Drag-and-drop.</small></div></details>'+
      '<details class="group" open><summary>Stammdaten</summary><div class="stack"><p>Barcode: <b>'+esc(a.strichcode)+'</b></p><p>EDEKA-Nr.: '+esc(a.edeka_nr||'Nicht geliefert')+'</p><p>Preis im Stamm: '+Number(a.preis).toLocaleString('de-DE',{style:'currency',currency:'EUR'})+'</p><small>Nur lesbar. Keine Änderung von Artikelstamm oder Preisen.</small></div></details></fieldset>';
    loadImages([a]);
  }
  function render(){
    $('layout').classList.toggle('detail-open',!!detail);
    renderList();renderDetail();controls();icons();
    if(saving) $('workspace').querySelectorAll('button,input,select').forEach(function(el){el.disabled=true;});
  }
  function loadData(){
    return Promise.all([request('/api/shop-freigabe?articles=1'),request('/api/shop-freigabe')]).then(function(data){
      if(!Array.isArray(data[0].articles)||!Array.isArray(data[1].freigaben)) throw new Error('Der Artikeldienst hat unvollständige Daten geliefert.');
      articles=data[0].articles;approvals={};
      data[1].freigaben.forEach(function(f){approvals[f.strichcode]=f;});
      drafts={};render();
    }).catch(function(error){console.error('[Artikelfreigabe] Laden fehlgeschlagen',error);notify(error.message,true);$('stats').textContent='Stand nicht aktuell';});
  }
  function save(){
    if(saving) return;
    var codes=Object.keys(drafts);
    if(!codes.length) return;
    if(codes.some(function(code){var f=current(code);return f.aktiv&&f.kurzfristig&&!f.gueltig_bis;})){
      dlConfirm({title:'Nur kurz – ohne Enddatum?',msg:'Diese Artikel bleiben ohne Datum unbegrenzt sichtbar. Bewusst so speichern?',ok:'Trotzdem speichern'},write);
    }else write();
    function write(){
      var snapshot={};
      var items=codes.map(function(code){
        snapshot[code]=JSON.stringify(drafts[code]);
        var a=articles.find(function(item){return item.strichcode===code;});
        return Object.assign({},current(code),{strichcode:code,warengruppe:a.warengruppe,bezeichnung:a.bezeichnung,edeka_nr:a.edeka_nr,gueltig_bis:current(code).gueltig_bis||null});
      });
      saving=true;render();notify('');
      request('/api/shop-freigabe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:items})}).then(function(data){
        if(!Array.isArray(data.results)) throw new Error('Die Speicherbestätigung fehlt. Entwürfe bleiben erhalten; vor erneutem Speichern den Stand prüfen.');
        var confirmed=0;
        items.forEach(function(item){
          var result=data.results.find(function(r){return r.strichcode===item.strichcode;});
          if(!result||!['created','updated'].includes(result.status)) return;
          approvals[item.strichcode]=item;confirmed++;
          if(JSON.stringify(drafts[item.strichcode])===snapshot[item.strichcode]) delete drafts[item.strichcode];
        });
        notify(confirmed+' von '+items.length+' Änderungen bestätigt.'+(confirmed<items.length?' Die übrigen Entwürfe bleiben erhalten.':''),confirmed<items.length);
      }).catch(function(error){console.error('[Artikelfreigabe] Speichern fehlgeschlagen',error);notify(error.message,true);}).then(function(){saving=false;render();});
    }
  }
  function bulk(action){
    if(!selected.size) return;
    selected.forEach(function(code){
      if(action==='date') draft(code,{gueltig_bis:$('batch-date').value});
      else draft(code,{aktiv:action==='enable'});
    });
    $('batch-dialog').close();render();
  }
  $('workspace').addEventListener('click',function(event){
    var button=event.target.closest('button[data-action]');
    if(!button||saving) return;
    var action=button.dataset.action,code=button.dataset.code;
    if(action==='detail'){detail=code;renderDetail();$('layout').classList.add('detail-open');icons();$('article-detail').scrollTop=0;}
    if(action==='back'){detail='';$('layout').classList.remove('detail-open');}
    if(action==='toggle'){draft(code,{aktiv:!current(code).aktiv});render();}
    if(action==='image') openImage();
    if(action==='next'||action==='prev'){page+=action==='next'?1:-1;renderList();icons();$('article-list').scrollTop=0;}
    if(action==='select-matches'||action==='select-group'){
      matches().filter(function(a){return action!=='select-group'||(a.warengruppe||'Sonstige')===button.dataset.group;}).forEach(function(a){selected.add(a.strichcode);});render();
    }
  });
  $('workspace').addEventListener('change',function(event){
    var input=event.target;
    if(input.dataset.select){
      if(input.checked) selected.add(input.dataset.select);else selected.delete(input.dataset.select);
      input.closest('.article-row').classList.toggle('selected',input.checked);controls();
    }
    if(input.dataset.release){var patch={};patch[input.dataset.release]=input.type==='checkbox'?input.checked:input.value;draft(detail,patch);renderList();if(input.dataset.release==='aktiv') renderDetail();icons();}
    if(input.dataset.day){
      var days=Array.from($('article-detail').querySelectorAll('[data-day]:checked')).map(function(el){return el.dataset.day;});
      if(!days.length){input.checked=true;notify('Mindestens ein Wochentag muss verfügbar bleiben.',true);return;}
      draft(detail,{verfuegbare_tage:days.length===6?'':days.join(',')});
    }
  });
  function loadImages(list){
    var missing=list.filter(function(a){return !requested.has(a.strichcode);});
    if(!missing.length) return;
    missing.forEach(function(a){requested.add(a.strichcode);});
    imageQueue=imageQueue.then(function(){
      return ShopImages.loadBatch(missing.map(function(a){return {artikelnummer:a.strichcode,strichcode:a.strichcode,edeka_nr:''};}),{
        apiBase:'/api',batchSize:20,cacheKey:function(a){return a.strichcode;},
        onError:function(error,batch){
          notify('Einige Produktbilder konnten nicht geladen werden.',true);
          batch.forEach(function(a){requested.delete(a.strichcode);});
        },
        onImage:function(code,src){
          images[code]=src;
          document.querySelectorAll('[data-photo]').forEach(function(el){
            if(el.dataset.photo===code){var img=document.createElement('img');img.src=src;img.alt='Produktbild';if(el.classList.contains('detail-photo')) img.className='detail-photo';el.replaceChildren(img);}
          });
        }
      });
    }).catch(function(error){console.error('[Artikelfreigabe] Bilder konnten nicht geladen werden',error);notify('Einige Produktbilder konnten nicht geladen werden.',true);missing.forEach(function(a){requested.delete(a.strichcode);});});
  }
  function openImage(){
    imageCode=detail;imageData=null;$('img-error').hidden=true;$('img-file').value='';
    var a=articles.find(function(item){return item.strichcode===detail;});
    $('img-title').textContent='Bild: '+a.bezeichnung;
    $('img-preview').hidden=!images[detail];$('img-preview').src=images[detail]||'';
    $('img-delete').hidden=!images[detail];$('img-upload').hidden=true;$('img-dialog').showModal();icons();
  }
  function imageError(error){console.error('[Artikelfreigabe] Bildänderung fehlgeschlagen',error);$('img-error').textContent=error.message;$('img-error').hidden=false;}
  function imageFile(file){
    if(!file||!file.type.startsWith('image/')){imageError(new Error('Bitte eine Bilddatei wählen.'));return;}
    var reader=new FileReader();
    reader.onerror=function(){imageError(new Error('Die Bilddatei konnte nicht gelesen werden.'));};
    reader.onload=function(){
      var img=new Image();
      img.onerror=function(){imageError(new Error('Die Datei ist kein lesbares Bild.'));};
      img.onload=function(){
        var scale=Math.min(500/img.width,500/img.height,1),canvas=document.createElement('canvas');
        canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        imageData=canvas.toDataURL(file.type==='image/png'?'image/png':'image/jpeg',.75);
        $('img-preview').src=imageData;$('img-preview').hidden=false;$('img-upload').hidden=false;$('img-error').hidden=true;
      };
      img.src=String(reader.result);
    };
    reader.readAsDataURL(file);
  }
  function writeImage(remove){
    if(saving||(!remove&&!imageData)) return;
    var code=imageCode,value=imageData;
    saving=true;$('img-upload').disabled=true;$('img-delete').disabled=true;
    request('/api/werbebilder',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dl_artikelnummer:code,dl_bild_base64:remove?'':value,loeschen:!!remove})}).then(function(){
      if(remove) delete images[code];else images[code]=value;
      $('img-dialog').close();render();notify(remove?'Eigenes Produktbild gelöscht.':'Produktbild gespeichert.');
    }).catch(imageError).then(function(){saving=false;$('img-upload').disabled=false;$('img-delete').disabled=false;render();});
  }
  $('btn-save').addEventListener('click',save);
  $('search').addEventListener('input',function(){page=0;renderList();icons();});
  $('filter').addEventListener('change',function(){page=0;renderList();icons();});
  $('bulk-open').addEventListener('click',function(){$('batch-title').textContent='Sammelaktion · '+selected.size+' Artikel';$('batch-dialog').showModal();});
  $('batch-enable').addEventListener('click',function(){bulk('enable');});
  $('batch-disable').addEventListener('click',function(){bulk('disable');});
  $('batch-set-date').addEventListener('click',function(){bulk('date');});
  $('batch-clear').addEventListener('click',function(){selected.clear();$('batch-dialog').close();render();});
  $('discard').addEventListener('click',function(){dlConfirm({title:'Entwürfe verwerfen?',msg:'Nur ungespeicherte Freigabeänderungen werden verworfen. Gespeicherte Bilder bleiben unverändert.',ok:'Verwerfen'},function(){drafts={};render();});});
  document.querySelectorAll('[data-close]').forEach(function(button){button.addEventListener('click',function(){$(button.dataset.close).close();});});
  $('img-drop').addEventListener('click',function(){$('img-file').click();});
  $('img-file').addEventListener('change',function(){if(this.files[0]) imageFile(this.files[0]);});
  $('img-drop').addEventListener('dragover',function(e){e.preventDefault();this.classList.add('drag');});
  $('img-drop').addEventListener('dragleave',function(){this.classList.remove('drag');});
  $('img-drop').addEventListener('drop',function(e){e.preventDefault();this.classList.remove('drag');imageFile(e.dataTransfer.files[0]);});
  document.addEventListener('paste',function(e){
    if(!$('img-dialog').open) return;
    var item=Array.from(e.clipboardData.items).find(function(value){return value.type.startsWith('image/');});
    if(item){e.preventDefault();imageFile(item.getAsFile());}
  });
  $('img-upload').addEventListener('click',function(){writeImage(false);});
  $('img-delete').addEventListener('click',function(){$('img-delete-dialog').showModal();});
  $('img-delete-confirm').addEventListener('click',function(){$('img-delete-dialog').close();writeImage(true);});
  window.addEventListener('beforeunload',function(e){if(Object.keys(drafts).length){e.preventDefault();e.returnValue='';}});
  icons();loadData();
})();

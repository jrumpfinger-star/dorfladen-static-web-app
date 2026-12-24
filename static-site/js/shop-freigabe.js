(function(){
  'use strict';
  var articles=[], approvals={}, drafts={}, selected=new Set(), detail='', tab='all', page=0, saving=false;
  var activeRules=new Set(),newGroupOpen=true;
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
  function isNewRelease(code){return !!current(code).aktiv&&!(approvals[code]||{}).aktiv;}
  function limitedDays(f){return !!f.verfuegbare_tage&&new Set(f.verfuegbare_tage.split(',')).size<6;}
  function matchesRules(a){
    var code=a.strichcode,f=current(code);
    var values={new:isNewRelease(code),draft:!!drafts[code],short:!!f.kurzfristig,date:!!f.gueltig_bis,days:limitedDays(f)};
    return Array.from(activeRules).every(function(rule){return values[rule];});
  }
  function draft(code,patch){
    drafts[code]=Object.assign({},drafts[code]||{},patch);
    var base=Object.assign({aktiv:false,kurzfristig:false,gueltig_bis:'',verfuegbare_tage:''},approvals[code]||{});
    Object.keys(drafts[code]).forEach(function(key){
      if(String(base[key]||'').slice(0,key==='gueltig_bis'?10:Infinity)===String(drafts[code][key]||'')) delete drafts[code][key];
    });
    if(!Object.keys(drafts[code]).length) delete drafts[code];
    if(patch.aktiv&&isNewRelease(code)) newGroupOpen=true;
    controls();
  }
  function term(){return $('search').value.trim().toLocaleLowerCase('de');}
  function byName(a,b){return (a.warengruppe||'').localeCompare(b.warengruppe||'','de')||a.bezeichnung.localeCompare(b.bezeichnung,'de');}
  function hit(a,text){return !text||[a.bezeichnung,a.strichcode,a.edeka_nr,a.warengruppe].join(' ').toLocaleLowerCase('de').includes(text);}
  function matches(){
    var text=term();
    return articles.filter(function(a){
      var f=current(a.strichcode);
      return hit(a,text)&&matchesRules(a)&&(tab!=='disabled'||!f.aktiv)&&(tab!=='kurz'||f.kurzfristig);
    }).sort(byName);
  }
  function released(){
    var text=term();
    return articles.filter(function(a){return current(a.strichcode).aktiv&&hit(a,text)&&matchesRules(a);}).sort(byName);
  }
  function euro(value){return Number(value).toLocaleString('de-DE',{style:'currency',currency:'EUR'});}
  var DAY_LABELS=['Mo','Di','Mi','Do','Fr','Sa'];
  function badges(code){
    var f=current(code),out=[];
    if(f.kurzfristig) out.push('<span class="badge warn">Nur kurz</span>');
    if(f.gueltig_bis) out.push('<span class="badge warn">bis '+esc(new Date(String(f.gueltig_bis).slice(0,10)+'T12:00:00').toLocaleDateString('de-DE'))+'</span>');
    if(limitedDays(f)){out.push('<span class="badge warn">Wochentage: '+f.verfuegbare_tage.split(',').map(function(d){return DAY_LABELS[Number(d)-1]||'';}).join(' ')+'</span>');}
    if(drafts[code]) out.push('<span class="badge draft">'+(isNewRelease(code)?'Neu · ungespeichert':'Entwurf')+'</span>');
    return out.join('');
  }
  function photo(a,large){
    return '<span data-photo="'+esc(a.strichcode)+'" class="'+(large?'detail-photo':'thumb')+'">'+
      (images[a.strichcode]?'<img class="'+(large?'detail-photo':'')+'" src="'+esc(images[a.strichcode])+'" alt="'+esc(a.bezeichnung)+'">':icon('package'))+'</span>';
  }
  function renderTabs(){
    var on=articles.filter(function(a){return current(a.strichcode).aktiv;}).length;
    var kurz=articles.filter(function(a){return current(a.strichcode).kurzfristig;}).length;
    var defs=[['all','Alle',articles.length],['disabled','Nicht freigegeben',articles.length-on],['kurz','Nur kurz',kurz],['released','Freigegeben',on]];
    var box=$('filter-tabs');
    if(box.children.length!==defs.length){
      box.innerHTML=defs.map(function(d){
        return '<button type="button" role="tab" class="tab'+(d[0]==='released'?' tab-released':'')+'" id="tab-'+d[0]+'" data-tab="'+d[0]+'"><span>'+d[1]+'</span> <span class="count"></span></button>';
      }).join('');
    }
    defs.forEach(function(d){
      var button=$('tab-'+d[0]);
      button.disabled=saving;
      button.setAttribute('aria-selected',String(d[0]==='released'?$('layout').dataset.pane==='detail':(tab===d[0]&&$('layout').dataset.pane!=='detail')));
      button.querySelector('.count').textContent=d[2];
    });
  }
  function controls(){
    var count=Object.keys(drafts).length;
    $('btn-save').disabled=saving||!count;
    $('btn-save').textContent=saving?'Speichert …':count?'Speichern ('+count+')':'Speichern';
    $('discard').disabled=saving||!count;
    $('bulk-open').disabled=saving||!selected.size;
    $('bulk-open').textContent='Sammelaktion ('+selected.size+')';
    $('rule-filter-open').disabled=saving;
    $('rule-filter-open').textContent=activeRules.size?'Filter ('+activeRules.size+')':'Filter';
    $('stats').textContent=articles.filter(function(a){return current(a.strichcode).aktiv;}).length+' freigegeben / '+articles.length+' Stammartikel';
  }
  /* Alle Warengruppen stehen auf einen Blick untereinander, zugeklappt mit Trefferzahl.
     Artikelzeilen entstehen erst beim Öffnen; geöffnete Gruppen bleiben beim Wechsel
     von Reiter oder Suche geöffnet. Kleine Trefferlisten sind von Anfang an offen. */
  var groupState={},releaseGroupState=Object.create(null);
  function groupOpen(name,total){return Object.prototype.hasOwnProperty.call(groupState,name)?groupState[name]:total<=60;}
  function groupOf(a){return a.warengruppe||'Sonstige';}
  function articleRow(a){
    var code=a.strichcode,f=current(code);
    return '<div class="article-row'+(selected.has(code)?' selected':'')+(f.aktiv?' released':'')+'"><label class="select-check"><input type="checkbox" data-select="'+esc(code)+'" aria-label="Markieren: '+esc(a.bezeichnung)+'" '+(selected.has(code)?'checked':'')+'></label>'+
      '<button class="item-summary" data-action="'+(f.aktiv?'reveal':'toggle')+'" data-code="'+esc(code)+'">'+photo(a,false)+'<span class="copy"><b>'+esc(a.bezeichnung)+'</b><small>'+euro(a.preis)+' · '+(f.aktiv?'Freigegeben':'Gesperrt')+'</small><span class="badges">'+badges(code)+'</span></span></button>'+
      '<button class="icon" data-action="toggle" data-code="'+esc(code)+'" aria-pressed="'+!!f.aktiv+'" aria-label="'+(f.aktiv?'Sperren: ':'Freigeben: ')+esc(a.bezeichnung)+'">'+icon(f.aktiv?'check':'plus')+'</button></div>';
  }
  function groupBody(name,items){
    return '<div class="group-tools"><small>Auswahl ≠ Freigabestatus</small><button data-action="select-group" data-group="'+esc(name)+'">Gruppe markieren</button></div>'+items.map(articleRow).join('');
  }
  function renderList(){
    var list=matches(), groups={}, order=[], opened=[];
    list.forEach(function(a){var g=groupOf(a);if(!groups[g]){groups[g]=[];order.push(g);}groups[g].push(a);});
    $('article-list').innerHTML='<div class="row between"><small>'+list.length+' Treffer in '+order.length+' Warengruppen</small><button data-action="select-matches">Treffer markieren</button></div>'+
      order.map(function(name){
        var items=groups[name],open=groupOpen(name,list.length);
        if(open) opened=opened.concat(items);
        return '<details class="group" data-group="'+esc(name)+'"'+(open?' open':'')+'><summary>'+esc(name)+' <span class="count">'+items.length+'</span></summary><div data-group-body>'+(open?groupBody(name,items):'')+'</div></details>';
      }).join('')+(!list.length?'<div class="empty"><h2>Keine passenden Artikel</h2><p>Ändern Sie Reiter, Suche oder Filter.</p></div>':'');
    loadImages(opened);
  }
  $('article-list').addEventListener('click',function(event){
    var summary=event.target.closest('details[data-group]>summary');
    if(!summary) return;
    event.preventDefault();
    var details=summary.parentElement,name=details.dataset.group,open=!details.open;
    groupState[name]=open;details.open=open;
    var body=details.querySelector('[data-group-body]');
    if(open&&!body.children.length){
      var items=matches().filter(function(a){return groupOf(a)===name;});
      body.innerHTML=groupBody(name,items);loadImages(items);icons();
    }
  });  function panel(a){
    var f=current(a.strichcode),days=f.verfuegbare_tage?f.verfuegbare_tage.split(','):['1','2','3','4','5','6'];
    return '<fieldset class="release-panel release-grid" id="release-panel-'+esc(a.strichcode)+'" '+(saving?'disabled':'')+'>'+
      '<label class="check"><input id="field-kurzfristig" type="checkbox" data-release="kurzfristig" '+(f.kurzfristig?'checked':'')+'>Nur kurz verfügbar</label>'+
      '<label class="field" for="field-gueltig_bis">Gültig bis (leer = unbegrenzt)<input id="field-gueltig_bis" data-release="gueltig_bis" type="date" value="'+esc((f.gueltig_bis||'').slice(0,10))+'"></label>'+
      '<div class="wide"><p class="muted">Verfügbare Wochentage</p><div class="days">'+DAY_LABELS.map(function(label,index){
        return '<label class="day-check"><input type="checkbox" data-day="'+(index+1)+'" '+(days.includes(String(index+1))?'checked':'')+'>'+label+'</label>';
      }).join('')+'</div></div>'+
      '<div class="row">'+photo(a,true)+'<button data-action="image">'+icon('image-up')+' Bild verwalten</button></div>'+
      '<small>Barcode '+esc(a.strichcode)+' · EDEKA-Nr. '+esc(a.edeka_nr||'nicht geliefert')+' · Preis im Stamm '+euro(a.preis)+'. Nur lesbar.</small></fieldset>';
  }
  function releaseItem(a){
    var code=a.strichcode,open=detail===code;
    return '<div class="release-item'+(open?' open':'')+'" data-item="'+esc(code)+'"><div class="release-head">'+
      '<button class="release-main" data-action="detail" data-code="'+esc(code)+'" aria-expanded="'+open+'" aria-controls="release-panel-'+esc(code)+'">'+photo(a,false)+
      '<span class="copy"><b>'+esc(a.bezeichnung)+'</b><small>'+euro(a.preis)+(isNewRelease(code)?' · '+esc(groupOf(a)):'')+'</small><span class="badges" data-badges="'+esc(code)+'">'+badges(code)+'</span></span>'+icon(open?'chevron-up':'chevron-down').replace('<i ','<i class="chev" ')+'</button>'+
      '<button class="icon" data-action="toggle" data-code="'+esc(code)+'" aria-label="Freigabe entfernen: '+esc(a.bezeichnung)+'">'+icon('x')+'</button></div>'+(open?panel(a):'')+'</div>';
  }
  function releaseGroup(name,items,isNew){
    var open=isNew?newGroupOpen:releaseGroupState[name]!==false;
    return '<details class="group release-category" '+(isNew?'data-new-releases':'data-release-group="'+esc(name)+'"')+(items.length>1?' data-wide':'')+(open?' open':'')+'><summary>'+esc(name)+' <span class="count">'+items.length+'</span></summary><div class="release-cards">'+items.map(releaseItem).join('')+'</div></details>';
  }
  function renderDetail(){
    var list=released(),groups=new Map(),newItems=[];
    list.forEach(function(a){
      if(isNewRelease(a.strichcode)){newItems.push(a);return;}
      var name=groupOf(a);if(!groups.has(name)) groups.set(name,[]);groups.get(name).push(a);
    });
    $('article-detail').innerHTML='<div class="release-title"><h2>Freigaben &amp; Entwürfe</h2><span class="chip">'+list.length+'</span></div>'+
      '<small>Entwürfe erst mit „Speichern“ übernehmen · Artikel zum Bearbeiten öffnen.</small>'+
      (list.length?'<div class="release-groups">'+(newItems.length?releaseGroup('Neu hinzugefügt',newItems,true):'')+Array.from(groups,function(entry){return releaseGroup(entry[0],entry[1],false);}).join('')+'</div>':
        '<div class="empty">'+icon('package-plus')+'<h2>'+(activeRules.size||term()?'Keine passenden Freigaben':'Noch nichts freigegeben')+'</h2><p>'+(activeRules.size||term()?'Suche oder Filter anpassen.':'Artikel in der Liste links mit + hinzufügen.')+'</p></div>');
    loadImages(list.slice(0,60));
    if(detail&&released().some(function(a){return a.strichcode===detail;})) loadImages([articles.find(function(a){return a.strichcode===detail;})]);
  }
  $('article-detail').addEventListener('click',function(event){
    var summary=event.target.closest('details[data-release-group]>summary,details[data-new-releases]>summary');
    if(!summary) return;
    event.preventDefault();
    var group=summary.parentElement,open=!group.open;
    if(group.hasAttribute('data-new-releases')) newGroupOpen=open;
    else releaseGroupState[group.dataset.releaseGroup]=open;
    group.open=open;
  });
  function render(){
    renderTabs();renderList();renderDetail();controls();icons();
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
  $('layout').addEventListener('click',function(event){
    var tabButton=event.target.closest('[data-tab]');
    if(tabButton&&!saving){
      if(tabButton.dataset.tab==='released') $('layout').dataset.pane='detail';
      else{tab=tabButton.dataset.tab;page=0;$('layout').dataset.pane='list';}
      renderTabs();renderList();icons();return;
    }
  });
  $('workspace').addEventListener('click',function(event){
    var button=event.target.closest('button[data-action]');
    if(!button||saving) return;
    var action=button.dataset.action,code=button.dataset.code;
    if(action==='detail'){detail=detail===code?'':code;renderDetail();icons();}
    if(action==='reveal'){
      detail=code;releaseGroupState[groupOf(articles.find(function(a){return a.strichcode===code;}))]=true;
      if(isNewRelease(code)) newGroupOpen=true;
      $('layout').dataset.pane='detail';renderTabs();renderDetail();icons();
      var item=document.querySelector('[data-item="'+(window.CSS&&CSS.escape?CSS.escape(code):code)+'"]');
      if(item) item.scrollIntoView({block:'nearest'});
    }
    if(action==='toggle'){draft(code,{aktiv:!current(code).aktiv});if(detail===code&&!current(code).aktiv) detail='';render();}
    if(action==='image') openImage();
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
    if(input.dataset.release){
      var patch={};patch[input.dataset.release]=input.type==='checkbox'?input.checked:input.value;draft(detail,patch);
      var badgeBox=document.querySelector('[data-badges="'+detail+'"]');
      if(badgeBox) badgeBox.innerHTML=badges(detail);
      renderTabs();renderList();
      if(activeRules.size&&!matchesRules(articles.find(function(a){return a.strichcode===detail;}))) renderDetail();
      icons();
    }
    if(input.dataset.day){
      var days=Array.from(input.closest('fieldset').querySelectorAll('[data-day]:checked')).map(function(el){return el.dataset.day;});
      if(!days.length){input.checked=true;notify('Mindestens ein Wochentag muss verfügbar bleiben.',true);return;}
      draft(detail,{verfuegbare_tage:days.length===6?'':days.join(',')});
      var box=document.querySelector('[data-badges="'+detail+'"]');
      if(box) box.innerHTML=badges(detail);
      renderList();
      if(activeRules.size&&!matchesRules(articles.find(function(a){return a.strichcode===detail;}))) renderDetail();
      icons();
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
  $('search').addEventListener('input',function(){page=0;renderList();renderDetail();icons();});
  $('rule-filter-open').addEventListener('click',function(){$('rule-filter-dialog').showModal();});
  $('rule-filter-dialog').addEventListener('change',function(event){
    var rule=event.target.dataset.ruleFilter;if(!rule) return;
    if(event.target.checked) activeRules.add(rule);else activeRules.delete(rule);
    render();
  });
  $('rule-filter-clear').addEventListener('click',function(){
    activeRules.clear();$('rule-filter-dialog').querySelectorAll('[data-rule-filter]').forEach(function(input){input.checked=false;});render();
  });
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
  var splitRatio=.44,splitDragging=false,splitter=$('article-splitter'),splitRoot=$('layout');
  function resizeSplit(){
    if(getComputedStyle(splitter).display==='none') return;
    var available=splitRoot.clientWidth-splitter.offsetWidth,maximum=available-320;
    var width=Math.max(300,Math.min(maximum,available*splitRatio));
    splitRoot.style.setProperty('--article-list-width',width+'px');
    splitter.setAttribute('aria-valuemin','300');splitter.setAttribute('aria-valuemax',String(Math.round(maximum)));
    splitter.setAttribute('aria-valuenow',String(Math.round(width)));
    splitter.setAttribute('aria-valuetext',Math.round(width/available*100)+' % Artikelliste');
  }
  splitter.addEventListener('pointerdown',function(event){
    if(event.button!==0) return;
    event.preventDefault();splitDragging=true;splitter.setPointerCapture(event.pointerId);splitter.focus();
  });
  splitter.addEventListener('pointermove',function(event){
    if(!splitDragging) return;
    var bounds=splitRoot.getBoundingClientRect();
    splitRatio=(event.clientX-bounds.left-splitter.offsetWidth/2)/(splitRoot.clientWidth-splitter.offsetWidth);resizeSplit();
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(function(type){splitter.addEventListener(type,function(){splitDragging=false;});});
  splitter.addEventListener('keydown',function(event){
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    var available=splitRoot.clientWidth-splitter.offsetWidth;
    splitRatio=event.key==='Home'?0:event.key==='End'?1:(Number(splitter.getAttribute('aria-valuenow'))+(event.key==='ArrowRight'?20:-20))/available;
    resizeSplit();
  });
  new ResizeObserver(resizeSplit).observe(splitRoot);
  icons();loadData();
})();

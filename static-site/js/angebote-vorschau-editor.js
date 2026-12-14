window.AngeboteVorschauEditor = (function () {
  'use strict';
  var menuPopHandlers = [];
  // Vor den Dialoghandlern registrieren: popstate hat window selbst als Ziel.
  window.addEventListener('popstate', function (event) {
    if (menuPopHandlers.some(function (handle) { return handle(); })) event.stopImmediatePropagation();
  }, true);
  function handleBox(entry, width, layer) {
    if (!layer || !(entry.resizeWidth || entry.ovKey === 'img' || entry.type === 'image' || entry.type === 'logo')) return entry;
    var rect = layer.getBoundingClientRect();
    if (!rect.width) return entry;
    var hit = parseFloat(getComputedStyle(layer).getPropertyValue('--an-handle-hit')) || 32;
    // Keep square hit targets apart even on small, rotated elements.
    var gap = (hit * Math.SQRT2 + 4) * width / rect.width;
    var w = Math.max(entry.w, gap), h = Math.max(entry.h, gap * 2);
    return Object.assign({}, entry, { x: entry.x + (entry.w - w) / 2, y: entry.y + (entry.h - h) / 2, w: w, h: h });
  }
  // Handle anchors follow the element's rotation; values are percentages of the stage.
  function handlePoints(entry, width, height, layer) {
    entry = handleBox(entry, width, layer);
    var angle = (entry.rotation || 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    var cx = entry.x + entry.w / 2, cy = entry.y + entry.h / 2, reach = entry.h / 2 + Math.max(30, width * .045);
    return {
      resize: { x: (cx + cos * entry.w / 2 - sin * entry.h / 2) / width * 100, y: (cy + sin * entry.w / 2 + cos * entry.h / 2) / height * 100 },
      rotate: { x: (cx + sin * reach) / width * 100, y: (cy - cos * reach) / height * 100 },
      move: { x: (cx - cos * entry.w / 2 + sin * entry.h / 2) / width * 100, y: (cy - sin * entry.w / 2 - cos * entry.h / 2) / height * 100 }
    };
  }
  function pointerAngle(centerX, centerY, event) { return Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI; }
  function normalizeTurn(value) { return ((value + 540) % 360) - 180; }
  function constrainedMove(entries, dx, dy, width, height) {
    var minX = -Infinity, maxX = Infinity, minY = -Infinity, maxY = Infinity;
    entries.forEach(function (item) {
      var angle = (item.rotation || 0) * Math.PI / 180;
      var boxW = Math.abs(Math.cos(angle)) * item.w + Math.abs(Math.sin(angle)) * item.h;
      var boxH = Math.abs(Math.sin(angle)) * item.w + Math.abs(Math.cos(angle)) * item.h;
      var x = item.x + (item.w - boxW) / 2, y = item.y + (item.h - boxH) / 2;
      minX = Math.max(minX, -x); maxX = Math.min(maxX, width - x - boxW);
      minY = Math.max(minY, -y); maxY = Math.min(maxY, height - y - boxH);
    });
    return { dx: Math.max(minX, Math.min(maxX, dx)), dy: Math.max(minY, Math.min(maxY, dy)) };
  }
  function alignmentMoves(entries, action) {
    var selected = entries.map(function (entry) {
      var angle = (entry.rotation || 0) * Math.PI / 180;
      var w = Math.abs(Math.cos(angle)) * entry.w + Math.abs(Math.sin(angle)) * entry.h;
      var h = Math.abs(Math.sin(angle)) * entry.w + Math.abs(Math.cos(angle)) * entry.h;
      return { entry: entry, x: entry.x + (entry.w - w) / 2, y: entry.y + (entry.h - h) / 2, w: w, h: h };
    });
    var distribute = action.indexOf('distribute-') === 0;
    if (selected.length < (distribute ? 3 : 2)) return [];
    var horizontal = ['left', 'center', 'right', 'distribute-x'].includes(action);
    var axis = horizontal ? 'x' : 'y', size = horizontal ? 'w' : 'h', moves;
    var start = Math.min.apply(null, selected.map(function (box) { return box[axis]; }));
    var end = Math.max.apply(null, selected.map(function (box) { return box[axis] + box[size]; }));
    if (distribute) {
      selected.sort(function (a, b) { return a[axis] - b[axis]; });
      var first = selected[0], last = selected[selected.length - 1], position = first[axis];
      var gap = (last[axis] + last[size] - first[axis] - selected.reduce(function (sum, box) { return sum + box[size]; }, 0)) / (selected.length - 1);
      moves = selected.map(function (box, index) {
        var delta = index === 0 || index === selected.length - 1 ? 0 : position - box[axis];
        position += box[size] + gap;
        return { entry: box.entry, dx: horizontal ? delta : 0, dy: horizontal ? 0 : delta };
      });
    } else {
      moves = selected.map(function (box) {
        var position = action === 'left' || action === 'top' ? start
          : action === 'right' || action === 'bottom' ? end - box[size] : (start + end - box[size]) / 2;
        return { entry: box.entry, dx: horizontal ? position - box[axis] : 0, dy: horizontal ? 0 : position - box[axis] };
      });
    }
    return moves.filter(function (move) { return Math.abs(move.dx) + Math.abs(move.dy) > .001; });
  }
  function mountSelection(stage, options) {
    var panel = document.createElement('details'); panel.className = 'an-preview-selection';
    var actions = [['left', 'Links'], ['center', 'Horizontal mittig'], ['right', 'Rechts'],
      ['top', 'Oben'], ['middle', 'Vertikal mittig'], ['bottom', 'Unten'],
      ['distribute-x', 'Horizontal verteilen'], ['distribute-y', 'Vertikal verteilen']];
    panel.innerHTML = '<summary>Auswahl</summary>'
      + '<div class="an-selection-toolbar"><strong data-preview-selection-count>0 ausgewählt</strong>'
      + (options.toggleMulti ? '<button type="button" data-preview-multi aria-label="Mehrfachauswahl umschalten" aria-pressed="false">Mehrfach</button>' : '')
      + (options.properties ? '<button type="button" data-preview-properties-for="" disabled>'
        + '<span class="an-properties-label-full">Eigenschaften</span><span class="an-properties-label-short">Details</span></button>' : '') + '</div>'
      + '<div class="an-element-actions">' + actions.map(function (action) {
        return '<button type="button" data-preview-align="' + action[0] + '" aria-label="' + action[1] + '" title="' + action[1] + '">'
          + '<span class="an-align-label-full">' + action[1] + '</span><span class="an-align-label-short">'
          + ({ left: 'Links', center: 'Mitte', right: 'Rechts', top: 'Oben', middle: 'V-Mitte', bottom: 'Unten',
            'distribute-x': 'X verteilen', 'distribute-y': 'Y verteilen' }[action[0]]) + '</span></button>';
      }).join('') + '</div>'
      + '<p class="an-selection-hint">Shift + Klick: mehrere Elemente wählen · markierte Elemente gemeinsam ziehen</p>'
      + '<div data-preview-selection-list></div>';
    var list = panel.querySelector('[data-preview-selection-list]');
    panel.onchange = function (event) {
      if (event.target.hasAttribute('data-preview-check')) options.choose(event.target.dataset.previewCheck, event.target.checked);
    };
    panel.onclick = function (event) {
      var button = event.target.closest('[data-preview-align]'); if (button) options.align(button.dataset.previewAlign);
      var toggle = event.target.closest('[data-preview-multi]');
      if (toggle) {
        var enabled = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(enabled)); options.toggleMulti(enabled);
      }
      var properties = event.target.closest('[data-preview-properties-for]');
      if (properties && options.properties) options.properties(properties.dataset.previewPropertiesFor);
    };
    (options.mountTo || stage).appendChild(panel);
    return { element: panel, update: function (entries, selectedIds, multiMode) {
      var existing = new Map(Array.from(list.querySelectorAll('input')).map(function (input) { return [input.dataset.previewCheck, input.closest('.an-selection-row')]; }));
      entries.forEach(function (entry) {
        var row = existing.get(entry.id);
        if (!row) {
          row = document.createElement('div'); row.className = 'an-selection-row';
          var label = document.createElement('label');
          var input = document.createElement('input'); input.type = 'checkbox'; input.dataset.previewCheck = entry.id;
          label.appendChild(input); label.appendChild(document.createTextNode(entry.label));
          row.appendChild(label);
        }
        row.querySelector('input').checked = selectedIds.has(entry.id);
        list.appendChild(row); existing.delete(entry.id);
      });
      existing.forEach(function (label) { label.remove(); });
      panel.querySelector('[data-preview-selection-count]').textContent = selectedIds.size
        + (selectedIds.size === 1 ? ' Element ausgewählt' : ' Elemente ausgewählt');
      var multi = panel.querySelector('[data-preview-multi]');
      if (multi) multi.setAttribute('aria-pressed', String(!!multiMode));
      var properties = panel.querySelector('[data-preview-properties-for]');
      if (properties) {
        var selected = entries.find(function (entry) { return selectedIds.has(entry.id); });
        properties.disabled = selectedIds.size !== 1;
        properties.dataset.previewPropertiesFor = selectedIds.size === 1 && selected ? selected.id : '';
        properties.setAttribute('aria-label', selectedIds.size === 1 && selected ? selected.label + ' einstellen' : 'Eigenschaften');
      }
      panel.querySelectorAll('[data-preview-align]').forEach(function (button) {
        button.disabled = selectedIds.size < (button.dataset.previewAlign.indexOf('distribute-') === 0 ? 3 : 2);
      });
    }, destroy: function () { panel.remove(); } };
  }
  /* Kontextmenü am Element: Rechtsklick (Maus) bzw. Langdruck (Touch) öffnet Ausrichten und
     Eigenschaften, ohne dass etwas über der Vorschau liegt. „⋯" in der Zoomleiste nutzt
     denselben Weg. */
  function mountContextMenu(stage, options) {
    var menu = document.createElement('div'); menu.className = 'an-context-menu'; menu.hidden = true;
    menu.setAttribute('role', 'menu');
    var actions = [['left', 'Links'], ['center', 'Horizontal mittig'], ['right', 'Rechts'],
      ['top', 'Oben'], ['middle', 'Vertikal mittig'], ['bottom', 'Unten'],
      ['distribute-x', 'Horizontal verteilen'], ['distribute-y', 'Vertikal verteilen']];
    menu.innerHTML = '<h3 data-cm-title>Element</h3>'
      + '<div role="group" aria-label="Ausrichten">' + actions.map(function (action) {
        return '<button type="button" role="menuitem" data-cm-align="' + action[0] + '">' + action[1] + '</button>';
      }).join('') + '</div>'
      + (options.toggleMulti ? '<button type="button" role="menuitem" data-cm-multi></button>' : '')
      + '<button type="button" role="menuitem" data-cm-props>⚙ Eigenschaften öffnen</button>';
    stage.appendChild(menu);
    var zustand = 0, expectedPops = 0, afterPop = null;   // 1 = über Verlauf offen, 2 = offen ohne Verlaufseintrag
    function pushMenuHistory() {
      try { history.pushState(Object.assign({}, history.state, { anMenu: Date.now() }), ''); zustand = 1; }
      catch (e) { console.warn('Kontextmenue ohne Zurueck-Verlauf:', e); zustand = 2; }
    }
    function close(viaBack, afterClose) {
      if (!openIst()) return false;
      var ownedHistory = zustand === 1;
      menu.hidden = true; zustand = 0;
      if (!viaBack && ownedHistory && history.state && history.state.anMenu) { expectedPops++; history.back(); }
      if (afterClose) { if (expectedPops) afterPop = afterClose; else afterClose(); }
      return true;
    }
    function openIst() { return !menu.hidden; }
    function openAt(x, y) {
      var alreadyOpen = openIst();
      var box = stage.getBoundingClientRect(), width = menu.offsetWidth || 220, height = menu.offsetHeight || 300;
      menu.style.left = Math.max(4, Math.min(x - box.left, box.width - width - 4)) + 'px';
      menu.style.top = Math.max(4, Math.min(y - box.top, box.height - height - 4)) + 'px';
      menu.hidden = false;
      if (!alreadyOpen) {
        if (expectedPops) zustand = 2; else pushMenuHistory();
      }
      menu.querySelector('[data-cm-props]').disabled = !options.hasSelection();
      var multiItem = menu.querySelector('[data-cm-multi]');
      if (multiItem) { multiItem.disabled = !options.hasSelection(); multiItem.textContent = options.isMulti() ? '☐ Mehrfachauswahl beenden' : '☑ Mehrfachauswahl starten'; }
      menu.querySelectorAll('[data-cm-align]').forEach(function (button) {
        var braucht = button.dataset.cmAlign.indexOf('distribute-') === 0 ? 3 : 2;
        button.disabled = options.count() < braucht;
      });
      var titel = menu.querySelector('[data-cm-title]');
      if (titel) titel.textContent = options.label();
      var erstes = menu.querySelector('button:not([disabled])');
      if (erstes) erstes.focus({ preventScroll: true });
    }
    menuPopHandlers.push(function () {
      if (expectedPops) {
        expectedPops--;
        if (!expectedPops) {
          if (openIst() && zustand === 2) pushMenuHistory();
          var action = afterPop; afterPop = null;
          if (action) action();
        }
        return true;
      }
      if (zustand === 1) { close(true); return true; }
      return false;
    });
    menu.addEventListener('click', function (event) {
      var button = event.target.closest('button'); if (!button || button.disabled) return;
      if (button.dataset.cmAlign) { options.align(button.dataset.cmAlign); close(false); }
      else if (button.hasAttribute('data-cm-multi')) { close(false, function () { options.toggleMulti(!options.isMulti()); }); }
      else if (button.hasAttribute('data-cm-props')) {
        close(false, options.properties);
      }
    });
    document.addEventListener('keydown', function (event) {
      if (!openIst() || event.key !== 'Escape') return;
      event.preventDefault(); event.stopImmediatePropagation(); close(false);
    }, true);
    document.addEventListener('pointerdown', function (event) {
      if (!openIst() || event.target.closest('.an-context-menu')) return;
      close(false);
    });
    stage.addEventListener('scroll', function () { close(false); }, { passive: true });
    return { open: openAt, close: close, element: menu };
  }
  function edgePoints(entry, width, height, layer) {
    entry = handleBox(entry, width, layer);
    var angle = (entry.rotation || 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    var cx = entry.x + entry.w / 2, cy = entry.y + entry.h / 2;
    return {
      left: { x: (cx - cos * entry.w / 2) / width * 100, y: (cy - sin * entry.w / 2) / height * 100 },
      right: { x: (cx + cos * entry.w / 2) / width * 100, y: (cy + sin * entry.w / 2) / height * 100 }
    };
  }
  function sizeHandles(layer, entry, entries, width) {
    var tile = entry.item_id ? entries.filter(function (candidate) { return candidate.item_id === entry.item_id && !candidate.hidden; }) : [entry];
    var left = Math.min.apply(null, tile.map(function (candidate) { return candidate.x; }));
    var right = Math.max.apply(null, tile.map(function (candidate) { return candidate.x + candidate.w; }));
    layer.style.setProperty('--an-tile-size', (right - left) / width * layer.clientWidth + 'px');
  }
  function mount(host, options) {
    host.innerHTML = '<div class="an-direct-tools"><label class="an-field"><span>Element in der Vorschau</span><select data-preview-element></select></label>'
      + '<div class="an-element-actions"><button type="button" data-preview-transform="left" aria-label="Vorschauelement nach links drehen">↶ 15°</button>'
      + '<button type="button" data-preview-transform="right" aria-label="Vorschauelement nach rechts drehen">↷ 15°</button>'
      + '<button type="button" data-preview-transform="smaller" aria-label="Vorschauelement verkleinern">−</button>'
      + '<button type="button" data-preview-transform="larger" aria-label="Vorschauelement vergrößern">+</button>'
      + '<span class="an-nudge" role="group" aria-label="Fein verschieben">'
      + '<button type="button" data-preview-nudge="-2,0" aria-label="Vorschauelement nach links">←</button>'
      + '<button type="button" data-preview-nudge="0,-2" aria-label="Vorschauelement nach oben">↑</button>'
      + '<button type="button" data-preview-nudge="0,2" aria-label="Vorschauelement nach unten">↓</button>'
      + '<button type="button" data-preview-nudge="2,0" aria-label="Vorschauelement nach rechts">→</button></span></div>'
      + '<label class="an-field" data-preview-text-width hidden><span>Textfeldbreite (%)</span>'
      + '<input type="number" data-preview-width min="20" max="200" step="1" value="100" required aria-label="Textfeldbreite (%)"></label>'
      + '<label class="an-field" data-preview-element-height hidden><span>Elementhöhe (%)</span>'
      + '<input type="number" data-preview-height min="20" max="200" step="1" value="100" required aria-label="Elementhöhe (%)"></label>'
      + '<div class="an-aspect-row"><button type="button" data-preview-lock aria-pressed="false" aria-label="Seitenverhältnis beim Eckgriff fest halten">🔗 Seitenverhältnis frei</button>'
      + '<small data-preview-lock-hint>Aus: Ecke ändert Breite und Höhe getrennt · seitliche Griffe ändern nur die Breite</small></div></div>'
      + '<div class="an-stage" tabindex="0" aria-label="Direkt bearbeitbare Vorschau"><div class="an-hit-layer"></div></div>'
      + '<p class="an-muted">Element antippen · ziehen = verschieben · ↘ = Größe (Text: Breite) · Pfeiltasten = verschieben</p>';
    var extrasHost = null;
    if (options.override) {
      extrasHost = document.createElement('div'); extrasHost.className = 'an-extras';
      extrasHost.innerHTML = '<label class="an-quick an-rot"><span>↻ Drehung</span><input type="range" min="-180" max="180" step="1" data-x-rot aria-label="Drehung in Grad"><output data-x-rot-out>0°</output><button type="button" data-x-rot-reset aria-label="Drehung zurücksetzen">⭯ 0°</button></label>'
        + '<div class="an-element-actions an-copy-tools" role="group" aria-label="Ghost, Duplikat und Bild">'
        + '<button type="button" data-x-toggle="ghost" aria-pressed="false">Ghost</button>'
        + '<button type="button" data-x-toggle="dup" aria-pressed="false">Duplikat</button>'
        + '<button type="button" data-x-add="ghost" title="Weitere Ghost-Kopie hinzufügen">+ Ghost</button>'
        + '<button type="button" data-x-add="dup" title="Weitere Duplikat-Kopie hinzufügen">+ Duplikat</button>'
        + '<label class="an-file-btn" title="Eigenes Bild hinzufügen">+ Bild<input type="file" accept="image/*" data-x-image></label>'
        + '<button type="button" data-x-image-remove hidden>Bild entfernen</button></div>'
        + '<div class="an-chips" data-x-copies></div>'
        + '<div class="an-quickbar an-sliders">'
        + '<label class="an-quick" data-x-row="ghost"><span>Ghost Deckkraft</span><input type="range" min="10" max="90" data-x-prop="ghostAlpha" aria-label="Ghost Deckkraft"></label>'
        + '<label class="an-quick" data-x-row="ghost"><span>Ghost Größe</span><input type="range" min="10" max="300" data-x-prop="ghostScale" aria-label="Ghost Größe"></label>'
        + '<label class="an-quick" data-x-row="dup"><span>Duplikat Größe</span><input type="range" min="10" max="300" data-x-prop="dupScale" aria-label="Duplikat Größe"></label>'
        + '<label class="an-quick" data-x-row="image"><span>Bild Deckkraft</span><input type="range" min="10" max="100" data-x-prop="customImgAlpha" aria-label="Eigenes Bild Deckkraft"></label></div>'
        + '<div class="an-element-actions"><button type="button" data-x-reset="element">Element zurücksetzen</button><button type="button" data-x-reset="all">Alles zurücksetzen</button></div>';
      host.querySelector('.an-direct-tools').appendChild(extrasHost);
    }
    var tools = host.querySelector('.an-direct-tools');
    var objectNavigation = !!options.toolsHost && !!options.toolsHost.closest('[data-designer-navigation=objects],[data-action-navigation=objects]');
    if (objectNavigation) {
      tools.classList.add('an-direct-compact');
      tools.querySelector('[data-preview-element]').closest('label').hidden = true;
      var dimensions = document.createElement('div'); dimensions.className = 'an-element-dimensions';
      var widthField = tools.querySelector('[data-preview-text-width]'), heightField = tools.querySelector('[data-preview-element-height]');
      widthField.before(dimensions); dimensions.append(widthField, heightField, tools.querySelector('.an-aspect-row'));
    }
    if (options.toolsHost) {
      options.toolsHost.replaceChildren(tools, host.querySelector(':scope>p'));
    }
    var stage = host.querySelector('.an-stage'), layer = host.querySelector('.an-hit-layer');
    var select = tools.querySelector('select'), entries = [], chosen = '', width = 1, height = 1, endDrag = null;
    var textWidth = tools.querySelector('[data-preview-width]'), elementHeight = tools.querySelector('[data-preview-height]');
    var lockButton = tools.querySelector('[data-preview-lock]');
    var verhaeltnisFest = false;
    if (lockButton) {
      lockButton.onchange = function () { };
      lockButton.onclick = function () {
        verhaeltnisFest = !verhaeltnisFest;
        lockButton.setAttribute('aria-pressed', String(verhaeltnisFest));
        lockButton.textContent = verhaeltnisFest ? '🔗 Seitenverhältnis fest' : '🔗 Seitenverhältnis frei';
        var hint = tools.querySelector('[data-preview-lock-hint]');
        if (hint) hint.textContent = verhaeltnisFest
          ? 'Fest: der Eckgriff skaliert proportional · seitliche Griffe ändern nur die Breite'
          : 'Aus: Ecke ändert Breite und Höhe getrennt · seitliche Griffe ändern nur die Breite';
      };
    }
    var selectedIds = new Set(), selectionPanel = null, multiMode = false;
    var selectionScope = options.selectionScope ? options.selectionScope() : null;
    function setMultiMode(enabled) {
      if (!options.multiSelect) return;
      multiMode = !!enabled;
      if (options.selectionMode) options.selectionMode(multiMode);
      overlay();
    }
    /* Overlay-Aufbau im Pointer-Klick-Pfad aufs nächste Bild verschieben: synchron würde
       layer.replaceChildren() den Button unterm Zeiger zwischen pointerdown und mousedown
       entfernen, der Browser retargetet dann mousedown auf die Ebene und der click-Event
       erreicht stage.onclick nicht mehr (Eigenschaften öffnen bei Klick bricht). */
    var overlayQueued = false;
    function overlaySoon() {
      if (overlayQueued) return;
      overlayQueued = true;
      requestAnimationFrame(function () { overlayQueued = false; overlay(); });
    }
    if (options.multiSelect || objectNavigation) {
      selectionPanel = mountSelection(stage, {
        mountTo: options.selectionMountTo || tools,
        choose: function (id, checked) {
          if (checked) { if (!options.multiSelect) selectedIds.clear(); selectedIds.add(id); chosen = id; }
          else { selectedIds.delete(id); if (chosen === id) chosen = Array.from(selectedIds)[0] || ''; }
          overlay();
        }, align: align,
        toggleMulti: options.multiSelect ? setMultiMode : null,
        properties: objectNavigation && options.properties ? function (id) {
          choose(id, false); overlay();
          var entry = current();
          if (entry && options.select) options.select(entry);
          if (entry) options.properties(entry);
        } : null
      });
      if (objectNavigation) {
        selectionPanel.element.open = true;
        if (!options.selectionMountTo) tools.prepend(selectionPanel.element);
      }
    }
    var menue = options.properties || options.multiSelect ? mountContextMenu(stage, {
      label: function () { var entry = current(); return entry ? entry.label : 'Kein Element gewählt'; },
      count: function () { return selectedIds.size; },
      hasSelection: function () { return !!current(); },
      toggleMulti: options.multiSelect ? setMultiMode : null,
      isMulti: function () { return multiMode; },
      align: align,
      properties: function () { var entry = current(); if (entry && options.properties) options.properties(entry); }
    }) : null;
    stage._previewMenu = menue;
    function choose(id, additive) {
      if (additive && options.multiSelect) {
        if (selectedIds.has(id)) selectedIds.delete(id); else selectedIds.add(id);
        chosen = selectedIds.has(id) ? id : Array.from(selectedIds)[0] || '';
      } else { chosen = id; selectedIds.clear(); if (id) selectedIds.add(id); }
    }
    function align(action) {
      var moves = alignmentMoves(entries.filter(function (entry) { return selectedIds.has(entry.id); }), action);
      if (!moves.length) return;
      if (options.begin) options.begin();
      moves.forEach(function (move) {
        options.change(move.entry, { dx: move.dx, dy: move.dy });
      });
      if (options.end) options.end();
    }
    /* Eigenschaften öffnen per Klick aufs Element, Kontextmenü (Rechtsklick/Langdruck)
       oder „⋯" in der Zoomleiste. */
    function current() { return entries.find(function (entry) { return entry.id === chosen; }); }
    function overlay() {
      layer.classList.toggle('an-multi-select', multiMode);
      layer.replaceChildren();
      entries.forEach(function (entry) {
        var button = document.createElement('button'); button.type = 'button'; button.dataset.previewSelect = entry.id;
        button.dataset.previewItem = entry.itemId || '';
        button.setAttribute('aria-label', 'Vorschauelement auswählen: ' + entry.label);
        button.className = entry.id === chosen || options.multiSelect && selectedIds.has(entry.id) ? 'an-selected' : '';
        button.style.cssText = 'left:' + entry.x / width * 100 + '%;top:' + entry.y / height * 100
          + '%;width:' + entry.w / width * 100 + '%;height:' + entry.h / height * 100 + '%;transform:rotate(' + (entry.rotation || 0) + 'deg)';
        layer.appendChild(button);
      });
      var selected = current();
      if (selectionPanel) selectionPanel.update(entries, selectedIds, multiMode);
      if (selected) {
        sizeHandles(layer, selected, entries, width);
        var points = handlePoints(selected, width, height, layer);
        var handle = document.createElement('button'); handle.type = 'button'; handle.className = 'an-resize-handle';
        handle.dataset.previewResize = chosen; handle.textContent = '↘'; handle.setAttribute('aria-label', 'Vorschauelementgröße ziehen');
        if (selected.ovKey === 'name' || selected.resizeWidth) {
          handle.setAttribute('aria-label', selected.resizeWidth ? 'Elementgröße ziehen' : 'Textfeldbreite ziehen');
          handle.title = verhaeltnisFest ? 'Ziehen zum proportionalen Skalieren'
            : selected.resizeWidth ? 'Ziehen zum Ändern von Breite und Höhe' : 'Ziehen zum Ändern der Textfeldbreite';
        }
        handle.style.left = 'clamp(var(--an-handle-edge,22px),' + points.resize.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        handle.style.top = 'clamp(var(--an-handle-edge,22px),' + points.resize.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(handle);
        /* Seitliche Griffe: Breite allein (nur Elemente, die Breite und Höhe getrennt führen). */
        if (selected.resizeWidth) {
          var edges = edgePoints(selected, width, height, layer);
          [['left', edges.left, 'linke'], ['right', edges.right, 'rechte']].forEach(function (side) {
            var grip = document.createElement('button'); grip.type = 'button'; grip.className = 'an-side-handle an-side-' + side[0];
            grip.dataset.previewWidth = side[0]; grip.textContent = '‖';
            grip.setAttribute('aria-label', 'Breite über den ' + side[2] + ' Rand ziehen');
            grip.title = 'Ziehen: nur die Breite ändern';
            grip.style.left = 'clamp(var(--an-handle-edge,22px),' + side[1].x + '%,calc(100% - var(--an-handle-edge,22px)))';
            grip.style.top = 'clamp(var(--an-handle-edge,22px),' + side[1].y + '%,calc(100% - var(--an-handle-edge,22px)))';
            layer.appendChild(grip);
          });
        }
        var turn = document.createElement('button'); turn.type = 'button'; turn.className = 'an-rotate-handle';
        turn.dataset.previewRotate = chosen; turn.textContent = '↻'; turn.setAttribute('aria-label', 'Vorschauelement frei drehen');
        turn.title = 'Ziehen zum Drehen';
        turn.style.left = 'clamp(var(--an-handle-edge,22px),' + points.rotate.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        turn.style.top = 'clamp(var(--an-handle-edge,22px),' + points.rotate.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(turn);
        var grab = document.createElement('button'); grab.type = 'button'; grab.className = 'an-move-handle';
        grab.dataset.previewMove = chosen; grab.textContent = '✥'; grab.setAttribute('aria-label', 'Vorschauelement verschieben');
        grab.title = 'Ziehen zum Verschieben';
        grab.style.left = 'clamp(var(--an-handle-edge,22px),' + points.move.x + '%,calc(100% - var(--an-handle-edge,22px)))';
        grab.style.top = 'clamp(var(--an-handle-edge,22px),' + points.move.y + '%,calc(100% - var(--an-handle-edge,22px)))'; layer.appendChild(grab);
      }
      select.value = chosen;
      var isText = !!selected && (selected.ovKey === 'name' || selected.resizeWidth);
      var widthLabel = selected && selected.resizeWidth ? 'Elementbreite (%)' : 'Textfeldbreite (%)';
      textWidth.closest('label').querySelector('span').textContent = widthLabel;
      textWidth.setAttribute('aria-label', widthLabel);
      textWidth.closest('label').hidden = !isText; textWidth.disabled = !isText;
      if (isText) textWidth.value = Math.round(selected.widthPercent || 100);
      var hasHeight = !!selected && !!selected.resizeWidth;
      elementHeight.closest('label').hidden = !hasHeight; elementHeight.disabled = !hasHeight;
      if (hasHeight) elementHeight.value = Math.round(selected.heightPercent || 100);
      tools.querySelectorAll('[data-preview-transform],[data-preview-nudge]').forEach(function (button) { button.disabled = !selected; });
      if (typeof refreshExtras === 'function') refreshExtras();
    }
    function change(delta) {
      var entry = current(); if (!entry) return;
      options.change(entry, delta);
    }
    textWidth.onchange = function () {
      var entry = current();
      if (!entry || !(entry.ovKey === 'name' || entry.resizeWidth) || !textWidth.reportValidity()) return;
      if (options.begin) options.begin();
      change({ width: Number(textWidth.value) / (entry.widthPercent || 100) });
      if (options.end) options.end();
    };
    elementHeight.onchange = function () {
      var entry = current();
      if (!entry || !entry.resizeWidth || !elementHeight.reportValidity()) return;
      if (options.begin) options.begin();
      change({ height: Number(elementHeight.value) / (entry.heightPercent || 100) });
      if (options.end) options.end();
    };
    function ghostOff(entry) { return entry.group === 'plakat_article_overrides' ? 'off' : 'auto'; }
    function refreshExtras() {
      if (!extrasHost) return;
      var entry = current(), disabled = !entry;
      extrasHost.querySelectorAll('.an-rot,.an-copy-tools,[data-x-copies]').forEach(function (row) {
        row.hidden = !!entry && entry.ovKey === 'name';
      });
      extrasHost.querySelectorAll('button,input').forEach(function (control) { control.disabled = disabled; });
      if (disabled) return;
      var ov = options.override(entry), fields = options.fields(ov, entry);
      var rot = fields ? Math.round(fields.obj[fields.rot] || 0) : 0;
      extrasHost.querySelector('[data-x-rot]').value = rot;
      extrasHost.querySelector('[data-x-rot-out]').textContent = rot + '°';
      var ghostOn = ov.ghostMode === 'on';
      var ghostButton = extrasHost.querySelector('[data-x-toggle=ghost]'), dupButton = extrasHost.querySelector('[data-x-toggle=dup]');
      ghostButton.setAttribute('aria-pressed', String(ghostOn)); dupButton.setAttribute('aria-pressed', String(!!ov.dupOn));
      ghostButton.classList.toggle('an-on', ghostOn); dupButton.classList.toggle('an-on', !!ov.dupOn);
      var hasImage = !!ov.customImg;
      extrasHost.querySelector('[data-x-image-remove]').hidden = !hasImage;
      extrasHost.querySelectorAll('[data-x-row]').forEach(function (row) {
        row.hidden = row.dataset.xRow === 'ghost' ? !ghostOn : row.dataset.xRow === 'dup' ? !ov.dupOn : !hasImage;
      });
      extrasHost.querySelector('.an-sliders').hidden = entry.ovKey === 'name' || (!ghostOn && !ov.dupOn && !hasImage);
      var values = { ghostAlpha: Math.round((ov.ghostAlpha || .45) * 100), ghostScale: ov.ghostScale || 100, dupScale: ov.dupScale || 100,
        customImgAlpha: ov.customImgAlpha != null ? ov.customImgAlpha : 100 };
      extrasHost.querySelectorAll('[data-x-prop]').forEach(function (input) { input.value = values[input.dataset.xProp]; });
      var chips = extrasHost.querySelector('[data-x-copies]');
      chips.replaceChildren();
      (ov.copies || []).forEach(function (copy, index) {
        var chip = document.createElement('span'); chip.className = 'an-chip';
        var label = document.createElement('button'); label.type = 'button'; label.dataset.xCopy = String(index);
        label.textContent = (copy.type === 'ghost' ? 'Ghost ' : 'Duplikat ') + (index + 1);
        label.setAttribute('aria-label', 'Kopie ' + (index + 1) + ' auswählen');
        var remove = document.createElement('button'); remove.type = 'button'; remove.dataset.xDelCopy = String(index);
        remove.textContent = '×'; remove.setAttribute('aria-label', 'Kopie ' + (index + 1) + ' löschen');
        chip.append(label, remove); chips.appendChild(chip);
      });
    }
    var sliding = false, pending = '';
    function mutate(entry, fn, quiet) {
      var id = options.mutate(entry, fn, quiet);
      if (id) pending = entry.id.split(':')[0] + ':' + id;
    }
    if (extrasHost) {
      extrasHost.addEventListener('click', function (event) {
        var entry = current(), target = event.target.closest('button'); if (!entry || !target) return;
        if (target.dataset.xToggle) {
          var kind = target.dataset.xToggle;
          mutate(entry, function (ov) {
            if (kind === 'ghost') {
              if (ov.ghostMode === 'on') ov.ghostMode = ghostOff(entry);
              else { ov.ghostMode = 'on'; if (!ov.ghostDx && !ov.ghostDy) { ov.ghostDx = 80; ov.ghostDy = -60; } return 'ghost'; }
            } else {
              ov.dupOn = !ov.dupOn;
              if (ov.dupOn) { if (!ov.dupDx && !ov.dupDy) { ov.dupDx = -70; ov.dupDy = 50; } return 'dup'; }
            }
          });
        } else if (target.dataset.xAdd) {
          mutate(entry, function (ov) {
            ov.copies.push(options.newCopy(target.dataset.xAdd, ov.copies.length));
            return 'copy-' + (ov.copies.length - 1);
          });
        } else if (target.dataset.xDelCopy != null) {
          mutate(entry, function (ov) { ov.copies.splice(Number(target.dataset.xDelCopy), 1); return 'img'; });
        } else if (target.dataset.xCopy != null) {
          chosen = entry.id.split(':')[0] + ':copy-' + target.dataset.xCopy; overlay();
        } else if (target.hasAttribute('data-x-image-remove')) {
          mutate(entry, function (ov) {
            ov.customImg = null; ov.customImgDx = 0; ov.customImgDy = 0; ov.customImgScale = 100; ov.customImgAlpha = 100; ov.customImgRot = 0; return 'img';
          });
        } else if (target.hasAttribute('data-x-rot-reset')) {
          mutate(entry, function (ov) { var f = options.fields(ov, entry); if (f) f.obj[f.rot] = 0; });
        } else if (target.dataset.xReset) {
          options.reset(entry, target.dataset.xReset);
        }
      });
      extrasHost.addEventListener('input', function (event) {
        var entry = current(), input = event.target; if (!entry) return;
        var quiet = sliding; sliding = true;
        if (input.hasAttribute('data-x-rot')) {
          mutate(entry, function (ov) { var f = options.fields(ov, entry); if (f) f.obj[f.rot] = Number(input.value); }, quiet);
          extrasHost.querySelector('[data-x-rot-out]').textContent = input.value + '°';
        } else if (input.dataset.xProp) {
          var key = input.dataset.xProp;
          mutate(entry, function (ov) { ov[key] = key === 'ghostAlpha' ? Number(input.value) / 100 : Number(input.value); }, quiet);
        }
      });
      extrasHost.addEventListener('change', function (event) {
        var input = event.target; sliding = false;
        if (!input.hasAttribute('data-x-image') || !input.files || !input.files[0]) return;
        var entry = current(), file = input.files[0]; input.value = '';
        if (entry) { pending = entry.id.split(':')[0] + ':customImg'; options.addImage(entry, file); }
      });
    }
    select.onchange = function () {
      choose(select.value, false); overlay();
      var entry = current(); if (entry && options.select) options.select(entry);
    };
    tools.onclick = function (event) {
      var nudge = event.target.closest('[data-preview-nudge]');
      if (nudge && current()) {
        var step = nudge.dataset.previewNudge.split(',').map(Number);
        if (options.begin) options.begin();
        change({ dx: step[0], dy: step[1] }); if (options.end) options.end(); return;
      }
      var button = event.target.closest('[data-preview-transform]'); if (!button || !current()) return;
      if (options.begin) options.begin();
      var action = button.dataset.previewTransform;
      change(action === 'left' || action === 'right' ? { rotation: action === 'right' ? 15 : -15 }
        : { scale: action === 'larger' ? 1.1 : 1 / 1.1 });
      if (options.end) options.end();
    };
    stage.onkeydown = function (event) {
      if (layer.inert) return;
      var delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!delta || !current()) return;
      event.preventDefault(); if (options.begin) options.begin();
      change({ dx: delta[0] * (event.shiftKey ? 10 : 1), dy: delta[1] * (event.shiftKey ? 10 : 1) });
      if (options.end) options.end();
    };
    /* Ohne Mehrfachauswahlmodus scrollt Touch am Element; Bearbeitung startet nur an Griffen. */
    stage.onclick = function (event) {
      if (stage._langdruckMenu) { stage._langdruckMenu = false; return; }
      if (stage._pointerDone) { stage._pointerDone = false; return; }
      var hit = event.target.closest('[data-preview-select]');
      if (hit) activate(hit.dataset.previewSelect, event);
    };
    function activate(id, event) {
      var zusammengesetzt = multiMode || event.ctrlKey || event.metaKey || event.shiftKey;
      var bewegt = stage._dragMoved;
      var neu = id !== chosen || options.multiSelect && !selectedIds.has(id);
      /* Touch wählt erst hier (pointerdown überspringt Touch); die Maus hat bereits über pointerdown gewählt. */
      if (neu || zusammengesetzt && !bewegt) {
        choose(id, zusammengesetzt && (multiMode || selectedIds.size !== 1 || !selectedIds.has(id)));
        overlaySoon();
      }
      else if (!bewegt && selectedIds.size > 1) { choose(id, false); overlaySoon(); }
      stage._dragMoved = false;
      var entry = current(); if (entry && options.select) options.select(entry);
      /* Klick/Antippen aufs Element öffnet dessen Eigenschaften direkt (Mockup „Objekt-Zuordnung“);
         nach einem Ziehen und bei Mehrfachauswahl bleibt nur die Auswahl. */
      if (!zusammengesetzt && !bewegt && selectedIds.size === 1 && entry && options.properties) options.properties(entry);
    }
    stage.addEventListener('pointerup', function (event) {
      var id = stage._downSelect; stage._downSelect = null;
      if (!id || event.button !== 0) return;
      stage._pointerDone = true;
      activate(id, event);
    });
    /* Rechtsklick / Langdruck auf ein Element: Auswahl übernehmen und Werkzeugmenü öffnen. */
    stage.addEventListener('contextmenu', function (event) {
      var hit = event.target.closest('[data-preview-select]'); if (!hit || !menue) return;
      event.preventDefault();
      if (!selectedIds.has(hit.dataset.previewSelect)) { choose(hit.dataset.previewSelect, false); overlay(); }
      menue.open(event.clientX, event.clientY);
    });
    var langdruck = null, langdruckStart = null;
    stage.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 || !menue || event.pointerType === 'mouse' || multiMode) return;
      var hit = event.target.closest('[data-preview-select]'); if (!hit) return;
      langdruckStart = { x: event.clientX, y: event.clientY, id: hit.dataset.previewSelect };
      clearTimeout(langdruck);
      langdruck = setTimeout(function () {
        if (!selectedIds.has(langdruckStart.id)) { choose(langdruckStart.id, false); overlay(); }
        menue.open(langdruckStart.x, langdruckStart.y);
        stage._langdruckMenu = true;
        if (navigator.vibrate) navigator.vibrate(15);
      }, 500);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach(function (type) {
      stage.addEventListener(type, function (event) {
        if (!langdruck) return;
        if (type === 'pointermove' && Math.hypot(event.clientX - langdruckStart.x, event.clientY - langdruckStart.y) < 12) return;
        clearTimeout(langdruck); langdruck = null;
      }, { passive: true });
    });
    stage.onpointerdown = function (event) {
      stage._dragMoved = false;
      stage._downSelect = null; stage._pointerDone = false;
      var hit = event.target.closest('[data-preview-select],[data-preview-resize],[data-preview-rotate],[data-preview-move],[data-preview-width]');
      if (!hit || event.button !== 0) return;
      var hitId = hit.dataset.previewSelect || hit.dataset.previewResize || hit.dataset.previewRotate || hit.dataset.previewMove
        || (hit.dataset.previewWidth ? chosen : '');
      if (multiMode && event.pointerType === 'touch') event.preventDefault();
      if (options.multiSelect && (event.ctrlKey || event.metaKey || event.shiftKey || multiMode && !selectedIds.has(hitId))) {
        stage._downSelect = hitId;
        return;
      }
      if (event.pointerType === 'touch' && hit.hasAttribute('data-preview-select') && !multiMode) return;
      /* Ziehen eines markierten Elements (oder seines Verschiebegriffs) bewegt die ganze Mehrfachauswahl. */
      var groupId = hit.dataset.previewSelect || hit.dataset.previewMove;
      var groupDrag = !!options.multiSelect && selectedIds.size > 1 && !!groupId && selectedIds.has(groupId);
      /* Maus: Das Loslassen (pointerup) löst die Aktion aus, denn der Overlay-Aufbau ersetzt den
         Button unterm Zeiger – ein click-Event käme dann bei normaler Klickdauer nicht mehr an. */
      if (hit.hasAttribute('data-preview-select')) stage._downSelect = hit.dataset.previewSelect;
      /* Auswahl und Zieh-Start laufen hier; der Overlay-Aufbau wird auf den nächsten Frame
         verschoben (overlaySoon), damit der Button unterm Zeiger mousedown/mouseup/click
         übersteht — sonst öffnet der Klick keine Eigenschaften. */
      if (groupDrag) chosen = groupId;
      else choose(hit.dataset.previewSelect || hit.dataset.previewResize || hit.dataset.previewRotate || hit.dataset.previewMove
        || (hit.dataset.previewWidth ? chosen : ''), false);
      overlaySoon();
      var entry = current(); if (!entry) return;
      if (options.select) options.select(entry);
      stage.focus({ preventScroll: true });
      var lastX = event.clientX, lastY = event.clientY, resizing = !!hit.dataset.previewResize, turning = !!hit.dataset.previewRotate;
      var sideWidth = hit.dataset.previewWidth === 'left' ? -1 : hit.dataset.previewWidth === 'right' ? 1 : 0;
      var startRect = stage.getBoundingClientRect();
      var centerX = startRect.left + (entry.x + entry.w / 2) / width * startRect.width, centerY = startRect.top + (entry.y + entry.h / 2) / height * startRect.height;
      var lastAngle = pointerAngle(centerX, centerY, event), began = false;
      function move(ev) {
        if (ev.pointerId !== event.pointerId) return;
        var rect = stage.getBoundingClientRect(), dx = (ev.clientX - lastX) / rect.width * width, dy = (ev.clientY - lastY) / rect.height * height;
        if (groupDrag) {
          var delta = constrainedMove(entries.filter(function (item) { return selectedIds.has(item.id); }), dx, dy, width, height);
          dx = delta.dx; dy = delta.dy;
        }
        if (!dx && !dy) return;
        if (!began) { began = true; stage._dragMoved = true; if (options.begin) options.begin(); }
        lastX = ev.clientX; lastY = ev.clientY;
        if (turning) {
          var angle = pointerAngle(centerX, centerY, ev), turn = normalizeTurn(angle - lastAngle);
          lastAngle = angle; if (!turn) return;
          change({ rotation: turn }); entry.rotation = normalizeTurn((entry.rotation || 0) + turn);
        } else if (sideWidth) {
          /* Breite allein: die gegenüberliegende Kante bleibt stehen. */
          var winkel = (entry.rotation || 0) * Math.PI / 180;
          var lokal = dx * Math.cos(winkel) + dy * Math.sin(winkel);
          var vorher = entry.widthPercent || 100;
          var nachher = Math.max(20, Math.min(200, vorher * (1 + sideWidth * lokal / entry.w)));
          var faktor = nachher / vorher;
          var halbeAenderung = entry.w * (faktor - 1) / 2;
          var shiftX = halbeAenderung * (sideWidth * Math.cos(winkel) - 1), shiftY = halbeAenderung * sideWidth * Math.sin(winkel);
          change({ width: faktor, dx: shiftX, dy: shiftY });
          entry.x += shiftX; entry.y += shiftY; entry.w *= faktor; entry.widthPercent = nachher;
        } else if (resizing) {
          if (entry.ovKey === 'name' || entry.resizeWidth) {
            var angleRad = (entry.rotation || 0) * Math.PI / 180;
            var localDx = dx * Math.cos(angleRad) + dy * Math.sin(angleRad);
            var localDy = dy * Math.cos(angleRad) - dx * Math.sin(angleRad);
            var previousWidth = entry.widthPercent || 100;
            var nextWidth = Math.max(20, Math.min(200, previousWidth * (1 + localDx / entry.w)));
            var widthFactor = nextWidth / previousWidth, delta = { width: widthFactor };
            if (entry.resizeWidth && !verhaeltnisFest) {
              var previousHeight = entry.heightPercent || 100;
              var nextHeight = Math.max(20, Math.min(200, previousHeight * (1 + localDy / entry.h)));
              delta.height = nextHeight / previousHeight;
              entry.h *= delta.height; entry.heightPercent = nextHeight;
            } else if (entry.resizeWidth && verhaeltnisFest) {
              var lockedHeight = entry.heightPercent || 100;
              var relativeX = localDx / entry.w, relativeY = localDy / entry.h;
              widthFactor = 1 + (Math.abs(relativeX) > Math.abs(relativeY) ? relativeX : relativeY);
              widthFactor = Math.max(20 / previousWidth, 20 / lockedHeight, Math.min(200 / previousWidth, 200 / lockedHeight, widthFactor));
              nextWidth = previousWidth * widthFactor; delta.width = widthFactor;
              delta.height = widthFactor;
              entry.h *= widthFactor; entry.heightPercent = (entry.heightPercent || 100) * widthFactor;
            }
            change(delta); entry.w *= widthFactor; entry.widthPercent = nextWidth;
          } else {
            var factor = Math.max(.5, Math.min(2, 1 + (dx / entry.w + dy / entry.h) / 2));
            change({ scale: factor }); entry.w *= factor; entry.h *= factor;
          }
        } else {
          var moved = groupDrag ? entries.filter(function (item) { return selectedIds.has(item.id); }) : [entry];
          moved.forEach(function (item) { options.change(item, { dx: dx, dy: dy }); item.x += dx; item.y += dy; });
        }
        overlay();
      }
      endDrag = function (ev) {
        if (ev && ev.pointerId !== event.pointerId) return;
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', endDrag); document.removeEventListener('pointercancel', endDrag); endDrag = null;
        if (options.end) options.end();
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
    };
    return {
      update: function (canvas, elements, logicalWidth, logicalHeight) {
        var nextScope = options.selectionScope ? options.selectionScope() : selectionScope;
        if (nextScope !== selectionScope) {
          selectionScope = nextScope;
          selectedIds.clear(); chosen = ''; multiMode = false;
          if (options.selectionMode) options.selectionMode(false);
        }
        width = logicalWidth; height = logicalHeight; entries = elements;
        selectedIds.forEach(function (id) { if (!entries.some(function (entry) { return entry.id === id; })) selectedIds.delete(id); });
        if (pending && elements.some(function (entry) { return entry.id === pending; })) { chosen = pending; pending = ''; }
        if (options.selectedId && elements.some(function (entry) { return entry.id === options.selectedId; })) {
          chosen = options.selectedId; selectedIds.clear(); selectedIds.add(chosen); options.selectedId = '';
        }
        if (!entries.some(function (entry) { return entry.id === chosen; })) {
          var wantedItem = typeof options.itemId === 'function' ? options.itemId() : options.itemId;
          var candidates = wantedItem ? entries.filter(function (entry) { return entry.itemId === wantedItem; }) : entries;
          var first = candidates.find(function (entry) { return entry.type === 'image' || entry.ovKey === 'img'; }) || candidates[0] || entries[0];
          chosen = first && (!options.toolsHost || options.selectFirst) ? first.id : '';
        }
        var selectedEntry = entries.find(function (entry) { return entry.id === chosen; });
        if (selectedEntry && options.select) options.select(selectedEntry);
        if (canvas.isConnected) {
          var displayed = document.createElement('canvas'); displayed.width = canvas.width; displayed.height = canvas.height;
          displayed.getContext('2d').drawImage(canvas, 0, 0); canvas = displayed;
        }
        canvas._offerElements = elements; canvas._offerWidth = logicalWidth;
        var previous = stage.querySelector('canvas'); if (previous) previous.remove();
        stage.prepend(canvas); stage.style.aspectRatio = width + ' / ' + height; stage.style.setProperty('--an-ratio', width / height);
        select.replaceChildren();
        if (options.toolsHost) {
          var placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Element auswählen …';
          select.appendChild(placeholder);
        }
        entries.forEach(function (entry) { var option = document.createElement('option'); option.value = entry.id; option.textContent = entry.label; select.appendChild(option); });
        overlay();
      },
      setMultiMode: setMultiMode,
      isMultiMode: function () { return multiMode; },
      destroy: function () { if (endDrag) endDrag(); if (selectionPanel) selectionPanel.destroy(); }
    };
  }
  return { mount: mount, mountSelection: mountSelection, mountContextMenu: mountContextMenu, alignmentMoves: alignmentMoves, constrainedMove: constrainedMove,
    handlePoints: handlePoints, edgePoints: edgePoints, sizeHandles: sizeHandles, pointerAngle: pointerAngle, normalizeTurn: normalizeTurn };
})();

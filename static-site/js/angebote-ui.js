window.AngeboteUI = (function () {
  'use strict';
  var toolIcons = {
    look: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 1.5-3.4 2 2 0 0 1 1.5-3.3H17a5 5 0 0 0 5-5C22 6 17.5 2 12 2z"/>',
    presets: '<rect x="3" y="3" width="18" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    elements: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    visibility: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    view: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M3 9h5"/>'
  };
  function tabbedPanels(tabs, panelHost, entries, options) {
    if (!tabs || !panelHost || !Array.isArray(entries) || !entries.length || !options
      || typeof options.buttonAttribute !== 'string' || typeof options.activate !== 'function') {
      throw new TypeError('AngeboteUI.tabbedPanels requires tab and panel hosts, entries, a button attribute, and an activation callback.');
    }
    var sections = options.mode === 'sections';
    tabs.classList.add('an-workspace-tabs');
    tabs.classList.toggle('an-workspace-sections', sections);
    tabs.dataset.tabCount = String(entries.length);
    tabs.setAttribute('role', sections ? 'navigation' : 'tablist');
    if (options.label) tabs.setAttribute('aria-label', options.label);
    tabs.replaceChildren();
    var buttons = [];
    entries.forEach(function (entry, index) {
      if (!entry || entry.key === undefined || !entry.label || !entry.panel) {
        throw new TypeError('AngeboteUI.tabbedPanels entries require a key, label, and panel.');
      }
      var button = document.createElement('button');
      button.type = 'button'; button.textContent = entry.label;
      if (toolIcons[entry.key] && /an-(designer|action-tool)/.test(tabs.className)) {
        var iconSpan = document.createElement('span'); iconSpan.textContent = entry.key === 'view' ? 'Format' : entry.label;
         button.setAttribute('aria-label', entry.label); button.title = entry.label;
        button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + toolIcons[entry.key] + '</svg>';
        button.appendChild(iconSpan); button.dataset.toolIcon = '';
      }
      button.dataset.workspaceKey = String(entry.key);
      button.dataset[options.buttonAttribute] = entry.buttonValue === undefined ? String(entry.key) : String(entry.buttonValue);
      Object.keys(entry.buttonData || {}).forEach(function (key) { button.dataset[key] = String(entry.buttonData[key]); });
      button.id = entry.buttonId || 'an-workspace-tab-' + index;
      if (!sections) button.setAttribute('role', 'tab');
      entry.panel.id = entry.panelId || 'an-workspace-panel-' + index;
      entry.panel.setAttribute('role', sections ? 'region' : 'tabpanel');
      button.setAttribute('aria-controls', entry.panel.id);
      entry.panel.setAttribute('aria-labelledby', button.id);
      tabs.appendChild(button); buttons.push(button);
      panelHost.insertBefore(entry.panel, options.before || null);
    });
    function select(key, focus) {
      var entry = entries.find(function (item) { return item.key === key; });
      if (!entry) throw new RangeError('Unknown workspace panel: ' + key);
      buttons.forEach(function (button, index) {
        var chosen = entries[index].key === key;
        if (!sections) button.setAttribute('aria-selected', String(chosen));
        button.setAttribute('aria-pressed', String(chosen));
        button.tabIndex = chosen ? 0 : -1;
        if (focus && chosen) button.focus();
      });
      entries.forEach(function (item) {
        item.panel.hidden = sections ? false : options.isPanelVisible
          ? !options.isPanelVisible(item, key)
          : item.key !== key;
      });
      options.activate(key, focus);
    }
    tabs.addEventListener('click', function (event) {
      var button = event.target.closest('[data-workspace-key]');
      if (!button || !tabs.contains(button)) return;
      var entry = entries.find(function (item) { return String(item.key) === button.dataset.workspaceKey; });
      if (entry) select(entry.key);
    });
    tabs.addEventListener('keydown', function (event) {
      var button = event.target.closest('[data-workspace-key]');
      if (!button || !tabs.contains(button) || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      var available = buttons.filter(function (item) { return !item.hidden && !item.disabled; });
      var index = available.indexOf(button);
      if (index < 0) return;
      event.preventDefault();
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : available.length - 1)) % available.length;
      select(entries[buttons.indexOf(available[next])].key, true);
    });
    return { select: select };
  }
  function propertyAccordion(panel, label, key, name) {
    var existing = panel.children.length === 1 && panel.firstElementChild.matches('details');
    var details = existing ? panel.firstElementChild : document.createElement('details');
    if (!existing) {
      var summary = document.createElement('summary'), fields = document.createElement('div');
      summary.textContent = label;
      fields.className = 'an-desktop-group-fields';
      while (panel.firstChild) fields.appendChild(panel.firstChild);
      details.append(summary, fields); panel.appendChild(details);
    }
    details.classList.add('an-desktop-group');
    details.dataset.designerGroup = String(key);
    details.dataset.groupReady = 'true';
    details.name = name;
    details.open = false;
    var summary = details.querySelector(':scope>summary');
    summary.id = name + '-summary-' + key;
    details.querySelectorAll(':scope>.an-desktop-group-fields>fieldset>legend').forEach(function (legend) {
      if (legend.textContent.trim() !== label) return;
      legend.hidden = true;
      legend.parentElement.setAttribute('aria-labelledby', summary.id);
    });
    return details;
  }
  function workspace(root, options, helpers) {
    if (!root || !options || !helpers) throw new TypeError('AngeboteUI.workspace requires root, options, and helpers.');
    ['previewTools', 'pictureViewport', 'split', 'compactHelp', 'expandGroups',
      'restyleColorRows', 'restyleSliderRows', 'restyleCheckRows', 'harmonizeColors',
      'refreshColorValues', 'refreshDesignContext', 'onError'].forEach(function (name) {
      if (typeof helpers[name] !== 'function') throw new TypeError('AngeboteUI.workspace requires helper "' + name + '".');
    });

    root.classList.add('an-design');
    root.dataset.designer = options.kind;
    root.dataset.designerSheet = 'true';
    var idKey = options.idKey || root.id || options.kind;
    var layout = document.createElement('div'), settings = document.createElement('section');
    layout.className = 'an-design-layout an-designer-workspace';
    settings.className = 'an-card an-designer-settings';
    settings.dataset.sheetRest = 'peek';
    var sheetHeader = createSheetHeader({
      className: 'an-designer-sheet-head', gripClass: 'an-designer-sheet-grip',
      title: options.title, titleTag: 'h2', subtitle: null,
      toggleAttribute: 'data-designer-sheet-toggle',
      collapsedLabel: 'Eigenschaften öffnen', expandedLabel: 'Eigenschaften schließen',
      collapsedText: '⌃', expandedText: '⌄'
    });
    settings.appendChild(sheetHeader.element);
    settings.insertAdjacentHTML('beforeend', '<div class="an-design-context" role="status"><span data-design-context></span>'
      + '<button type="button" data-design-load-standard>Standard-Gestaltung laden</button></div>'
      + '<small class="an-designer-scope">Designvorgabe · alle Kacheln</small><div class="an-tabs an-designer-tabs" role="tablist" aria-label="Gestaltungswerkzeuge"></div>');
    var tabs = settings.querySelector('[role=tablist]'), panels = document.createElement('div'), body = document.createElement('div');
    body.className = 'an-designer-body';
    var controls = document.createElement('section'), direct = document.createElement('div'), help = document.createElement('div');
    controls.className = 'an-designer-controls'; direct.className = 'an-designer-direct'; help.className = 'an-designer-help';
    controls.setAttribute('aria-label', 'Vorschauwerkzeuge'); controls.append(help, direct);
    panels.dataset.designFields = '';
    body.append(controls, panels); settings.appendChild(body);
    var objectNavigation = !options.tabs && !/^week-/.test(options.kind);
    if (objectNavigation) {
      root.dataset.designerNavigation = 'objects';
      var selectionHost = document.createElement('div');
      selectionHost.className = 'an-selection-host'; selectionHost.dataset.previewSelectionHost = '';
      body.insertBefore(selectionHost, panels);
    }
    var names = (options.tabs || ['Stil', 'Farben', 'Feinabstimmung', 'Weitere Gestaltung', 'Eigene Vorlagen']).concat(['Werkzeuge']);
    var scope = settings.querySelector('.an-designer-scope');
    scope.textContent = options.scopeLabel || 'Designvorgabe · alle Kacheln';
    var entries = names.map(function (name, index) {
      var panel = document.createElement('div');
      panel.dataset.designerPanel = index;
      var content = panel;
      var buttonData = { designerTab: index };
      if (index === names.length - 1) { buttonData.designerTools = ''; panel.appendChild(controls); }
      if (index === 4) {
        content = document.createElement('section'); content.className = 'an-own-presets';
        var summary = document.createElement('h3'); summary.textContent = 'Eigene Designvorlagen';
        content.appendChild(summary); panel.appendChild(content);
      }
      (options.groups[index] || []).forEach(function (node) { content.appendChild(node); });
      return { key: index, label: name, panel: panel, buttonId: 'an-designer-' + idKey + '-tab-' + index,
        panelId: 'an-designer-' + idKey + '-panel-' + index, buttonData: buttonData };
    });
    if (objectNavigation) {
      var fieldGroups = entries.map(function (entry) { return entry.panel; });
      var destinations = ['look', 'look', 'look', 'look', 'presets', 'elements'];
      var areas = [['look', 'Look'], ['presets', 'Vorlagen'], ['elements', 'Bearbeiten']];
      if (options.visibility) areas.push(['visibility', 'Sichtbarkeit']);
      areas.push(['view', 'Vorschauformat']);
      entries = areas.map(function (item, index) {
        var panel = document.createElement('div');
        panel.dataset.workspacePanel = item[0];
        fieldGroups.forEach(function (group, n) {
          if (destinations[n] !== item[0]) return;
          group.removeAttribute('role'); group.removeAttribute('aria-labelledby'); panel.appendChild(group);
        });
        var buttonId = 'an-designer-' + idKey + '-tab-' + item[0];
        return { key: item[0], label: item[1], panel: panel, buttonId: buttonId, panelId: buttonId + '-panel',
          buttonData: { designerTab: index, designerKey: item[0] } };
      });
      entries.find(function (entry) { return entry.key === 'elements'; }).panel.prepend(selectionHost);
      entries.find(function (entry) { return entry.key === 'view'; }).panel.appendChild(help);
      if (options.visibility) {
        var visibilityHost = document.createElement('div'); visibilityHost.dataset.previewVisibilityHost = '';
        entries.find(function (entry) { return entry.key === 'visibility'; }).panel.appendChild(visibilityHost);
      }
    }
    var areaChoice = null;
    if (objectNavigation) {
      var choiceLabel = document.createElement('label'); choiceLabel.className = 'an-designer-area-choice';
      var caption = document.createElement('span'); caption.textContent = 'Bereich';
      areaChoice = document.createElement('select'); areaChoice.className = 'an-designer-tool-select';
      areaChoice.setAttribute('aria-label', 'Gestaltungsbereich');
      entries.forEach(function (entry) { var option = document.createElement('option'); option.value = entry.key; option.textContent = entry.label; areaChoice.appendChild(option); });
      choiceLabel.append(caption, areaChoice); tabs.after(choiceLabel);
      areaChoice.onchange = function () { select(areaChoice.value); setSheetRest('expanded'); };
    }
    var viewHost = objectNavigation ? entries.find(function (entry) { return entry.key === 'view'; }).panel : controls;
    viewHost.appendChild(helpers.previewTools(options.preview));
    helpers.pictureViewport(options.preview, viewHost);
    var groupName = 'an-properties-' + idKey, groups = new Map(), preferred = null;
    entries.forEach(function (entry) {
      var fieldPanels = objectNavigation ? Array.from(entry.panel.querySelectorAll(':scope>[data-designer-panel]')) : [entry.panel];
      if (!fieldPanels.length) fieldPanels = [entry.panel];
      var accordions = fieldPanels.map(function (panel) {
        var index = panel.dataset.designerPanel;
        if (objectNavigation && (entry.key === 'visibility' || index === String(names.length - 1))) return null;
        var accordion = propertyAccordion(panel, index === undefined ? entry.label : names[Number(index)],
          index === undefined ? entry.key : index, groupName);
        accordion.addEventListener('toggle', function () {
          if (!accordion.open) return;
          tabs.querySelectorAll('[data-workspace-key]').forEach(function (button) {
            button.setAttribute('aria-pressed', String(button.dataset.workspaceKey === String(entry.key)));
          });
        });
        return accordion;
      }).filter(Boolean);
      groups.set(entry.key, accordions);
    });
    var navigation = tabbedPanels(tabs, panels, entries, {
      buttonAttribute: 'designerTab',
      label: 'Gestaltungswerkzeuge',
      mode: objectNavigation ? 'tabs' : 'sections',
      activate: function (index) {
        if (areaChoice) {
          areaChoice.value = index;
          areaChoice.setAttribute('aria-controls', entries.find(function (entry) { return entry.key === index; }).panel.id);
        }
        if (objectNavigation && root._objectProperties) root._objectProperties.setContext(index === 'elements');
        groups.get(index).forEach(function (group) {
          group.hidden = !Array.from(group.querySelectorAll('input,select,textarea,button,summary,a[href]')).some(function (control) {
            if (control === group.firstElementChild) return false;
            while (control && control !== group) {
              if (control.hidden) return false;
              control = control.parentElement;
            }
            return true;
          });
        });
        var group = groups.get(index).find(function (node) { return !node.hidden && node.dataset.designerGroup === preferred; })
          || groups.get(index).find(function (node) { return !node.hidden; });
        if (group) {
          group.open = true;
          group.scrollIntoView({ block: 'nearest' });
        }
        var objectPanel = root.querySelector('.an-object-inline');
        if (objectNavigation && objectPanel) {
          var elementPanel = entries.find(function (entry) { return entry.key === 'elements'; }).panel;
          if (objectPanel.parentElement !== elementPanel) selectionHost.after(objectPanel);
        }
        helpers.refreshColorValues(root);
      }
    });
    function setSheetRest(rest) {
      setSheetState(settings, sheetHeader.toggle, rest, {
        collapsedState: 'peek', collapsedLabel: objectNavigation ? 'Arbeitsbereich aufklappen' : 'Eigenschaften öffnen',
        expandedLabel: objectNavigation ? 'Arbeitsbereich einklappen' : 'Eigenschaften schließen',
        collapsedText: '⌃', expandedText: '⌄'
      });
    }
    sheetHeader.toggle.onclick = function () {
      setSheetRest(settings.dataset.sheetRest === 'peek' ? 'expanded' : 'peek');
    };
    tabs.addEventListener('click', function () { setSheetRest('expanded'); });
    tabs.addEventListener('keydown', function (event) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) setSheetRest('expanded');
    });
    function select(index, focus) {
      preferred = typeof index === 'number' ? String(index) : null;
      if (objectNavigation && typeof index === 'number') index = ['look', 'look', 'look', 'look', 'presets', 'elements'][index];
      navigation.select(index, focus);
      preferred = null;
    }
    options.actions.classList.add('an-actions', 'an-designer-save');
    settings.appendChild(options.actions);
    layout.append(settings, options.preview);
    root._designerSheet = settings;
    root._designerSheetRest = setSheetRest;
    var sheetObserver = new ResizeObserver(function () { layout.style.setProperty('--an-sheet-h', settings.offsetHeight + 'px'); });
    sheetObserver.observe(settings);
    root.replaceChildren(layout);
    requestAnimationFrame(function () { root.dispatchEvent(new CustomEvent('an-workspace-ready', { bubbles: true })); });
    var splitter = helpers.split(layout, settings, options.preview, options.splitRatio, options.mobileDefaultView);
    layout.querySelector('.an-workspace-context').textContent = options.contextLabel || 'Designvorgabe · ' + options.title + ' · alle Kacheln';
    root._designContextProvider = options.contextProvider || root._designContextProvider;
    root._designStandardLoader = options.loadStandard || root._designStandardLoader;
    helpers.compactHelp(root, help);
    select(0);
    helpers.expandGroups(root);
    helpers.restyleColorRows(root);
    helpers.restyleSliderRows(root);
    helpers.restyleCheckRows(root);
    helpers.harmonizeColors(root);
    root._designerUi = { select: select, direct: direct, help: help, destroy: function () {
      sheetObserver.disconnect(); splitter.destroy(); options.preview._pictureView.destroy();
    } };
    if (objectNavigation) {
      createSheetMode(settings, sheetHeader.toggle, function (key) {
        select(key);
        setSheetRest('expanded');
      });
    }
    helpers.refreshDesignContext(root);
    root.addEventListener('input', function () { helpers.refreshDesignContext(root); });
    root.addEventListener('change', function () { helpers.refreshDesignContext(root); });
    root.addEventListener('click', function (event) {
      var saveStandard = event.target.closest('[data-design-save-standard]');
      if (saveStandard) {
        var info = root._designContextProvider && root._designContextProvider();
        if (info && info.saveStandard) { info.saveStandard(); helpers.refreshDesignContext(root); }
        return;
      }
      if (!event.target.closest('[data-design-load-standard]') || !root._designStandardLoader) return;
      root._designStandardLoader().then(function () { helpers.refreshDesignContext(root); }).catch(helpers.onError);
    });
    return root._designerUi;
  }
  function createSheetHeader(options) {
    var header = document.createElement(options.wrapperTag || 'header');
    header.className = 'an-ui-sheet-head ' + (options.className || '');

    var grip = document.createElement('span');
    grip.className = 'an-ui-sheet-grip ' + (options.gripClass || '');
    grip.setAttribute('aria-hidden', 'true');

    var row = document.createElement('div');
    row.className = 'an-ui-sheet-row';

    var names = document.createElement('span');
    names.className = 'an-sheet-names an-ui-sheet-names';
    var title = document.createElement(options.titleTag || 'strong');
    title.className = 'an-ui-sheet-title';
    title.textContent = options.title || '';
    title.dataset.sheetTitle = '';
    names.appendChild(title);

    var subtitle = null;
    if (options.subtitle != null) {
      subtitle = document.createElement('small');
      subtitle.className = 'an-ui-sheet-subtitle';
      subtitle.textContent = options.subtitle;
      subtitle.dataset.sheetSub = '';
      names.appendChild(subtitle);
    }

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'an-ui-sheet-toggle ' + (options.toggleClass || '');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', options.collapsedLabel || 'Eigenschaften öffnen');
    var indicator = document.createElement('span');
    indicator.className = 'an-sheet-caret';
    indicator.setAttribute('aria-hidden', 'true');
    indicator.textContent = options.collapsedText || '⌃';
    toggle.appendChild(indicator);
    if (options.toggleAttribute) toggle.setAttribute(options.toggleAttribute, '');

    row.append(names, toggle);
    header.append(grip, row);
    return { element: header, row: row, title: title, subtitle: subtitle, toggle: toggle, indicator: indicator, grip: grip };
  }

  function setSheetState(element, toggle, rest, options) {
    if (!element || !toggle || !options) throw new TypeError('Sheet element, toggle and options are required');
    var collapsed = rest === options.collapsedState;
    element.dataset[options.datasetKey || 'sheetRest'] = rest;
    if (options.openClass) element.classList.toggle(options.openClass, !collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? options.collapsedLabel : options.expandedLabel);
    if (options.collapsedText && options.expandedText) {
      var indicator = toggle.querySelector('.an-sheet-caret');
      if (indicator) indicator.textContent = collapsed ? options.collapsedText : options.expandedText;
    }
    return !collapsed;
  }

  /* Handy: Schieberegler und Zahlenfelder als Stepper (− Wert +), Halten wiederholt. */
  var phoneQuery = window.matchMedia ? window.matchMedia('(max-width:639px)') : { matches: false };
  var stepperSync = new Set();
  function decimalsOf(step) { var parts = String(step).split('.'); return parts[1] ? parts[1].length : 0; }
  function fireChange(control) {
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function stepBy(control, direction) {
    var step = Number(control.step) > 0 ? Number(control.step) : 1;
    var min = control.min === '' ? -Infinity : Number(control.min), max = control.max === '' ? Infinity : Number(control.max);
    var next = Math.min(max, Math.max(min, (Number(control.value) || 0) + direction * step));
    control.value = String(Number(next.toFixed(Math.max(decimalsOf(step), 2))));
    fireChange(control);
  }
  function stepperButton(text, label, direction, control, refresh) {
    var button = document.createElement('button');
    button.type = 'button'; button.textContent = text; button.setAttribute('aria-label', label);
    var delay = null, repeat = null;
    function stop() { clearTimeout(delay); clearInterval(repeat); delay = repeat = null; }
    button.addEventListener('pointerdown', function (event) {
      event.preventDefault(); stepBy(control, direction); refresh();
      delay = setTimeout(function () { repeat = setInterval(function () { stepBy(control, direction); refresh(); }, 70); }, 380);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (name) { button.addEventListener(name, stop); });
    button.addEventListener('click', function (event) { if (event.detail === 0) { stepBy(control, direction); refresh(); } });
    return button;
  }
  function enhanceStepper(control) {
    control.dataset.stepper = 'true';
    var wrap = document.createElement('span');
    wrap.className = 'an-stepper';
    var unit = '';
    var isRange = control.type === 'range';
    var field = control;
    if (isRange) {
      var output = control.closest('label') && control.closest('label').querySelector('output[data-unit]');
      unit = output ? output.dataset.unit || '' : '';
      field = document.createElement('input');
      field.type = 'text'; field.inputMode = 'decimal'; field.className = 'an-step-val';
      field.setAttribute('aria-label', control.getAttribute('aria-label') || 'Wert');
      field.addEventListener('change', function () {
        var typed = Number(String(field.value).replace(',', '.').replace(/[^\d.\-]/g, ''));
        if (Number.isFinite(typed)) { control.value = String(typed); fireChange(control); }
        field.value = control.value + unit;
      });
      field.addEventListener('focus', function () { field.value = control.value; field.select(); });
      field.addEventListener('blur', function () { field.value = control.value + unit; });
    }
    var parent = control.parentElement, marker = document.createComment('stepper');
    if (!isRange) control.before(marker);
    wrap.append(stepperButton('−', 'Verringern', -1, control, sync), field, stepperButton('+', 'Erhöhen', 1, control, sync));
    function sync() {
      if (isRange && document.activeElement !== field) field.value = control.value + unit;
    }
    if (isRange) { wrap.dataset.for = 'range'; (parent.classList.contains('an-srow-slider') ? parent : control).after(wrap); }
    else marker.replaceWith(wrap);    sync(); stepperSync.add({ wrap: wrap, sync: sync });
  }
  function enhanceAll() {
    if (!phoneQuery.matches) return;
    document.querySelectorAll('#an-root,[data-designer],#cms-panel-cfg').forEach(function (scope) {
      scope.querySelectorAll('input[type=range]:not([data-stepper]):not([data-preview-property-range]),.an-preview-property input[type=number]:not([data-stepper])').forEach(function (control) {
        if (control.closest('.an-zoombar,[data-zoom],.an-no-stepper')) return;
        if (!control.closest('.an-object-inline,.an-designer-settings,.an-cms-side,.an-price-panel,.an-preview-properties')) return;
        enhanceStepper(control);
      });
    });
  }
  (function startSteppers() {
    var queued = false;
    function schedule() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; enhanceAll(); }); }
    function begin() {
      new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
      setInterval(function () {
        stepperSync.forEach(function (entry) { if (!entry.wrap.isConnected) stepperSync.delete(entry); else entry.sync(); });
      }, 350);
      schedule();
    }
    if (document.body) begin(); else document.addEventListener('DOMContentLoaded', begin);
  })();
  function createSheetMode(owner, toggle, select) {
    var mode = document.createElement('div');
    mode.className = 'an-sheet-mode'; mode.setAttribute('role', 'group'); mode.setAttribute('aria-label', 'Bearbeiten für');
    mode.innerHTML = '<button type="button" data-sheet-mode="object" aria-pressed="true">Objekt</button>'
      + '<button type="button" data-sheet-mode="page" aria-pressed="false">Seite</button>';
    toggle.before(mode);
    mode.addEventListener('click', function (event) {
      var choice = event.target.closest('[data-sheet-mode]'); if (!choice) return;
      if (choice.dataset.sheetMode === 'page') owner.dataset.sheetMode = 'page';
      else delete owner.dataset.sheetMode;
      select(choice.dataset.sheetMode === 'page' ? 'look' : 'elements');
    });
    new MutationObserver(function () {
      mode.querySelectorAll('button').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.sheetMode === (owner.dataset.sheetMode || 'object')));
      });
    }).observe(owner, { attributes: true, attributeFilter: ['data-sheet-mode'] });
    return mode;
  }
  return {
    tabbedPanels: tabbedPanels,
    workspace: workspace,
    createSheetHeader: createSheetHeader,
    createSheetMode: createSheetMode,
    setSheetState: setSheetState
  };
})();

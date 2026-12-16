window.AngeboteUI = (function () {
  'use strict';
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
      var index = buttons.indexOf(button);
      if (index < 0) return;
      event.preventDefault();
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
      select(entries[next].key, true);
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
    var idKey = options.idKey || root.id || options.kind;
    var layout = document.createElement('div'), settings = document.createElement('section');
    layout.className = 'an-design-layout an-designer-workspace';
    settings.className = 'an-card an-designer-settings';
    var title = document.createElement('h2');
    title.textContent = options.title;
    settings.appendChild(title);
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
    if (objectNavigation) root.dataset.designerNavigation = 'objects';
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
      var destinations = ['look', 'look', 'elements', 'elements', 'presets', 'elements'];
      entries = [['look', 'Look'], ['presets', 'Vorlagen'], ['elements', 'Elemente'], ['view', 'Ansicht']].map(function (item, index) {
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
      entries.find(function (entry) { return entry.key === 'view'; }).panel.appendChild(help);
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
        var accordion = propertyAccordion(panel, index === undefined ? entry.label : names[Number(index)],
          index === undefined ? entry.key : index, groupName);
        accordion.addEventListener('toggle', function () {
          if (!accordion.open) return;
          tabs.querySelectorAll('[data-workspace-key]').forEach(function (button) {
            button.setAttribute('aria-pressed', String(button.dataset.workspaceKey === String(entry.key)));
          });
        });
        return accordion;
      });
      groups.set(entry.key, accordions);
    });
    var navigation = tabbedPanels(tabs, panels, entries, {
      buttonAttribute: 'designerTab',
      label: 'Gestaltungswerkzeuge',
      mode: 'sections',
      activate: function (index) {
        var group = groups.get(index).find(function (node) { return node.dataset.designerGroup === preferred; }) || groups.get(index)[0];
        group.open = true;
        group.scrollIntoView({ block: 'nearest' });
        helpers.refreshColorValues(root);
      }
    });
    function select(index, focus) {
      preferred = typeof index === 'number' ? String(index) : null;
      if (objectNavigation && typeof index === 'number') index = ['look', 'look', 'elements', 'elements', 'presets', 'elements'][index];
      navigation.select(index, focus);
      preferred = null;
    }
    options.actions.classList.add('an-actions', 'an-designer-save');
    settings.appendChild(options.actions);
    layout.append(settings, options.preview);
    root.replaceChildren(layout);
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
      splitter.destroy(); options.preview._pictureView.destroy();
    } };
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
  return { tabbedPanels: tabbedPanels, workspace: workspace };
})();

(function (global) {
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

  global.AngeboteUI = {
    createSheetHeader: createSheetHeader,
    setSheetState: setSheetState
  };
})(window);

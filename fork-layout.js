/**
 * Fork layout (web / server mode, desktop widths only).
 *
 * Moves the app chrome out of the left sidebar into one toolbar above the grid:
 * logo + counts, search, a Filters toggle, the existing Folders / view switcher,
 * and a Scan menu. The left sidebar only appears for filters (on demand); model,
 * bundle and multi-edit details open in a panel on the right. Nodes are moved,
 * not cloned, so every existing id and listener keeps working; they go back to
 * their original spots whenever the mobile UI takes over.
 */
(function () {
  const FILTERS_KEY = 'printventory.forkLayout.filtersOpen';
  const DETAIL_IDS = ['model-details', 'bundle-details', 'multi-edit-panel'];
  const html = document.documentElement;
  const moved = [];
  let filtersOpen = false;
  let toolbar = null;
  let scanMenu = null;
  let filtersButton = null;
  let sidebarObserver = null;
  let inspector = null;

  function readStored() {
    try { return localStorage.getItem(FILTERS_KEY) === '1'; } catch (_) { return false; }
  }

  function store(value) {
    try { localStorage.setItem(FILTERS_KEY, value ? '1' : '0'); } catch (_) { /* ignore */ }
  }

  function moveInto(node, parent, before) {
    if (!node || !parent) return;
    const placeholder = document.createComment('fork-layout');
    node.parentNode.insertBefore(placeholder, node);
    moved.push({ node, placeholder });
    parent.insertBefore(node, before || null);
  }

  function restoreAll() {
    while (moved.length) {
      const { node, placeholder } = moved.pop();
      if (placeholder.parentNode) {
        placeholder.parentNode.insertBefore(node, placeholder);
        placeholder.remove();
      }
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Nudge the virtual grid to re-measure. Do NOT dispatch a window 'resize':
  // mobile-ui.js closes every sheet on resize, which hides the details panel
  // that just opened. The grid also has a ResizeObserver; this covers the gap.
  function relayout() {
    requestAnimationFrame(() => {
      document.querySelectorAll('.file-grid').forEach((grid) => {
        if (typeof grid._windowResizeHandler === 'function') grid._windowResizeHandler();
      });
    });
  }

  // sidebar-layout.js keeps .sidebar.details-open in sync with the detail panels
  // (wherever they live), so it doubles as "is the right panel open".
  function syncSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const detailsOpen = !!sidebar && sidebar.classList.contains('details-open');
    const changed = html.classList.contains('fork-sidebar-open') !== filtersOpen
      || html.classList.contains('fork-inspector-open') !== detailsOpen;
    html.classList.toggle('fork-sidebar-open', filtersOpen);
    html.classList.toggle('fork-filters-open', filtersOpen);
    html.classList.toggle('fork-inspector-open', detailsOpen);
    if (filtersButton) {
      filtersButton.classList.toggle('active', filtersOpen);
      filtersButton.setAttribute('aria-pressed', filtersOpen ? 'true' : 'false');
    }
    if (changed) relayout();
  }

  function setFiltersOpen(next) {
    filtersOpen = !!next;
    store(filtersOpen);
    syncSidebar();
  }

  function closeDetails() {
    const multi = document.getElementById('multi-edit-panel');
    if (multi && !multi.classList.contains('hidden') && typeof window.exitMultiEditMode === 'function') {
      window.exitMultiEditMode();
    }
    if (typeof window.hideBundleDetailsPanel === 'function') window.hideBundleDetailsPanel();
    document.getElementById('model-details')?.classList.add('hidden');
    // renderer.js re-applies .selected from its own set on every grid paint.
    try {
      if (typeof selectedModels !== 'undefined') selectedModels.clear(); // eslint-disable-line no-undef
    } catch (_) { /* ignore */ }
    document.querySelectorAll('.file-item.selected').forEach((n) => n.classList.remove('selected'));
  }

  function onKeydown(e) {
    if (e.key !== 'Escape' || !html.classList.contains('fork-inspector-open')) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    closeDetails();
  }

  function buildInspector() {
    inspector = el('aside', 'fork-inspector');
    inspector.setAttribute('aria-label', 'Details');
    const close = el('button', 'fork-inspector-close', '×');
    close.type = 'button';
    close.title = 'Close details (Esc)';
    close.setAttribute('aria-label', 'Close details');
    close.addEventListener('click', closeDetails);
    inspector.appendChild(close);
    document.body.appendChild(inspector);
    DETAIL_IDS.forEach((id) => moveInto(document.getElementById(id), inspector));
    document.addEventListener('keydown', onKeydown);
  }

  function closeScanMenu() {
    if (scanMenu) scanMenu.hidden = true;
  }

  function buildToolbar() {
    const selector = document.querySelector('.grid-view-selector');
    const folderToggle = document.getElementById('folder-rail-toggle');
    if (!selector || !folderToggle) return false;
    toolbar = selector;

    // Brand: small logo mark + counts.
    const brand = el('div', 'fork-brand');
    selector.insertBefore(brand, folderToggle);
    moveInto(document.getElementById('logo-wrap'), brand);

    // Search box (the input and its two buttons only; "Include notes" and saved
    // searches stay with the filters).
    const search = el('div', 'fork-search');
    selector.insertBefore(search, folderToggle);
    moveInto(document.querySelector('.search-models-field .input-with-icon'), search);

    // Filters toggle, just before Folders.
    filtersButton = el('button', 'fork-toolbar-button fork-filters-toggle');
    filtersButton.type = 'button';
    filtersButton.title = 'Show filters, sort and saved searches';
    filtersButton.innerHTML = '<span aria-hidden="true">🎚️</span><span>Filters</span>';
    filtersButton.addEventListener('click', () => setFiltersOpen(!filtersOpen));
    selector.insertBefore(filtersButton, folderToggle);

    // Scan menu at the far end.
    const scanWrap = el('div', 'fork-scan');
    const scanButton = el('button', 'fork-toolbar-button fork-scan-button');
    scanButton.type = 'button';
    scanButton.setAttribute('aria-haspopup', 'menu');
    scanButton.innerHTML = '<span aria-hidden="true">📥</span><span>Scan</span><span class="fork-caret" aria-hidden="true">▾</span>';
    scanMenu = el('div', 'fork-scan-menu');
    scanMenu.hidden = true;
    scanMenu.setAttribute('role', 'menu');
    scanButton.addEventListener('click', (e) => {
      e.stopPropagation();
      scanMenu.hidden = !scanMenu.hidden;
    });
    scanMenu.addEventListener('click', (e) => {
      if (e.target.closest('button')) closeScanMenu();
    });
    document.addEventListener('click', (e) => {
      if (!scanWrap.contains(e.target)) closeScanMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeScanMenu();
    });
    scanWrap.append(scanButton, scanMenu);
    selector.appendChild(scanWrap);
    moveInto(document.getElementById('scan-directory-button'), scanMenu);
    moveInto(document.getElementById('scan-stl-home-button'), scanMenu);
    moveInto(document.getElementById('view-library-button'), scanMenu);

    // Scan / thumbnail progress floats over the grid while the sidebar is closed.
    moveInto(document.getElementById('progress-section'), document.body);

    buildInspector();
    return true;
  }

  function teardown() {
    restoreAll();
    toolbar?.querySelectorAll('.fork-brand, .fork-search, .fork-filters-toggle, .fork-scan').forEach((n) => n.remove());
    inspector?.remove();
    inspector = null;
    document.removeEventListener('keydown', onKeydown);
    toolbar = null;
    scanMenu = null;
    filtersButton = null;
    if (sidebarObserver) sidebarObserver.disconnect();
    sidebarObserver = null;
    html.classList.remove('fork-topbar', 'fork-sidebar-open', 'fork-filters-open', 'fork-inspector-open');
    relayout();
  }

  function setup() {
    if (html.classList.contains('fork-topbar')) return;
    if (!buildToolbar()) return;
    html.classList.add('fork-topbar');
    filtersOpen = readStored();
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) {
      sidebarObserver = new MutationObserver(syncSidebar);
      sidebarObserver.observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    }
    syncSidebar();
    relayout();
  }

  // Off switch: localStorage['printventory.forkLayout.disabled'] = '1' restores the
  // original sidebar layout (handy for comparing against upstream).
  function disabledByUser() {
    try { return localStorage.getItem('printventory.forkLayout.disabled') === '1'; } catch (_) { return false; }
  }

  function shouldBeActive() {
    const body = document.body;
    return body.classList.contains('server-mode') && !body.classList.contains('mobile-ui') && !disabledByUser();
  }

  function update() {
    const want = shouldBeActive();
    const have = html.classList.contains('fork-topbar');
    if (want && !have) setup();
    else if (!want && have) teardown();
  }

  function init() {
    // server-mode is added after the bridge connects; mobile-ui toggles with width.
    new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    update();
  }

  window.ForkLayout = {
    openFilters: () => setFiltersOpen(true),
    toggleFilters: () => setFiltersOpen(!filtersOpen)
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/*
 * apafViewEditor.js - Visual View Editor component for APAF
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 *
 * Implements the 3-panel visual editor (Palette | Tree / Structure | Property Inspector)
 * on top of the APAF descriptor registry and undo/redo EditModel.
 */

(function(root, factory) {
  if (typeof define === 'function' && define.amd) {
    define(['./apafViewDescriptors', './apafViewEditModel', './apafViewDnd', './apafViewResize', './apafViewGenerator', './apafViewWiring'], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./apafViewDescriptors'), require('./apafViewEditModel'), require('./apafViewDnd'), require('./apafViewResize'), require('./apafViewGenerator'), require('./apafViewWiring'));
  } else {
    root.apaf = root.apaf || {};
    root.apaf.view = root.apaf.view || {};
    root.apaf.view.Editor = factory(root.apaf.view.descriptors, root.apaf.view.editModel, root.apaf.view.dnd, root.apaf.view.resize, root.apaf.view.generator, root.apaf.view.wiring);
  }
})(typeof window !== 'undefined' ? window : globalThis, function(descriptorsModule, editModelModule, dndModule, resizeModule, generatorModule, wiringModule) {
  'use strict';

  function localize(key, params, fallback) {
    if (typeof npaUi !== 'undefined' && npaUi.currentLocale && typeof npaUi.getLocalizedString === 'function') {
      try {
        var txt = npaUi.getLocalizedString(key, params);
        if (txt && txt !== '!' + key + '!' && txt !== key) {
          return txt;
        }
      } catch(e) {}
    }
    if (typeof apaf !== 'undefined' && typeof apaf.localize === 'function') {
      try {
        var txt2 = apaf.localize(key, params);
        if (txt2 && txt2 !== '!' + key + '!' && txt2 !== key) {
          return txt2;
        }
      } catch(e) {}
    }
    if (typeof fallback === 'string') {
      return fallback;
    }
    return key;
  }

  function escapeHtml(str) {
    if (str === null || typeof str === 'undefined') return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  class ViewEditor {
    constructor(container, options) {
      options = options || {};
      this.container = typeof container === 'string' ? (typeof $ !== 'undefined' ? $(container)[0] : null) : container;
      this.registry = options.registry || (descriptorsModule && descriptorsModule.create ? descriptorsModule.create() : null);
      this.model = options.model || (editModelModule && editModelModule.create ? editModelModule.create(this.registry, options.definition || {}) : null);
      this.view = options.view || {};
      this.options = options;

      // Drag and drop / copy and paste rules (apafViewDnd.js); without them the editor works without these features
      this.dnd = options.dnd || dndModule || null;
      this.dragSource = null;
      this.dropHighlight = null;

      // Design canvas (apafViewResize.js: column resize rules; without them the cells cannot be resized by dragging)
      this.resize = options.resize || resizeModule || null;
      this.generator = options.generator || generatorModule || (typeof apaf !== 'undefined' && apaf.view ? apaf.view.generator : null);
      this.wiring = options.wiring || wiringModule || (typeof apaf !== 'undefined' && apaf.view ? apaf.view.wiring : null);
      this.centerMode = 'tree'; // 'tree' or 'canvas'
      this.canvasIndex = []; // node lookup table of the canvas (index -> node), rebuilt by refreshCanvas
      this.resizing = null; // the column resize gesture in progress

      this.editorMode = 'edit'; // 'edit' or 'preview'
      this.previewInstance = null;
      this.previewParams = {};
      this.validationExpanded = false;

      this.selectedNode = null;
      this.selectedSlotKey = null;
      this.inspectorMode = 'form'; // 'form' or 'json'
      this.searchQuery = '';
      this.collapsedNodes = {}; // map of node id -> boolean

      this.unsubscribeModel = null;
      this.init();
    }

    init() {
      if (!this.container) return;

      var self = this;
      if (this.model && typeof this.model.on === 'function') {
        this.unsubscribeModel = this.model.on(function(detail) {
          self.handleModelChange(detail);
        });
      }

      if (this.model && this.model.root) {
        this.selectedNode = this.model.root;
      }

      this.render();
      this.bindGlobalShortcuts();
    }

    handleModelChange(detail) {
      if (this.selectedNode) {
        // Ensure selected node is still in the tree
        if (this.model && !this.model.contains(this.selectedNode)) {
          var currentId = this.selectedNode.id;
          var found = null;
          if (currentId) {
            this.model.walk(function(n) {
              if (n.id === currentId) found = n;
            });
          }
          this.selectedNode = found || this.model.root;
        }
      }
      this.refreshTree();
      // For 'set' events done by the user (typing in a text field), skip refreshInspector to preserve focus.
      // The inspector already reflects the current value via its own input handler.
      // An undo / redo of a 'set' must refresh it: the inspector no longer shows the restored value.
      if (detail.type !== 'set' || detail.action !== 'do') {
        this.refreshInspector();
        this.refreshPalette();
      }
      this.refreshValidation();
      if (this.editorMode === 'preview') {
        this.refreshPreview();
      }
      if (typeof this.options.onChange === 'function') {
        this.options.onChange(detail);
      }
    }

    render() {
      if (!this.container) return;

      var html = [
        '<div class="apaf-view-editor">',
        '  <div class="apaf-view-editor-panels">',
        '    <!-- Palette (Left) -->',
        '    <div class="apaf-editor-panel apaf-palette-panel">',
        '      <div class="apaf-editor-panel-header">',
        '        <span><i class="glyphicon glyphicon-th"></i> ' + localize('@apaf.view.editor.palette.title', [], 'Palette de composants') + '</span>',
        '      </div>',
        '      <div class="apaf-editor-panel-body">',
        '        <div class="apaf-palette-search">',
        '          <div class="input-group input-group-sm">',
        '            <input type="text" class="form-control apaf-palette-search-input" placeholder="' + localize('@apaf.view.editor.palette.search', [], 'Rechercher un composant...') + '">',
        '            <button class="btn btn-outline-secondary apaf-palette-search-clear" type="button">&times;</button>',
        '          </div>',
        '        </div>',
        '        <div class="apaf-palette-content"></div>',
        '      </div>',
        '    </div>',
        '',
        '    <!-- Tree / Structure (Center) -->',
        '    <div class="apaf-editor-panel apaf-tree-panel">',
        '      <div class="apaf-editor-panel-header">',
        '        <span><i class="glyphicon glyphicon-tree-conifer"></i> ' + localize('@apaf.view.editor.tree.title', [], 'Structure de la vue') + '</span>',
        '        <div class="apaf-tree-header-actions">',
        '          <div class="btn-group btn-group-sm apaf-center-mode-toggle" role="group">',
        '            <button type="button" class="btn btn-outline-primary apaf-center-btn-tree active">' + localize('@apaf.view.editor.center.tree', [], 'Arbre') + '</button>',
        '            <button type="button" class="btn btn-outline-primary apaf-center-btn-canvas">' + localize('@apaf.view.editor.center.canvas', [], 'Canevas') + '</button>',
        '          </div>',
        '          <button type="button" class="btn btn-xs btn-outline-secondary apaf-btn-expand-all" title="' + localize('@apaf.view.editor.tree.expandAll', [], 'Tout déplier') + '">+</button>',
        '          <button type="button" class="btn btn-xs btn-outline-secondary apaf-btn-collapse-all" title="' + localize('@apaf.view.editor.tree.collapseAll', [], 'Tout replier') + '">-</button>',
        '        </div>',
        '      </div>',
        '      <div class="apaf-tree-toolbar">',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-undo" title="' + localize('@apaf.view.editor.tree.undo', [], 'Annuler (Ctrl+Z)') + '"><img src="/uiTools/img/silk/arrow_undo.png" alt="Undo" style="vertical-align:text-top; width:14px; height:14px;"> ' + localize('@apaf.view.editor.toolbar.undo', [], 'Annuler') + '</button>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-redo" title="' + localize('@apaf.view.editor.tree.redo', [], 'Rétablir (Ctrl+Y)') + '"><img src="/uiTools/img/silk/arrow_redo.png" alt="Redo" style="vertical-align:text-top; width:14px; height:14px;"> ' + localize('@apaf.view.editor.toolbar.redo', [], 'Rétablir') + '</button>',
        '        <div class="apaf-tree-toolbar-separator"></div>',
        '        <div class="dropdown d-inline-block">',
        '          <button type="button" class="btn btn-sm btn-primary dropdown-toggle apaf-tree-btn-add" data-bs-toggle="dropdown" aria-expanded="false"><img src="/uiTools/img/silk/add.png" alt="Add" style="vertical-align:text-top; width:14px; height:14px;"> ' + localize('@apaf.view.editor.tree.add', [], 'Ajouter') + '</button>',
        '          <ul class="dropdown-menu apaf-tree-add-menu" style="max-height: 280px; overflow-y: auto;"></ul>',
        '        </div>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-up" title="' + localize('@apaf.view.editor.tree.moveUp', [], 'Monter') + '"><img src="/uiTools/img/silk/arrow_up.png" alt="Up" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-down" title="' + localize('@apaf.view.editor.tree.moveDown', [], 'Descendre') + '"><img src="/uiTools/img/silk/arrow_down.png" alt="Down" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '        <button type="button" class="btn btn-sm btn-outline-danger apaf-tree-btn-delete" title="' + localize('@apaf.view.editor.tree.delete', [], 'Supprimer') + '"><img src="/uiTools/img/silk/delete.png" alt="Delete" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '        <div class="apaf-tree-toolbar-separator"></div>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-copy" title="' + localize('@apaf.view.editor.tree.copy', [], 'Copier (Ctrl+C)') + '"><img src="/uiTools/img/silk/page_copy.png" alt="Copy" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-paste" title="' + localize('@apaf.view.editor.tree.paste', [], 'Coller (Ctrl+V)') + '"><img src="/uiTools/img/silk/page_paste.png" alt="Paste" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-tree-btn-duplicate" title="' + localize('@apaf.view.editor.tree.duplicate', [], 'Dupliquer (Ctrl+D)') + '"><img src="/uiTools/img/silk/application_double.png" alt="Duplicate" style="vertical-align:text-top; width:14px; height:14px;"></button>',
        '      </div>',
        '      <div class="apaf-tree-view apaf-tree-content"></div>',
        '      <div class="apaf-canvas-view" style="display:none;"></div>',
        '      <!-- Validation Panel (Bottom of Tree) -->',
        '      <div class="apaf-validation-panel">',
        '        <div class="apaf-validation-header" title="' + localize('@apaf.view.editor.validation.title', [], 'Problèmes de validation') + '">',
        '          <div class="apaf-validation-summary">',
        '            <span class="apaf-validation-status-badge badge bg-success">' + localize('@apaf.view.editor.validation.valid', [], 'Vue valide') + '</span>',
        '            <span class="apaf-validation-summary-text text-muted"></span>',
        '          </div>',
        '          <span class="apaf-validation-toggle-icon">&#9650;</span>',
        '        </div>',
        '        <div class="apaf-validation-issues-list" style="display:none;"></div>',
        '      </div>',
        '    </div>',
        '',
        '    <!-- Property Inspector (Right) -->',
        '    <div class="apaf-editor-panel apaf-inspector-panel">',
        '      <div class="apaf-editor-panel-header">',
        '        <div class="apaf-inspector-header-info">',
        '          <span><i class="glyphicon glyphicon-wrench"></i> ' + localize('@apaf.view.editor.inspector.title', [], 'Inspecteur de propriétés') + '</span>',
        '        </div>',
        '        <div class="btn-group btn-group-sm apaf-inspector-mode-toggle" role="group">',
        '          <button type="button" class="btn btn-outline-primary apaf-inspector-btn-form active">' + localize('@apaf.view.editor.inspector.tab.props', [], 'Propriétés') + '</button>',
        '          <button type="button" class="btn btn-outline-primary apaf-inspector-btn-json">' + localize('@apaf.view.editor.inspector.tab.json', [], 'JSON') + '</button>',
        '        </div>',
        '      </div>',
        '      <div class="apaf-editor-panel-body apaf-inspector-content"></div>',
        '    </div>',
        '  </div>',
        '',
        '  <!-- Live Preview Workspace (shown when editorMode === "preview") -->',
        '  <div class="apaf-editor-preview-workspace" style="display:none;">',
        '    <div class="apaf-preview-top-bar">',
        '      <div class="apaf-preview-params-bar"></div>',
        '      <div class="d-flex align-items-center gap-2">',
        '        <button type="button" class="btn btn-sm btn-outline-primary apaf-btn-refresh-preview">',
        '          <img src="/uiTools/img/silk/arrow_refresh.png" style="vertical-align:text-top; width:14px; height:14px;"> <span class="apaf-btn-refresh-preview-lbl">' + localize('@apaf.view.editor.preview.refresh', [], 'Rafraîchir') + '</span>',
        '        </button>',
        '        <button type="button" class="btn btn-sm btn-outline-secondary apaf-btn-close-preview">',
        '          <img src="/uiTools/img/silk/layout_edit.png" style="vertical-align:text-top; width:14px; height:14px;"> <span class="apaf-btn-close-preview-lbl">' + localize('@apaf.view.editor.toolbar.edit', [], 'Mode Conception') + '</span>',
        '        </button>',
        '      </div>',
        '    </div>',
        '    <div class="apaf-preview-canvas" id="apaf_editor_preview_canvas_' + Math.random().toString(36).substring(2, 9) + '"></div>',
        '  </div>',
        '',
        '  <!-- Modal Container for Reference Dialogs, Slot Cleanup & Metadata -->',
        '  <div class="apaf-editor-modal-host"></div>',
        '</div>'
      ].join('\n');

      this.container.innerHTML = html;
      this.bindEvents();
      this.refreshPalette();
      this.refreshTree();
      this.refreshInspector();
      this.refreshValidation();
    }

    bindEvents() {
      var self = this;
      if (typeof $ === 'undefined') return;

      var $root = $(this.container);

      // Palette search
      $root.on('input', '.apaf-palette-search-input', function() {
        self.searchQuery = $(this).val().trim().toLowerCase();
        self.refreshPalette();
      });

      $root.on('click', '.apaf-palette-search-clear', function() {
        $root.find('.apaf-palette-search-input').val('');
        self.searchQuery = '';
        self.refreshPalette();
      });

      // Palette item click / add
      $root.on('click', '.apaf-palette-item', function() {
        var descId = $(this).data('descriptor-id');
        $root.find('.apaf-palette-item').removeClass('active');
        $(this).addClass('active');
      });

      $root.on('click', '.apaf-palette-add-btn', function(e) {
        e.stopPropagation();
        var descId = $(this).closest('.apaf-palette-item').data('descriptor-id');
        self.addNodeFromDescriptor(descId);
      });

      $root.on('dblclick', '.apaf-palette-item', function() {
        var descId = $(this).data('descriptor-id');
        self.addNodeFromDescriptor(descId);
      });

      // Tree header buttons
      $root.on('click', '.apaf-btn-expand-all', function() {
        self.collapsedNodes = {};
        self.refreshTree();
      });

      $root.on('click', '.apaf-btn-collapse-all', function() {
        if (self.model) {
          self.model.walk(function(n) {
            if (n !== self.model.root) {
              self.collapsedNodes[n.id] = true;
            }
          });
        }
        self.refreshTree();
      });

      // Tree toolbar buttons
      $root.on('click', '.apaf-tree-btn-undo', function() {
        self.undo();
      });

      $root.on('click', '.apaf-tree-btn-redo', function() {
        self.redo();
      });

      $root.on('click', '.apaf-tree-btn-up', function() {
        self.moveUpSelectedNode();
      });

      $root.on('click', '.apaf-tree-btn-down', function() {
        self.moveDownSelectedNode();
      });

      $root.on('click', '.apaf-tree-btn-delete', function() {
        self.deleteSelectedNode();
      });

      $root.on('click', '.apaf-tree-btn-copy', function() {
        self.copySelectedNode();
      });

      $root.on('click', '.apaf-tree-btn-paste', function() {
        self.pasteClipboard();
      });

      $root.on('click', '.apaf-tree-btn-duplicate', function() {
        self.duplicateSelectedNode();
      });

      // Tree add menu item click
      $root.on('click', '.apaf-tree-add-option', function(e) {
        e.preventDefault();
        var descId = $(this).data('descriptor-id');
        self.addNodeFromDescriptor(descId);
      });

      // Tree node click / toggle
      $root.on('click', '.apaf-tree-node', function(e) {
        // Ignore clicks on the toggle arrow (handled separately below)
        if ($(e.target).is('.apaf-tree-node-toggle') || $(e.target).closest('.apaf-tree-node-toggle').length > 0) return;
        var nodeId = $(this).data('node-id');
        var nodeIdx = $(this).data('node-index');
        var slotKey = $(this).data('slot-key');
        self.selectNodeByIdOrIndex(nodeId, nodeIdx, slotKey);
      });

      $root.on('click', '.apaf-tree-node-toggle', function(e) {
        e.stopPropagation();
        var $node = $(this).parent('.apaf-tree-node');
        var nodeId = $node.data('node-id');
        var nodeIdx = $node.data('node-index');
        var slotKey = $node.data('slot-key');
        // Use id or index to locate the node for collapse tracking
        var node = nodeId ? null : (self.nodeIndex && self.nodeIndex[nodeIdx]);
        var collapseKey = nodeId || (node ? node.type + '@' + nodeIdx : String(nodeIdx));
        self.collapsedNodes[collapseKey] = !self.collapsedNodes[collapseKey];
        self.selectNodeByIdOrIndex(nodeId, nodeIdx, slotKey);
      });

      // Empty slot placeholder click
      $root.on('click', '.apaf-tree-slot-placeholder', function() {
        var parentId = $(this).data('parent-id');
        var parentIdx = $(this).data('parent-index');
        var slotKey = $(this).data('slot-key');
        self.selectNodeByIdOrIndex(parentId, parentIdx, slotKey);
      });

      // Inspector mode toggle
      $root.on('click', '.apaf-inspector-btn-form', function() {
        self.inspectorMode = 'form';
        $root.find('.apaf-inspector-btn-form').addClass('active');
        $root.find('.apaf-inspector-btn-json').removeClass('active');
        self.refreshInspector();
      });

      $root.on('click', '.apaf-inspector-btn-json', function() {
        self.inspectorMode = 'json';
        $root.find('.apaf-inspector-btn-json').addClass('active');
        $root.find('.apaf-inspector-btn-form').removeClass('active');
        self.refreshInspector();
      });

      // Validation Panel Toggle
      $root.on('click', '.apaf-validation-header', function() {
        self.validationExpanded = !self.validationExpanded;
        var $list = $root.find('.apaf-validation-issues-list');
        var $icon = $root.find('.apaf-validation-toggle-icon');
        if (self.validationExpanded) {
          $list.slideDown(150);
          $icon.html('&#9660;');
        } else {
          $list.slideUp(150);
          $icon.html('&#9650;');
        }
      });

      // Validation Issue Item Click -> select node in tree & inspector
      $root.on('click', '.apaf-validation-issue-item', function() {
        var rawPath = $(this).data('issue-path');
        if (rawPath) {
          var path = typeof rawPath === 'string' ? rawPath.split('>').map(function(s){ return /^\d+$/.test(s) ? parseInt(s, 10) : s; }) : rawPath;
          self.selectNodeByPath(path);
          var $selected = $root.find('.apaf-tree-node.selected');
          if ($selected.length > 0 && $selected[0].scrollIntoView) {
            $selected[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      });

      // Preview controls
      $root.on('click', '.apaf-btn-refresh-preview', function() {
        self.refreshPreview();
      });

      $root.on('click', '.apaf-btn-close-preview', function() {
        self.setEditorMode('edit');
        if (typeof self.options.onModeChange === 'function') {
          self.options.onModeChange('edit');
        }
      });

      this.bindDragAndDrop($root);
      this.bindCanvas($root);
    }

    bindGlobalShortcuts() {
      var self = this;
      if (typeof $ === 'undefined') return;

      $(document).off('keydown.apafViewEditor');
      $(document).on('keydown.apafViewEditor', function(e) {
        if (!self.container || !$.contains(document.body, self.container)) return;

        // Skip shortcuts when typing in inputs or textareas
        var tag = (e.target.tagName || '').toLowerCase();
        var isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || $(e.target).is('[contenteditable]');

        if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
          if (!isEditing) {
            e.preventDefault();
            self.undo();
          }
        } else if (((e.ctrlKey || e.metaKey) && e.key === 'y') || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'z')) {
          if (!isEditing) {
            e.preventDefault();
            self.redo();
          }
        } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
          e.preventDefault();
          if (typeof self.options.onSave === 'function') {
            self.options.onSave();
          }
        } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'c' || e.key === 'v' || e.key === 'd') && !isEditing && self.editorMode === 'edit') {
          e.preventDefault();
          if (e.key === 'c') {
            self.copySelectedNode();
          } else if (e.key === 'v') {
            self.pasteClipboard();
          } else {
            self.duplicateSelectedNode();
          }
        } else if (e.key === 'Delete' && !isEditing) {
          if (self.selectedNode && self.selectedNode !== self.model.root) {
            e.preventDefault();
            self.deleteSelectedNode();
          }
        }
      });
    }

    /* =========================================================================
     * PALETTE
     * ========================================================================= */

    refreshPalette() {
      if (!this.container || !this.registry) return;

      var $paletteContent = $(this.container).find('.apaf-palette-content');
      if ($paletteContent.length === 0) return;

      var categories = this.registry.categories();
      var q = this.searchQuery;
      var html = [];

      var targetParent = this.selectedNode || this.model.root;
      var targetSlot = this.selectedSlotKey !== undefined ? this.selectedSlotKey : null;

      var totalFound = 0;

      for (var i = 0; i < categories.length; i++) {
        var cat = categories[i];
        var descriptors = this.registry.list(cat);
        var catItemsHtml = [];

        for (var j = 0; j < descriptors.length; j++) {
          var d = descriptors[j];
          var label = d.label ? localize(d.label, [], d.label) : d.id;
          var typeName = d.id;
          var descText = d.description ? localize(d.description, [], d.description) : '';

          if (q) {
            var match = (label.toLowerCase().indexOf(q) !== -1) ||
                        (typeName.toLowerCase().indexOf(q) !== -1) ||
                        (cat.toLowerCase().indexOf(q) !== -1) ||
                        (descText.toLowerCase().indexOf(q) !== -1);
            if (!match) continue;
          }

          var icon = d.icon || '/uiTools/img/silk/cog.png';
          var isCompatible = true;
          var compatViaParent = false;
          if (this.model && targetParent) {
            var checkErr = this.model.checkAdd(targetParent, targetSlot, d.id);
            if (checkErr) {
              isCompatible = false;
              // Check parent as fallback (e.g. adding a Row while a Row is selected)
              var loc2 = this.model.locate(targetParent);
              if (loc2 && loc2.parent && !this.model.checkAdd(loc2.parent, loc2.key, d.id)) {
                compatViaParent = true;
              }
            }
          }

          var addTooltip = (isCompatible || compatViaParent)
            ? localize('@apaf.view.editor.palette.add', [], 'Ajouter à la sélection')
            : localize('@apaf.view.editor.palette.incompatible', [], 'Incompatible avec le conteneur actuel');

          var effectiveCompat = isCompatible || compatViaParent;
          catItemsHtml.push([
            '<div class="apaf-palette-item' + (!effectiveCompat ? ' opacity-75' : '') + '" data-descriptor-id="' + escapeHtml(d.id) + '" title="' + descText + '"' + (this.dnd ? ' draggable="true"' : '') + '>',
            '  <div class="apaf-palette-item-left">',
            '    <img src="' + escapeHtml(icon) + '" class="apaf-palette-item-icon" alt="' + label + '" draggable="false">',
            '    <div class="apaf-palette-item-info">',
            '      <div class="apaf-palette-item-label">' + label + '</div>',
            '      <div class="apaf-palette-item-type">' + escapeHtml(typeName) + '</div>',
            '    </div>',
            '  </div>',
            '  <button type="button" class="btn btn-xs ' + (effectiveCompat ? 'btn-outline-primary' : 'btn-outline-secondary') + ' apaf-palette-add-btn" title="' + addTooltip + '"><i class="glyphicon glyphicon-plus">+</i></button>',
            '</div>'
          ].join('\n'));

          totalFound++;
        }

        if (catItemsHtml.length > 0) {
          var catLabel = localize('@apaf.view.cat.' + cat, [], cat.toUpperCase());
          html.push([
            '<div class="apaf-palette-category">',
            '  <div class="apaf-palette-cat-header">',
            '    <span>' + catLabel + '</span>',
            '    <span class="badge bg-secondary">' + catItemsHtml.length + '</span>',
            '  </div>',
            '  <div class="apaf-palette-items">',
            catItemsHtml.join('\n'),
            '  </div>',
            '</div>'
          ].join('\n'));
        }
      }

      if (totalFound === 0) {
        html.push('<div class="text-muted text-center p-3 font-italic">' + localize('@apaf.view.editor.palette.empty', [], 'Aucun composant trouvé.') + '</div>');
      }

      $paletteContent.html(html.join('\n'));
    }

    /* =========================================================================
     * TREE / STRUCTURE
     * ========================================================================= */

    refreshTree() {
      if (!this.container || !this.model) return;

      var $root = $(this.container);
      var $treeContent = $root.find('.apaf-tree-content');
      var $addMenu = $root.find('.apaf-tree-add-menu');

      // Update toolbar buttons state
      $root.find('.apaf-tree-btn-undo').prop('disabled', !this.model.canUndo());
      $root.find('.apaf-tree-btn-redo').prop('disabled', !this.model.canRedo());

      var isRootSelected = this.selectedNode === this.model.root;
      $root.find('.apaf-tree-btn-delete').prop('disabled', !this.selectedNode || isRootSelected);

      var canMoveUp = false;
      var canMoveDown = false;
      if (this.selectedNode && !isRootSelected) {
        var loc = this.model.locate(this.selectedNode);
        if (loc && loc.parent) {
          var list = this.model.listOf(loc.parent, loc.key);
          if (list) {
            canMoveUp = loc.index > 0;
            canMoveDown = loc.index < list.length - 1;
          }
        }
      }
      $root.find('.apaf-tree-btn-up').prop('disabled', !canMoveUp);
      $root.find('.apaf-tree-btn-down').prop('disabled', !canMoveDown);

      // Copy / paste / duplicate
      var canCopy = !!this.dnd && !!this.selectedNode;
      var canPaste = false;
      if (this.dnd && this.dnd.hasClipboard()) {
        canPaste = this.dnd.resolvePaste(this.model, this.dnd.getClipboard(), this.selectedNode, this.selectedSlotKey).ok === true;
      }
      $root.find('.apaf-tree-btn-copy').prop('disabled', !canCopy);
      $root.find('.apaf-tree-btn-paste').prop('disabled', !canPaste);
      $root.find('.apaf-tree-btn-duplicate').prop('disabled', !canCopy || isRootSelected);

      // Populate add dropdown menu
      var targetParent = this.selectedNode || this.model.root;
      var targetSlot = this.selectedSlotKey !== undefined ? this.selectedSlotKey : null;
      var addables = this.model.getAddable(targetParent, targetSlot);

      var menuHtml = [];
      if (addables.length > 0) {
        for (var a = 0; a < addables.length; a++) {
          var ad = addables[a];
          var adLabel = ad.label ? localize(ad.label, [], ad.label) : (ad.id || '');
          var adIcon = ad.icon || '/uiTools/img/silk/cog.png';
          menuHtml.push('<li><a class="dropdown-item apaf-tree-add-option" href="#" data-descriptor-id="' + escapeHtml(ad.id) + '"><img src="' + escapeHtml(adIcon) + '" style="width:14px; height:14px; margin-right:6px;"> ' + adLabel + ' <small class="text-muted">(' + escapeHtml(ad.id) + ')</small></a></li>');
        }
      } else {
        menuHtml.push('<li><span class="dropdown-item text-muted disabled">' + localize('@apaf.view.editor.tree.cannotAdd', [], 'Aucun composant ajoutable ici') + '</span></li>');
      }
      $addMenu.html(menuHtml.join('\n'));

      // Render Tree Hierarchy
      var treeHtml = [];
      var validationIssues = this.model.validate();
      this.nodeIndex = []; // reset node lookup table (index → node reference)

      this.renderTreeNode(this.model.root, 0, null, 'root', treeHtml, validationIssues);
      $treeContent.html(treeHtml.join('\n'));

      if (this.centerMode === 'canvas') {
        this.refreshCanvas(validationIssues);
      }
    }

    /**
     * Specific summary of a cell / field / labelled component (HTML), shown next to the title in the tree and the canvas.
     */
    nodeExtraInfo(node) {
      var extraInfo = '';
      if (node.type === 'grid.Cell') {
        extraInfo = ' <span class="badge bg-light text-dark border">span ' + (node.span || 12) + '</span>';
      } else if (node.type === 'apaf.Field') {
        extraInfo = ' <span class="badge bg-info text-dark">' + (node.fieldType || 'text') + '</span>';
        if (node.name) {
          extraInfo += ' <span class="text-muted">(' + escapeHtml(node.name) + ')</span>';
        }
      } else if (node.configuration && node.configuration.label) {
        extraInfo = ' <span class="text-muted">"' + escapeHtml(node.configuration.label) + '"</span>';
      }
      return extraInfo;
    }

    renderTreeNode(node, depth, parent, slotKey, out, validationIssues) {
      if (!node) return;

      var isSelected = node === this.selectedNode;
      var isCollapsed = !!this.collapsedNodes[node.id];
      var desc = this.registry ? this.registry.findForNode(node) : null;

      var label = desc && desc.label ? localize(desc.label, [], desc.label) : (node.type || 'Unknown');
      var icon = desc && desc.icon ? desc.icon : '/uiTools/img/silk/cog.png';

      var extraInfo = this.nodeExtraInfo(node);

      var nodeIssues = this.model.issuesFor(node, validationIssues);
      var hasIssues = nodeIssues && nodeIssues.length > 0;

      var slots = this.registry ? this.registry.getSlots(node, desc) : [];
      var hasChildren = false;
      if (Array.isArray(node.children) && node.children.length > 0) hasChildren = true;
      if (node.slots) {
        for (var sk in node.slots) {
          if (Array.isArray(node.slots[sk]) && node.slots[sk].length > 0) hasChildren = true;
        }
      }

      var indentPx = depth * 18;
      var toggleIcon = hasChildren ? (isCollapsed ? '&#9654;' : '&#9660;') : '&bull;';

      var nodeIdx = this.nodeIndex.length;
      this.nodeIndex.push(node);

      var draggable = this.dnd && parent !== null;
      out.push([
        '<div class="apaf-tree-node' + (isSelected ? ' selected' : '') + '" style="padding-left: ' + indentPx + 'px;" data-node-id="' + escapeHtml(node.id) + '" data-node-index="' + nodeIdx + '" data-slot-key="' + escapeHtml(slotKey) + '"' + (draggable ? ' draggable="true"' : '') + '>',
        '  <span class="apaf-tree-node-toggle" title="' + (hasChildren ? (isCollapsed ? 'Déplier' : 'Replier') : '') + '">' + toggleIcon + '</span>',
        '  <img src="' + escapeHtml(icon) + '" class="apaf-tree-node-icon" alt="' + escapeHtml(node.type) + '" draggable="false">',
        '  <span class="apaf-tree-node-title">' + label + extraInfo + '</span>',
        '  <span class="apaf-tree-node-id">#' + escapeHtml(node.id) + '</span>',
        (slotKey && slotKey !== 'root' && slotKey !== 'children' ? '<span class="apaf-tree-node-slot-badge">[' + escapeHtml(slotKey) + ']</span>' : ''),
        (hasIssues ? '<span class="apaf-tree-node-issue" title="' + escapeHtml(nodeIssues.map(function(iss){ return iss.code + ': ' + iss.message; }).join('\n')) + '"><img src="/uiTools/img/silk/error.png" alt="Error" style="width:14px; height:14px;"></span>' : ''),
        '</div>'
      ].join('\n'));

      if (!isCollapsed) {
        // Render slots and children
        if (slots.length > 0) {
          for (var s = 0; s < slots.length; s++) {
            var slot = slots[s];
            var slotItems = (node.slots && node.slots[slot.key]) || [];
            var slotLabel = slot.label ? localize(slot.label, [], slot.label) : (slot.key || '');

            if (slots.length > 1 || slot.key !== 'content') {
              out.push('<div class="text-muted apaf-tree-slot-label" style="padding-left: ' + (indentPx + 22) + 'px; font-size:10px; font-weight:bold; margin-top:2px;" data-parent-index="' + nodeIdx + '" data-slot-key="' + escapeHtml(slot.key) + '">[' + slotLabel + ']</div>');
            }

            if (slotItems.length === 0) {
              out.push('<div class="apaf-tree-slot-placeholder" style="padding-left: ' + (indentPx + 26) + 'px;" data-parent-id="' + escapeHtml(node.id) + '" data-parent-index="' + nodeIdx + '" data-slot-key="' + escapeHtml(slot.key) + '">' + localize('@apaf.view.editor.tree.emptySlot', [], '(Emplacement vide - cliquer pour sélectionner)') + '</div>');
            } else {
              for (var c = 0; c < slotItems.length; c++) {
                this.renderTreeNode(slotItems[c], depth + 1, node, slot.key, out, validationIssues);
              }
            }
          }
        } else if (Array.isArray(node.children)) {
          if (node.children.length === 0 && (desc && desc.container)) {
            out.push('<div class="apaf-tree-slot-placeholder" style="padding-left: ' + (indentPx + 26) + 'px;" data-parent-id="' + escapeHtml(node.id) + '" data-parent-index="' + nodeIdx + '" data-slot-key="children">' + localize('@apaf.view.editor.tree.emptySlot', [], '(Emplacement vide - cliquer pour sélectionner)') + '</div>');
          } else {
            for (var k = 0; k < node.children.length; k++) {
              this.renderTreeNode(node.children[k], depth + 1, node, 'children', out, validationIssues);
            }
          }
        }
      }
    }

    selectNodeByIdOrIndex(nodeId, nodeIdx, slotKey) {
      if (!this.model) return;
      var targetNode = null;
      if (nodeId) {
        // Locate by id (normal case)
        var nodeIdStr = String(nodeId);
        this.model.walk(function(n) {
          if (typeof n.id !== 'undefined' && String(n.id) === nodeIdStr) {
            targetNode = n;
            return true;
          }
        });
      }
      // Fall back to nodeIndex (nodes without id, e.g. grid.Row/grid.Cell from old views)
      if (!targetNode && typeof nodeIdx !== 'undefined' && this.nodeIndex) {
        targetNode = this.nodeIndex[nodeIdx] || null;
      }
      if (targetNode) {
        this.selectNodeObject(targetNode, slotKey);
      }
    }

    selectNodeById(nodeId) {
      this.selectNodeByIdOrIndex(nodeId, undefined, null);
    }

    selectNodeObject(targetNode, slotKey) {
      this.selectedNode = targetNode;
      var desc = this.registry ? this.registry.findForNode(targetNode) : null;
      if (desc && desc.container === 'slots') {
        var slots = this.registry.getSlots(targetNode, desc);
        if (slotKey && slotKey !== 'children' && slotKey !== 'root' && slots.some(function(s){ return s.key === slotKey; })) {
          this.selectedSlotKey = slotKey;
        } else {
          this.selectedSlotKey = slots[0] ? slots[0].key : 'content';
        }
      } else {
        this.selectedSlotKey = null;
      }
      this.refreshTree();
      this.refreshInspector();
      this.refreshPalette();
      if (typeof this.options.onSelectNode === 'function') {
        this.options.onSelectNode(targetNode);
      }
    }

    addNodeFromDescriptor(descriptorId) {
      if (!this.model || !descriptorId) return;

      var targetParent = this.selectedNode || this.model.root;
      var targetSlot = this.selectedSlotKey;

      if (this.registry) {
        var d = this.registry.findForNode(targetParent);
        if (!d || !d.container) {
          var loc = this.model.locate(targetParent);
          if (loc && loc.parent) {
            targetParent = loc.parent;
            targetSlot = loc.key;
          }
        } else if (d.container === 'children') {
          targetSlot = null;
        } else if (d.container === 'slots') {
          var slots = this.registry.getSlots(targetParent, d);
          if (!targetSlot || targetSlot === 'children' || !slots.some(function(s){ return s.key === targetSlot; })) {
            targetSlot = slots[0] ? slots[0].key : 'content';
          }
        }
      }
      if (typeof targetSlot === 'undefined') targetSlot = null;

      var checkErr = this.model.checkAdd(targetParent, targetSlot, descriptorId);
      // If incompatible with selected node, try its parent (e.g. adding a Row while a Row is selected)
      if (checkErr) {
        var loc2 = this.model.locate(targetParent);
        if (loc2 && loc2.parent) {
          var parentSlot = loc2.key;
          var parentErr = this.model.checkAdd(loc2.parent, parentSlot, descriptorId);
          if (!parentErr) {
            targetParent = loc2.parent;
            targetSlot = parentSlot;
            checkErr = null;
          }
        }
      }
      if (checkErr) {
        alert(localize('@apaf.view.editor.error.cannotAdd', [checkErr], 'Impossible d\'ajouter ce composant ici : ' + checkErr));
        return;
      }

      try {
        var added = this.model.addNode(targetParent, targetSlot, descriptorId);
        this.selectedNode = added;
        this.selectedSlotKey = targetSlot;
        this.refreshTree();
        this.refreshInspector();
        this.refreshPalette();
      } catch (err) {
        console.error('Error adding node:', err);
        alert(err.message || String(err));
      }
    }

    deleteSelectedNode() {
      if (!this.model || !this.selectedNode) return;
      if (this.selectedNode === this.model.root) {
        alert(localize('@apaf.view.editor.error.deleteRoot', [], 'Impossible de supprimer le n\u0153ud racine.'));
        return;
      }

      var self = this;
      var node = this.selectedNode;
      var extRefs = this.model.getExternalReferences(node);

      if (extRefs.length > 0) {
        // Show dialog with choices: Clean references vs Keep references vs Cancel
        this.showExternalReferencesDeleteDialog(node, extRefs);
      } else {
        var msg = localize('@apaf.view.editor.delete.confirm', [node.id], 'Supprimer le composant #' + node.id + ' ?');
        if (confirm(msg)) {
          this.model.removeNode(node);
          this.selectedNode = this.model.root;
          this.refreshTree();
          this.refreshInspector();
          this.refreshPalette();
        }
      }
    }

    showExternalReferencesDeleteDialog(node, extRefs) {
      var self = this;
      var $host = $(this.container).find('.apaf-editor-modal-host');

      var refListHtml = [];
      for (var r = 0; r < extRefs.length; r++) {
        var ref = extRefs[r];
        var sourceNode = ref.node || ref.source || {};
        refListHtml.push('<li><strong>#' + escapeHtml(sourceNode.id || 'unknown') + '</strong> (' + escapeHtml(sourceNode.type || '') + ') &rarr; propriété <code>' + escapeHtml(ref.property) + '</code></li>');
      }

      var modalHtml = [
        '<div class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5);">',
        '  <div class="modal-dialog">',
        '    <div class="modal-content">',
        '      <div class="modal-header bg-warning bg-opacity-25">',
        '        <h5 class="modal-title"><i class="glyphicon glyphicon-warning-sign"></i> ' + localize('@apaf.view.editor.dialog.delete.refTitle', [], 'Composant référencé') + '</h5>',
        '      </div>',
        '      <div class="modal-body">',
        '        <p>' + localize('@apaf.view.editor.dialog.delete.refMsg', [node.id], 'Le composant #' + node.id + ' est r\u00e9f\u00e9renc\u00e9 par d\'autres composants :') + '</p>',
        '        <ul class="mb-3">' + refListHtml.join('') + '</ul>',
        '        <p class="text-muted small">' + localize('@apaf.view.editor.dialog.delete.refOptions', [], 'Vous pouvez supprimer le composant et effacer automatiquement ces références, ou conserver les références (elles apparaîtront comme invalides).') + '</p>',
        '      </div>',
        '      <div class="modal-footer">',
        '        <button type="button" class="btn btn-secondary apaf-modal-btn-cancel">' + localize('@apaf.view.editor.dialog.delete.cancel', [], 'Annuler') + '</button>',
        '        <button type="button" class="btn btn-outline-danger apaf-modal-btn-keep">' + localize('@apaf.view.editor.dialog.delete.keepRefs', [], 'Supprimer sans nettoyer') + '</button>',
        '        <button type="button" class="btn btn-danger apaf-modal-btn-clean">' + localize('@apaf.view.editor.dialog.delete.cleanRefs', [], 'Supprimer et nettoyer') + '</button>',
        '      </div>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');

      $host.html(modalHtml);

      $host.find('.apaf-modal-btn-cancel').on('click', function() {
        $host.empty();
      });

      $host.find('.apaf-modal-btn-keep').on('click', function() {
        $host.empty();
        self.model.removeNode(node, { cleanReferences: false });
        self.selectedNode = self.model.root;
        self.refreshTree();
        self.refreshInspector();
        self.refreshPalette();
      });

      $host.find('.apaf-modal-btn-clean').on('click', function() {
        $host.empty();
        self.model.removeNode(node, { cleanReferences: true });
        self.selectedNode = self.model.root;
        self.refreshTree();
        self.refreshInspector();
        self.refreshPalette();
      });
    }

    moveUpSelectedNode() {
      if (!this.model || !this.selectedNode) return;
      try {
        this.model.moveUp(this.selectedNode);
        this.refreshTree();
      } catch (e) {
        console.error(e);
      }
    }

    moveDownSelectedNode() {
      if (!this.model || !this.selectedNode) return;
      try {
        this.model.moveDown(this.selectedNode);
        this.refreshTree();
      } catch (e) {
        console.error(e);
      }
    }

    /* =========================================================================
     * DRAG AND DROP, COPY / PASTE (rules: apafViewDnd.js)
     * ========================================================================= */

    bindDragAndDrop($root) {
      var self = this;
      if (!this.dnd) return;

      var dataTransferOf = function(e) {
        return e.originalEvent && e.originalEvent.dataTransfer ? e.originalEvent.dataTransfer : null;
      };

      $root.on('dragstart', '.apaf-palette-item', function(e) {
        var descId = $(this).data('descriptor-id');
        self.dragSource = { kind: 'palette', descriptorId: descId };
        var dt = dataTransferOf(e);
        if (dt) {
          dt.effectAllowed = 'copy';
          dt.setData('text/plain', String(descId));
        }
        $root.addClass('apaf-dragging');
      });

      $root.on('dragstart', '.apaf-tree-node', function(e) {
        var node = self.nodeIndex ? self.nodeIndex[$(this).data('node-index')] : null;
        if (!node || node === self.model.root) {
          e.preventDefault();
          return;
        }
        self.dragSource = { kind: 'node', node: node };
        var dt = dataTransferOf(e);
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('text/plain', String(node.id || node.type));
        }
        $root.addClass('apaf-dragging');
      });

      $root.on('dragover', '.apaf-tree-node, .apaf-tree-slot-placeholder, .apaf-tree-slot-label', function(e) {
        if (!self.dragSource) return;
        var target = self.dropTargetFor(this, e.originalEvent);
        var plan = target ? self.dnd.resolveAt(self.model, self.dragSource, target.node, target.ratio, target.slotKey) : null;
        if (plan && plan.ok && !plan.noop) {
          e.preventDefault();
          var dt = dataTransferOf(e);
          if (dt) dt.dropEffect = self.dragSource.kind === 'node' ? 'move' : 'copy';
          self.showDropHighlight(this, plan, target);
        } else {
          self.clearDropHighlight();
        }
      });

      $root.on('dragleave', '.apaf-tree-content', function(e) {
        var related = e.originalEvent ? e.originalEvent.relatedTarget : null;
        if (!related || !$.contains(this, related)) {
          self.clearDropHighlight();
        }
      });

      $root.on('drop', '.apaf-tree-node, .apaf-tree-slot-placeholder, .apaf-tree-slot-label', function(e) {
        if (!self.dragSource) return;
        e.preventDefault();
        var target = self.dropTargetFor(this, e.originalEvent);
        var source = self.dragSource;
        self.endDrag();
        if (!target) return;
        var plan = self.dnd.resolveAt(self.model, source, target.node, target.ratio, target.slotKey);
        self.applyDropPlan(source, plan);
      });

      $root.on('dragend', function() {
        self.endDrag();
      });
    }

    /**
     * What a drag over an element of the tree points at: {node, ratio, slotKey}. ratio is the vertical position of
     * the pointer in the element (0 top, 1 bottom); it is meaningless (0.5) for the lines of an empty slot, which
     * always mean "inside this slot".
     */
    dropTargetFor(element, nativeEvent) {
      var $el = $(element);
      var node = this.nodeIndex ? this.nodeIndex[$el.data('node-index') !== undefined ? $el.data('node-index') : $el.data('parent-index')] : null;
      if (!node) return null;
      if ($el.hasClass('apaf-tree-slot-placeholder') || $el.hasClass('apaf-tree-slot-label')) {
        return { node: node, ratio: 0.5, slotKey: String($el.data('slot-key')), forceInside: true };
      }
      var rect = element.getBoundingClientRect();
      var ratio = rect.height > 0 ? (nativeEvent.clientY - rect.top) / rect.height : 0.5;
      return { node: node, ratio: Math.min(1, Math.max(0, ratio)), slotKey: undefined };
    }

    showDropHighlight(element, plan, target) {
      this.clearDropHighlight();
      var $el = $(element);
      var cls = plan.zone === 'before' ? 'apaf-drop-before' : (plan.zone === 'after' ? 'apaf-drop-after' : 'apaf-drop-inside');
      $el.addClass(cls);
      this.dropHighlight = { $el: $el, cls: cls };
    }

    clearDropHighlight() {
      if (this.dropHighlight) {
        this.dropHighlight.$el.removeClass(this.dropHighlight.cls);
        this.dropHighlight = null;
      }
    }

    endDrag() {
      this.dragSource = null;
      this.clearDropHighlight();
      if (this.container) {
        $(this.container).removeClass('apaf-dragging');
      }
    }

    /**
     * Applies a plan of the dnd module (an add or a move) and selects the resulting node.
     */
    applyDropPlan(source, plan) {
      if (!plan || !plan.ok || plan.noop) {
        if (plan && !plan.ok) this.reportDndError(plan.code);
        return null;
      }
      try {
        var node = this.dnd.applyDrop(this.model, source, plan);
        if (plan.parent && plan.parent.id) {
          delete this.collapsedNodes[plan.parent.id];
        }
        this.selectNodeObject(node, null);
        return node;
      } catch (err) {
        this.reportDndError(err.code || err.message);
        return null;
      }
    }

    reportDndError(code) {
      alert(localize('@apaf.view.editor.error.cannotDrop', [code], 'Impossible de d\u00e9poser ici : ' + code));
    }

    copySelectedNode() {
      if (!this.dnd || !this.model || !this.selectedNode) return;
      try {
        this.dnd.copyNode(this.model, this.selectedNode);
        this.refreshTree();
      } catch (err) {
        this.reportDndError(err.code || err.message);
      }
    }

    pasteClipboard() {
      if (!this.dnd || !this.model) return null;
      try {
        var node = this.dnd.paste(this.model, this.selectedNode, this.selectedSlotKey);
        this.selectNodeObject(node, null);
        return node;
      } catch (err) {
        this.reportDndError(err.code || err.message);
        return null;
      }
    }

    duplicateSelectedNode() {
      if (!this.dnd || !this.model || !this.selectedNode) return null;
      try {
        var node = this.dnd.duplicate(this.model, this.selectedNode);
        this.selectNodeObject(node, null);
        return node;
      } catch (err) {
        this.reportDndError(err.code || err.message);
        return null;
      }
    }

    undo() {
      if (this.model && this.model.canUndo()) {
        this.model.undo();
      }
    }

    redo() {
      if (this.model && this.model.canRedo()) {
        this.model.redo();
      }
    }

    /* =========================================================================
     * DESIGN CANVAS (light design rendering of the model, rules: apafViewDnd.js, apafViewResize.js)
     * ========================================================================= */

    /**
     * Switches the centre panel between the tree and the design canvas. The two are projections of the same model.
     */
    setCenterMode(mode) {
      if (mode !== 'tree' && mode !== 'canvas') return;
      this.centerMode = mode;
      if (!this.container || typeof $ === 'undefined') return;
      var $root = $(this.container);
      $root.find('.apaf-center-btn-tree').toggleClass('active', mode === 'tree');
      $root.find('.apaf-center-btn-canvas').toggleClass('active', mode === 'canvas');
      $root.find('.apaf-tree-content').toggle(mode === 'tree');
      $root.find('.apaf-canvas-view').toggle(mode === 'canvas');
      $root.find('.apaf-btn-expand-all, .apaf-btn-collapse-all').toggle(mode === 'tree');
      if (mode === 'canvas') {
        this.refreshCanvas();
      } else {
        this.finishResize(false);
      }
    }

    refreshCanvas(validationIssues) {
      if (!this.container || !this.model || typeof $ === 'undefined') return;
      var $canvas = $(this.container).find('.apaf-canvas-view');
      if ($canvas.length === 0) return;
      this.finishResize(false);
      var scrollTop = $canvas.scrollTop();
      this.canvasIndex = [];
      var out = [];
      this.renderCanvasNode(this.model.root, null, out, validationIssues || this.model.validate());
      $canvas.html(out.join('\n'));
      $canvas.scrollTop(scrollTop);
    }

    renderCanvasNode(node, parent, out, validationIssues) {
      if (!node) return;
      var registry = this.registry;
      var desc = registry ? registry.findForNode(node) : null;
      var label = desc && desc.label ? localize(desc.label, [], desc.label) : (node.type || 'Unknown');
      var icon = desc && desc.icon ? desc.icon : '/uiTools/img/silk/cog.png';
      var idx = this.canvasIndex.length;
      this.canvasIndex.push(node);

      var classes = ['apaf-canvas-node'];
      var span = null;
      if (node.type === 'grid.Row') {
        classes.push('apaf-canvas-row');
      } else if (node.type === 'grid.Cell') {
        span = this.resize ? this.resize.spanOf(node) : (parseInt(node.span, 10) || 12);
        classes.push('apaf-canvas-cell', 'col-' + span);
        var offset = this.resize ? this.resize.offsetOf(node) : (parseInt(node.offset, 10) || 0);
        if (offset > 0) classes.push('offset-' + offset);
      } else if (node.type === 'grid.Form') {
        classes.push('apaf-canvas-form');
      } else {
        classes.push('apaf-canvas-comp');
      }
      if (node === this.selectedNode) classes.push('selected');

      var nodeIssues = this.model.issuesFor(node, validationIssues);
      var draggable = !!this.dnd && parent !== null;
      var title = node.type === 'grid.Cell' ? label + ' <span class="badge bg-light text-dark border apaf-canvas-span-badge">' + span + '/12</span>' : label + this.nodeExtraInfo(node);
      var rowUsage = '';
      if (node.type === 'grid.Row' && this.resize) {
        var usage = this.resize.usedColumns(node.children);
        var usageText = usage.lines > 1 ? localize('@apaf.view.editor.canvas.lines', [usage.lines], usage.lines + ' lignes') : usage.used + '/12';
        rowUsage = ' <span class="badge bg-light text-dark border apaf-canvas-usage-badge" title="' + escapeHtml(localize('@apaf.view.editor.canvas.usage', [], 'Colonnes utilisées dans la ligne')) + '">' + escapeHtml(usageText) + '</span>';
      }

      out.push('<div class="' + classes.join(' ') + '" data-cidx="' + idx + '">');
      out.push([
        '<div class="apaf-canvas-header"' + (draggable ? ' draggable="true"' : '') + '>',
        '<img src="' + escapeHtml(icon) + '" class="apaf-tree-node-icon" alt="" draggable="false">',
        '<span class="apaf-canvas-title">' + title + rowUsage + '</span>',
        (node.id ? '<span class="apaf-tree-node-id">#' + escapeHtml(node.id) + '</span>' : ''),
        (nodeIssues && nodeIssues.length > 0 ? '<span class="apaf-tree-node-issue" title="' + escapeHtml(nodeIssues.map(function(iss) { return iss.code + ': ' + iss.message; }).join('\n')) + '"><img src="/uiTools/img/silk/error.png" alt="Error" style="width:14px; height:14px;"></span>' : ''),
        '</div>'
      ].join(''));

      var emptyHtml = '<div class="apaf-canvas-empty">' + localize('@apaf.view.editor.canvas.empty', [], '(vide)') + '</div>';
      if (desc && desc.container === 'children') {
        var children = Array.isArray(node.children) ? node.children : [];
        out.push('<div class="apaf-canvas-children' + (node.type === 'grid.Row' ? ' row' : '') + '">');
        if (children.length === 0) {
          out.push(emptyHtml);
        }
        for (var c = 0; c < children.length; c++) {
          this.renderCanvasNode(children[c], node, out, validationIssues);
        }
        out.push('</div>');
      } else if (desc && desc.container === 'slots') {
        var slots = registry.getSlots(node, desc);
        for (var s = 0; s < slots.length; s++) {
          var slot = slots[s];
          var items = (node.slots && Array.isArray(node.slots[slot.key])) ? node.slots[slot.key] : [];
          var slotLabel = slot.label ? localize(slot.label, [], slot.label) : slot.key;
          var isSelectedSlot = node === this.selectedNode && this.selectedSlotKey === slot.key && slots.length > 1;
          out.push('<div class="apaf-canvas-slot' + (isSelectedSlot ? ' selected' : '') + '" data-cidx="' + idx + '" data-slot-key="' + escapeHtml(slot.key) + '">');
          if (slots.length > 1 || slot.key !== 'content') {
            out.push('<div class="apaf-canvas-slot-label">[' + escapeHtml(slotLabel) + ']</div>');
          }
          if (items.length === 0) {
            out.push(emptyHtml);
          }
          for (var i = 0; i < items.length; i++) {
            this.renderCanvasNode(items[i], node, out, validationIssues);
          }
          out.push('</div>');
        }
      } else if (node.type !== 'grid.Cell' && node.type !== 'grid.Row' && node.type !== 'grid.Form') {
        out.push('<div class="apaf-canvas-preview">' + this.canvasLeafPreview(node) + '</div>');
      }
      if (node.type === 'grid.Cell' && this.resize) {
        out.push('<div class="apaf-canvas-resize-handle" title="' + escapeHtml(localize('@apaf.view.editor.canvas.resize', [], 'Glisser pour changer la largeur')) + '"></div>');
      }
      out.push('</div>');
    }

    /**
     * A light design template of a component without content (no server call, no event): real disabled controls for
     * the input fields, nothing for the other components.
     */
    canvasLeafPreview(node) {
      if (node.type !== 'apaf.Field') return '';
      var config = node.configuration || {};
      var fieldType = node.fieldType || (config.fieldType) || 'text';
      var label = config.label ? '<label class="apaf-canvas-field-label">' + escapeHtml(config.label) + '</label>' : '';
      var control;
      switch (fieldType) {
        case 'textarea':
          control = '<textarea class="form-control form-control-sm" rows="2" disabled></textarea>';
          break;
        case 'richText':
          control = '<div class="apaf-canvas-richtext"><div class="apaf-canvas-richtext-bar"><b>B</b> <i>I</i> <u>U</u></div><textarea class="form-control form-control-sm" rows="2" disabled></textarea></div>';
          break;
        case 'json':
        case 'javascript':
          control = '<textarea class="form-control form-control-sm apaf-canvas-code" rows="3" disabled>' + escapeHtml(fieldType === 'json' ? '{ }' : '// ...') + '</textarea>';
          break;
        case 'check':
        case 'switch':
          control = '<input type="checkbox" disabled>';
          break;
        case 'option':
        case 'radio':
          control = '<input type="radio" disabled>';
          break;
        case 'select':
          control = '<select class="form-select form-select-sm" disabled><option></option></select>';
          break;
        case 'color':
          control = '<input type="color" disabled>';
          break;
        case 'range':
          control = '<input type="range" disabled>';
          break;
        case 'button':
          return '<button type="button" class="btn btn-sm btn-secondary" disabled>' + escapeHtml(config.label || node.name || fieldType) + '</button>';
        case 'password':
        case 'passwordCheck':
          control = '<input type="password" class="form-control form-control-sm" disabled>';
          break;
        case 'date':
          control = '<input type="date" class="form-control form-control-sm" disabled>';
          break;
        case 'array':
          control = '<select class="form-select form-select-sm" size="2" disabled><option>[...]</option></select>';
          break;
        case 'upload':
          control = '<div class="input-group input-group-sm"><input type="file" class="form-control" disabled><button class="btn btn-secondary" disabled>Upload</button></div>';
          break;
        case 'reference':
          control = '<div class="input-group input-group-sm"><input type="text" class="form-control" disabled><button class="btn btn-outline-primary" disabled><img src="/uiTools/img/silk/link.png" style="width:12px;height:12px;"></button></div>';
          break;
        default:
          control = '<input type="text" class="form-control form-control-sm" disabled>';
      }
      return label + control;
    }

    dragSourceDescriptorId() {
      var source = this.dragSource;
      if (!source) return null;
      if (source.kind === 'palette') return source.descriptorId;
      var d = this.registry ? this.registry.findForNode(source.node) : null;
      return d ? d.id : null;
    }

    /**
     * What a drag over an element of the canvas points at: {node, ratio, slotKey}. A slot means "inside this slot".
     * For a node, the position of the pointer chooses the zone: the header of a container is "before", its bottom
     * edge "after" and the rest "inside"; a leaf component is cut in two halves. Cells lie side by side: when a
     * cell is dragged over a cell, the horizontal position decides.
     */
    canvasDropTarget(element, nativeEvent) {
      var $el = $(element);
      var node = this.canvasIndex[$el.attr('data-cidx')];
      if (!node) return null;
      if ($el.hasClass('apaf-canvas-slot')) {
        return { node: node, ratio: 0.5, slotKey: String($el.attr('data-slot-key')) };
      }
      var rect = element.getBoundingClientRect();
      var d = this.registry ? this.registry.findForNode(node) : null;
      var ratio;
      if (node.type === 'grid.Cell' && this.dragSourceDescriptorId() === 'grid.Cell') {
        ratio = rect.width > 0 ? (nativeEvent.clientX - rect.left) / rect.width : 0.5;
      } else if (!(d && d.container)) {
        ratio = rect.height > 0 ? (nativeEvent.clientY - rect.top) / rect.height : 0.5;
      } else if ($(nativeEvent.target).closest('.apaf-canvas-header').closest('.apaf-canvas-node')[0] === element) {
        ratio = 0.1;
      } else if (rect.bottom - nativeEvent.clientY <= 8) {
        ratio = 0.9;
      } else {
        ratio = 0.5;
      }
      return { node: node, ratio: Math.min(1, Math.max(0, ratio)), slotKey: undefined };
    }

    bindCanvas($root) {
      var self = this;

      $root.on('click', '.apaf-center-btn-tree', function() {
        self.setCenterMode('tree');
      });
      $root.on('click', '.apaf-center-btn-canvas', function() {
        self.setCenterMode('canvas');
      });

      // Selection: the innermost node (or slot) under the pointer
      $root.on('click', '.apaf-canvas-node, .apaf-canvas-slot', function(e) {
        e.stopPropagation();
        var node = self.canvasIndex[$(this).attr('data-cidx')];
        if (!node) return;
        var slotKey = $(this).hasClass('apaf-canvas-slot') ? String($(this).attr('data-slot-key')) : null;
        self.selectNodeObject(node, slotKey);
      });

      // Column resize
      $root.on('mousedown', '.apaf-canvas-resize-handle', function(e) {
        if (!self.resize || e.which !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        var $cell = $(this).closest('.apaf-canvas-cell');
        self.startResize(self.canvasIndex[$cell.attr('data-cidx')], $cell, e.clientX);
      });

      if (!this.dnd) return;

      var dataTransferOf = function(e) {
        return e.originalEvent && e.originalEvent.dataTransfer ? e.originalEvent.dataTransfer : null;
      };

      $root.on('dragstart', '.apaf-canvas-header', function(e) {
        var node = self.canvasIndex[$(this).closest('.apaf-canvas-node').attr('data-cidx')];
        e.stopPropagation();
        if (!node || node === self.model.root) {
          e.preventDefault();
          return;
        }
        self.dragSource = { kind: 'node', node: node };
        var dt = dataTransferOf(e);
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('text/plain', String(node.id || node.type));
        }
        $root.addClass('apaf-dragging');
      });

      // The innermost element handles the event: a refusal there is not retried on its ancestors
      $root.on('dragover', '.apaf-canvas-node, .apaf-canvas-slot', function(e) {
        e.stopPropagation();
        if (!self.dragSource) return;
        var target = self.canvasDropTarget(this, e.originalEvent);
        var plan = target ? self.dnd.resolveAt(self.model, self.dragSource, target.node, target.ratio, target.slotKey) : null;
        if (plan && plan.ok && !plan.noop) {
          e.preventDefault();
          var dt = dataTransferOf(e);
          if (dt) dt.dropEffect = self.dragSource.kind === 'node' ? 'move' : 'copy';
          self.showCanvasDropHighlight(this, plan);
        } else {
          self.clearDropHighlight();
        }
      });

      $root.on('dragleave', '.apaf-canvas-view', function(e) {
        var related = e.originalEvent ? e.originalEvent.relatedTarget : null;
        if (!related || !$.contains(this, related)) {
          self.clearDropHighlight();
        }
      });

      $root.on('drop', '.apaf-canvas-node, .apaf-canvas-slot', function(e) {
        e.stopPropagation();
        if (!self.dragSource) return;
        e.preventDefault();
        var target = self.canvasDropTarget(this, e.originalEvent);
        var source = self.dragSource;
        self.endDrag();
        if (!target) return;
        var plan = self.dnd.resolveAt(self.model, source, target.node, target.ratio, target.slotKey);
        self.applyDropPlan(source, plan);
      });
    }

    showCanvasDropHighlight(element, plan) {
      this.clearDropHighlight();
      var $el = $(element);
      var cls = plan.zone === 'before' ? 'apaf-drop-before' : (plan.zone === 'after' ? 'apaf-drop-after' : 'apaf-drop-inside');
      $el.addClass(cls);
      this.dropHighlight = { $el: $el, cls: cls };
    }

    /**
     * Starts the resize of a cell by its right edge. The gesture is a live preview (the column class of the cell);
     * the model changes once, when the gesture ends (one undo step).
     */
    startResize(node, $cell, clientX) {
      if (!this.resize || !node || !$cell || $cell.length === 0 || typeof $ === 'undefined') return false;
      this.finishResize(false);
      var $row = $cell.parent();
      var rowRect = $row[0] ? $row[0].getBoundingClientRect() : null;
      var self = this;
      this.resizing = {
        node: node,
        $cell: $cell,
        startX: clientX,
        startSpan: this.resize.spanOf(node),
        span: this.resize.spanOf(node),
        offset: this.resize.offsetOf(node),
        rowWidth: rowRect ? rowRect.width : 0
      };
      $cell.addClass('apaf-resizing');
      $(this.container).addClass('apaf-resizing-cols');
      $(document).on('mousemove.apafViewResize', function(e) {
        self.updateResize(e.clientX);
      });
      $(document).on('mouseup.apafViewResize', function(e) {
        self.updateResize(e.clientX);
        self.finishResize(true);
      });
      $(document).on('keydown.apafViewResize', function(e) {
        if (e.key === 'Escape') {
          self.finishResize(false);
        }
      });
      return true;
    }

    /**
     * Follows the pointer: updates the column class and the badge of the cell. Returns the current span.
     */
    updateResize(clientX) {
      var g = this.resizing;
      if (!g) return null;
      var span = this.resize.spanFromPointer({ startSpan: g.startSpan, offset: g.offset, startX: g.startX, currentX: clientX, rowWidth: g.rowWidth });
      this.showResizeSpan(g, span);
      return span;
    }

    showResizeSpan(gesture, span) {
      if (span === gesture.span) return;
      gesture.$cell.removeClass('col-' + gesture.span).addClass('col-' + span);
      gesture.$cell.find('> .apaf-canvas-header .apaf-canvas-span-badge').text(span + '/12');
      gesture.span = span;
    }

    /**
     * Ends the resize gesture: commit = true writes the span to the model (when it changed), else the cell goes back
     * to its initial width. Returns true when the model changed.
     */
    finishResize(commit) {
      var g = this.resizing;
      if (!g) return false;
      this.resizing = null;
      if (typeof $ !== 'undefined') {
        $(document).off('.apafViewResize');
        $(this.container).removeClass('apaf-resizing-cols');
      }
      g.$cell.removeClass('apaf-resizing');
      var changed = false;
      if (commit && g.span !== g.startSpan) {
        var span = g.span;
        this.showResizeSpan(g, g.startSpan);
        try {
          changed = this.model.setProperty(g.node, 'span', span) === true;
        } catch (err) {
          this.reportDndError(err.code || err.message);
        }
        // a 'set' of the user does not refresh the inspector (it keeps the focus while typing): here it must
        this.selectNodeObject(g.node, null);
      } else {
        this.showResizeSpan(g, g.startSpan);
      }
      return changed;
    }

    /* =========================================================================
     * PROPERTY INSPECTOR
     * ========================================================================= */

    refreshInspector() {
      if (!this.container) return;

      var $inspectorContent = $(this.container).find('.apaf-inspector-content');
      if ($inspectorContent.length === 0) return;

      var node = this.selectedNode;
      if (!node) {
        $inspectorContent.html('<div class="text-muted text-center p-4">' + localize('@apaf.view.editor.noSelection', [], 'S\u00e9lectionnez un composant dans l\'arborescence pour modifier ses propri\u00e9t\u00e9s.') + '</div>');
        return;
      }

      if (this.inspectorMode === 'json') {
        this.renderRawJsonInspector($inspectorContent, node);
      } else {
        this.renderFormInspector($inspectorContent, node);
      }
    }

    renderRawJsonInspector($container, node) {
      var self = this;
      var jsonText = JSON.stringify(node, null, 2);

      var html = [
        '<div class="apaf-raw-json-editor">',
        '  <div class="mb-2 text-muted small">' + localize('@apaf.view.editor.inspector.json.help', [], 'Édition directe du sous-arbre JSON (remplacement via replaceNode) :') + '</div>',
        '  <textarea class="apaf-raw-json-textarea form-control font-monospace" spellcheck="false">' + escapeHtml(jsonText) + '</textarea>',
        '  <div class="mt-2 d-flex justify-content-between align-items-center">',
        '    <div class="apaf-json-status text-danger small"></div>',
        '    <button type="button" class="btn btn-sm btn-primary apaf-btn-apply-json"><i class="glyphicon glyphicon-ok"></i> ' + localize('@apaf.view.editor.inspector.json.apply', [], 'Appliquer les modifications') + '</button>',
        '  </div>',
        '</div>'
      ].join('\n');

      $container.html(html);

      $container.find('.apaf-btn-apply-json').on('click', function() {
        var text = $container.find('.apaf-raw-json-textarea').val();
        try {
          var parsed = JSON.parse(text);
          var fresh = self.model.replaceNode(node, parsed);
          self.selectedNode = fresh;
          $container.find('.apaf-json-status').text('');
        } catch (err) {
          $container.find('.apaf-json-status').text(err.message || String(err));
        }
      });
    }

    renderFormInspector($container, node) {
      var self = this;
      var desc = this.registry ? this.registry.findForNode(node) : null;

      var label = desc && desc.label ? localize(desc.label, [], desc.label) : (node.type || 'Unknown');
      var icon = desc && desc.icon ? desc.icon : '/uiTools/img/silk/cog.png';
      var descInfo = desc && desc.description ? localize(desc.description, [], desc.description) : '';

      var html = [];

      // Component Header Card
      html.push([
        '<div class="d-flex align-items-center gap-2 p-2 mb-3 bg-light rounded border">',
        '  <img src="' + escapeHtml(icon) + '" style="width:20px; height:20px;">',
        '  <div>',
        '    <div class="fw-bold">' + label + ' <small class="text-muted">(' + escapeHtml(node.type) + ')</small></div>',
        (descInfo ? '    <div class="text-muted small">' + descInfo + '</div>' : ''),
        '  </div>',
        '</div>'
      ].join('\n'));

      // Section 1: General Properties (id, span for Cell, height, class, style)
      html.push('<div class="apaf-inspector-section">');
      html.push('  <div class="apaf-inspector-section-title">' + localize('@apaf.view.editor.inspector.general', [], 'Propriétés générales') + '</div>');

      // ID property
      html.push([
        '<div class="apaf-inspector-prop-row">',
        '  <label class="apaf-inspector-prop-label">',
        '    <span>' + localize('@apaf.view.editor.inspector.id', [], 'Identifiant (ID)') + ' <span class="text-danger">*</span></span>',
        '  </label>',
        '  <input type="text" class="form-control form-control-sm font-monospace apaf-prop-node-id" value="' + escapeHtml(node.id || '') + '">',
        '  <div class="apaf-inspector-prop-help text-muted">' + localize('@apaf.view.editor.inspector.id.help', [], 'Identifiant unique au sein de la vue (les r\u00e9f\u00e9rences s\'adapteront automatiquement).') + '</div>',
        '  <div class="apaf-id-error apaf-inspector-prop-error"></div>',
        '</div>'
      ].join('\n'));

      // Span Selector for grid.Cell (Exigence 1)
      if (node.type === 'grid.Cell') {
        var currentSpan = parseInt(node.span, 10);
        if (isNaN(currentSpan) || currentSpan < 1 || currentSpan > 12) currentSpan = 12;

        var currentOffset = parseInt(node.offset, 10) || 0;

        var segmentsHtml = [];
        for (var s = 1; s <= 12; s++) {
          var isActive = s === currentSpan;
          segmentsHtml.push('<div class="apaf-span-segment' + (isActive ? ' active' : '') + '" data-span-val="' + s + '">' + s + '</div>');
        }

        var pct = ((currentSpan / 12) * 100).toFixed(1);

        html.push([
          '<div class="apaf-inspector-prop-row">',
          '  <label class="apaf-inspector-prop-label">',
          '    <span>' + localize('@apaf.view.editor.inspector.span', [], 'Largeur (Span 1–12)') + ' <span class="text-danger">*</span></span>',
          '    <span class="badge bg-primary apaf-span-pct-badge">' + currentSpan + '/12 (' + pct + '%)</span>',
          '  </label>',
          '  <div class="apaf-span-selector-container">',
          '    <div class="apaf-span-selector-bar">',
          segmentsHtml.join('\n'),
          '    </div>',
          '    <div class="apaf-span-info">',
          '      <span>' + localize('@apaf.view.editor.inspector.span.help', [], 'Grille réactive Bootstrap (1 à 12 colonnes)') + '</span>',
          '      <input type="number" min="1" max="12" class="form-control form-control-sm text-center apaf-prop-span-input" style="width:60px;" value="' + currentSpan + '">',
          '    </div>',
          '  </div>',
          '</div>',
          '<div class="apaf-inspector-prop-row">',
          '  <label class="apaf-inspector-prop-label">',
          '    <span>' + localize('@apaf.view.editor.inspector.offset', [], 'Décalage (Offset 0–11)') + '</span>',
          '  </label>',
          '  <input type="number" min="0" max="11" class="form-control form-control-sm apaf-prop-offset-input" value="' + currentOffset + '">',
          '</div>'
        ].join('\n'));
      }

      // Height, Class, Style
      if (desc && desc.properties) {
        var hasClass = desc.properties.some(function(p){ return p.name === 'class'; });
        var hasStyle = desc.properties.some(function(p){ return p.name === 'style'; });
        var hasHeight = desc.properties.some(function(p){ return p.name === 'height'; });

        if (hasHeight) {
          // Resolve the 'height' property descriptor to read the value from the
          // correct location (node.height vs node.configuration.height) depending
          // on its 'target' field. Using registry.getValue keeps this in sync with
          // how setProperty stores the value.
          var heightProp = desc.properties.find(function(p){ return p.name === 'height'; });
          var hVal = heightProp ? (this.registry ? this.registry.getValue(node, heightProp) : undefined) : node.height;
          if (hVal === undefined || hVal === null) hVal = '';
          html.push([
            '<div class="apaf-inspector-prop-row">',
            '  <label class="apaf-inspector-prop-label"><span>' + localize('@apaf.view.editor.inspector.height', [], 'Hauteur (pixels)') + '</span></label>',
            '  <input type="number" class="form-control form-control-sm apaf-prop-target-node" data-prop-name="height" value="' + escapeHtml(String(hVal)) + '" placeholder="auto">',
            '</div>'
          ].join('\n'));
        }

        if (hasClass) {
          var cVal = node['class'] !== undefined ? node['class'] : '';
          html.push([
            '<div class="apaf-inspector-prop-row">',
            '  <label class="apaf-inspector-prop-label"><span>' + localize('@apaf.view.editor.inspector.class', [], 'Classes CSS additionnelles') + '</span></label>',
            '  <input type="text" class="form-control form-control-sm apaf-prop-target-node" data-prop-name="class" value="' + escapeHtml(cVal) + '" placeholder="e.g. shadow-sm my-2">',
            '</div>'
          ].join('\n'));
        }

        if (hasStyle) {
          var sVal = node.style !== undefined ? node.style : '';
          html.push([
            '<div class="apaf-inspector-prop-row">',
            '  <label class="apaf-inspector-prop-label"><span>' + localize('@apaf.view.editor.inspector.style', [], 'Styles CSS en ligne') + '</span></label>',
            '  <input type="text" class="form-control form-control-sm apaf-prop-target-node" data-prop-name="style" value="' + escapeHtml(sVal) + '" placeholder="e.g. border-left: 3px solid blue;">',
            '</div>'
          ].join('\n'));
        }
      }

      html.push('</div>'); // end Section 1

      // Section 2: Dynamic Slots Manager (for TabPane / Accordion with tabs[] / sections[])
      if (desc && desc.slots && (desc.slots.mode === 'property' || desc.slots.slotType === 'property')) {
        var propSlotName = desc.slots.property || desc.slots.propertyName || 'tabs';
        var slotList = (node.configuration && node.configuration[propSlotName]) || [];

        html.push('<div class="apaf-inspector-section">');
        html.push('  <div class="apaf-inspector-section-title d-flex justify-content-between align-items-center">');
        html.push('    <span>' + localize('@apaf.view.editor.inspector.slots', [], 'Gestion des emplacements / onglets') + '</span>');
        html.push('    <button type="button" class="btn btn-xs btn-outline-primary apaf-btn-add-slot">+ ' + localize('@apaf.view.editor.inspector.slots.addTab', [], 'Ajouter') + '</button>');
        html.push('  </div>');

        html.push('  <div class="apaf-slot-manager-list">');
        for (var sl = 0; sl < slotList.length; sl++) {
          var slotItem = slotList[sl];
          var sKey = slotItem.id || slotItem.key || slotItem.name || ('tab' + (sl + 1));
          var sLabel = slotItem.label !== undefined ? slotItem.label : sKey;
          var childCount = (node.slots && node.slots[sKey] && node.slots[sKey].length) || 0;

          html.push([
            '<div class="apaf-slot-manager-item" data-slot-key="' + escapeHtml(sKey) + '" data-slot-index="' + sl + '">',
            '  <div class="flex-grow-1">',
            '    <div class="input-group input-group-sm">',
            '      <span class="input-group-text font-monospace">' + escapeHtml(sKey) + '</span>',
            '      <input type="text" class="form-control apaf-slot-label-input" value="' + escapeHtml(sLabel) + '" placeholder="Libellé">',
            '    </div>',
            '  </div>',
            '  <span class="badge bg-secondary" title="' + childCount + ' composant(s)">' + childCount + '</span>',
            '  <button type="button" class="btn btn-xs btn-outline-danger apaf-btn-remove-slot" title="Supprimer cet onglet"><i class="glyphicon glyphicon-trash">&times;</i></button>',
            '</div>'
          ].join('\n'));
        }
        html.push('  </div>');
        html.push('</div>'); // end Section 2
      }

      // Section 3: Component Specific Properties
      if (desc && desc.properties && desc.properties.length > 0) {
        var compProps = desc.properties.filter(function(p) {
          return p.name !== 'id' && p.name !== 'span' && p.name !== 'offset' && p.name !== 'height' && p.name !== 'class' && p.name !== 'style' && p.name !== 'children' && p.name !== 'slots';
        });

        if (compProps.length > 0) {
          html.push('<div class="apaf-inspector-section">');
          html.push('  <div class="apaf-inspector-section-title">' + localize('@apaf.view.editor.inspector.compProps', [], 'Propriétés du composant') + '</div>');

          for (var pIdx = 0; pIdx < compProps.length; pIdx++) {
            var prop = compProps[pIdx];
            var isVisible = this.registry ? this.registry.isVisible(node, prop) : true;
            if (!isVisible) continue;

            var propLabel = prop.label ? localize(prop.label, [], prop.label) : (prop.name || '');
            var propHelp = prop.help ? localize(prop.help, [], prop.help) : '';
            var curVal = this.registry ? this.registry.getValue(node, prop) : (node.configuration && node.configuration[prop.name]);

            html.push(this.renderPropertyControl(node, prop, propLabel, propHelp, curVal));
          }

          html.push('</div>'); // end Section 3
        }
      }

      $container.html(html.join('\n'));
      this.bindInspectorEvents($container, node);
    }

    renderPropertyControl(node, prop, propLabel, propHelp, curVal) {
      var isReq = !!prop.required;
      var propHtml = [
        '<div class="apaf-inspector-prop-row" data-prop-name="' + escapeHtml(prop.name) + '">',
        '  <label class="apaf-inspector-prop-label">',
        '    <span>' + propLabel + (isReq ? ' <span class="text-danger">*</span>' : '') + '</span>',
        (prop.emptyIsValue ? '    <span class="apaf-empty-is-value-indicator">' + (curVal === '' ? '<span class="badge bg-success bg-opacity-75">vide</span>' : (curVal === undefined ? '<span class="badge bg-secondary">non défini</span>' : '')) + '</span>' : ''),
        '  </label>'
      ];

      var type = prop.type || 'string';

      if (type === 'boolean') {
        var isChecked = !!curVal;
        propHtml.push([
          '<div class="form-check form-switch">',
          '  <input class="form-check-input apaf-prop-input-bool" type="checkbox" ' + (isChecked ? 'checked' : '') + '>',
          '  <label class="form-check-label text-muted small">' + (isChecked ? 'Activé' : 'Désactivé') + '</label>',
          '</div>'
        ].join('\n'));
      } else if (type === 'integer' || type === 'number') {
        var minAttr = prop.min !== undefined ? ' min="' + prop.min + '"' : '';
        var maxAttr = prop.max !== undefined ? ' max="' + prop.max + '"' : '';
        var stepAttr = prop.step !== undefined ? ' step="' + prop.step + '"' : '';
        propHtml.push('<input type="number" class="form-control form-control-sm apaf-prop-input-number"' + minAttr + maxAttr + stepAttr + ' value="' + (curVal !== undefined && curVal !== null ? curVal : '') + '">');
      } else if (type === 'choice' || type === 'enum') {
        propHtml.push('<select class="form-select form-select-sm apaf-prop-input-select">');
        var choices = prop.choices || prop.values || [];
        var hasMatch = false;
        // Empty option: without it the browser displays the first value although the property is undefined,
        // and choosing that value would not trigger any change.
        if (!isReq || curVal === undefined) {
          propHtml.push('<option value=""' + (curVal === undefined ? ' selected' : '') + '>' + localize('@apaf.view.editor.inspector.none', [], '(Aucun / Non défini)') + '</option>');
        }
        for (var c = 0; c < choices.length; c++) {
          var ch = choices[c];
          var chVal = typeof ch === 'object' ? ch.value : ch;
          var chLabel = typeof ch === 'object' ? (ch.label ? localize(ch.label, [], ch.label) : (chVal || '')) : chVal;
          var isSel = String(curVal) === String(chVal);
          if (isSel) hasMatch = true;
          propHtml.push('<option value="' + escapeHtml(chVal) + '"' + (isSel ? ' selected' : '') + '>' + chLabel + '</option>');
        }
        if (!hasMatch && curVal !== undefined) {
          propHtml.push('<option value="' + escapeHtml(curVal) + '" selected>' + escapeHtml(curVal) + '</option>');
        }
        propHtml.push('</select>');
      } else if (type === 'color') {
        var colorVal = curVal || '#000000';
        propHtml.push([
          '<div class="input-group input-group-sm">',
          '  <input type="color" class="form-control form-control-color apaf-prop-input-color" value="' + escapeHtml(colorVal) + '">',
          '  <input type="text" class="form-control apaf-prop-input-color-text" value="' + escapeHtml(curVal || '') + '" placeholder="#RRGGBB">',
          '</div>'
        ].join('\n'));
      } else if (type === 'ref') {
        // Collect candidate node IDs from tree
        var candidateIds = [];
        if (this.model) {
          this.model.walk(function(n) {
            if (n.id && n !== node) {
              candidateIds.push(n.id);
            }
          });
        }
        propHtml.push('<select class="form-select form-select-sm apaf-prop-input-ref">');
        propHtml.push('<option value="">' + localize('@apaf.view.editor.inspector.none', [], '(Aucun / Non défini)') + '</option>');
        for (var ci = 0; ci < candidateIds.length; ci++) {
          var candId = candidateIds[ci];
          propHtml.push('<option value="' + escapeHtml(candId) + '"' + (curVal === candId ? ' selected' : '') + '>#' + escapeHtml(candId) + '</option>');
        }
        propHtml.push('</select>');
      } else if (type === 'array' || type === 'object') {
        var valStr = typeof curVal === 'object' ? JSON.stringify(curVal, null, 2) : (curVal || '');
        propHtml.push('<textarea class="form-control form-control-sm font-monospace apaf-prop-input-json" rows="3" spellcheck="false">' + escapeHtml(valStr) + '</textarea>');
      } else {
        // Default: string / text
        var strVal = curVal !== undefined && curVal !== null ? String(curVal) : '';
        if (prop.emptyIsValue) {
          propHtml.push([
            '<div class="input-group input-group-sm">',
            '  <input type="text" class="form-control apaf-prop-input-text" value="' + escapeHtml(strVal) + '" placeholder="' + (curVal === '' ? '<vide>' : '<non défini>') + '">',
            '  <button type="button" class="btn btn-outline-secondary apaf-btn-clear-empty-value" title="' + localize('@apaf.view.editor.inspector.emptyIsValue.clear', [], 'Réinitialiser à non défini (supprimer)') + '">&times;</button>',
            '</div>'
          ].join('\n'));
        } else {
          propHtml.push('<input type="text" class="form-control form-control-sm apaf-prop-input-text" value="' + escapeHtml(strVal) + '">');
        }
      }

      if (propHelp) {
        propHtml.push('<div class="apaf-inspector-prop-help">' + propHelp + '</div>');
      }

      var issues = this.model ? this.model.issuesFor(node) : [];
      var propIssue = issues.find(function(iss){ return iss.property === prop.name; });
      if (propIssue) {
        propHtml.push('<div class="apaf-inspector-prop-error">' + escapeHtml(propIssue.message || propIssue.code) + '</div>');
      }

      propHtml.push('</div>');
      return propHtml.join('\n');
    }

    bindInspectorEvents($container, node) {
      var self = this;

      // Rename Node ID
      $container.find('.apaf-prop-node-id').on('change', function() {
        var newId = $(this).val().trim();
        if (!newId || newId === node.id) return;
        try {
          self.model.renameNode(node, newId);
          $container.find('.apaf-id-error').text('');
        } catch (err) {
          $container.find('.apaf-id-error').text(err.message || String(err));
          $(this).val(node.id);
        }
      });

      // Span segments click (Exigence 1)
      $container.find('.apaf-span-segment').on('click', function() {
        var spanVal = parseInt($(this).data('span-val'), 10);
        $container.find('.apaf-span-segment').removeClass('active');
        $(this).addClass('active');
        $container.find('.apaf-prop-span-input').val(spanVal);
        var pct = ((spanVal / 12) * 100).toFixed(1);
        $container.find('.apaf-span-pct-badge').text(spanVal + '/12 (' + pct + '%)');
        self.model.setProperty(node, 'span', spanVal, { coalesce: true });
      });

      // Span input change
      $container.find('.apaf-prop-span-input').on('input change', function() {
        var spanVal = parseInt($(this).val(), 10);
        if (isNaN(spanVal) || spanVal < 1) spanVal = 1;
        if (spanVal > 12) spanVal = 12;
        $container.find('.apaf-span-segment').removeClass('active');
        $container.find('.apaf-span-segment[data-span-val="' + spanVal + '"]').addClass('active');
        var pct = ((spanVal / 12) * 100).toFixed(1);
        $container.find('.apaf-span-pct-badge').text(spanVal + '/12 (' + pct + '%)');
        self.model.setProperty(node, 'span', spanVal, { coalesce: true });
      });

      // Offset input change
      $container.find('.apaf-prop-offset-input').on('input change', function() {
        var offsetVal = parseInt($(this).val(), 10);
        if (isNaN(offsetVal) || offsetVal < 0) offsetVal = 0;
        self.model.setProperty(node, 'offset', offsetVal, { coalesce: true });
      });

      // Target node direct properties (height, class, style)
      $container.find('.apaf-prop-target-node').on('input', function() {
        var propName = $(this).data('prop-name');
        var val = $(this).val();
        if (propName === 'height' && val !== '') val = parseInt(val, 10);
        self.model.setProperty(node, propName, val, { coalesce: true });
      }).on('change blur', function() {
        self.refreshInspector();
        self.refreshPalette();
      });

      // Slot Manager: Add slot / tab
      $container.find('.apaf-btn-add-slot').on('click', function() {
        var desc = self.registry.findForNode(node);
        var propSlotName = desc.slots.property || desc.slots.propertyName || 'tabs';
        var tabs = (node.configuration && node.configuration[propSlotName]) ? JSON.parse(JSON.stringify(node.configuration[propSlotName])) : [];
        var newKey = 'tab' + (tabs.length + 1);
        var newLabel = 'Tab ' + (tabs.length + 1);
        tabs.push({ id: newKey, label: newLabel });
        self.model.setProperty(node, propSlotName, tabs);
      });

      // Slot Manager: Rename slot label
      $container.find('.apaf-slot-label-input').on('change', function() {
        var slotIdx = $(this).closest('.apaf-slot-manager-item').data('slot-index');
        var desc = self.registry.findForNode(node);
        var propSlotName = desc.slots.property || desc.slots.propertyName || 'tabs';
        var tabs = JSON.parse(JSON.stringify(node.configuration[propSlotName]));
        tabs[slotIdx].label = $(this).val();
        self.model.setProperty(node, propSlotName, tabs, { coalesce: true });
      });

      // Slot Manager: Remove slot / tab (with content check and modal dialog!)
      $container.find('.apaf-btn-remove-slot').on('click', function() {
        var $item = $(this).closest('.apaf-slot-manager-item');
        var slotKey = $item.data('slot-key');
        var slotIdx = $item.data('slot-index');
        var desc = self.registry.findForNode(node);
        var propSlotName = desc.slots.property || desc.slots.propertyName || 'tabs';

        var content = self.model.getSlotContent(node, slotKey);
        if (content.length > 0) {
          self.showSlotRemovalDialog(node, propSlotName, slotKey, slotIdx, content);
        } else {
          var tabs = JSON.parse(JSON.stringify(node.configuration[propSlotName]));
          tabs.splice(slotIdx, 1);
          self.model.setProperty(node, propSlotName, tabs);
        }
      });

      // Property inputs: text
      $container.find('.apaf-prop-input-text').on('input', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).val();
        self.model.setProperty(node, propName, val, { coalesce: true });
      }).on('blur', function() {
        // Refresh inspector and palette once the user leaves the field (saisie terminée)
        self.refreshInspector();
        self.refreshPalette();
      });

      // Property emptyIsValue clear button
      $container.find('.apaf-btn-clear-empty-value').on('click', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        self.model.setProperty(node, propName, undefined);
      });

      // Property inputs: number
      $container.find('.apaf-prop-input-number').on('input', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).val();
        var num = val === '' ? undefined : Number(val);
        self.model.setProperty(node, propName, num, { coalesce: true });
      }).on('change blur', function() {
        self.refreshInspector();
        self.refreshPalette();
      });

      // Property inputs: bool
      $container.find('.apaf-prop-input-bool').on('change', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).is(':checked');
        $(this).next('label').text(val ? 'Activé' : 'Désactivé');
        self.model.setProperty(node, propName, val);
        // Other properties may depend on this one (visibleWhen)
        self.refreshInspector();
      });

      // Property inputs: select choice & ref
      $container.find('.apaf-prop-input-select, .apaf-prop-input-ref').on('change', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).val();
        if (val === '') val = undefined;
        self.model.setProperty(node, propName, val);
        // Other properties may depend on this one (visibleWhen)
        self.refreshInspector();
      });

      // Property inputs: color
      $container.find('.apaf-prop-input-color').on('input change', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).val();
        $(this).siblings('.apaf-prop-input-color-text').val(val);
        self.model.setProperty(node, propName, val, { coalesce: true });
      });

      $container.find('.apaf-prop-input-color-text').on('input', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var val = $(this).val();
        if (/^#[0-9a-f]{6}$/i.test(val)) {
          $(this).siblings('.apaf-prop-input-color').val(val);
        }
        self.model.setProperty(node, propName, val, { coalesce: true });
      }).on('change blur', function() {
        self.refreshInspector();
        self.refreshPalette();
      });

      // Property inputs: json / array / object
      $container.find('.apaf-prop-input-json').on('change', function() {
        var propName = $(this).closest('.apaf-inspector-prop-row').data('prop-name');
        var txt = $(this).val().trim();
        if (!txt) {
          self.model.setProperty(node, propName, undefined);
        } else {
          try {
            var obj = JSON.parse(txt);
            self.model.setProperty(node, propName, obj);
          } catch (e) {
            console.error('Invalid JSON property:', e);
          }
        }
      });
    }

    showSlotRemovalDialog(node, propSlotName, slotKey, slotIdx, content) {
      var self = this;
      var $host = $(this.container).find('.apaf-editor-modal-host');

      var tabs = node.configuration[propSlotName] || [];
      var otherTabs = tabs.filter(function(t) {
        var k = t.id || t.key || t.name;
        return k !== slotKey;
      });

      var targetOptionsHtml = [];
      for (var o = 0; o < otherTabs.length; o++) {
        var otKey = otherTabs[o].id || otherTabs[o].key || otherTabs[o].name;
        var otLabel = otherTabs[o].label || otKey;
        targetOptionsHtml.push('<option value="' + escapeHtml(otKey) + '">' + escapeHtml(otLabel) + ' (' + escapeHtml(otKey) + ')</option>');
      }

      var modalHtml = [
        '<div class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5);">',
        '  <div class="modal-dialog">',
        '    <div class="modal-content">',
        '      <div class="modal-header bg-warning bg-opacity-25">',
        '        <h5 class="modal-title">' + localize('@apaf.view.editor.inspector.slots.dialog.title', [], 'Suppression d\'emplacement non vide') + '</h5>',
        '      </div>',
        '      <div class="modal-body">',
        '        <p>' + localize('@apaf.view.editor.inspector.slots.dialog.msg', [slotKey, content.length], 'L\'emplacement "' + slotKey + '" contient ' + content.length + ' \u00e9l\u00e9ment(s). Que souhaitez-vous faire de ce contenu ?') + '</p>',
        (otherTabs.length > 0 ? [
          '        <div class="mb-3">',
          '          <label class="form-label font-weight-bold">Déplacer vers :</label>',
          '          <select class="form-select apaf-target-slot-select">',
          targetOptionsHtml.join('\n'),
          '          </select>',
          '        </div>'
        ].join('\n') : ''),
        '      </div>',
        '      <div class="modal-footer">',
        '        <button type="button" class="btn btn-secondary apaf-slot-modal-cancel">' + localize('@apaf.view.editor.inspector.slots.dialog.cancel', [], 'Annuler') + '</button>',
        '        <button type="button" class="btn btn-danger apaf-slot-modal-delete">' + localize('@apaf.view.editor.inspector.slots.dialog.deleteAndRemove', [], 'Supprimer le contenu et l\'onglet') + '</button>',
        (otherTabs.length > 0 ? '        <button type="button" class="btn btn-primary apaf-slot-modal-move">' + localize('@apaf.view.editor.inspector.slots.dialog.moveAndRemove', [], 'Déplacer le contenu et supprimer') + '</button>' : ''),
        '      </div>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');

      $host.html(modalHtml);

      $host.find('.apaf-slot-modal-cancel').on('click', function() {
        $host.empty();
      });

      // Delete content and tab in one transaction
      $host.find('.apaf-slot-modal-delete').on('click', function() {
        $host.empty();
        self.model.transaction(function() {
          var items = self.model.getSlotContent(node, slotKey);
          for (var i = items.length - 1; i >= 0; i--) {
            self.model.removeNode(items[i]);
          }
          var updatedTabs = JSON.parse(JSON.stringify(node.configuration[propSlotName]));
          updatedTabs.splice(slotIdx, 1);
          self.model.setProperty(node, propSlotName, updatedTabs);
        });
      });

      // Move content and remove tab in one transaction
      $host.find('.apaf-slot-modal-move').on('click', function() {
        var targetSlotKey = $host.find('.apaf-target-slot-select').val();
        $host.empty();
        self.model.transaction(function() {
          var items = self.model.getSlotContent(node, slotKey);
          for (var i = 0; i < items.length; i++) {
            self.model.moveNode(items[i], node, targetSlotKey);
          }
          var updatedTabs = JSON.parse(JSON.stringify(node.configuration[propSlotName]));
          updatedTabs.splice(slotIdx, 1);
          self.model.setProperty(node, propSlotName, updatedTabs);
        });
      });
    }

    /* =========================================================================
     * VALIDATION & LIVE PREVIEW & METADATA
     * ========================================================================= */

    refreshValidation() {
      if (!this.container || !this.model) return;

      var $root = $(this.container);
      var $badge = $root.find('.apaf-validation-status-badge');
      var $text = $root.find('.apaf-validation-summary-text');
      var $list = $root.find('.apaf-validation-issues-list');

      var issues = this.model.validate();
      var errors = issues.filter(function(iss){ return iss.code !== 'unknownType'; });
      var warnings = issues.filter(function(iss){ return iss.code === 'unknownType'; });

      $badge.removeClass('bg-success bg-danger bg-warning text-dark');

      if (issues.length === 0) {
        $badge.addClass('bg-success').html(localize('@apaf.view.editor.validation.valid', [], 'Vue valide'));
        $text.html(localize('@apaf.view.editor.validation.noIssues', [], '0 probl\u00e8me'));
      } else if (errors.length > 0) {
        $badge.addClass('bg-danger').html(localize('@apaf.view.editor.validation.errors', [errors.length], errors.length + ' erreur(s)'));
        $text.html(warnings.length > 0 ? localize('@apaf.view.editor.validation.warnings', [warnings.length], warnings.length + ' avertissement(s)') : '');
      } else {
        $badge.addClass('bg-warning text-dark').html(localize('@apaf.view.editor.validation.warnings', [warnings.length], warnings.length + ' avertissement(s)'));
        $text.html('');
      }

      if (issues.length === 0) {
        $list.html('<div class="text-muted p-2" style="font-size:11px;">' + localize('@apaf.view.editor.validation.noIssues', [], 'Aucune anomalie détectée.') + '</div>');
        return;
      }

      var itemsHtml = [];
      for (var i = 0; i < issues.length; i++) {
        var iss = issues[i];
        var isErr = iss.code !== 'unknownType';
        var sevClass = isErr ? 'severity-error' : 'severity-warning';
        var badgeSeverity = isErr ? '<span class="badge bg-danger me-1">Erreur</span>' : '<span class="badge bg-warning text-dark me-1">Avertissement</span>';
        var pathStr = Array.isArray(iss.path) ? iss.path.join('>') : String(iss.path || 'root');

        itemsHtml.push([
          '<div class="apaf-validation-issue-item ' + sevClass + '" data-issue-path="' + escapeHtml(pathStr) + '" title="' + localize('@apaf.view.editor.validation.goToNode', [], 'Cliquer pour s\u00e9lectionner dans l\'arbre') + '">',
          '  <div>',
          '    ' + badgeSeverity,
          '    <span class="apaf-validation-issue-path">[' + escapeHtml(pathStr) + ']</span>',
          '    <span class="apaf-validation-issue-msg">' + escapeHtml(iss.code + ' : ' + iss.message) + '</span>',
          '  </div>',
          '  <i class="glyphicon glyphicon-chevron-right text-muted" style="font-size:10px;"></i>',
          '</div>'
        ].join('\n'));
      }
      $list.html(itemsHtml.join('\n'));
    }

    selectNodeByPath(path) {
      if (!this.model) return;
      if (!path || path.length === 0) {
        if (this.model.root) {
          this.selectNodeByIdOrIndex(this.model.root.id, 0, null);
        }
        return;
      }
      var targetNode = this.model.getNode(path);
      if (targetNode && targetNode.id) {
        this.selectNodeByIdOrIndex(targetNode.id, undefined, null);
      } else if (targetNode) {
        this.selectedNode = targetNode;
        this.refreshTree();
        this.refreshInspector();
        this.refreshPalette();
      }
    }

    setEditorMode(mode) {
      this.editorMode = mode;
      var $root = $(this.container);
      if (mode === 'preview') {
        $root.find('.apaf-view-editor-panels').hide();
        $root.find('.apaf-editor-preview-workspace').show();
        this.refreshPreview();
      } else {
        this.destroyPreview();
        $root.find('.apaf-editor-preview-workspace').hide();
        $root.find('.apaf-view-editor-panels').show();
        this.refreshTree();
        this.refreshInspector();
      }
    }

    destroyPreview() {
      if (this.previewInstance && typeof this.previewInstance.destroy === 'function') {
        try {
          this.previewInstance.destroy();
        } catch(e) {
          console.error('Error destroying preview instance:', e);
        }
      }
      this.previewInstance = null;
    }

    getPreviewParams() {
      var params = {};
      if (this.container) {
        $(this.container).find('.apaf-preview-params-bar').find('input[data-param-name]').each(function(){
          var pName = $(this).attr('data-param-name');
          var pType = $(this).attr('data-param-type') || 'string';
          var val = $(this).val();
          if (pType === 'number') {
            params[pName] = val === '' ? 0 : Number(val);
          } else if (pType === 'boolean') {
            params[pName] = $(this).is(':checked');
          } else {
            params[pName] = val;
          }
        });
      }
      return params;
    }

    refreshPreview() {
      var self = this;
      if (!this.container || !this.model) return;

      this.destroyPreview();

      var $root = $(this.container);
      var $paramsBar = $root.find('.apaf-preview-params-bar');
      var $canvas = $root.find('.apaf-preview-canvas');

      $canvas.empty();

      var paramsList = (this.model.definition && this.model.definition.params) || [];
      if (paramsList.length > 0) {
        var currentValues = this.getPreviewParams();
        $paramsBar.empty();
        $paramsBar.append('<span class="fw-bold text-secondary me-1" style="font-size:12px;">' + localize('@apaf.view.editor.preview.params', [], 'Paramètres :') + '</span>');
        paramsList.forEach(function(p){
          var pName = p.name || 'param';
          var pLabel = p.label || pName;
          var pType = p.type || 'string';
          var existingVal = typeof currentValues[pName] !== 'undefined' ? currentValues[pName] : (typeof p.defaultValue !== 'undefined' ? p.defaultValue : '');
          var inputHtml = '';
          if (pType === 'boolean') {
            inputHtml = '<div class="form-check form-check-inline mb-0" style="font-size:12px;">' +
              '<input class="form-check-input" type="checkbox" id="preview_param_' + escapeHtml(pName) + '" data-param-name="' + escapeHtml(pName) + '" data-param-type="boolean"' + (existingVal ? ' checked' : '') + '>' +
              '<label class="form-check-label" for="preview_param_' + escapeHtml(pName) + '">' + escapeHtml(pLabel) + '</label>' +
            '</div>';
          } else {
            inputHtml = '<div class="input-group input-group-sm" style="width: auto; max-width: 200px;">' +
              '<span class="input-group-text" style="font-size:11px;">' + escapeHtml(pLabel) + '</span>' +
              '<input type="' + (pType === 'number' ? 'number' : 'text') + '" class="form-control" data-param-name="' + escapeHtml(pName) + '" data-param-type="' + escapeHtml(pType) + '" value="' + escapeHtml(existingVal) + '">' +
            '</div>';
          }
          $paramsBar.append(inputHtml);
        });
      } else {
        $paramsBar.empty();
      }

      var def = this.model.toJSON();
      var previewTargetId = 'editor_preview_host_' + Math.random().toString(36).substring(2, 9);
      $canvas.append('<div id="' + previewTargetId + '" style="min-height:200px;"></div>');

      if (typeof apaf !== 'undefined' && apaf.view && typeof apaf.view.render === 'function') {
        try {
          apaf.view.render('#' + previewTargetId, def, { id: 'live_preview_' + Math.random().toString(36).substring(2, 9), params: this.getPreviewParams() }, function(instance) {
            self.previewInstance = instance;
          });
        } catch(renderErr) {
          console.error('Error rendering live preview in editor:', renderErr);
          $canvas.html('<div class="alert alert-danger m-2">' + localize('@apaf.view.editor.preview.error', [], 'Erreur lors du rendu :') + ' ' + escapeHtml(renderErr.message || String(renderErr)) + '</div>');
        }
      } else {
        $canvas.html('<div class="alert alert-warning m-2">apaf.view.render is not available.</div>');
      }
    }

    openGenerateFromDatatypeDialog(onApply) {
      var self = this;
      var $host = $(this.container).find('.apaf-editor-modal-host');
      if ($host.length === 0) return;

      var currentDatatype = this.view.datatype || '';
      var datatypesList = [];

      var renderDialog = function() {
        var selectedDt = datatypesList.find(function(d){ return d.name === currentDatatype; }) || datatypesList[0] || null;
        var selectedFields = (selectedDt && Array.isArray(selectedDt.fields)) ? selectedDt.fields : [];

        var renderFieldRows = function(fields) {
          if (!fields || fields.length === 0) {
            return '<tr><td colspan="5" class="text-center text-muted py-3">' + localize('@apaf.view.editor.generate.noFields', [], 'Aucun champ dans ce datatype') + '</td></tr>';
          }
          return fields.map(function(f, i) {
            var fType = f.type || 'text';
            var mapped = (self.generator && self.generator.mapFieldType) ? self.generator.mapFieldType(fType) : fType;
            return [
              '<tr>',
              '  <td><code>' + escapeHtml(f.name || '') + '</code></td>',
              '  <td>' + escapeHtml(f.label || f.name || '') + '</td>',
              '  <td><span class="badge bg-secondary">' + escapeHtml(fType) + '</span> &rarr; <span class="badge bg-primary">' + escapeHtml(mapped) + '</span></td>',
              '  <td class="text-center">' + (f.required ? '<span class="text-danger fw-bold">&check;</span>' : '<span class="text-muted">&minus;</span>') + '</td>',
              '  <td class="text-center text-muted" style="font-size:11px;">' + (typeof f.displayIndex !== 'undefined' ? f.displayIndex : (i + 1)) + '</td>',
              '</tr>'
            ].join('\n');
          }).join('\n');
        };

        var dtOptions = datatypesList.map(function(d) {
          var sel = (d.name === currentDatatype) ? ' selected' : '';
          var lbl = d.label ? (d.label + ' (' + d.name + ')') : d.name;
          return '<option value="' + escapeHtml(d.name) + '"' + sel + '>' + escapeHtml(lbl) + '</option>';
        }).join('\n');

        var modalHtml = [
          '<div class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5);">',
          '  <div class="modal-dialog modal-lg">',
          '    <div class="modal-content">',
          '      <div class="modal-header bg-light">',
          '        <h5 class="modal-title"><img src="/uiTools/img/silk/wand.png" style="vertical-align:text-top; width:16px; height:16px;"> ' + localize('@apaf.view.editor.generate.title', [], 'Générer la vue depuis un Datatype') + '</h5>',
          '      </div>',
          '      <div class="modal-body">',
          '        <div class="row g-3 mb-3">',
          '          <div class="col-md-6">',
          '            <label class="form-label fw-bold">' + localize('@apaf.view.editor.generate.selectDatatype', [], 'Datatype source') + ' *</label>',
          '            <select class="form-select form-select-sm sel-datatype">',
          dtOptions,
          '            </select>',
          '          </div>',
          '          <div class="col-md-3">',
          '            <label class="form-label fw-bold">' + localize('@apaf.view.editor.generate.columns', [], 'Mise en page') + '</label>',
          '            <select class="form-select form-select-sm sel-columns">',
          '              <option value="2" selected>' + localize('@apaf.view.editor.generate.cols2', [], '2 colonnes (recommandé)') + '</option>',
          '              <option value="1">' + localize('@apaf.view.editor.generate.cols1', [], '1 colonne (pleine largeur)') + '</option>',
          '              <option value="auto">' + localize('@apaf.view.editor.generate.colsAuto', [], 'Fluide (selon taille)') + '</option>',
          '            </select>',
          '          </div>',
          '          <div class="col-md-3">',
          '            <label class="form-label fw-bold">' + localize('@apaf.view.editor.generate.labelPosition', [], 'Position des libellés') + '</label>',
          '            <select class="form-select form-select-sm sel-label-pos">',
          '              <option value="top" selected>' + localize('@apaf.view.editor.generate.labelTop', [], 'Au-dessus (top)') + '</option>',
          '              <option value="left">' + localize('@apaf.view.editor.generate.labelLeft', [], 'À gauche (left)') + '</option>',
          '              <option value="hidden">' + localize('@apaf.view.editor.generate.labelHidden', [], 'Masqués (hidden)') + '</option>',
          '            </select>',
          '          </div>',
          '        </div>',
          '        <div class="row g-3 mb-3">',
          '          <div class="col-md-6">',
          '            <label class="form-label fw-bold">' + localize('@apaf.view.editor.generate.targetMode', [], 'Mode de génération') + '</label>',
          '            <div class="form-check">',
          '              <input class="form-check-input" type="radio" name="genTargetMode" id="genModeReplace" value="replace" checked>',
          '              <label class="form-check-label" for="genModeReplace">' + localize('@apaf.view.editor.generate.modeReplace', [], 'Remplacer toute la structure de la vue') + '</label>',
          '            </div>',
          '            <div class="form-check">',
          '              <input class="form-check-input" type="radio" name="genTargetMode" id="genModeAddMissing" value="addMissing">',
          '              <label class="form-check-label" for="genModeAddMissing">' + localize('@apaf.view.editor.generate.modeAddMissing', [], 'Ajouter uniquement les champs manquants') + '</label>',
          '            </div>',
          '          </div>',
          '          <div class="col-md-6 d-flex align-items-end">',
          '            <div class="form-check mb-2">',
          '              <input class="form-check-input chk-wrap-form" type="checkbox" id="genWrapForm" checked>',
          '              <label class="form-check-label" for="genWrapForm">' + localize('@apaf.view.editor.generate.wrapForm', [], 'Encapsuler dans un formulaire (grid.Form)') + '</label>',
          '            </div>',
          '          </div>',
          '        </div>',
          '        <div class="d-flex align-items-center justify-content-between mb-2">',
          '          <h6 class="mb-0 fw-bold">' + localize('@apaf.view.editor.generate.fieldsPreview', [], 'Champs du Datatype') + ' (<span class="fields-count">' + selectedFields.length + '</span>)</h6>',
          '        </div>',
          '        <div class="border rounded" style="max-height:200px; overflow-y:auto;">',
          '          <table class="table table-sm table-striped mb-0" style="font-size:12px;">',
          '            <thead><tr>',
          '              <th style="width:25%;">' + localize('@apaf.view.editor.generate.fieldName', [], 'Nom') + '</th>',
          '              <th style="width:30%;">' + localize('@apaf.view.editor.generate.fieldLabel', [], 'Libellé') + '</th>',
          '              <th style="width:25%;">' + localize('@apaf.view.editor.generate.fieldType', [], 'Type') + '</th>',
          '              <th style="width:10%; text-align:center;">' + localize('@apaf.view.editor.generate.fieldRequired', [], 'Requis') + '</th>',
          '              <th style="width:10%; text-align:center;">' + localize('@apaf.view.editor.generate.fieldIndex', [], 'Index') + '</th>',
          '            </tr></thead>',
          '            <tbody class="datatype-fields-body">',
          renderFieldRows(selectedFields),
          '            </tbody>',
          '          </table>',
          '        </div>',
          '      </div>',
          '      <div class="modal-footer">',
          '        <button type="button" class="btn btn-secondary btn-gen-cancel">' + localize('@apaf.view.editor.generate.cancel', [], 'Annuler') + '</button>',
          '        <button type="button" class="btn btn-primary btn-gen-apply"><img src="/uiTools/img/silk/wand.png" style="vertical-align:text-top; width:14px; height:14px;"> ' + localize('@apaf.view.editor.generate.apply', [], 'Générer') + '</button>',
          '      </div>',
          '    </div>',
          '  </div>',
          '</div>'
        ].join('\n');

        $host.html(modalHtml);

        $host.find('.sel-datatype').on('change', function() {
          var chosenName = $(this).val();
          currentDatatype = chosenName;
          var dt = datatypesList.find(function(d){ return d.name === chosenName; });
          var fields = (dt && Array.isArray(dt.fields)) ? dt.fields : [];
          $host.find('.fields-count').text(fields.length);
          $host.find('.datatype-fields-body').html(renderFieldRows(fields));
        });

        $host.find('.btn-gen-cancel').on('click', function() {
          $host.empty();
        });

        $host.find('.btn-gen-apply').on('click', function() {
          var chosenName = $host.find('.sel-datatype').val();
          var dt = datatypesList.find(function(d){ return d.name === chosenName; });
          if (!dt) {
            $host.empty();
            return;
          }

          var columnsVal = $host.find('.sel-columns').val();
          var cols = columnsVal === '1' ? 1 : (columnsVal === 'auto' ? 'auto' : 2);
          var labelPos = $host.find('.sel-label-pos').val() || 'top';
          var targetMode = $host.find('input[name="genTargetMode"]:checked').val() || 'replace';
          var wrapForm = $host.find('.chk-wrap-form').is(':checked');

          var genOptions = {
            columns: cols,
            labelPosition: labelPos,
            wrapInForm: wrapForm,
            formId: 'scope1'
          };

          if (targetMode === 'addMissing') {
            if (self.generator && typeof self.generator.addMissingFields === 'function') {
              var currentDef = self.model.toJSON();
              var updated = self.generator.addMissingFields(dt, currentDef, genOptions);
              if (updated && updated.viewDefinition && updated.viewDefinition.root) {
                self.model.replaceRoot(updated.viewDefinition.root);
              }
            }
          } else {
            if (self.generator && typeof self.generator.generateFromDatatype === 'function') {
              var generated = self.generator.generateFromDatatype(dt, genOptions);
              if (generated && generated.root) {
                self.model.replaceRoot(generated.root);
              }
            }
          }

          self.view.datatype = dt.name;
          $host.empty();

          self.refreshTree();
          self.refreshCanvas();
          if (self.selectedNode) {
            self.selectNode(self.model.root);
          } else {
            self.refreshInspector();
          }

          if (typeof onApply === 'function') {
            onApply(self.view);
          }
        });
      };

      // Load datatypes list from server
      if (typeof apaf !== 'undefined' && typeof apaf.call === 'function') {
        apaf.call({
          method: 'POST',
          uri: '/apaf-datatype/datatype/query',
          payload: { selector: {} }
        }).then(function(res) {
          if (Array.isArray(res)) {
            datatypesList = res;
          } else if (res && Array.isArray(res.rows)) {
            datatypesList = res.rows;
          } else if (res && Array.isArray(res.data)) {
            datatypesList = res.data;
          }
          renderDialog();
        }).onError(function() {
          renderDialog();
        });
      } else {
        renderDialog();
      }
    }

    openMetadataDialog(onApply) {
      var self = this;
      var $host = $(this.container).find('.apaf-editor-modal-host');

      var currentName = this.view.name || '';
      var currentVersion = this.view.version || '1.0.0';
      var currentDesc = this.view.description || '';
      var currentDatatype = this.view.datatype || '';
      var currentParams = (this.model.definition && this.model.definition.params) ? JSON.parse(JSON.stringify(this.model.definition.params)) : [];

      var renderParamRows = function(params) {
        var rows = [];
        for (var i = 0; i < params.length; i++) {
          var p = params[i];
          rows.push([
            '<tr data-param-idx="' + i + '">',
            '  <td><input type="text" class="form-control form-control-sm p-name" value="' + escapeHtml(p.name || '') + '" placeholder="nom"></td>',
            '  <td><input type="text" class="form-control form-control-sm p-label" value="' + escapeHtml(p.label || '') + '" placeholder="Libellé"></td>',
            '  <td>',
            '    <select class="form-select form-select-sm p-type">',
            '      <option value="string"' + (p.type === 'string' ? ' selected' : '') + '>Texte (string)</option>',
            '      <option value="number"' + (p.type === 'number' ? ' selected' : '') + '>Nombre (number)</option>',
            '      <option value="boolean"' + (p.type === 'boolean' ? ' selected' : '') + '>Booléen (boolean)</option>',
            '      <option value="date"' + (p.type === 'date' ? ' selected' : '') + '>Date (date)</option>',
            '      <option value="object"' + (p.type === 'object' ? ' selected' : '') + '>Objet (object)</option>',
            '    </select>',
            '  </td>',
            '  <td><input type="text" class="form-control form-control-sm p-default" value="' + escapeHtml(typeof p.defaultValue !== 'undefined' ? p.defaultValue : '') + '" placeholder="Défaut"></td>',
            '  <td class="text-center"><input type="checkbox" class="form-check-input p-required"' + (p.required ? ' checked' : '') + '></td>',
            '  <td class="text-center"><button type="button" class="btn btn-sm btn-outline-danger btn-delete-param">&times;</button></td>',
            '</tr>'
          ].join('\n'));
        }
        return rows.join('\n');
      };

      var modalHtml = [
        '<div class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5);">',
        '  <div class="modal-dialog modal-lg">',
        '    <div class="modal-content">',
        '      <div class="modal-header bg-light">',
        '        <h5 class="modal-title"><img src="/uiTools/img/silk/cog.png" style="vertical-align:text-top; width:16px; height:16px;"> ' + localize('@apaf.view.editor.metadata.title', [], 'Propriétés et paramètres de la vue') + '</h5>',
        '      </div>',
        '      <div class="modal-body">',
        '        <div class="row g-2 mb-3">',
        '          <div class="col-md-6">',
        '            <label class="form-label font-weight-bold">' + localize('@apaf.view.editor.metadata.name', [], 'Nom technique') + ' *</label>',
        '            <input type="text" class="form-control form-control-sm meta-name" value="' + escapeHtml(currentName) + '">',
        '          </div>',
        '          <div class="col-md-3">',
        '            <label class="form-label font-weight-bold">' + localize('@apaf.view.editor.metadata.version', [], 'Version') + ' *</label>',
        '            <input type="text" class="form-control form-control-sm meta-version" value="' + escapeHtml(currentVersion) + '">',
        '          </div>',
        '          <div class="col-md-3">',
        '            <label class="form-label">' + localize('@apaf.view.editor.metadata.datatype', [], 'Datatype associé') + '</label>',
        '            <input type="text" class="form-control form-control-sm meta-datatype" value="' + escapeHtml(currentDatatype) + '">',
        '          </div>',
        '        </div>',
        '        <div class="mb-3">',
        '          <label class="form-label">' + localize('@apaf.view.editor.metadata.description', [], 'Description') + '</label>',
        '          <input type="text" class="form-control form-control-sm meta-description" value="' + escapeHtml(currentDesc) + '">',
        '        </div>',
        '        <div class="d-flex align-items-center justify-content-between mb-2">',
        '          <h6 class="mb-0 fw-bold">' + localize('@apaf.view.editor.metadata.params', [], 'Paramètres déclarés de la vue') + '</h6>',
        '          <button type="button" class="btn btn-xs btn-outline-primary btn-add-param">+ ' + localize('@apaf.view.editor.metadata.addParam', [], 'Ajouter un paramètre') + '</button>',
        '        </div>',
        '        <div class="border rounded" style="max-height:220px; overflow-y:auto;">',
        '          <table class="table table-sm table-striped apaf-params-table mb-0">',
        '            <thead><tr>',
        '              <th style="width:25%;">' + localize('@apaf.view.editor.metadata.paramName', [], 'Nom') + '</th>',
        '              <th style="width:25%;">' + localize('@apaf.view.editor.metadata.paramLabel', [], 'Libellé') + '</th>',
        '              <th style="width:20%;">' + localize('@apaf.view.editor.metadata.paramType', [], 'Type') + '</th>',
        '              <th style="width:15%;">' + localize('@apaf.view.editor.metadata.paramDefault', [], 'Défaut') + '</th>',
        '              <th style="width:8%; text-align:center;">' + localize('@apaf.view.editor.metadata.paramRequired', [], 'Requis') + '</th>',
        '              <th style="width:7%;"></th>',
        '            </tr></thead>',
        '            <tbody class="params-table-body">',
        renderParamRows(currentParams),
        '            </tbody>',
        '          </table>',
        '        </div>',
        '      </div>',
        '      <div class="modal-footer">',
        '        <button type="button" class="btn btn-secondary btn-meta-cancel">' + localize('@apaf.view.editor.metadata.cancel', [], 'Annuler') + '</button>',
        '        <button type="button" class="btn btn-primary btn-meta-apply">' + localize('@apaf.view.editor.metadata.save', [], 'Appliquer') + '</button>',
        '      </div>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');

      $host.html(modalHtml);

      var modalParams = currentParams.slice();

      $host.find('.btn-add-param').on('click', function() {
        modalParams.push({
          name: 'param' + (modalParams.length + 1),
          label: 'Paramètre ' + (modalParams.length + 1),
          type: 'string',
          defaultValue: '',
          required: false
        });
        $host.find('.params-table-body').html(renderParamRows(modalParams));
      });

      $host.on('click', '.btn-delete-param', function() {
        var idx = $(this).closest('tr').data('param-idx');
        modalParams.splice(idx, 1);
        $host.find('.params-table-body').html(renderParamRows(modalParams));
      });

      $host.find('.btn-meta-cancel').on('click', function() {
        $host.empty();
      });

      $host.find('.btn-meta-apply').on('click', function() {
        var name = $host.find('.meta-name').val().trim();
        var version = $host.find('.meta-version').val().trim();
        var description = $host.find('.meta-description').val().trim();
        var datatype = $host.find('.meta-datatype').val().trim();

        var collectedParams = [];
        $host.find('.params-table-body tr').each(function() {
          var pName = $(this).find('.p-name').val().trim();
          if (pName) {
            var pLabel = $(this).find('.p-label').val().trim();
            var pType = $(this).find('.p-type').val();
            var pDef = $(this).find('.p-default').val();
            var pReq = $(this).find('.p-required').is(':checked');
            collectedParams.push({
              name: pName,
              label: pLabel || pName,
              type: pType,
              defaultValue: pDef,
              required: pReq
            });
          }
        });

        self.view.name = name || self.view.name;
        self.view.version = version || self.view.version;
        self.view.description = description;
        self.view.datatype = datatype;

        self.model.setParams(collectedParams.length > 0 ? collectedParams : undefined);
        $host.empty();

        if (typeof onApply === 'function') {
          onApply(self.view);
        }
      });
    }

    findNodeById(root, targetId) {
      if (!root || typeof root !== 'object') return null;
      if (root.id === targetId) return root;
      if (Array.isArray(root.children)) {
        for (var i = 0; i < root.children.length; i++) {
          var found = this.findNodeById(root.children[i], targetId);
          if (found) return found;
        }
      }
      if (root.slots && typeof root.slots === 'object') {
        var keys = Object.keys(root.slots);
        for (var k = 0; k < keys.length; k++) {
          var list = root.slots[keys[k]];
          if (Array.isArray(list)) {
            for (var i = 0; i < list.length; i++) {
              var foundInSlot = this.findNodeById(list[i], targetId);
              if (foundInSlot) return foundInSlot;
            }
          }
        }
      }
      return null;
    }

    openWiringDialog(onApply) {
      var self = this;
      var wiringTool = this.wiring || (typeof apaf !== 'undefined' && apaf.view ? apaf.view.wiring : null);
      if (!wiringTool) {
        console.error('Wiring module not loaded');
        return;
      }

      var analysis = wiringTool.analyzeWirings(this.model.root, this.registry);
      var issues = wiringTool.validateWirings(this.model.root, this.registry);

      var modalId = 'wiring_modal_' + Math.random().toString(36).substring(2, 9);
      var modalHtml = [
        '<div id="' + modalId + '" class="modal fade show apaf-wiring-modal" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5); z-index:2050;">',
        '  <div class="modal-dialog modal-xl">',
        '    <div class="modal-content">',
        '      <div class="modal-header bg-light">',
        '        <h5 class="modal-title"><img src="/uiTools/img/silk/connect.png" style="vertical-align:text-top; width:16px; height:16px;"> ' + localize('@apaf.view.editor.wiring.dialogTitle', [], 'Assistant de câblage des événements et liaisons') + '</h5>',
        '      </div>',
        '      <div class="modal-body" style="max-height:550px; overflow-y:auto;">'
      ];

      if (issues.length > 0) {
        modalHtml.push('        <div class="alert alert-warning py-2 mb-3">');
        modalHtml.push('          <div class="fw-bold"><img src="/uiTools/img/silk/error.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.issuesTitle', [], 'Avertissements de liaison :') + '</div>');
        modalHtml.push('          <ul class="mb-0 ps-3 mt-1" style="font-size:12px;">');
        issues.forEach(function(iss) {
          modalHtml.push('            <li><code>' + escapeHtml(iss.nodeId) + '</code>: ' + escapeHtml(iss.message) + '</li>');
        });
        modalHtml.push('          </ul>');
        modalHtml.push('        </div>');
      } else {
        modalHtml.push('        <div class="alert alert-success py-1 mb-3" style="font-size:12px;"><img src="/uiTools/img/silk/accept.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.noIssues', [], 'Toutes les liaisons sont valides.') + '</div>');
      }

      // Tabs header
      modalHtml.push('        <ul class="nav nav-tabs mb-3" role="tablist">');
      modalHtml.push('          <li class="nav-item"><button class="nav-link active" data-bs-toggle="tab" data-bs-target="#' + modalId + '_tab_sel" type="button"><img src="/uiTools/img/silk/application_view_list.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.tabSelection', [], 'Liaisons de sélection') + ' <span class="badge bg-secondary">' + analysis.selectionConsumers.length + '</span></button></li>');
      modalHtml.push('          <li class="nav-item"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#' + modalId + '_tab_mgr" type="button"><img src="/uiTools/img/silk/database_table.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.tabManagers', [], 'Gestionnaires de données') + ' <span class="badge bg-secondary">' + analysis.managerConsumers.length + '</span></button></li>');
      modalHtml.push('          <li class="nav-item"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#' + modalId + '_tab_act" type="button"><img src="/uiTools/img/silk/lightning.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.tabActions', [], 'Actions & Boutons') + ' <span class="badge bg-secondary">' + analysis.actions.length + '</span></button></li>');
      modalHtml.push('          <li class="nav-item"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#' + modalId + '_tab_scp" type="button"><img src="/uiTools/img/silk/application_form.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.tabScopes', [], 'Portées de formulaire') + ' <span class="badge bg-secondary">' + analysis.scopes.length + '</span></button></li>');
      modalHtml.push('        </ul>');

      modalHtml.push('        <div class="tab-content">');

      // Tab 1: Selection Links
      modalHtml.push('          <div class="tab-pane fade show active" id="' + modalId + '_tab_sel">');
      modalHtml.push('            <table class="table table-sm table-striped" style="font-size:12px;">');
      modalHtml.push('              <thead><tr><th>' + localize('@apaf.view.editor.wiring.colTarget', [], 'Composant cible') + '</th><th>' + localize('@apaf.view.editor.wiring.colType', [], 'Type') + '</th><th>' + localize('@apaf.view.editor.wiring.colProvider', [], 'Source de sélection') + '</th></tr></thead>');
      modalHtml.push('              <tbody>');
      if (analysis.selectionConsumers.length === 0) {
        modalHtml.push('                <tr><td colspan="3" class="text-muted text-center py-2">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</td></tr>');
      } else {
        analysis.selectionConsumers.forEach(function(sc) {
          modalHtml.push('                <tr data-node-id="' + escapeHtml(sc.id) + '" data-property="selectionProvider">');
          modalHtml.push('                  <td><code>' + escapeHtml(sc.id) + '</code> <small class="text-muted">(' + escapeHtml(sc.label) + ')</small></td>');
          modalHtml.push('                  <td><span class="badge bg-light text-dark border">' + escapeHtml(sc.type) + '</span></td>');
          modalHtml.push('                  <td><select class="form-select form-select-sm wire-sel-provider">');
          modalHtml.push('                    <option value="">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</option>');
          analysis.providers.forEach(function(prov) {
            if (prov.id !== sc.id) {
              var isSel = (sc.currentProvider === prov.id) ? ' selected' : '';
              modalHtml.push('                    <option value="' + escapeHtml(prov.id) + '"' + isSel + '>' + escapeHtml(prov.id) + ' (' + escapeHtml(prov.type) + ' - ' + escapeHtml(prov.label) + ')</option>');
            }
          });
          modalHtml.push('                  </select></td>');
          modalHtml.push('                </tr>');
        });
      }
      modalHtml.push('              </tbody></table>');
      modalHtml.push('          </div>');

      // Tab 2: Data Managers
      modalHtml.push('          <div class="tab-pane fade" id="' + modalId + '_tab_mgr">');
      modalHtml.push('            <table class="table table-sm table-striped" style="font-size:12px;">');
      modalHtml.push('              <thead><tr><th>' + localize('@apaf.view.editor.wiring.colTarget', [], 'Composant cible') + '</th><th>' + localize('@apaf.view.editor.wiring.colType', [], 'Type') + '</th><th>' + localize('@apaf.view.editor.wiring.colManager', [], 'Gestionnaire') + '</th></tr></thead>');
      modalHtml.push('              <tbody>');
      if (analysis.managerConsumers.length === 0) {
        modalHtml.push('                <tr><td colspan="3" class="text-muted text-center py-2">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</td></tr>');
      } else {
        analysis.managerConsumers.forEach(function(mc) {
          modalHtml.push('                <tr data-node-id="' + escapeHtml(mc.id) + '" data-property="' + escapeHtml(mc.property) + '">');
          modalHtml.push('                  <td><code>' + escapeHtml(mc.id) + '</code> <small class="text-muted">(' + escapeHtml(mc.label) + ')</small></td>');
          modalHtml.push('                  <td><span class="badge bg-light text-dark border">' + escapeHtml(mc.type) + '</span></td>');
          modalHtml.push('                  <td><select class="form-select form-select-sm wire-sel-manager">');
          modalHtml.push('                    <option value="">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</option>');
          analysis.managers.forEach(function(mgr) {
            var isSel = (mc.currentManager === mgr.id) ? ' selected' : '';
            modalHtml.push('                    <option value="' + escapeHtml(mgr.id) + '"' + isSel + '>' + escapeHtml(mgr.id) + ' (' + escapeHtml(mgr.type) + ')</option>');
          });
          modalHtml.push('                  </select></td>');
          modalHtml.push('                </tr>');
        });
      }
      modalHtml.push('              </tbody></table>');
      modalHtml.push('          </div>');

      // Tab 3: Actions & Buttons
      modalHtml.push('          <div class="tab-pane fade" id="' + modalId + '_tab_act">');
      modalHtml.push('            <table class="table table-sm table-striped" style="font-size:12px;">');
      modalHtml.push('              <thead><tr><th>' + localize('@apaf.view.editor.wiring.colTarget', [], 'Composant cible') + '</th><th>' + localize('@apaf.view.editor.wiring.colType', [], 'Type') + '</th><th>' + localize('@apaf.view.editor.wiring.colActionId', [], 'Identifiant d\'action') + '</th></tr></thead>');
      modalHtml.push('              <tbody>');
      if (analysis.actions.length === 0) {
        modalHtml.push('                <tr><td colspan="3" class="text-muted text-center py-2">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</td></tr>');
      } else {
        analysis.actions.forEach(function(act) {
          modalHtml.push('                <tr data-node-id="' + escapeHtml(act.id) + '" data-property="actionId">');
          modalHtml.push('                  <td><code>' + escapeHtml(act.id) + '</code> <small class="text-muted">(' + escapeHtml(act.label) + ')</small></td>');
          modalHtml.push('                  <td><span class="badge bg-light text-dark border">' + escapeHtml(act.type) + '</span></td>');
          modalHtml.push('                  <td><input type="text" class="form-control form-control-sm wire-input-action font-monospace" value="' + escapeHtml(act.actionId) + '"></td>');
          modalHtml.push('                </tr>');
        });
      }
      modalHtml.push('              </tbody></table>');
      modalHtml.push('          </div>');

      // Tab 4: Form Scopes
      modalHtml.push('          <div class="tab-pane fade" id="' + modalId + '_tab_scp">');
      if (analysis.scopes.length === 0) {
        modalHtml.push('            <p class="text-muted">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun)') + '</p>');
      } else {
        analysis.scopes.forEach(function(scp) {
          modalHtml.push('            <div class="card mb-2">');
          modalHtml.push('              <div class="card-header py-1 bg-light d-flex justify-content-between align-items-center">');
          modalHtml.push('                <span><strong>' + escapeHtml(scp.id) + '</strong> <span class="badge bg-secondary ms-1">grid.Form</span></span>');
          modalHtml.push('                <small class="text-muted">' + (scp.selectionProvider ? ('provider: <code>' + escapeHtml(scp.selectionProvider) + '</code>') : 'standalone') + '</small>');
          modalHtml.push('              </div>');
          modalHtml.push('              <div class="card-body p-2">');
          if (scp.fields.length === 0) {
            modalHtml.push('                <small class="text-muted">' + localize('@apaf.view.editor.wiring.none', [], '(Aucun champ)') + '</small>');
          } else {
            modalHtml.push('                <div class="d-flex flex-wrap gap-1">');
            scp.fields.forEach(function(fld) {
              modalHtml.push('                  <span class="badge bg-light text-dark border"><code>' + escapeHtml(fld.name) + '</code> (' + escapeHtml(fld.fieldType) + ')</span>');
            });
            modalHtml.push('                </div>');
          }
          modalHtml.push('              </div></div>');
        });
      }
      modalHtml.push('          </div>');

      modalHtml.push('        </div>'); // end tab-content
      modalHtml.push('      </div>'); // end modal-body

      modalHtml.push('      <div class="modal-footer">');
      modalHtml.push('        <button type="button" class="btn btn-sm btn-secondary btn-wiring-cancel">' + localize('@apaf.view.editor.wiring.cancel', [], 'Fermer') + '</button>');
      modalHtml.push('        <button type="button" class="btn btn-sm btn-primary btn-wiring-apply"><img src="/uiTools/img/silk/accept.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.wiring.apply', [], 'Appliquer le câblage') + '</button>');
      modalHtml.push('      </div>');
      modalHtml.push('    </div></div></div>');

      var $modal = $(modalHtml.join('\n')).appendTo('body');

      $modal.find('.btn-wiring-cancel').on('click', function() {
        $modal.remove();
      });

      $modal.find('.btn-wiring-apply').on('click', function() {
        var updates = [];

        // Collect selectionProvider updates
        $modal.find('#' + modalId + '_tab_sel tbody tr[data-node-id]').each(function() {
          var nId = $(this).data('node-id');
          var pVal = $(this).find('.wire-sel-provider').val();
          updates.push({ nodeId: nId, property: 'selectionProvider', value: pVal });
        });

        // Collect manager updates
        $modal.find('#' + modalId + '_tab_mgr tbody tr[data-node-id]').each(function() {
          var nId = $(this).data('node-id');
          var prop = $(this).data('property');
          var mVal = $(this).find('.wire-sel-manager').val();
          updates.push({ nodeId: nId, property: prop, value: mVal });
        });

        // Collect actionId updates
        $modal.find('#' + modalId + '_tab_act tbody tr[data-node-id]').each(function() {
          var nId = $(this).data('node-id');
          var aVal = $(this).find('.wire-input-action').val().trim();
          updates.push({ nodeId: nId, property: 'actionId', value: aVal });
        });

        self.model.transaction(function() {
          updates.forEach(function(u) {
            var node = self.findNodeById(self.model.root, u.nodeId);
            if (node) {
              self.model.setProperty(node, u.property, u.value);
            }
          });
        });

        $modal.remove();
        if (typeof onApply === 'function') {
          onApply(self.view);
        }
      });
    }

    openImportDialog(onApply) {
      var self = this;
      var modalId = 'import_modal_' + Math.random().toString(36).substring(2, 9);
      var modalHtml = [
        '<div id="' + modalId + '" class="modal fade show" tabindex="-1" style="display:block; background:rgba(0,0,0,0.5); z-index:2050;">',
        '  <div class="modal-dialog modal-lg">',
        '    <div class="modal-content">',
        '      <div class="modal-header bg-light">',
        '        <h5 class="modal-title"><img src="/uiTools/img/silk/page_white_get.png" style="vertical-align:text-top; width:16px; height:16px;"> ' + localize('@apaf.view.editor.import.dialogTitle', [], 'Importer une définition de vue') + '</h5>',
        '      </div>',
        '      <div class="modal-body">',
        '        <div class="mb-3">',
        '          <label class="form-label fw-bold">' + localize('@apaf.view.editor.import.fileLabel', [], 'Fichier JSON :') + '</label>',
        '          <input type="file" class="form-control form-control-sm import-file-input" accept=".json,application/json">',
        '        </div>',
        '        <div class="mb-3">',
        '          <label class="form-label fw-bold">' + localize('@apaf.view.editor.import.pasteLabel', [], 'Ou coller la définition JSON :') + '</label>',
        '          <textarea class="form-control font-monospace import-paste-area" style="height:220px; font-size:12px;" placeholder="{ &quot;root&quot;: { ... } }"></textarea>',
        '        </div>',
        '        <div class="import-error alert alert-danger py-1" style="display:none; font-size:12px;"></div>',
        '      </div>',
        '      <div class="modal-footer">',
        '        <button type="button" class="btn btn-sm btn-secondary btn-import-cancel">' + localize('@apaf.view.editor.generate.cancel', [], 'Annuler') + '</button>',
        '        <button type="button" class="btn btn-sm btn-primary btn-import-apply"><img src="/uiTools/img/silk/page_white_get.png" style="width:14px; height:14px;"> ' + localize('@apaf.view.editor.import.apply', [], 'Importer') + '</button>',
        '      </div>',
        '    </div></div></div>'
      ].join('\n');

      var $modal = $(modalHtml).appendTo('body');

      $modal.find('.import-file-input').on('change', function(e) {
        var file = e.target.files && e.target.files[0];
        if (file) {
          var reader = new FileReader();
          reader.onload = function(evt) {
            $modal.find('.import-paste-area').val(evt.target.result);
          };
          reader.readAsText(file);
        }
      });

      $modal.find('.btn-import-cancel').on('click', function() {
        $modal.remove();
      });

      $modal.find('.btn-import-apply').on('click', function() {
        var txt = $modal.find('.import-paste-area').val().trim();
        var $err = $modal.find('.import-error');
        if (!txt) {
          $err.text(localize('@apaf.view.editor.import.errorInvalid', [], 'Le contenu fourni n\'est pas une définition de vue valide.')).show();
          return;
        }

        try {
          var parsed = JSON.parse(txt);
          var rootNode = parsed.root || (parsed.type ? parsed : null);
          if (!rootNode || !rootNode.type) {
            $err.text(localize('@apaf.view.editor.import.errorInvalid', [], 'Le contenu fourni n\'est pas une définition de vue valide.')).show();
            return;
          }

          self.model.transaction(function() {
            self.model.replaceRoot(rootNode);
            if (Array.isArray(parsed.params)) {
              self.model.setParams(parsed.params);
            }
          });

          $modal.remove();
          if (typeof onApply === 'function') {
            onApply(self.view);
          }
        } catch(e) {
          $err.text(e.message || String(e)).show();
        }
      });
    }

    exportViewJson() {
      var def = this.model.toJSON();
      var jsonText = JSON.stringify(def, null, 2);
      var viewName = (this.view && this.view.name) ? this.view.name.replace(/[^a-zA-Z0-9_\-\.]/g, '_') : 'view';
      var viewVersion = (this.view && this.view.version) ? this.view.version : '1.0.0';
      var filename = 'view_' + viewName + '_v' + viewVersion + '.json';

      if (typeof Blob !== 'undefined' && typeof document !== 'undefined') {
        var blob = new Blob([jsonText], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    }

    /* =========================================================================
     * PUBLIC API
     * ========================================================================= */

    getDefinition() {
      return this.model ? this.model.toJSON() : (this.view ? this.view.definition : null);
    }

    validate() {
      return this.model ? this.model.validate() : [];
    }

    destroy() {
      this.destroyPreview();
      this.finishResize(false);
      if (typeof this.unsubscribeModel === 'function') {
        this.unsubscribeModel();
      }
      if (typeof $ !== 'undefined') {
        $(document).off('keydown.apafViewEditor');
      }
      if (this.container) {
        this.container.innerHTML = '';
      }
    }
  }

  return ViewEditor;
});

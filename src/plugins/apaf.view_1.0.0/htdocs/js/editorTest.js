/*
 * editorTest.js - Automated Test Suite for APAF Visual View Editor (Phase 2, Step 10)
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 */

(function(root, factory) {
  if (typeof define === 'function' && define.amd) {
    define(['./apafViewDescriptors', './apafViewEditModel', './apafViewEditor'], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./apafViewDescriptors'), require('./apafViewEditModel'), require('./apafViewEditor'));
  } else {
    root.editorTest = factory(root.apaf.view.descriptors, root.apaf.view.editModel, root.apaf.view.Editor);
  }
})(typeof window !== 'undefined' ? window : globalThis, function(descriptorsModule, editModelModule, EditorClass) {
  'use strict';

  var checksPassed = 0;
  var checksFailed = 0;
  var testLogs = [];

  function log(msg) {
    testLogs.push(msg);
    if (typeof console !== 'undefined') {
      console.log(msg);
    }
  }

  function assert(condition, message) {
    if (condition) {
      checksPassed++;
      log('  [OK] ' + message);
    } else {
      checksFailed++;
      log('  [FAIL] ' + message);
      console.error('Assertion failed: ' + message);
    }
  }

  function loadRegistry(then) {
    var reg = descriptorsModule.create();
    if (typeof window === 'undefined') {
      var fs = require('fs');
      var path = require('path');
      var baseDir = path.resolve(__dirname, '../../descriptors');
      ['base.json', 'layout.json', 'core.json', 'apaf.json', 'fields.json'].forEach(function(f) {
        var p = path.join(baseDir, f);
        if (fs.existsSync(p)) {
          var data = JSON.parse(fs.readFileSync(p, 'utf8'));
          reg.addAll(data, f);
        }
      });
      reg.resolve();
      then(reg);
    } else {
      var files = ['base.json', 'layout.json', 'core.json', 'apaf.json', 'fields.json'];
      var pending = files.length;
      files.forEach(function(f) {
        $.getJSON('/apaf-view-ui/descriptors/' + f, function(data) {
          reg.addAll(data, f);
        }).always(function() {
          pending--;
          if (pending === 0) {
            reg.resolve();
            then(reg);
          }
        });
      });
    }
  }

  function runAllTests(containerElement, callback) {
    checksPassed = 0;
    checksFailed = 0;
    testLogs = [];

    if (typeof window !== 'undefined') {
      window.confirm = function() { return true; };
      window.alert = function(msg) { log('  [ALERT] ' + msg); };
    }

    log('=== Starting APAF View Editor Automated Test Suite ===');

    loadRegistry(function(reg) {
      executeTests(reg, containerElement, callback);
    });
  }

  function executeTests(reg, containerElement, callback) {
    try {
      assert(reg !== null, 'Descriptor Registry created');
      assert(reg.categories().length >= 5, 'Descriptor Registry resolved with >= 5 categories (' + reg.categories().join(', ') + ')');

    var sampleDefinition = {
      params: [],
      root: {
        id: 'rootRow',
        type: 'grid.Row',
        children: [
          {
            id: 'cell1',
            type: 'grid.Cell',
            span: 6,
            children: [
              {
                id: 'myCard',
                type: 'Card',
                configuration: {
                  label: 'User Info'
                },
                slots: {
                  content: [
                    {
                      id: 'userNameField',
                      type: 'apaf.Field',
                      fieldType: 'text',
                      name: 'userName',
                      configuration: {
                        label: 'User Name',
                        required: true
                      }
                    }
                  ]
                }
              }
            ]
          },
          {
            id: 'cell2',
            type: 'grid.Cell',
            span: 6,
            children: [
              {
                id: 'myTabPane',
                type: 'TabPane',
                configuration: {
                  tabs: [
                    { id: 'tab1', label: 'Main Tab' },
                    { id: 'tab2', label: 'Extra Tab' }
                  ]
                },
                slots: {
                  tab1: [
                    {
                      id: 'emailField',
                      type: 'apaf.Field',
                      fieldType: 'text',
                      name: 'email',
                      configuration: {
                        label: 'Email'
                      }
                    }
                  ],
                  tab2: []
                }
              }
            ]
          }
        ]
      }
    };

    var model = editModelModule.create(reg, sampleDefinition);
    assert(model !== null, 'EditModel created from sample definition');
    assert(model.root.id === 'rootRow', 'EditModel root is rootRow');

    if (containerElement && typeof $ !== 'undefined') {
      var editor = new EditorClass(containerElement, {
        registry: reg,
        model: model,
        view: { name: 'test.view', version: '1.0.0', definition: sampleDefinition }
      });

      assert(editor !== null, 'ViewEditor instantiated successfully in DOM');

      // 1. Check Panels Rendering
      var $container = $(containerElement);
      assert($container.find('.apaf-palette-panel').length === 1, 'Palette panel rendered');
      assert($container.find('.apaf-tree-panel').length === 1, 'Tree panel rendered');
      assert($container.find('.apaf-inspector-panel').length === 1, 'Inspector panel rendered');

      // 2. Check Palette contents & Search
      var $paletteItems = $container.find('.apaf-palette-item');
      assert($paletteItems.length > 0, 'Palette contains items (' + $paletteItems.length + ' found)');

      var $searchInput = $container.find('.apaf-palette-search-input');
      $searchInput.val('button').trigger('input');
      var $filteredItems = $container.find('.apaf-palette-item');
      assert($filteredItems.length >= 1, 'Palette search for "button" returns results');

      $container.find('.apaf-palette-search-clear').trigger('click');
      assert($container.find('.apaf-palette-item').length === $paletteItems.length, 'Palette search cleared restores items');

      // 3. Check Tree structure rendering
      var $treeNodes = $container.find('.apaf-tree-node');
      assert($treeNodes.length >= 5, 'Tree displays nodes for root, cells, card, tabpane, fields');

      // 4. Check Node selection & Inspector sync
      editor.selectNodeById('cell1');
      assert(editor.selectedNode && editor.selectedNode.id === 'cell1', 'selectNodeById selects cell1');
      assert($container.find('.apaf-tree-node.selected').length === 1, 'Active node has .selected class in tree');

      // 5. Check 12-segment Span Selector for grid.Cell (Exigence 1)
      var $spanSegments = $container.find('.apaf-span-segment');
      assert($spanSegments.length === 12, 'Span selector renders exactly 12 segments');
      assert($container.find('.apaf-span-segment.active').text() === '6', 'Segment 6 is active for span=6');

      // Click segment 8
      $container.find('.apaf-span-segment[data-span-val="8"]').trigger('click');
      assert(editor.selectedNode.span === 8, 'Clicking span segment 8 updates model node.span to 8');
      assert($container.find('.apaf-span-segment.active').text() === '8', 'Segment 8 is now active');

      // Test undo of span change
      editor.undo();
      assert(editor.selectedNode.span === 6, 'Undo restores cell span to 6');
      assert($container.find('.apaf-span-segment.active').text() === '6', 'Segment 6 is active again after undo');

      editor.redo();
      assert(editor.selectedNode.span === 8, 'Redo sets cell span back to 8');

      // 6. Check Inspector form inputs and Property changes
      editor.selectNodeById('userNameField');
      assert(editor.selectedNode.id === 'userNameField', 'userNameField selected');

      // Change field label
      var $labelInput = $container.find('.apaf-inspector-prop-row[data-prop-name="label"] .apaf-prop-input-text');
      if ($labelInput.length > 0) {
        $labelInput.val('Full User Name').trigger('input');
        assert(reg.getValue(editor.selectedNode, { name: 'label' }) === 'Full User Name', 'Property inspector input updates field label');
        editor.undo();
        assert(reg.getValue(editor.selectedNode, { name: 'label' }) === 'User Name', 'Undo restores field label');
      }

      // 7. Check Node Renaming with reference check
      editor.selectNodeById('myCard');
      var $idInput = $container.find('.apaf-prop-node-id');
      assert($idInput.val() === 'myCard', 'ID input displays myCard');

      $idInput.val('myRenamedCard').trigger('change');
      assert(editor.selectedNode.id === 'myRenamedCard', 'Renaming node updates model id to myRenamedCard');
      editor.undo();
      assert(editor.selectedNode.id === 'myCard', 'Undo restores node id to myCard');

      // 8. Check Slot Manager (TabPane tabs)
      editor.selectNodeById('myTabPane');
      var $slotItems = $container.find('.apaf-slot-manager-item');
      assert($slotItems.length === 2, 'TabPane slots manager displays 2 tabs (tab1, tab2)');

      // Add a new tab
      $container.find('.apaf-btn-add-slot').trigger('click');
      var updatedTabs = editor.selectedNode.configuration.tabs;
      assert(updatedTabs.length === 3, 'Adding tab increases tabs array to 3');
      assert(updatedTabs[2].id === 'tab3', 'New tab key is tab3');

      editor.undo();
      assert(editor.selectedNode.configuration.tabs.length === 2, 'Undo restores tabs count to 2');

      // 9. Check Adding a Node from Palette into a container
      editor.selectNodeById('cell1');
      var initialChildrenCount = editor.selectedNode.children.length;
      editor.addNodeFromDescriptor('Panel');
      assert(editor.selectedNode.type === 'Panel', 'Adding Panel creates and selects new Panel');
      editor.undo();
      editor.selectNodeById('cell1');
      assert(editor.selectedNode.children.length === initialChildrenCount, 'Undo removes the newly added Panel');

      // 10. Check Moving Nodes (Move Up / Move Down)
      editor.selectNodeById('cell2');
      assert($container.find('.apaf-tree-btn-up').prop('disabled') === false, 'cell2 can move up');
      editor.moveUpSelectedNode();
      assert(model.root.children[0].id === 'cell2', 'cell2 moved up becomes first child of rootRow');
      editor.undo();
      assert(model.root.children[0].id === 'cell1', 'Undo restores cell1 as first child of rootRow');

      // 11. Check Deleting Node & Dialog with External References
      var findNode = function(id) {
        var found = null;
        model.walk(function(n) { if (n.id === id) found = n; });
        return found;
      };

      // Let's create an external reference: set selectionProvider on a node
      var refNode = model.addNode(model.root.children[0], null, 'grid.Form');
      model.setProperty(refNode, 'selectionProvider', 'myCard');
      assert(model.getExternalReferences(findNode('myCard')).length === 1, 'myCard now has 1 external reference');

      editor.selectNodeById('myCard');
      $container.find('.apaf-tree-btn-delete').trigger('click');
      var $modal = $container.find('.apaf-editor-modal-host .modal');
      assert($modal.length === 1, 'Delete dialog opens when deleting node with external references');

      // Click clean references
      $modal.find('.apaf-modal-btn-clean').trigger('click');
      assert(findNode('myCard') === null, 'myCard was deleted');
      assert(refNode.configuration.selectionProvider === undefined, 'Reference on grid.Form was cleaned automatically');

      editor.undo();
      assert(findNode('myCard') !== null, 'Undo restored myCard');
      assert(refNode.configuration.selectionProvider === 'myCard', 'Undo restored reference on grid.Form');

      // 12. Check Raw JSON mode (replaceNode)
      editor.selectNodeById('myCard');
      $container.find('.apaf-inspector-btn-json').trigger('click');
      assert($container.find('.apaf-raw-json-textarea').length === 1, 'Raw JSON textarea rendered in JSON mode');

      var currentJson = JSON.parse($container.find('.apaf-raw-json-textarea').val());
      currentJson.configuration.label = 'Card Replaced Via JSON';
      $container.find('.apaf-raw-json-textarea').val(JSON.stringify(currentJson));
      $container.find('.apaf-btn-apply-json').trigger('click');

      assert(editor.selectedNode.configuration.label === 'Card Replaced Via JSON', 'replaceNode updated Card via JSON mode');

      editor.undo();
      assert(editor.selectedNode.configuration.label === 'User Info', 'Undo restores Card before JSON replace');

      // 13. Drag and drop and copy / paste (rules: apafViewDnd.js)
      var $tree = $container.find('.apaf-tree-content');
      var treeNodeOf = function(id) { return $tree.find('.apaf-tree-node[data-node-id="' + id + '"]'); };
      var fireDrag = function(type, $el, ratio) {
        var rect = $el[0].getBoundingClientRect();
        var evt = $.Event(type);
        evt.originalEvent = { preventDefault: function() {}, clientY: rect.top + rect.height * (typeof ratio === 'number' ? ratio : 0.5), dataTransfer: { setData: function() {}, effectAllowed: '', dropEffect: '' } };
        $el.trigger(evt);
        return evt;
      };
      var dragNode = function(sourceId, targetSel, ratio) {
        fireDrag('dragstart', treeNodeOf(sourceId));
        var $target = typeof targetSel === 'string' ? $tree.find(targetSel) : targetSel;
        var over = fireDrag('dragover', $target, ratio);
        var accepted = over.isDefaultPrevented();
        var highlighted = $tree.find('.apaf-drop-before, .apaf-drop-after, .apaf-drop-inside').length;
        fireDrag('drop', $target, ratio);
        fireDrag('dragend', $container.find('.apaf-view-editor'));
        return { accepted: accepted, highlighted: highlighted };
      };

      assert($container.find('.apaf-palette-item[draggable="true"]').length === $container.find('.apaf-palette-item').length, 'Every palette item is draggable');
      assert(treeNodeOf('rootRow').attr('draggable') === undefined, 'The root node is not draggable');
      assert(treeNodeOf('cell1').attr('draggable') === 'true', 'Other tree nodes are draggable');

      // 13a. Palette -> a container (inside)
      editor.selectNodeById('rootRow');
      var cell2Children = model.root.children[1].children.length;
      fireDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="Panel"]'));
      var overCell2 = fireDrag('dragover', treeNodeOf('cell2'), 0.5);
      assert(overCell2.isDefaultPrevented(), 'Dragging a Panel over the middle of a Cell is accepted');
      assert(treeNodeOf('cell2').hasClass('apaf-drop-inside'), 'The Cell shows the "inside" drop indicator');
      fireDrag('drop', treeNodeOf('cell2'), 0.5);
      fireDrag('dragend', $container.find('.apaf-view-editor'));
      assert(model.root.children[1].children.length === cell2Children + 1, 'Dropping a palette Panel on a Cell adds it to the Cell');
      assert(editor.selectedNode.type === 'Panel', 'The dropped Panel is selected');
      assert($tree.find('.apaf-drop-before, .apaf-drop-after, .apaf-drop-inside').length === 0, 'No drop indicator remains after the drop');
      editor.undo();
      assert(model.root.children[1].children.length === cell2Children, 'The palette drop is one undo step');

      // 13b. Palette -> refused target (a Card cannot go into the Row)
      fireDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="Card"]'));
      var overRoot = fireDrag('dragover', treeNodeOf('rootRow'), 0.5);
      assert(!overRoot.isDefaultPrevented(), 'Dragging a Card over the Row is refused');
      assert($tree.find('.apaf-drop-before, .apaf-drop-after, .apaf-drop-inside').length === 0, 'A refused target shows no indicator');
      fireDrag('dragend', $container.find('.apaf-view-editor'));

      // 13c. Palette -> sibling zones: a Cell dropped on the top of another Cell lands before it
      fireDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="grid.Cell"]'));
      var overTop = fireDrag('dragover', treeNodeOf('cell1'), 0.05);
      assert(overTop.isDefaultPrevented() && treeNodeOf('cell1').hasClass('apaf-drop-before'), 'Top of a Cell shows the "before" indicator for a Cell');
      fireDrag('drop', treeNodeOf('cell1'), 0.05);
      fireDrag('dragend', $container.find('.apaf-view-editor'));
      assert(model.root.children.length === 3 && model.root.children[0].id !== 'cell1', 'A palette Cell dropped before cell1 becomes the first cell');
      editor.undo();
      assert(model.root.children.length === 2 && model.root.children[0].id === 'cell1', 'Undo removes the dropped Cell');

      // 13d. Tree -> tree move
      var moved = dragNode('cell2', treeNodeOf('cell1'), 0.05);
      assert(moved.accepted && moved.highlighted === 1, 'Dragging cell2 over the top of cell1 is accepted and highlighted');
      assert(model.root.children[0].id === 'cell2' && model.root.children[1].id === 'cell1', 'Dropping cell2 before cell1 reorders the cells');
      editor.undo();
      assert(model.root.children[0].id === 'cell1' && model.root.children[1].id === 'cell2', 'The move is one undo step');

      var noop = dragNode('cell1', treeNodeOf('cell2'), 0.05);
      assert(!noop.accepted, 'Dropping a node where it already is is refused (no-op)');
      assert(model.root.children[0].id === 'cell1', 'A no-op drop changes nothing');

      var cycle = fireDrag('dragstart', treeNodeOf('cell1'));
      var overOwn = fireDrag('dragover', treeNodeOf('myCard'), 0.5);
      assert(!overOwn.isDefaultPrevented(), 'A Cell cannot be dropped into its own Card');
      fireDrag('dragend', $container.find('.apaf-view-editor'));

      // 13e. Move a Field into a tab slot of a TabPane (slot placeholder / label)
      var fieldTarget = dragNode('userNameField', $tree.find('.apaf-tree-slot-placeholder[data-slot-key="tab2"]'));
      assert(fieldTarget.accepted && fieldTarget.highlighted === 1, 'The empty slot line "tab2" accepts a Field');
      var tabPane = findNode('myTabPane');
      assert(tabPane.slots.tab2.length === 1 && tabPane.slots.tab2[0].id === 'userNameField', 'The Field moved into slot tab2');
      assert(findNode('myCard').slots.content.length === 0, 'The Field left the Card content');
      editor.undo();
      assert(tabPane.slots.tab2.length === 0 && findNode('myCard').slots.content.length === 1, 'Undo moves the Field back');

      // 13f. Copy / paste / duplicate through the toolbar
      var noDuplicateId = function() { return !model.validate().some(function(i) { return i.code === 'duplicateId'; }); };
      editor.dnd.clearClipboard();
      editor.selectNodeById('myCard');
      assert($container.find('.apaf-tree-btn-paste').prop('disabled') === true, 'Paste is disabled while the clipboard is empty');
      assert($container.find('.apaf-tree-btn-copy').prop('disabled') === false, 'Copy is enabled with a selection');
      $container.find('.apaf-tree-btn-copy').trigger('click');
      assert(editor.dnd.hasClipboard(), 'Copy fills the clipboard');
      editor.selectNodeById('cell2');
      assert($container.find('.apaf-tree-btn-paste').prop('disabled') === false, 'Paste is enabled for a container that accepts the copy');
      var cell2Before = findNode('cell2').children.length;
      $container.find('.apaf-tree-btn-paste').trigger('click');
      assert(findNode('cell2').children.length === cell2Before + 1, 'Paste adds the copy into cell2');
      assert(editor.selectedNode.type === 'Card' && editor.selectedNode.id !== 'myCard', 'The pasted Card is selected with a new id (' + editor.selectedNode.id + ')');
      assert(noDuplicateId(), 'Paste keeps the ids unique');
      editor.undo();
      assert(findNode('cell2').children.length === cell2Before, 'Paste is one undo step');

      editor.selectNodeById('cell1');
      var rootChildren = model.root.children.length;
      $container.find('.apaf-tree-btn-duplicate').trigger('click');
      assert(model.root.children.length === rootChildren + 1 && model.root.children[1].type === 'grid.Cell', 'Duplicate inserts a copy of the Cell right after it');
      assert(noDuplicateId(), 'Duplicate keeps the ids unique');
      editor.undo();
      assert(model.root.children.length === rootChildren, 'Duplicate is one undo step');

      editor.selectNodeById('rootRow');
      assert($container.find('.apaf-tree-btn-duplicate').prop('disabled') === true, 'The root cannot be duplicated');
      editor.dnd.clearClipboard();
      // 13g. Dependent properties (visibleWhen): choosing a renderer type reveals its parameters
      $container.find('.apaf-inspector-btn-form').trigger('click');
      editor.selectNodeById('cell2');
      var cell2Count = findNode('cell2').children.length;
      editor.addNodeFromDescriptor('SelectionList');
      assert(editor.selectedNode.type === 'SelectionList', 'A SelectionList is added and selected');
      var rowOf = function(name) { return $container.find('.apaf-inspector-prop-row[data-prop-name="' + name + '"]'); };
      assert(rowOf('renderer.type').length === 1 && rowOf('renderer.processor').length === 0, 'The renderer processor is hidden while no renderer type is chosen');
      assert(rowOf('renderer.type').find('select option[value=""]').length === 1 && rowOf('renderer.type').find('select').val() === '', 'The renderer type shows an empty choice when undefined');
      rowOf('renderer.type').find('select').val('FieldItemRenderer').trigger('change');
      assert(editor.selectedNode.configuration.renderer.type === 'FieldItemRenderer', 'Choosing a renderer type sets it');
      assert(rowOf('renderer.processor').length === 1 && rowOf('renderer.field').length === 1, 'The renderer parameters appear once the type is chosen');
      rowOf('renderer.processor').find('.apaf-prop-input-text').val("'<b>'+@.name+'</b>'").trigger('input');
      assert(editor.selectedNode.configuration.renderer.processor === "'<b>'+@.name+'</b>'", 'The renderer processor is typed in the inspector');
      rowOf('sorter.type').find('select').val('FieldItemSorter').trigger('change');
      rowOf('sorter.field').find('.apaf-prop-input-text').val('name').trigger('input');
      assert(editor.selectedNode.configuration.sorter.type === 'FieldItemSorter' && editor.selectedNode.configuration.sorter.field === 'name', 'The sorter is configured in the inspector');
      rowOf('constraints.height.processor').find('.apaf-prop-input-text').val("$('#workArea').height()-40").trigger('input');
      assert(editor.selectedNode.configuration.constraints.height.processor === "$('#workArea').height()-40", 'The height constraint is typed in the inspector');
      rowOf('renderer.type').find('select').val('').trigger('change');
      assert(rowOf('renderer.processor').length === 0, 'Clearing the renderer type hides its parameters again');
      while (findNode('cell2').children.length > cell2Count) { editor.undo(); }
      assert(findNode('cell2').children.length === cell2Count && noDuplicateId(), 'The test SelectionList is removed by undo');

      // 14. Design canvas (centre panel) and column resize by dragging
      // the previous sections leave cell1 at span 8 (a redo): start from the 6 / 6 layout of the sample
      model.setProperty(model.root.children[0], 'span', 6);
      model.markSaved(); // a set right after a saved state does not merge into the previous one (coalesce)
      assert(model.root.children[0].span === 6 && model.root.children[1].span === 6, 'The canvas tests start from the 6 / 6 layout');
      var $canvas = $container.find('.apaf-canvas-view');
      assert($canvas.length === 1 && !$canvas.is(':visible'), 'The canvas exists and is hidden while the tree is shown');
      $container.find('.apaf-center-btn-canvas').trigger('click');
      assert(editor.centerMode === 'canvas' && $canvas.is(':visible') && !$tree.is(':visible'), 'The Canvas button shows the canvas and hides the tree');
      var cvNode = function(id) { return $canvas.find('.apaf-canvas-node').filter(function() { return editor.canvasIndex[$(this).attr('data-cidx')].id === id; }); };
      assert(cvNode('cell1').length === 1 && cvNode('cell1').hasClass('col-6'), 'Cell1 is drawn with its Bootstrap column class (col-6)');
      assert(cvNode('rootRow').find('.apaf-canvas-usage-badge').text() === '12/12', 'The row shows the columns it uses (12/12)');
      assert(cvNode('myCard').length === 1 && cvNode('userNameField').length === 1, 'Nested components (Card, Field) are drawn');
      assert(cvNode('userNameField').find('input[disabled]').length === 1, 'A text Field is drawn as a disabled input');
      assert($canvas.find('.apaf-canvas-slot[data-slot-key="tab2"]').length === 1, 'The slots of a TabPane are drawn');
      assert($canvas.find('.apaf-canvas-node').length === editor.canvasIndex.length, 'Every drawn node is in the lookup table');

      // selection
      cvNode('cell2').trigger('click');
      assert(editor.selectedNode.id === 'cell2' && cvNode('cell2').hasClass('selected'), 'Clicking a cell selects it in the canvas');
      cvNode('emailField').trigger('click');
      assert(editor.selectedNode.id === 'emailField', 'Clicking a field selects the innermost node, not its cell');
      assert($container.find('.apaf-inspector-content').find('[data-prop-name="label"], .apaf-inspector-prop-row').length > 0, 'The inspector follows the canvas selection');

      // the canvas follows the model (inspector change, undo)
      editor.selectNodeById('cell1');
      $container.find('.apaf-span-segment[data-span-val="4"]').trigger('click');
      assert(model.root.children[0].span === 4 && cvNode('cell1').hasClass('col-4') && !cvNode('cell1').hasClass('col-6'), 'A span set in the inspector redraws the cell');
      editor.undo();
      assert(model.root.children[0].span === 6 && cvNode('cell1').hasClass('col-6'), 'Undo redraws the cell at its previous width');

      // resize by dragging the handle (mousedown, mousemove, mouseup on the document): the row measures 1000 px here
      var $row = cvNode('rootRow').find('> .apaf-canvas-children');
      var rowWidth = $row[0].getBoundingClientRect().width;
      var colWidth = rowWidth / 12;
      var mouse = function(type, x, target) {
        var e = $.Event(type);
        e.clientX = x;
        e.which = 1;
        $(target || document).trigger(e);
      };
      var handle = cvNode('cell1').find('> .apaf-canvas-resize-handle');
      assert(handle.length === 1, 'A cell has a resize handle');
      mouse('mousedown', 100, handle);
      assert(!!editor.resizing && cvNode('cell1').hasClass('apaf-resizing'), 'Pressing the handle starts a resize gesture');
      mouse('mousemove', 100 + colWidth * 2, document);
      assert(cvNode('cell1').hasClass('col-8') && cvNode('cell1').find('> .apaf-canvas-header .apaf-canvas-span-badge').text() === '8/12', 'Dragging right widens the cell live (8/12)');
      assert(model.root.children[0].span === 6, 'The model does not change during the gesture');
      mouse('mousemove', 100 - colWidth * 3, document);
      assert(cvNode('cell1').hasClass('col-3') && !cvNode('cell1').hasClass('col-8'), 'Dragging left narrows the cell live (3/12)');
      mouse('mouseup', 100 - colWidth * 3, document);
      assert(editor.resizing === null && model.root.children[0].span === 3, 'Releasing the mouse writes span 3 to the model');
      assert(editor.selectedNode.id === 'cell1' && cvNode('cell1').hasClass('col-3'), 'The resized cell is selected and drawn at its new width');
      assert($container.find('.apaf-span-segment.active').attr('data-span-val') === '3', 'The inspector shows the new span');
      assert(cvNode('rootRow').find('.apaf-canvas-usage-badge').text() === '9/12', 'The row usage follows (9/12)');
      editor.undo();
      assert(model.root.children[0].span === 6, 'The whole gesture is one undo step');

      // gesture cancelled with Escape, and a gesture without change
      handle = cvNode('cell1').find('> .apaf-canvas-resize-handle');
      mouse('mousedown', 100, handle);
      mouse('mousemove', 100 + colWidth * 4, document);
      var escape = $.Event('keydown');
      escape.key = 'Escape';
      $(document).trigger(escape);
      assert(editor.resizing === null && model.root.children[0].span === 6 && cvNode('cell1').hasClass('col-6'), 'Escape cancels the resize and restores the width');
      handle = cvNode('cell1').find('> .apaf-canvas-resize-handle');
      mouse('mousedown', 100, handle);
      mouse('mouseup', 100, document);
      assert(model.root.children[0].span === 6 && editor.resizing === null, 'A click on the handle changes nothing');

      // a cell with an offset is bounded by the row
      editor.model.setProperty(model.root.children[1], 'offset', 8);
      handle = cvNode('cell2').find('> .apaf-canvas-resize-handle');
      mouse('mousedown', 100, handle);
      mouse('mousemove', 100 + colWidth * 6, document);
      mouse('mouseup', 100 + colWidth * 6, document);
      assert(model.root.children[1].span === 4, 'A cell with offset 8 cannot be wider than 4 columns');
      editor.undo();
      editor.undo();
      assert(model.root.children[1].span === 6 && model.root.children[1].offset === undefined, 'Undo restores the offset and the span of cell2');

      // drag and drop on the canvas
      var cvDrag = function(type, $el, clientX, clientY, target) {
        var rect = $el[0].getBoundingClientRect();
        var evt = $.Event(type);
        evt.originalEvent = { preventDefault: function() {}, stopPropagation: function() {}, target: (target || $el)[0], clientX: typeof clientX === 'number' ? clientX : rect.left + rect.width / 2, clientY: typeof clientY === 'number' ? clientY : rect.top + rect.height / 2, relatedTarget: null, dataTransfer: { setData: function() {}, effectAllowed: '', dropEffect: '' } };
        $el.trigger(evt);
        return evt;
      };
      var cell2Kids = findNode('cell2').children.length;
      cvDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="Panel"]'));
      var cell2Rect = cvNode('cell2')[0].getBoundingClientRect();
      var overCell2 = cvDrag('dragover', cvNode('cell2'), cell2Rect.left + 5, cell2Rect.bottom - 20, cvNode('cell2'));
      assert(overCell2.isDefaultPrevented() && cvNode('cell2').hasClass('apaf-drop-inside'), 'A palette Panel over the body of a cell is accepted ("inside" indicator on the canvas)');
      cvDrag('drop', cvNode('cell2'), cell2Rect.left + 5, cell2Rect.bottom - 20, cvNode('cell2'));
      cvDrag('dragend', $container.find('.apaf-view-editor'));
      assert(findNode('cell2').children.length === cell2Kids + 1 && editor.selectedNode.type === 'Panel', 'Dropping on the canvas adds the Panel to the cell and selects it');
      assert($canvas.find('.apaf-drop-before, .apaf-drop-after, .apaf-drop-inside').length === 0, 'No drop indicator remains on the canvas');
      editor.undo();
      assert(findNode('cell2').children.length === cell2Kids, 'The canvas drop is one undo step');

      // a Cell dragged on a Cell: the horizontal position decides (left half = before)
      cvDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="grid.Cell"]'));
      var cell1Rect = cvNode('cell1')[0].getBoundingClientRect();
      var overLeft = cvDrag('dragover', cvNode('cell1'), cell1Rect.left + 4, cell1Rect.top + 30, cvNode('cell1'));
      assert(overLeft.isDefaultPrevented() && cvNode('cell1').hasClass('apaf-drop-before'), 'The left edge of a Cell shows the "before" indicator for a Cell');
      cvDrag('drop', cvNode('cell1'), cell1Rect.left + 4, cell1Rect.top + 30, cvNode('cell1'));
      cvDrag('dragend', $container.find('.apaf-view-editor'));
      assert(model.root.children.length === 3 && model.root.children[0].id !== 'cell1', 'A Cell dropped on the left of cell1 becomes the first cell');
      editor.undo();
      assert(model.root.children.length === 2 && model.root.children[0].id === 'cell1', 'Undo removes the dropped Cell');

      // refused target
      cvDrag('dragstart', $container.find('.apaf-palette-item[data-descriptor-id="Card"]'));
      var overRow = cvDrag('dragover', cvNode('rootRow'), undefined, undefined, cvNode('rootRow'));
      assert(!overRow.isDefaultPrevented(), 'A Card over the Row is refused on the canvas');
      cvDrag('dragend', $container.find('.apaf-view-editor'));

      // move a node: drag the header of the Field to the empty tab2 slot
      var tab2 = $canvas.find('.apaf-canvas-slot[data-slot-key="tab2"]');
      cvDrag('dragstart', cvNode('userNameField').find('> .apaf-canvas-header'));
      var overSlot = cvDrag('dragover', tab2, undefined, undefined, tab2);
      assert(overSlot.isDefaultPrevented() && tab2.hasClass('apaf-drop-inside'), 'The empty slot tab2 accepts the Field on the canvas');
      cvDrag('drop', tab2, undefined, undefined, tab2);
      cvDrag('dragend', $container.find('.apaf-view-editor'));
      assert(findNode('myTabPane').slots.tab2.length === 1 && findNode('myTabPane').slots.tab2[0].id === 'userNameField', 'The Field moved into slot tab2 from the canvas');
      editor.undo();
      assert(findNode('myTabPane').slots.tab2.length === 0 && findNode('myCard').slots.content.length === 1, 'Undo moves the Field back');

      // the root is not draggable; copy / paste work from the canvas selection
      assert(cvNode('rootRow').find('> .apaf-canvas-header').attr('draggable') === undefined && cvNode('cell1').find('> .apaf-canvas-header').attr('draggable') === 'true', 'Only the headers of non-root nodes are draggable');
      editor.dnd.clearClipboard();
      cvNode('cell1').trigger('click');
      $container.find('.apaf-tree-btn-duplicate').trigger('click');
      assert(model.root.children.length === 3 && cvNode('rootRow').find('.apaf-canvas-usage-badge').text().indexOf('2') >= 0 && !cvNode('rootRow').find('.apaf-canvas-usage-badge').hasClass('bg-danger'), 'Duplicate redraws the canvas and the row badge shows the wrap (2 lines), without alarm');
      editor.undo();

      // back to the tree
      $container.find('.apaf-center-btn-tree').trigger('click');
      assert(editor.centerMode === 'tree' && $tree.is(':visible') && !$canvas.is(':visible'), 'The Tree button shows the tree again');
      assert($tree.find('.apaf-tree-node').length >= 5, 'The tree is still drawn');

      /* =======================================================================
       * 15. Generation of view from Datatype
       * ======================================================================= */
      log('--- Section 15: Generation from Datatype ---');

      assert(!!editor.generator && typeof editor.generator.generateFromDatatype === 'function', 'Editor has generator module loaded');

      var testDt = {
        name: 'person',
        label: 'Personne',
        fields: [
          { name: 'firstName', label: 'Prénom', type: 'text', required: true, displayIndex: 1 },
          { name: 'lastName', label: 'Nom', type: 'text', required: true, displayIndex: 2 },
          { name: 'age', label: 'Âge', type: 'integer', required: false, displayIndex: 3 },
          { name: 'bio', label: 'Biographie', type: 'textarea', required: false, displayIndex: 4 }
        ]
      };

      // Direct generation check through editor.generator
      var genResult = editor.generator.generateFromDatatype(testDt, { columns: 2 });
      assert(genResult && genResult.root && genResult.root.type === 'grid.Form', 'Generator creates grid.Form root');
      assert(genResult.root.children.length === 3, 'Generator produces 3 rows (2 paired + 1 full-width textarea)');

      // Test openGenerateFromDatatypeDialog
      var modalHost = $container.find('.apaf-editor-modal-host');
      assert(modalHost.length === 1, 'Modal host is present in container');

      var appliedView = null;
      editor.openGenerateFromDatatypeDialog(function(v) { appliedView = v; });

      var $modal = modalHost.find('.modal');
      assert($modal.length === 1, 'Generation dialog is open');
      assert($modal.find('.sel-columns').length === 1, 'Columns selector is present');
      assert($modal.find('.sel-label-pos').length === 1, 'Label position selector is present');
      assert($modal.find('input[name="genTargetMode"]').length === 2, 'Target mode radios are present');

      // Cancel button
      $modal.find('.btn-gen-cancel').trigger('click');
      assert(modalHost.children().length === 0, 'Cancel button closes dialog');

      // Test apply generation via model.replaceRoot
      var beforeGenRoot = model.root;
      model.replaceRoot(genResult.root);
      editor.view.datatype = testDt.name;
      editor.refreshTree();
      assert(model.root.type === 'grid.Form' && editor.view.datatype === 'person', 'Model root replaced with generated view and datatype updated');
      assert($tree.find('.apaf-tree-node[data-node-id="field1"]').length === 1, 'Generated fields appear in the tree');
      editor.undo();
      assert(model.root === beforeGenRoot, 'Undo restores previous view structure');
      editor.redo();
      assert(model.root.type === 'grid.Form', 'Redo restores generated view structure');
      editor.undo();

      // Clean up test editor
      editor.destroy();
      assert($container.children().length === 0, 'Editor destroyed cleanly');
    }
    } catch(err) {
      log('  [FAIL] Uncaught test exception: ' + (err.message || String(err)));
      console.error(err);
      checksFailed++;
    }

    log('=== Test Run Complete: ' + checksPassed + ' passed, ' + checksFailed + ' failed ===');

    if (typeof callback === 'function') {
      callback({
        passed: checksPassed,
        failed: checksFailed,
        logs: testLogs
      });
    }
  }

  return {
    runAllTests: runAllTests
  };
});

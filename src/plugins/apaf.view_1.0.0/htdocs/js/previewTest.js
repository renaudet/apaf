/*
 * previewTest.js - Automated browser test suite for Step 11 (Live Preview & Validation Panel)
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 */

(function(root) {
  'use strict';

  var previewTest = {};

  function assert(condition, message, results) {
    if (condition) {
      results.passed++;
      results.logs.push('[OK] ' + message);
      console.log('[OK] ' + message);
    } else {
      results.failed++;
      results.logs.push('[FAIL] ' + message);
      console.error('[FAIL] ' + message);
    }
  }

  function loadDescriptors(callback) {
    var reg = apaf.view.descriptors.create();
    var files = ['base.json', 'layout.json', 'core.json', 'apaf.json', 'fields.json'];
    var pending = files.length;
    files.forEach(function(f) {
      $.getJSON('/apaf-view-ui/descriptors/' + f, function(data) {
        reg.addAll(data, f);
      }).always(function() {
        pending--;
        if (pending === 0) {
          reg.resolve();
          callback(reg);
        }
      });
    });
  }

  previewTest.runAllTests = function(containerSelector, onComplete) {
    console.log('previewTest.runAllTests started');
    var results = { passed: 0, failed: 0, logs: [] };
    var $container = $(containerSelector);
    $container.empty();

    var runWithInit = function() {
      console.log('runWithInit called');
      if (typeof npaUi !== 'undefined' && typeof npaUi.initialize === 'function' && !npaUi.componentMap) {
        console.log('Calling npaUi.initialize...');
        npaUi.initialize(function() {
          console.log('npaUi.initialize done');
          runAfterNpaUi();
        });
      } else {
        console.log('npaUi already initialized');
        runAfterNpaUi();
      }
    };

    var runAfterNpaUi = function() {
      loadDescriptors(function(registry) {
        assert(registry && registry.list().length > 0, 'Descripteurs chargés et résolus pour le test', results);

      var sampleDef = {
        params: [
          { name: 'customerId', label: 'Client ID', type: 'string', defaultValue: 'CUST-001', required: true },
          { name: 'showDetails', label: 'Afficher détails', type: 'boolean', defaultValue: true }
        ],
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
                  id: 'btnField1',
                  type: 'apaf.Field',
                  fieldType: 'button',
                  configuration: {
                    name: 'submitBtn',
                    label: 'Valider',
                    actionId: 'submit'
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
                  id: 'txtField1',
                  type: 'apaf.Field',
                  fieldType: 'text',
                  configuration: {
                    name: 'clientName',
                    label: 'Nom du client'
                  }
                }
              ]
            }
          ]
        }
      };

      var sampleView = {
        name: 'test.preview.view',
        version: '1.0.0',
        description: 'Vue de test du moteur d\'aperçu',
        datatype: 'customer',
        definition: sampleDef
      };

      var model = apaf.view.editModel.create(registry, sampleDef);
      assert(model && model.root, 'Modèle d\'édition instancié avec arbre et paramètres', results);

      var editor = new apaf.view.Editor(containerSelector, {
        registry: registry,
        model: model,
        view: sampleView
      });

      assert(editor && editor.container, 'Composant ViewEditor instancié dans le DOM', results);

      // --- Test Group 1: Validation Panel rendering & update ---
      var $valPanel = $(containerSelector).find('.apaf-validation-panel');
      assert($valPanel.length > 0, 'Le panneau de validation est rendu dans l\'arbre', results);

      var $valBadge = $valPanel.find('.apaf-validation-status-badge');
      assert($valBadge.hasClass('bg-success'), 'La vue initiale est valide (badge bg-success)', results);

      // Add an invalid node to test validation detection
      var cell1 = model.getNode([0]);
      var invalidNode = {
        id: 'invalidComp',
        type: 'apaf.Field',
        fieldType: 'text',
        configuration: {
          label: 'Champ sans nom'
          // missing required property 'name' for field!
        }
      };
      var addedNode = model.addNode(cell1, null, invalidNode);

      var issues = model.validate();
      assert(issues.length > 0, 'Une anomalie de validation est détectée sur le modèle', results);
      assert($valBadge.hasClass('bg-danger') || $valBadge.hasClass('bg-warning'), 'Le badge de validation reflète l\'anomalie', results);

      // Expand validation panel and check issue list
      $valPanel.find('.apaf-validation-header').trigger('click');
      var $issuesList = $valPanel.find('.apaf-validation-issues-list');
      var $issueItems = $issuesList.find('.apaf-validation-issue-item');
      assert($issueItems.length > 0, 'La liste des problèmes de validation affiche l\'élément détecté', results);

      // Test click on issue item to navigate to node
      $issueItems.first().trigger('click');
      assert(editor.selectedNode && editor.selectedNode.id === 'invalidComp', 'Le clic sur une anomalie sélectionne le composant concerné', results);

      // Remove the invalid node to restore valid state
      model.removeNode(addedNode);
      assert($valBadge.hasClass('bg-success'), 'Le retrait de l\'anomalie restaure l\'état valide', results);

      // --- Test Group 2: Mode switching & Live Preview ---
      assert(editor.editorMode === 'edit', 'L\'éditeur démarre en mode Conception ("edit")', results);
      assert($(containerSelector).find('.apaf-view-editor-panels').is(':visible'), 'Les 3 volets d\'édition sont visibles en mode Conception', results);

      // Switch to preview mode
      editor.setEditorMode('preview');
      assert(editor.editorMode === 'preview', 'L\'éditeur bascule en mode Aperçu ("preview")', results);
      assert(!$(containerSelector).find('.apaf-view-editor-panels').is(':visible'), 'Les volets d\'édition sont masqués en mode Aperçu', results);
      assert($(containerSelector).find('.apaf-editor-preview-workspace').is(':visible'), 'L\'espace de travail d\'aperçu en direct est affiché', results);

      // Check parameter bar rendering in preview workspace
      var $paramsBar = $(containerSelector).find('.apaf-preview-params-bar');
      var $paramInputs = $paramsBar.find('input[data-param-name]');
      assert($paramInputs.length >= 2, 'Les contrôles de saisie des paramètres déclarés sont générés dans la barre d\'aperçu', results);

      var p1 = $paramsBar.find('input[data-param-name="customerId"]');
      assert(p1.length > 0 && p1.val() === 'CUST-001', 'Le paramètre customerId est initialisé avec sa valeur par défaut "CUST-001"', results);

      // Check preview canvas content
      var $canvas = $(containerSelector).find('.apaf-preview-canvas');
      assert($canvas.length > 0, 'La zone de canvas d\'aperçu est présente', results);

      setTimeout(function() {
        assert(editor.previewInstance != null, 'L\'instance apaf.View d\'aperçu en direct a été instanciée', results);
        assert($canvas.find('.apaf-view-container').length > 0 || $canvas.children().length > 0, 'Le contenu de la vue a été rendu dans le canvas d\'aperçu', results);

        // Change a parameter value and refresh preview
        p1.val('CUST-999');
        $(containerSelector).find('.apaf-btn-refresh-preview').trigger('click');

        setTimeout(function() {
          var previewParams = editor.getPreviewParams();
          assert(previewParams && previewParams.customerId === 'CUST-999', 'La modification des paramètres d\'aperçu est prise en compte lors du rafraîchissement', results);

          // Switch back to edit mode
          editor.setEditorMode('edit');
          assert(editor.editorMode === 'edit', 'Retour au mode Conception réussi', results);
          assert(editor.previewInstance === null, 'L\'instance d\'aperçu précédente a été détruite lors du retour en Conception', results);

          // --- Test Group 3: View Metadata & Parameters Dialog ---
          editor.openMetadataDialog(function(updatedView) {
            assert(updatedView && updatedView.name === 'test.preview.renamed', 'Le dialogue de métadonnées applique le nouveau nom', results);
          });

          var $host = $(containerSelector).find('.apaf-editor-modal-host');
          assert($host.find('.modal').length > 0, 'Le modal de métadonnées et paramètres de la vue est ouvert', results);

          // Modify name and add a new parameter
          $host.find('.meta-name').val('test.preview.renamed');
          $host.find('.btn-add-param').trigger('click');
          var $lastRow = $host.find('.params-table-body tr').last();
          $lastRow.find('.p-name').val('newFilter');
          $lastRow.find('.p-label').val('Filtre additionnel');

          // Apply metadata changes
          $host.find('.btn-meta-apply').trigger('click');
          assert(sampleView.name === 'test.preview.renamed', 'Le nom de la vue a été mis à jour dans l\'objet view', results);
          assert(model.definition.params && model.definition.params.length === 3, 'Le modèle contient désormais 3 paramètres après modification', results);

          // --- Test Group 4: Dirty state tracking & markSaved ---
          assert(model.isDirty(), 'Le modèle est marqué comme modifié (isDirty = true)', results);
          model.markSaved();
          assert(!model.isDirty(), 'Le modèle n\'est plus modifié après markSaved (isDirty = false)', results);

          // Clean teardown test
          editor.destroy();
          assert($(containerSelector).children().length === 0, 'L\'éditeur est proprement nettoyé lors de l\'appel à destroy()', results);

          if (typeof onComplete === 'function') {
            onComplete(results);
          }
        }, 300);
      }, 400);
    });
    };

    runWithInit();
  };

  root.previewTest = previewTest;
})(typeof window !== 'undefined' ? window : globalThis);

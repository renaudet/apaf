/*
 * viewEditor.js - main javascript resource for the APAF Visual View Editor Page
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 */

const GLOBAL_CONFIGURATION_FILE = '/resources/json/globalApafConfig.json';
const CARD_ID = 'viewEditorCard';
const TOOLBAR_ID = 'viewEditorToolbar';
const DATA_MANAGER_ID = 'viewManager';
const EMPTY_DIALOG_ID = 'emptyDialog';

var view = null;
var editor = null;
var registry = null;
var model = null;

$(document).ready(function(){
	checkSessionStatus(initializeUi);
});

initializeUi = function(){
	npaUi.loadConfigFrom(GLOBAL_CONFIGURATION_FILE,function(){
		npaUi.initialize(function(){
			npaUi.on('save',saveView);
			npaUi.on('undo',undoAction);
			npaUi.on('redo',redoAction);
			npaUi.on('preview',togglePreview);
			npaUi.on('generate',openGenerateDialog);
			npaUi.on('wiring',openWiringDialog);
			npaUi.on('metadata',openMetadataDialog);
			npaUi.on('import',openImportDialog);
			npaUi.on('export',exportView);
			npaUi.on('viewJson',openViewJsonDialog);
			npaUi.on('backToViews',backToViews);
			// Hook onComponentLoaded only for the first full render cycle.
			// Subsequent calls (triggered by npaUi.render() inside apaf.View sub-components
			// such as Splitter or TabPane) must be no-ops to prevent the editor from
			// being torn down and re-created every time the live preview renders a view.
			npaUi.onComponentLoaded = function(){
				npaUi.onComponentLoaded = function(){}; // disarm after first call
				onComponentLoaded();
			};

			window.addEventListener('beforeunload', function(e){
				if(model && model.isDirty()){
					e.preventDefault();
					e.returnValue = '';
				}
			});
			npaUi.render();
		});
	});
}

onComponentLoaded = function(){
	let viewId = $.urlParam('id') || $.urlParam('viewId');
	loadDescriptors(function(loadedRegistry){
		registry = loadedRegistry;
		if(viewId){
			loadViewRecord(viewId,function(loadedView){
				view = loadedView;
				initEditor();
			});
		}else{
			view = {
				"name": "new.view",
				"version": "1.0.0",
				"description": ""
				// no definition: the model will create a fresh root via createNode
			};
			initEditor();
		}
	});
}

loadDescriptors = function(then){
	let reg = apaf.view.descriptors.create();
	apaf.call({
		"method": "GET",
		"uri": "/apaf-view/descriptors"
	}).then(function(res){
		if(res && res.descriptors && res.descriptors.length > 0){
			reg.addAll(res.descriptors);
			reg.resolve();
			then(reg);
		}else{
			loadDescriptorsFromStaticFiles(reg, then);
		}
	}).onError(function(err){
		loadDescriptorsFromStaticFiles(reg, then);
	});
}

loadDescriptorsFromStaticFiles = function(reg, then){
	let files = ['base.json', 'layout.json', 'core.json', 'apaf.json', 'fields.json'];
	let pending = files.length;
	files.forEach(function(f){
		$.getJSON('/apaf-view-ui/descriptors/' + f, function(data){
			reg.addAll(data, f);
		}).always(function(){
			pending--;
			if(pending === 0){
				reg.resolve();
				then(reg);
			}
		});
	});
}

loadViewRecord = function(viewId,then){
	let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
	if(dataManager){
		dataManager.findByPrimaryKey({id: viewId}).then(function(record){
			then(record);
		}).onError(function(err){
			showError(err.message || String(err));
		});
	}else{
		apaf.call({
			"method": "GET",
			"uri": "/apaf-view/view/" + viewId
		}).then(function(record){
			then(record);
		}).onError(function(err){
			showError(err.message || String(err));
		});
	}
}

initEditor = function(){
	// For saved views: use as-is, but migrate legacy grid.Row roots to grid.Form.
	// For new views: start with a grid.Form root so multiple rows can be added.
	var definition;
	if(view.definition && view.definition.root){
		definition = view.definition;
		// Migrate legacy: if root is grid.Row, wrap it in a grid.Form
		if(definition.root.type === 'grid.Row'){
			definition = JSON.parse(JSON.stringify(definition)); // deep copy
			definition.root = {"type": "grid.Form", "id": "scope1", "children": [definition.root]};
		}
	}else{
		definition = {
			"params": (view.definition && view.definition.params) ? view.definition.params : [],
			"root": {"type": "grid.Form", "id": "scope1", "children": []}
		};
	}

	model = apaf.view.editModel.create(registry, definition);

	refreshStatus();

	editor = new apaf.view.Editor('#editorArea', {
		registry: registry,
		model: model,
		view: view,
		onSave: saveView,
		onChange: onModelChanged,
		onModeChange: function(mode){
			updatePreviewToolbarButton(mode);
		}
	});

	updateToolbarState();
}

onModelChanged = function(){
	updateToolbarState();
	refreshStatus();
}

refreshStatus = function(){
	if(!view) return;
	let dirtyMark = (model && model.isDirty()) ? ' *' : '';
	let statusText = apaf.localize('@apaf.page.view.editor.status', [view.name, view.version], 'Editing: ' + view.name + ' v' + view.version) + dirtyMark;
	setStatus(statusText);
}

updateToolbarState = function(){
	let toolbar = npaUi.getComponent(TOOLBAR_ID);
	if(toolbar && model){
		toolbar.setEnabled('undo', model.canUndo());
		toolbar.setEnabled('redo', model.canRedo());
	}
}

updatePreviewToolbarButton = function(mode){
	let toolbar = npaUi.getComponent(TOOLBAR_ID);
	if(!toolbar) return;
	if(mode === 'preview'){
		toolbar.setSpecificConfig('preview', {
			"label": apaf.localize('@apaf.view.editor.toolbar.edit', [], 'Mode Conception'),
			"icon": "/uiTools/img/silk/layout_edit.png"
		});
	}else{
		toolbar.setSpecificConfig('preview', {
			"label": apaf.localize('@apaf.view.editor.toolbar.preview', [], 'Aperçu en direct'),
			"icon": "/uiTools/img/silk/eye.png"
		});
	}
}

togglePreview = function(){
	if(!editor) return;
	let newMode = editor.editorMode === 'preview' ? 'edit' : 'preview';
	editor.setEditorMode(newMode);
	updatePreviewToolbarButton(newMode);
}

openGenerateDialog = function(){
	if(!editor) return;
	editor.openGenerateFromDatatypeDialog(function(updatedView){
		view = updatedView;
		refreshStatus();
		updateToolbarState();
	});
}

openWiringDialog = function(){
	if(!editor) return;
	editor.openWiringDialog(function(updatedView){
		view = updatedView || view;
		refreshStatus();
		updateToolbarState();
	});
}

openMetadataDialog = function(){
	if(!editor) return;
	editor.openMetadataDialog(function(updatedView){
		view = updatedView;
		refreshStatus();
	});
}

openImportDialog = function(){
	if(!editor) return;
	editor.openImportDialog(function(updatedView){
		view = updatedView || view;
		refreshStatus();
		updateToolbarState();
	});
}

exportView = function(){
	if(!editor) return;
	editor.exportViewJson();
}

setStatus = function(txt){
	let card = npaUi.getComponent(CARD_ID);
	if(card && typeof card.setStatus === 'function'){
		card.setStatus(txt);
	}
}

undoAction = function(){
	if(editor){
		editor.undo();
		updateToolbarState();
	}
}

redoAction = function(){
	if(editor){
		editor.redo();
		updateToolbarState();
	}
}

saveView = function(){
	if(!editor || !model) return;

	let issues = model.validate();
	let blockingErrors = issues.filter(function(iss){ return iss.code !== 'unknownType'; });
	if(blockingErrors.length > 0){
		var errorMsgs = blockingErrors.map(function(iss){ return iss.path + ': ' + iss.code + ' (' + iss.message + ')'; }).join('\n');
		showError(apaf.localize('@apaf.view.editor.save.validationErrors', [blockingErrors.length], 'La vue contient des erreurs de validation :\n' + errorMsgs));
		return;
	}

	view.definition = model.toJSON();
	// Backfill ids on nodes that are missing one (e.g. grid.Row/grid.Cell created before autoId)
	// so saved views are always fully navigable in the editor.
	(function assignMissingIds(node, used){
		if(!node || typeof node !== 'object') return;
		if(typeof node.id === 'undefined' || node.id === null || node.id === ''){
			var d = registry ? registry.findForNode(node) : null;
			if(d){
				var base = d.idBase || d.id.split('.').pop().toLowerCase();
				var candidate = base + '1';
				var n = 1;
				while(used.indexOf(candidate) >= 0){ n++; candidate = base + n; }
				node.id = candidate;
			}
		}
		if(node.id) used.push(node.id);
		if(Array.isArray(node.children)) node.children.forEach(function(c){ assignMissingIds(c, used); });
		if(node.slots && typeof node.slots === 'object'){
			Object.keys(node.slots).forEach(function(k){
				if(Array.isArray(node.slots[k])) node.slots[k].forEach(function(c){ assignMissingIds(c, used); });
			});
		}
	})(view.definition.root, registry ? registry.collectIds(view.definition.root) : []);

	let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
	let savePromise = dataManager ? dataManager.update(view) : apaf.call({
		"method": view.id ? "PUT" : "POST",
		"uri": "/apaf-view/view",
		"payload": view
	});

	savePromise.then(function(savedData){
		view = savedData;
		model.markSaved();
		flash(apaf.localize('@apaf.view.editor.save.success', [view.name, view.version], 'Vue "' + view.name + '" enregistrée avec succès (v' + view.version + ') !'));
		refreshStatus();
		updateToolbarState();
	}).onError(function(err){
		showError(err.message || String(err));
	});
}

openViewJsonDialog = function(){
	if(!editor || !model) return;
	let currentDef = model.toJSON();
	let jsonText = JSON.stringify(currentDef, null, 2);

	let dialog = npaUi.getComponent(EMPTY_DIALOG_ID);
	dialog.setTitle(apaf.localize('@apaf.view.editor.toolbar.viewJson', [], 'Définition JSON de la vue'));
	var bodyHtml = [
		'<div class="p-2">',
		'  <textarea class="form-control font-monospace" style="height:420px; font-size:12px; background:#212529; color:#f8f9fa;" readonly spellcheck="false">' + escapeHtml(jsonText) + '</textarea>',
		'</div>'
	].join('\n');
	dialog.setBody(bodyHtml);
	dialog.open();
}

backToViews = function(){
	if(model && model.isDirty()){
		let msg = apaf.localize('@apaf.view.editor.unsaved.msg', [], 'Vous avez des modifications non enregistrées. Voulez-vous vraiment quitter ?');
		if(!confirm(msg)){
			return;
		}
	}
	window.location.href = '/apaf-view-ui/html/manageViews.html';
}

escapeHtml = function(txt){
	return $('<div />').text(txt).html();
}

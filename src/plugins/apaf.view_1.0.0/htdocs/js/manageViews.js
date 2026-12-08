/*
 * manageViews.js - main javascript resource for the APAF Manage Views page
 * Copyright 2025 Nicolas Renaudet - All rights reserved
 */

const GLOBAL_CONFIGURATION_FILE = '/resources/json/globalApafConfig.json';
const EDIT_FORM_ID = 'editForm';
const JSON_EDITOR_ID = 'jsonEditor';
const ITEM_SELECTION_LIST_ID = 'itemSelectionList';
const DATA_MANAGER_ID = 'viewManager';
const EDITING_TOOLBAR_ID = 'editingToolbar';
const EMPTY_DIALOG_ID = 'emptyDialog';
const TAB_PANE_ID = 'viewTabPane';

var currentView = null;
var managePreviewInstance = null;
var isPreviewTabActive = false;

$(document).ready(function(){
	checkSessionStatus(initializeUi);
});

var viewSelectionHandler = {
	onItemSelected: function(viewRecord){
		currentView = viewRecord;
		let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
		if(toolbar && currentView && currentView.id){
			toolbar.setEnabled('generic1',true);
		}
		if(isPreviewTabActive){
			renderManagePreview();
		}
	}
};

initializeUi = function(){
	npaUi.loadConfigFrom(GLOBAL_CONFIGURATION_FILE,function(){
		npaUi.initialize(function(){
			npaUi.on('insert',initNewRecord);
			npaUi.on('save',saveRecord);
			npaUi.on('delete',deleteRecord);
			npaUi.on('saveJson',saveJson);
			npaUi.on('generic1',openVisualEditor);
			npaUi.registerSelectionListener(ITEM_SELECTION_LIST_ID,viewSelectionHandler);
			npaUi.onComponentLoaded = onUiLoaded;
			npaUi.render();
		});
	});
}

onUiLoaded = function(){
	initializeToolbar();
	initializePreviewTab();
}

initializeToolbar = function(){
	let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
	if(toolbar){
		let label = apaf.localize('@apaf.page.views.action.openEditor',[],'Editeur visuel');
		toolbar.setSpecificConfig('generic1',{"icon": "/uiTools/img/silk/layout_edit.png","label": label});
	}
}

initializePreviewTab = function(){
	let tabPane = npaUi.getComponent(TAB_PANE_ID);
	if(tabPane && typeof tabPane.addTabEventListener === 'function'){
		tabPane.addTabEventListener('preview', function(){
			isPreviewTabActive = true;
			renderManagePreview();
		});
		tabPane.addTabEventListener('form', function(){
			isPreviewTabActive = false;
			destroyManagePreview();
		});
		tabPane.addTabEventListener('json', function(){
			isPreviewTabActive = false;
			destroyManagePreview();
		});
	}

	// Also bind Bootstrap tab event as fallback
	$(document).on('shown.bs.tab', 'button[data-bs-toggle="tab"], a[data-toggle="tab"]', function(e){
		let targetTab = $(e.target).attr('data-bs-target') || $(e.target).attr('href') || '';
		if(targetTab.indexOf('preview') >= 0){
			isPreviewTabActive = true;
			renderManagePreview();
		}else{
			isPreviewTabActive = false;
			destroyManagePreview();
		}
	});

	$('#btnRefreshManagePreview').on('click', function(){
		renderManagePreview();
	});

	let refreshLabel = apaf.localize('@apaf.page.views.preview.refresh', [], 'Rafra\u00eechir');
	$('#lblRefreshManagePreview').html(refreshLabel);
	let emptyLabel = apaf.localize('@apaf.page.views.preview.empty', [], 'S\u00e9lectionnez une vue pour afficher son aper\u00e7u');
	$('#lblEmptyManagePreview').html(emptyLabel);
}

destroyManagePreview = function(){
	if(managePreviewInstance && typeof managePreviewInstance.destroy === 'function'){
		try{
			managePreviewInstance.destroy();
		}catch(e){
			console.error('Error destroying preview instance:', e);
		}
	}
	managePreviewInstance = null;
}

getManagePreviewParams = function(){
	let params = {};
	$('#managePreviewParamsHost').find('input[data-param-name]').each(function(){
		let pName = $(this).attr('data-param-name');
		let pType = $(this).attr('data-param-type') || 'string';
		let val = $(this).val();
		if(pType === 'number'){
			params[pName] = val === '' ? 0 : Number(val);
		}else if(pType === 'boolean'){
			params[pName] = $(this).is(':checked');
		}else{
			params[pName] = val;
		}
	});
	return params;
}

renderManagePreview = function(){
	destroyManagePreview();
	let $renderContainer = $('#managePreviewRenderContainer');
	$renderContainer.empty();

	if(!currentView || !currentView.definition){
		$('#managePreviewEmptyPlaceholder').show();
		$('#managePreviewToolbar').attr('style', 'display:none !important;');
		return;
	}

	$('#managePreviewEmptyPlaceholder').hide();

	// Render parameter inputs if params are declared
	let paramsList = (currentView.definition && currentView.definition.params) || [];
	let $paramsHost = $('#managePreviewParamsHost');
	if(paramsList.length > 0){
		$('#managePreviewToolbar').removeAttr('style').addClass('d-flex');
		let currentValues = getManagePreviewParams();
		$paramsHost.empty();
		$paramsHost.append('<span class="fw-bold text-secondary me-1" style="font-size:12px;">' + escapeHtml(apaf.localize('@apaf.view.editor.preview.params', [], 'Paramètres :')) + '</span>');
		paramsList.forEach(function(p){
			let pName = p.name || 'param';
			let pLabel = p.label || pName;
			let pType = p.type || 'string';
			let existingVal = typeof currentValues[pName] !== 'undefined' ? currentValues[pName] : (typeof p.defaultValue !== 'undefined' ? p.defaultValue : '');
			var inputHtml = '';
			if(pType === 'boolean'){
				inputHtml = '<div class="form-check form-check-inline mb-0" style="font-size:12px;">' +
					'<input class="form-check-input" type="checkbox" id="manage_param_' + escapeHtml(pName) + '" data-param-name="' + escapeHtml(pName) + '" data-param-type="boolean"' + (existingVal ? ' checked' : '') + '>' +
					'<label class="form-check-label" for="manage_param_' + escapeHtml(pName) + '">' + escapeHtml(pLabel) + '</label>' +
				'</div>';
			} else {
				inputHtml = '<div class="input-group input-group-sm" style="width: auto; max-width: 200px;">' +
					'<span class="input-group-text" style="font-size:11px;">' + escapeHtml(pLabel) + '</span>' +
					'<input type="' + (pType === 'number' ? 'number' : 'text') + '" class="form-control" data-param-name="' + escapeHtml(pName) + '" data-param-type="' + escapeHtml(pType) + '" value="' + escapeHtml(existingVal) + '">' +
				'</div>';
			}
			$paramsHost.append(inputHtml);
		});
	} else {
		$('#managePreviewToolbar').attr('style', 'display:none !important;');
		$paramsHost.empty();
	}

	let previewParams = getManagePreviewParams();
	let viewTargetId = 'manage_preview_target_' + Math.random().toString(36).substring(2, 9);
	$renderContainer.append('<div id="' + viewTargetId + '"></div>');

	try{
		apaf.view.render('#' + viewTargetId, currentView.definition, { id: 'manage_preview_' + Math.random().toString(36).substring(2, 9), params: previewParams }, function(instance){
			managePreviewInstance = instance;
		});
	}catch(err){
		console.error('Error rendering manage preview:', err);
		$renderContainer.html('<div class="alert alert-danger m-2">' + escapeHtml(apaf.localize('@apaf.page.views.preview.error', [], 'Erreur : ') + ' ' + (err.message || String(err))) + '</div>');
	}
}

openVisualEditor = function(){
	if(currentView && currentView.id){
		window.location.href = '/apaf-view-ui/html/viewEditor.html?id=' + encodeURIComponent(currentView.id);
	}
}

/*
 * The version is entered by the user: the server rejects a (name,version) pair that already exists.
 */
initNewRecord = function(){
	let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
	selectList.select(-1);
	let view = {};
	view.name = 'new.view';
	view.version = '1.0.0';
	view.description = '';
	view.definition = {"params": [],"root": {"type": "grid.Row","children": []}};
	let form = npaUi.getComponent(EDIT_FORM_ID);
	form.setData(view);
	form.setEditMode(true);
}

/*
 * DataManager#update() creates the record when it has no id yet.
 */
persistRecord = function(record){
	return npaUi.getComponent(DATA_MANAGER_ID).update(record);
}

onRecordPersisted = function(data){
	currentView = data;
	let editor = npaUi.getComponent(JSON_EDITOR_ID);
	editor.onItemSelected(data);
	editor.setReadonly(true);
	editor.setEnabled('saveJson',false);
	editor.setEnabled('editJson',true);
	let form = npaUi.getComponent(EDIT_FORM_ID);
	form.setData(data);
	form.setEditMode(false);
	let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
	toolbar.setEnabled('edit',true);
	toolbar.setEnabled('save',false);
	toolbar.setEnabled('delete',true);
	if(currentView && currentView.id){
		toolbar.setEnabled('generic1',true);
	}
	let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
	selectList.refresh();
	if(isPreviewTabActive){
		renderManagePreview();
	}
}

onPersistError = function(errorMsg){
	if(errorMsg.httpStatus==404){
		showError('@apaf.error.http.not.found');
	}else{
		showError(errorMsg.message?errorMsg.message:errorMsg);
	}
}

saveRecord = function(){
	let form = npaUi.getComponent(EDIT_FORM_ID);
	if(form.isValid()){
		persistRecord(form.getData()).then(onRecordPersisted).onError(onPersistError);
	}
}

saveJson = function(){
	let editor = npaUi.getComponent(JSON_EDITOR_ID);
	try{
		let record = JSON.parse(editor.getText());
		persistRecord(record).then(onRecordPersisted).onError(onPersistError);
	}catch(parseException){
		console.log(parseException);
		showError('@apaf.json.editor.content.invalid');
	}
}

escapeHtml = function(txt){
	return $('<div />').text(txt).html();
}

/*
 * findReferencingApplications - retrieves all the application records (every version)
 * referencing the given view ID in their 'views' array.
 */
findReferencingApplications = function(viewId){
	return apaf.call({
		"method": "POST",
		"uri": "/apaf-dev/application/query",
		"payload": {
			"selector": {"views": {"$elemMatch": {"$eq": viewId}}},
			"fields": ["id","name","version"]
		}
	});
}

openReferencesDialog = function(view,applications){
	let dialog = npaUi.getComponent(EMPTY_DIALOG_ID);
	dialog.setTitle(npaUi.getLocalizedString('@apaf.page.views.references.title',[escapeHtml(view.name)]));
	let html = '<div class="alert alert-danger">'+npaUi.getLocalizedString('@apaf.page.views.delete.referenced',[escapeHtml(view.name)])+'</div>';
	html += '<table class="table table-sm table-striped">';
	html += '<thead><tr>';
	html += '<th>'+npaUi.getLocalizedString('@apaf.page.views.references.name')+'</th>';
	html += '<th>'+npaUi.getLocalizedString('@apaf.page.views.references.version')+'</th>';
	html += '</tr></thead><tbody>';
	for(var i=0;i<applications.length;i++){
		html += '<tr><td>'+escapeHtml(applications[i].name)+'</td><td>'+escapeHtml(applications[i].version)+'</td></tr>';
	}
	html += '</tbody></table>';
	dialog.setBody(html);
	dialog.onClose(function(){});
	dialog.open();
}

/*
 * deleteRecord - a view still referenced by one or more applications cannot be deleted.
 * The check is performed by the browser: direct calls to DELETE /apaf-view/view/:id (REST or MCP) are not protected.
 */
deleteRecord = function(){
	let form = npaUi.getComponent(EDIT_FORM_ID);
	let currentRecord = form.getData();
	if(!currentRecord.id){
		return;
	}
	findReferencingApplications(currentRecord.id).then(function(applications){
		if(applications.length>0){
			openReferencesDialog(currentRecord,applications);
		}else{
			confirmAndDelete(form,currentRecord);
		}
	}).onError(onPersistError);
}

confirmAndDelete = function(form,currentRecord){
	if(confirm(npaUi.getLocalizedString('@apaf.page.views.delete.confirm',[currentRecord.name]))){
		let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
		dataManager.delete(currentRecord).then(function(data){
			currentView = null;
			destroyManagePreview();
			let editor = npaUi.getComponent(JSON_EDITOR_ID);
			editor.onItemSelected(null);
			let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
			selectList.select(-1);
			selectList.refresh();
			form.setEditMode(false);
			form.setData({});
			let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
			toolbar.setEnabled('edit',false);
			toolbar.setEnabled('save',false);
			toolbar.setEnabled('delete',false);
			toolbar.setEnabled('generic1',false);
			if(isPreviewTabActive){
				renderManagePreview();
			}
			flash('@apaf.page.views.delete.flash');
		}).onError(onPersistError);
	}
}

/*
 * manageApplications.js - main javascript resource for the APAF Application Manage Applications Page
 * Copyright 2024 Nicolas Renaudet - All rights reserved
 */
 
const GLOBAL_CONFIGURATION_FILE = '/resources/json/globalApafConfig.json';
const EDIT_FORM_ID = 'editForm';
const JSON_EDITOR_ID = 'jsonEditor';
const ITEM_SELECTION_LIST_ID = 'itemSelectionList';
const DATA_MANAGER_ID = 'applicationManager';
const FRAGMENT_DATA_MANAGER_ID = 'fragmentManager';
const EDITING_TOOLBAR_ID = 'editingToolbar';
const FRAGMENT_NAME_SUFFIX = ' Impl';
const FRAGMENT_DESCRIPTION_PREFIX = 'Implementation for ';
const FRAGMENT_SOURCE_TEMPLATE = '/apaf-dev-ui/snippets/main.txt';
const DEFAULT_FRAGMENT_SOURCE = '// some source code here';

var currentApplication = null;

$(document).ready(function(){
	checkSessionStatus(initializeUi);
});

var applicationSelectionHandler = {
	onItemSelected: function(application){
		let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
		toolbar.setEnabled('generic1',true);
		currentApplication = application;
	}
}

initializeUi = function(){
	npaUi.loadConfigFrom(GLOBAL_CONFIGURATION_FILE,function(){
		npaUi.initialize(function(){
			npaUi.on('insert',initNewRecord);
			npaUi.on('save',saveRecord);
			npaUi.on('delete',deleteRecord);
			npaUi.on('saveJson',saveJson);
			npaUi.on('generic1',executeApplication);
			npaUi.registerSelectionListener(ITEM_SELECTION_LIST_ID,applicationSelectionHandler);
			npaUi.onComponentLoaded = initializeToolbar;
			npaUi.render();
		});
	});
}

initializeToolbar = function(){
	let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
	let label = apaf.localize('@apaf.page.applications.action.execute');
	toolbar.setSpecificConfig('generic1',{"icon": "/uiTools/img/silk/control_play_blue.png","label": label});
}

executeApplication = function(){
	//console.log(currentApplication);
	let targetUri = '/resources/html/apafApplication.html?id='+currentApplication.id;
	window.open(targetUri,'application_'+currentApplication.id);
}

updateVersion = function(record){
	if(record.id){
		record.version = increaseVersionNumber(record.version);
	}
}

initNewRecord = function(){
	let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
	selectList.select(-1);
	let application = {};
	application.name = 'NewApplication';
	application.version = '1.0.0';
	application.description = 'some description here';
	application.published = false;
	application.fragments = [];
	application.views = [];
	let form = npaUi.getComponent(EDIT_FORM_ID);
	form.setData(application);
	form.setEditMode(true);
}

saveRecord = function(){
	let form = npaUi.getComponent(EDIT_FORM_ID);
	if(form.isValid()){
		let updatedRecord = form.getData();
		if(updatedRecord.id){
			persistRecord(form,updatedRecord);
		}else{
			//new application: propose to create its first fragment at the same time
			openFragmentDialog(form,updatedRecord);
		}
	}
}

/*
 * loadFragmentSource - loads the initial source code of the automatically created fragment
 * (the 'main' snippet). Falls back to a basic comment if the template cannot be loaded.
 */
loadFragmentSource = function(callback){
	$.ajax({
		url: FRAGMENT_SOURCE_TEMPLATE,
		dataType: 'text'
	}).done(function(txt){
		callback(txt);
	}).fail(function(){
		callback(DEFAULT_FRAGMENT_SOURCE);
	});
}

/*
 * openFragmentDialog - asks the user whether a snippet fragment must be created along with
 * the new application. The fragment name and description are proposed from the application's.
 */
openFragmentDialog = function(form,application){
	$('#appFragmentModalLabel').html(npaUi.getLocalizedString('@apaf.page.applications.fragment.dialog.title'));
	$('#appFragmentIntro').html(npaUi.getLocalizedString('@apaf.page.applications.fragment.dialog.intro'));
	$('#appFragmentLabelName').html(npaUi.getLocalizedString('@apaf.fragment.name'));
	$('#appFragmentLabelDescription').html(npaUi.getLocalizedString('@apaf.fragment.description'));
	$('#appFragmentCancel').html(npaUi.getLocalizedString('@apaf.page.applications.fragment.dialog.cancel'));
	$('#appFragmentSkip').html(npaUi.getLocalizedString('@apaf.page.applications.fragment.dialog.skip'));
	$('#appFragmentCreate').html(npaUi.getLocalizedString('@apaf.page.applications.fragment.dialog.create'));
	$('#appFragmentName').val(application.name+FRAGMENT_NAME_SUFFIX);
	$('#appFragmentDescription').val(FRAGMENT_DESCRIPTION_PREFIX+(application.description?application.description:application.name));
	let modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('appFragmentModal'));
	modal.show();
	$('#appFragmentSkip').off('.appFragment').on('click.appFragment',function(){
		modal.hide();
		persistRecord(form,application);
	});
	$('#appFragmentCreate').off('.appFragment').on('click.appFragment',function(){
		let fragmentName = $('#appFragmentName').val().trim();
		if(fragmentName.length==0){
			showError('@apaf.page.applications.fragment.dialog.name.required');
			return;
		}
		let fragmentDescription = $('#appFragmentDescription').val().trim();
		modal.hide();
		createFragmentAndPersist(form,application,fragmentName,fragmentDescription);
	});
}

createFragmentAndPersist = function(form,application,fragmentName,fragmentDescription){
	loadFragmentSource(function(source){
		let fragment = {
			"name": fragmentName,
			"version": application.version,
			"description": fragmentDescription,
			"type": "snippet",
			"source": source
		};
		let fragmentManager = npaUi.getComponent(FRAGMENT_DATA_MANAGER_ID);
		fragmentManager.create(fragment).then(function(createdFragment){
			if(!Array.isArray(application.fragments)){
				application.fragments = [];
			}
			application.fragments.push(createdFragment.id);
			persistRecord(form,application);
		}).onError(function(errorMsg){
			showError(errorMsg.message?errorMsg.message:errorMsg);
		});
	});
}

persistRecord = function(form,updatedRecord){
	updateVersion(updatedRecord);
	let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
	dataManager.update(updatedRecord).then(function(data){
		let editor = npaUi.getComponent(JSON_EDITOR_ID);
		editor.onItemSelected(data);
		editor.setReadonly(true);
		editor.setEnabled('saveJson',false);
		editor.setEnabled('editJson',true);
		form.setData(data);
		form.setEditMode(false);
		let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
		toolbar.setEnabled('edit',true);
		toolbar.setEnabled('save',false);
		toolbar.setEnabled('delete',true);
		let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
		selectList.refresh();
	}).onError(function(errorMsg){
		if(errorMsg.httpStatus==404){
			showError('@apaf.error.http.not.found');
		}else
			showError(errorMsg.message?errorMsg.message:errorMsg);
	});
}

saveJson = function(){
	let editor = npaUi.getComponent(JSON_EDITOR_ID);
	try{	
		let updatedRecord = JSON.parse(editor.getText());
		updateVersion(updatedRecord);
		let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
		dataManager.update(updatedRecord).then(function(data){
			editor.setText(JSON.stringify(data,null,'\t'));
			let form = npaUi.getComponent(EDIT_FORM_ID);
			form.setData(data);
			form.setEditMode(false);
			let toolbar = npaUi.getComponent(EDITING_TOOLBAR_ID);
			toolbar.setEnabled('edit',true);
			toolbar.setEnabled('save',false);
			toolbar.setEnabled('delete',true);
			let selectList = npaUi.getComponent(ITEM_SELECTION_LIST_ID);
			selectList.refresh();
		}).onError(function(errorMsg){
			if(errorMsg.httpStatus==404){
				showError('@apaf.error.http.not.found');
			}else
				showError(errorMsg.message?errorMsg.message:errorMsg);
		});
	}catch(parseException){
		console.log(parseException);
		showError('@apaf.json.editor.content.invalid');
	}
}

deleteRecord = function(){
	let form = npaUi.getComponent(EDIT_FORM_ID);
	let currentRecord = form.getData();
	if(confirm(npaUi.getLocalizedString('@apaf.page.applications.delete.confirm',[currentRecord.name]))){
		let dataManager = npaUi.getComponent(DATA_MANAGER_ID);
		dataManager.delete(currentRecord).then(function(data){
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
			toolbar.setEnabled('generic',false);
			flash('@apaf.page.applications.delete.flash');
		}).onError(function(errorMsg){
			if(errorMsg.httpStatus==404){
				showError('@apaf.error.http.not.found');
			}else
				showError(errorMsg.message?errorMsg.message:errorMsg);
		});
	}
}
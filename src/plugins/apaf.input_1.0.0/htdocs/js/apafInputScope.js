/*
 * apafInputScope.js - Data scope and resource loader of the APAF standalone input fields
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * A data scope plays the role of the parent Form for the apaf.Field components: it provides
 * getLocalizedString(), fireFormEvent() and editors, and it exposes the same data methods as
 * Form / apaf.DatatypeForm (setData, getData, isValid, setEditMode, onItemSelected, registerEventListener).
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.scopes = apaf.input.scopes || {};
apaf.input.cores = apaf.input.cores || {};
apaf.input.loaded = apaf.input.loaded || {};

/**
 * Loads a resource once per page. A resource is {type: 'js' | 'css', uri: '...'}.
 * Concurrent requests for the same resource wait for the first one.
 */
apaf.input.loadResource = apaf.input.loadResource || function(resource, then){
	let entry = apaf.input.loaded[resource.uri];
	if(entry){
		if(entry.done){
			return then();
		}
		entry.waiters.push(then);
		return;
	}
	entry = {"done": false, "waiters": [then]};
	apaf.input.loaded[resource.uri] = entry;
	let finish = function(){
		entry.done = true;
		let waiters = entry.waiters;
		entry.waiters = [];
		for(var i=0;i<waiters.length;i++){
			waiters[i]();
		}
	};
	if('css'==resource.type){
		$.loadCss(resource.uri, finish);
	}else{
		$.loadScript(resource.uri, finish);
	}
};

/**
 * Loads a list of resources, in order, then calls then().
 */
apaf.input.load = apaf.input.load || function(resources, then){
	let index = 0;
	let next = function(){
		if(index>=resources.length){
			return then();
		}
		apaf.input.loadResource(resources[index++], next);
	};
	next();
};

/**
 * Loads the libraries needed by the date fields (date picker and moment), unless the page already provides them.
 */
apaf.input.loadDateDeps = apaf.input.loadDateDeps || function(then){
	let resources = [{"type": "css","uri": "/css/bootstrap-datepicker.standalone.css"}];
	if(typeof $.fn.datepicker=='undefined'){
		resources.push({"type": "js","uri": "/js/bootstrap-datepicker.js"});
	}
	if(typeof moment=='undefined'){
		resources.push({"type": "js","uri": "/js/moment.min.js"});
	}
	apaf.input.load(resources, then);
};

/**
 * Loads moment, unless the page already provides it.
 */
apaf.input.loadMoment = apaf.input.loadMoment || function(then){
	if(typeof moment!='undefined'){
		return then();
	}
	apaf.input.load([{"type": "js","uri": "/js/moment.min.js"}], then);
};

/**
 * Converts a (possibly localized) text containing HTML entities to plain text, for use in attributes.
 */
apaf.input.plain = apaf.input.plain || function(text){
	if(typeof text=='undefined' || text==null){
		return '';
	}
	return $('<div></div>').html(text).text();
};

apaf.input.Scope = apaf.input.Scope || class Scope {
	constructor(options){
		options = options || {};
		this.id = options.id || ('scope_' + Math.random().toString(36).substring(2, 9));
		this.selectionDriven = !!options.selectionDriven;
		this.editMode = typeof options.editable==='boolean' ? options.editable : true;
		this.fields = {};
		this.formData = null;
		this.formEventListeners = [];
		this.editors = {};
		this.providerId = null;
		apaf.input.scopes[this.id] = this;
	}

	getId(){
		return this.id;
	}

	getLocalizedString(reference, data=[]){
		return npaUi.getLocalizedString(reference, data);
	}

	/**
	 * The scope applies its current data and edit mode to the field, so that a field created after
	 * setData() / setEditMode() is consistent with the others.
	 */
	register(field){
		let name = field.getName();
		if(this.fields[name] && this.fields[name]!==field){
			console.warn('apaf.input.Scope ' + this.id + ': several fields named "' + name + '", the last one wins');
		}
		this.fields[name] = field;
		if(this.formData!=null){
			field.setData(this.formData);
		}
		field.setEditMode(this.editMode);
	}

	unregister(field){
		let name = field.getName();
		if(this.fields[name]===field){
			delete this.fields[name];
		}
	}

	getField(name){
		return this.fields[name];
	}

	getEditor(fieldName){
		return this.editors[fieldName];
	}

	isEditMode(){
		return this.editMode;
	}

	setEditMode(mode){
		this.editMode = !!mode;
		for(var name in this.fields){
			this.fields[name].setEditMode(this.editMode);
		}
		if(this.editMode){
			this.fireFormEvent({"type": "editionStatusChanged","source": "form"});
		}
	}

	setData(data){
		this.formData = (typeof data=='undefined' || data==null) ? {} : Object.assign({}, data);
		for(var name in this.fields){
			this.fields[name].setData(this.formData);
		}
	}

	getData(){
		let data = Object.assign({}, this.formData);
		this.assign(data);
		return data;
	}

	assign(data){
		for(var name in this.fields){
			let field = this.fields[name];
			if(field.isActive()){
				field.assignData(data);
			}
		}
	}

	/**
	 * Every active field is checked (no short circuit), so that all the errors are displayed.
	 */
	isValid(){
		let errorFound = false;
		for(var name in this.fields){
			let field = this.fields[name];
			if(field.isActive() && field.vetoRaised()){
				errorFound = true;
			}
		}
		return !errorFound;
	}

	onItemSelected(item){
		if(this.selectionDriven){
			this.setEditMode(false);
		}
		this.setData((typeof item!='undefined' && item!=null) ? item : {});
	}

	/**
	 * Listens to the selection events of a component (same mechanism as the selectionProvider of a Form).
	 */
	listenTo(providerId){
		this.providerId = providerId;
		npaUi.registerSelectionListener(providerId, this);
	}

	registerEventListener(listener){
		if(listener && listener.onFormEvent){
			this.formEventListeners.push(listener);
		}
	}

	fireFormEvent(event){
		let names = Object.keys(this.fields);
		for(var i=0;i<names.length;i++){
			let field = this.fields[names[i]];
			if(field){
				try{
					field.onFormEvent(event);
				}catch(e){
					console.error('apaf.input.Scope#fireFormEvent: field ' + names[i], e);
				}
			}
		}
		for(var j=0;j<this.formEventListeners.length;j++){
			try{
				this.formEventListeners[j].onFormEvent(event);
			}catch(t){
				console.error('apaf.input.Scope#fireFormEvent: listener', t);
			}
		}
	}

	destroy(){
		if(this.providerId && npaUi.selectionListeners[this.providerId]){
			let self = this;
			npaUi.selectionListeners[this.providerId] = npaUi.selectionListeners[this.providerId].filter(function(listener){
				return listener!==self;
			});
		}
		this.providerId = null;
		delete apaf.input.scopes[this.id];
		this.fields = {};
		this.formData = null;
		this.formEventListeners = [];
	}
};

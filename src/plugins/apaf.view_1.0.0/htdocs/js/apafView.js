/*
 * apafView.js - APAF View execution engine and npaUi component
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 */

window.apaf = window.apaf || {};
window.apaf.view = window.apaf.view || {};

/**
 * Returns a view record preloaded with the running application (application.views), or null.
 * The lookup is provided by the generic application page (apaf.getView) and is absent elsewhere.
 * @param {string} idOrName - View UUID or View technical name
 */
apaf.view.getPreloaded = function(idOrName){
	if(typeof apaf.getView==='function'){
		return apaf.getView(idOrName);
	}
	return null;
};

/**
 * Convenience helper to render a View into a target container.
 * @param {string|HTMLElement|jQuery} target - Target container DIV or its ID
 * @param {string|object} viewOrDef - View UUID, View technical name, or View definition object
 * @param {object} [options] - Optional settings (id, params, etc.)
 * @param {function} [then] - Callback invoked when rendering completes: then(viewInstance)
 */
apaf.view.render = function(target, viewOrDef, options, then){
	if(typeof options==='function'){
		then = options;
		options = {};
	}
	options = options || {};
	then = then || function(){};

	let targetDivId = typeof target==='string' ? (target.startsWith('#') ? target.substring(1) : target) : $(target).attr('id');
	if(!targetDivId){
		targetDivId = 'apaf_view_' + Math.random().toString(36).substring(2, 9);
		$(target).attr('id', targetDivId);
	}

	let viewInstanceId = options.id || ('view_' + Math.random().toString(36).substring(2, 9));

	// 1. View definition object provided directly
	if(typeof viewOrDef==='object' && viewOrDef!==null){
		let viewConfig = {
			"id": viewInstanceId,
			"type": "apaf.View",
			"version": "1.0.0",
			"configuration": {
				"definition": viewOrDef,
				"params": options.params || {}
			}
		};
		npaUi.renderSingleComponent(targetDivId, viewConfig, function(){
			let instance = npaUi.getComponent(viewInstanceId);
			then(instance);
		});
		return;
	}

	// 2. View UUID or technical name provided as string
	if(typeof viewOrDef==='string'){
		let preloaded = apaf.view.getPreloaded(viewOrDef);
		if(preloaded){
			let viewConfig = {
				"id": viewInstanceId,
				"type": "apaf.View",
				"version": "1.0.0",
				"configuration": {
					"definition": preloaded.definition || preloaded,
					"name": preloaded.name,
					"params": options.params || {}
				}
			};
			npaUi.renderSingleComponent(targetDivId, viewConfig, function(){
				let instance = npaUi.getComponent(viewInstanceId);
				then(instance);
			});
			return;
		}
		let isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(viewOrDef);
		if(isUuid){
			makeRESTCall('GET', '/apaf-view/view/' + viewOrDef, {}, function(response){
				if(response.status===200 && response.data){
					let viewRecord = response.data;
					let viewConfig = {
						"id": viewInstanceId,
						"type": "apaf.View",
						"version": "1.0.0",
						"configuration": {
							"definition": viewRecord.definition || viewRecord,
							"name": viewRecord.name,
							"params": options.params || {}
						}
					};
					npaUi.renderSingleComponent(targetDivId, viewConfig, function(){
						let instance = npaUi.getComponent(viewInstanceId);
						then(instance);
					});
				}else{
					console.error('apaf.view.render: failed to load view ' + viewOrDef, response);
					then(null);
				}
			}, function(err){
				console.error('apaf.view.render: error loading view ' + viewOrDef, err);
				then(null);
			});
		}else{
			makeRESTCall('POST', '/apaf-view/view/query', {"selector": {"name": {"$eq": viewOrDef}}}, function(response){
				if(response.status===200 && response.data && response.data.length>0){
					let viewRecord = response.data[0];
					let viewConfig = {
						"id": viewInstanceId,
						"type": "apaf.View",
						"version": "1.0.0",
						"configuration": {
							"definition": viewRecord.definition || viewRecord,
							"name": viewRecord.name,
							"params": options.params || {}
						}
					};
					npaUi.renderSingleComponent(targetDivId, viewConfig, function(){
						let instance = npaUi.getComponent(viewInstanceId);
						then(instance);
					});
				}else{
					console.error('apaf.view.render: view with name "' + viewOrDef + '" not found', response);
					then(null);
				}
			}, function(err){
				console.error('apaf.view.render: error querying view "' + viewOrDef + '"', err);
				then(null);
			});
		}
	}
};

/**
 * apaf.View component class
 */
apaf.View = class View extends NpaUiComponent {
	prefix = '';
	seq = 0;
	definition = null;
	componentsMap = {};
	componentIds = [];
	actionHandlers = {};
	viewData = {};
	scopes = {};
	implicitScope = null;

	initialize(then){
		var self = this;
		$.loadCss('/apaf-view-ui/css/apafView.css', function(){
			let config = self.getConfiguration() || {};
			if(config.definition){
				self.definition = typeof config.definition==='string' ? JSON.parse(config.definition) : config.definition;
				then();
			}else if(config.view){
				let preloaded = apaf.view.getPreloaded(config.view);
				let isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(config.view);
				if(preloaded){
					self.definition = preloaded.definition || preloaded;
					then();
				}else if(isUuid){
					makeRESTCall('GET', '/apaf-view/view/' + config.view, {}, function(response){
						if(response.status===200 && response.data){
							let record = response.data;
							self.definition = record.definition || record;
						}
						then();
					}, function(err){
						console.error('apaf.View#initialize: failed to load view', err);
						then();
					});
				}else{
					makeRESTCall('POST', '/apaf-view/view/query', {"selector": {"name": {"$eq": config.view}}}, function(response){
						if(response.status===200 && response.data && response.data.length>0){
							let record = response.data[0];
							self.definition = record.definition || record;
						}
						then();
					}, function(err){
						console.error('apaf.View#initialize: failed to query view', err);
						then();
					});
				}
			}else{
				then();
			}
		});
	}

	getParams(){
		let config = this.getConfiguration() || {};
		return config.params ? Object.assign({}, config.params) : {};
	}

	getParam(name, defaultValue){
		let params = this.getParams();
		return typeof params[name] !== 'undefined' ? params[name] : defaultValue;
	}

	setParams(newParams){
		let config = this.getConfiguration() || {};
		config.params = Object.assign({}, config.params || {}, newParams || {});
		this.setConfiguration(config);
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && typeof comp.setParams === 'function'){
				comp.setParams(config.params);
			}
		}
	}

	static interpolate(value, params){
		if(typeof value === 'string'){
			return value.replace(/\$\{(?:params\.)?([a-zA-Z0-9_]+)\}/g, function(match, key){
				return (params && typeof params[key] !== 'undefined') ? String(params[key]) : match;
			});
		}else if(Array.isArray(value)){
			return value.map(function(item){ return apaf.View.interpolate(item, params); });
		}else if(typeof value === 'object' && value !== null){
			let res = {};
			for(var k in value){
				res[k] = apaf.View.interpolate(value[k], params);
			}
			return res;
		}
		return value;
	}

	prefixId(id){
		if(!id){
			return id;
		}
		if(id.startsWith(this.prefix)){
			return id;
		}
		return this.prefix + id;
	}

	prefixAction(actionId){
		if(!actionId){
			return actionId;
		}
		if(actionId.startsWith(this.prefix + 'act_')){
			return actionId;
		}
		return this.prefix + 'act_' + actionId;
	}

	render(then){
		this.prefix = this.getId() + '_';
		this.disposeScopes();
		this.parentDiv().empty();
		this.parentDiv().addClass('apaf-view-container');

		if(!this.definition || !this.definition.root){
			console.warn('apaf.View#render: no definition or root node found for view ' + this.getId());
			return then();
		}

		var self = this;
		this.ensureInputSupport(function(){
			self.renderNode(self.definition.root, self.parentDiv(), function(){
				self.parentDiv().data('loaded', 'true');
				then();
			}, null);
		});
	}

	/**
	 * Data scopes (apaf.input plugin) are only needed by views that hold input fields or grid.Form nodes:
	 * their support file is loaded on demand.
	 */
	ensureInputSupport(then){
		let text = JSON.stringify(this.definition);
		if(text.indexOf('"apaf.Field"')<0 && text.indexOf('"grid.Form"')<0){
			return then();
		}
		if(window.apaf.input && apaf.input.Scope){
			return then();
		}
		$.loadScript('/apaf-input-ui/js/apafInputScope.js', function(){
			then();
		});
	}

	/**
	 * Scope used by the input fields placed outside any grid.Form node (D13): one per view instance.
	 */
	getImplicitScope(){
		if(this.implicitScope==null){
			this.implicitScope = new apaf.input.Scope({"id": this.prefix + 'implicit.scope'});
		}
		return this.implicitScope;
	}

	/**
	 * Returns the data scope of a grid.Form node (by local id), or the implicit scope of the view when no id is given.
	 */
	getScope(localId){
		if(typeof localId==='undefined' || localId===null){
			return this.implicitScope;
		}
		return this.scopes[localId] || null;
	}

	allScopes(){
		let list = [];
		if(this.implicitScope!=null){
			list.push(this.implicitScope);
		}
		for(var localId in this.scopes){
			list.push(this.scopes[localId]);
		}
		return list;
	}

	disposeScopes(){
		let list = this.allScopes();
		for(var i=0;i<list.length;i++){
			list[i].destroy();
		}
		this.scopes = {};
		this.implicitScope = null;
	}

	/**
	 * True for a component whose data is managed by a data scope (an apaf.Field).
	 */
	isScoped(comp){
		return !!comp && typeof comp.hasScope==='function' && comp.hasScope();
	}

	renderNode(node, parentDomElem, next, scope){
		if(!node){
			return next();
		}

		var self = this;

		// 1. Layout row node
		if(node.type==='grid.Row'){
			this.seq++;
			let rowId = node.id ? this.prefixId(node.id) : (this.prefix + 'row_' + this.seq);
			let rowClasses = 'row apaf-view-row';
			if(node.class){
				rowClasses += ' ' + node.class;
			}
			if(node.className){
				rowClasses += ' ' + node.className;
			}
			let rowStyle = '';
			if(node.height==='fill'){
				rowClasses += ' apaf-view-row-fill';
				rowStyle += 'flex: 1 1 auto; min-height: 0;';
			}else if(typeof node.height==='number'){
				rowStyle += 'height: ' + node.height + 'px;';
			}else if(typeof node.height==='string' && node.height!=='auto'){
				rowStyle += 'height: ' + node.height + ';';
			}
			if(node.style){
				rowStyle += (rowStyle.endsWith(';') || rowStyle.length===0 ? '' : ';') + node.style;
			}

			let rowHtml = '<div id="' + rowId + '" class="' + rowClasses + '" style="' + rowStyle + '"></div>';
			parentDomElem.append(rowHtml);

			let rowElem = $('#' + rowId);
			return this.renderChildList(node.children || [], 0, rowElem, next, scope);
		}

		// 2. Layout cell node
		if(node.type==='grid.Cell'){
			this.seq++;
			let cellId = node.id ? this.prefixId(node.id) : (this.prefix + 'cell_' + this.seq);
			let span = typeof node.span!=='undefined' ? node.span : 12;
			let cellClasses = 'col-' + span + ' apaf-view-cell';
			if(node.offset){
				cellClasses += ' offset-' + node.offset;
			}
			if(node.class){
				cellClasses += ' ' + node.class;
			}
			if(node.className){
				cellClasses += ' ' + node.className;
			}
			let cellStyle = '';
			if(node.style){
				cellStyle = node.style;
			}

			let cellHtml = '<div id="' + cellId + '" class="' + cellClasses + '" style="' + cellStyle + '"></div>';
			parentDomElem.append(cellHtml);

			let cellElem = $('#' + cellId);
			return this.renderChildList(node.children || [], 0, cellElem, next, scope);
		}

		// 3. Data scope node: delimits a set of data for the input fields it contains (D13)
		if(node.type==='grid.Form'){
			this.seq++;
			let localFormId = node.id || ('form_' + this.seq);
			let formId = this.prefixId(localFormId);
			let formConfig = node.configuration || {};
			let formClasses = 'apaf-view-form';
			if(node.class){
				formClasses += ' ' + node.class;
			}
			if(node.className){
				formClasses += ' ' + node.className;
			}
			let formHtml = '<div id="' + formId + '" class="' + formClasses + '" style="' + (node.style || '') + '"></div>';
			parentDomElem.append(formHtml);

			// A scope driven by a selection provider is read-only until the edit mode is switched on, like a Form
			let providerId = (typeof formConfig.selectionProvider==='string' && formConfig.selectionProvider.length>0) ? this.prefixId(formConfig.selectionProvider) : null;
			let formScope = new apaf.input.Scope({
				"id": formId,
				"selectionDriven": providerId!=null,
				"editable": typeof formConfig.editable==='boolean' ? formConfig.editable : providerId==null
			});
			this.scopes[localFormId] = formScope;
			if(providerId!=null && formConfig.selectionListener!==false){
				formScope.listenTo(providerId);
			}
			return this.renderChildList(node.children || [], 0, $('#' + formId), next, formScope);
		}

		// 4. Component node (Leaf, Container with slots, or nested apaf.View)
		this.seq++;
		let localCompId = node.id || ('comp_' + this.seq);
		let prefixedCompId = this.prefixId(localCompId);
		let hostDivId = prefixedCompId + '_host';

		let hostStyle = '';
		if(node.height==='fill'){
			hostStyle += 'height: 100%; min-height: 0;';
		}else if(typeof node.height==='number'){
			hostStyle += 'height: ' + node.height + 'px;';
		}else if(typeof node.height==='string' && node.height!=='auto'){
			hostStyle += 'height: ' + node.height + ';';
		}else if(node.slots && typeof node.slots==='object' && node.type==='Splitter'){
			// Splitter uses flex height:100% internally — without an explicit height on the
			// host the panes collapse to 0. Apply a sensible default when the user has not
			// set one yet so the component is always visible.
			hostStyle += 'height: 300px;';
		}
		if(node.style){
			hostStyle += (hostStyle.endsWith(';') || hostStyle.length===0 ? '' : ';') + node.style;
		}

		let hostClasses = 'apaf-view-component-host';
		if(node.class){
			hostClasses += ' ' + node.class;
		}

		let hostHtml = '<div id="' + hostDivId + '" class="' + hostClasses + '" style="' + hostStyle + '"></div>';
		parentDomElem.append(hostHtml);

		let componentScope = scope;
		if(node.type==='apaf.Field' && !componentScope){
			componentScope = this.getImplicitScope();
		}
		let compConfig = this.prepareComponentConfig(node, prefixedCompId, componentScope);

		npaUi.renderSingleComponent(hostDivId, compConfig, function(){
			let instance = npaUi.getComponent(prefixedCompId);
			if(instance){
				self.componentsMap[localCompId] = instance;
				self.componentIds.push(prefixedCompId);
			}

			// Render container slots if declared
			if(node.slots && typeof node.slots==='object'){
				let slotKeys = Object.keys(node.slots);
				return self.renderSlotList(slotKeys, 0, node, compConfig, prefixedCompId, next, scope);
			}

			next();
		});
	}

	renderChildList(list, index, parentElem, onComplete, scope){
		if(index>=list.length){
			return onComplete();
		}
		var self = this;
		this.renderNode(list[index], parentElem, function(){
			self.renderChildList(list, index + 1, parentElem, onComplete, scope);
		}, scope);
	}

	renderSlotList(slotKeys, index, node, compConfig, prefixedCompId, onComplete, scope){
		if(index>=slotKeys.length){
			return onComplete();
		}
		let slotKey = slotKeys[index];
		let slotChildren = node.slots[slotKey] || [];
		let slotElem = this.findSlotElement(node.type, slotKey, compConfig, prefixedCompId);

		var self = this;
		if(slotElem && slotElem.length>0){
			this.renderChildList(slotChildren, 0, slotElem, function(){
				self.renderSlotList(slotKeys, index + 1, node, compConfig, prefixedCompId, onComplete, scope);
			}, scope);
		}else{
			console.warn('apaf.View: slot element not found for slot "' + slotKey + '" in component ' + node.type);
			this.renderSlotList(slotKeys, index + 1, node, compConfig, prefixedCompId, onComplete, scope);
		}
	}

	findSlotElement(componentType, slotKey, compConfig, prefixedCompId){
		// 1. TabPane: slotKey = tab id
		if(componentType==='TabPane'){
			let targetTabId = this.prefixId(slotKey);
			let tabPaneElem = $('#' + targetTabId + '_pane');
			if(tabPaneElem.length>0){
				return tabPaneElem;
			}
		}

		// 2. Splitter: slotKey = 'first' or 'second'
		if(componentType==='Splitter'){
			if(slotKey==='first' || slotKey==='0'){
				return $('#' + prefixedCompId + '_first');
			}
			if(slotKey==='second' || slotKey==='1'){
				return $('#' + prefixedCompId + '_second');
			}
		}

		// 3. Accordion: slotKey = section id
		if(componentType==='Accordion'){
			let sectionBodyElem = $('#' + prefixedCompId + '_section_' + slotKey + '_body');
			if(sectionBodyElem.length>0){
				return sectionBodyElem;
			}
		}

		// 4. Card: content slot
		if(componentType==='Card'){
			if(compConfig && compConfig.configuration && compConfig.configuration.contentDivId){
				let cardWorkArea = $('#' + compConfig.configuration.contentDivId);
				if(cardWorkArea.length>0){
					return cardWorkArea;
				}
			}
			let fallbackWorkArea = $('#' + prefixedCompId).find('.card-working-area');
			if(fallbackWorkArea.length>0){
				return fallbackWorkArea;
			}
		}

		// 5. Panel
		if(componentType==='Panel'){
			return $('#' + prefixedCompId);
		}

		// Generic fallback: lookup by data-slot or ID inside host DIV
		let genericSlot = $('#' + prefixedCompId + '_host').find('[data-slot="' + slotKey + '"]');
		if(genericSlot.length>0){
			return genericSlot;
		}
		let idLookup = $('#' + slotKey);
		if(idLookup.length>0){
			return idLookup;
		}
		return $('#' + this.prefixId(slotKey));
	}

	prepareComponentConfig(node, prefixedCompId, scope){
		let rawConfig = node.configuration ? JSON.parse(JSON.stringify(node.configuration)) : {};

		// Interpolate view parameters (${paramName} or ${params.paramName}) into component configuration
		let currentParams = this.getParams();
		if(currentParams && Object.keys(currentParams).length > 0){
			rawConfig = apaf.View.interpolate(rawConfig, currentParams);
		}

		// Forward parameters to nested views
		if(node.type === 'apaf.View'){
			rawConfig.params = Object.assign({}, currentParams, rawConfig.params || {});
		}

		// Properties stored directly on the node (target:'node') but consumed from config by their component
		// (e.g. Panel reads config.height): forward them into the configuration so the component sees them.
		if(typeof node.height !== 'undefined' && typeof rawConfig.height === 'undefined'){
			rawConfig.height = node.height;
		}

		// The input fields are attached to their data scope
		if(node.type==='apaf.Field' && scope){
			rawConfig.scopeId = scope.getId();
		}

		// Rewrite references (M2)
		if(rawConfig.selectionProvider && typeof rawConfig.selectionProvider==='string'){
			rawConfig.selectionProvider = this.prefixId(rawConfig.selectionProvider);
		}
		if(rawConfig.manager && typeof rawConfig.manager==='string'){
			rawConfig.manager = this.prefixId(rawConfig.manager);
		}
		if(rawConfig.datasource && typeof rawConfig.datasource.manager==='string'){
			rawConfig.datasource.manager = this.prefixId(rawConfig.datasource.manager);
		}
		if(rawConfig.parentId && typeof rawConfig.parentId==='string'){
			rawConfig.parentId = this.prefixId(rawConfig.parentId);
		}
		if(rawConfig.contentDivId && typeof rawConfig.contentDivId==='string'){
			rawConfig.contentDivId = this.prefixId(rawConfig.contentDivId);
		}

		// Prefix TabPane tabs
		if(node.type==='TabPane' && Array.isArray(rawConfig.tabs)){
			for(var i=0;i<rawConfig.tabs.length;i++){
				let tab = rawConfig.tabs[i];
				if(tab.id){
					tab.id = this.prefixId(tab.id);
				}
			}
		}

		// Rewrite actions for Buttons and Toolbars (M3)
		if(rawConfig.actionId && typeof rawConfig.actionId==='string'){
			let localAction = rawConfig.actionId;
			rawConfig.actionId = this.prefixAction(localAction);
			this.registerScopedAction(localAction);
		}
		if(Array.isArray(rawConfig.buttons)){
			for(var b=0;b<rawConfig.buttons.length;b++){
				let btn = rawConfig.buttons[b];
				if(btn.actionId && typeof btn.actionId==='string'){
					let localAction = btn.actionId;
					btn.actionId = this.prefixAction(localAction);
					this.registerScopedAction(localAction);
				}
			}
		}
		if(Array.isArray(rawConfig.actions)){
			for(var a=0;a<rawConfig.actions.length;a++){
				let act = rawConfig.actions[a];
				if(act && act.actionId && typeof act.actionId==='string'){
					let localAction = act.actionId;
					act.actionId = this.prefixAction(localAction);
					this.registerScopedAction(localAction);
				}
			}
		}
		if(Array.isArray(rawConfig.items)){
			for(var it=0;it<rawConfig.items.length;it++){
				let item = rawConfig.items[it];
				if(item.actionId && typeof item.actionId==='string'){
					let localAction = item.actionId;
					item.actionId = this.prefixAction(localAction);
					this.registerScopedAction(localAction);
				}
			}
		}

		return {
			"id": prefixedCompId,
			"type": node.type,
			"version": node.version || "1.0.0",
			"configuration": rawConfig
		};
	}

	registerScopedAction(actionId){
		if(this.actionHandlers[actionId]){
			return;
		}
		this.actionHandlers[actionId] = [];
		var self = this;
		let prefixedAction = this.prefixAction(actionId);
		// npaUi.fireEvent() calls handler.handleEvent(event): a plain function would never be invoked
		npaUi.registerActionHandler(prefixedAction, {
			handleEvent: function(eventData){
				self.fireLocalAction(actionId, eventData);
			}
		});
	}

	on(actionId, callback){
		this.registerScopedAction(actionId);
		this.actionHandlers[actionId].push(callback);
		return this;
	}

	fireLocalAction(actionId, eventData){
		let handlers = this.actionHandlers[actionId] || [];
		for(var i=0;i<handlers.length;i++){
			try{
				handlers[i](eventData, this);
			}catch(e){
				console.error('apaf.View action handler error for ' + actionId, e);
			}
		}
	}

	getComponent(localId){
		if(this.componentsMap[localId]){
			return this.componentsMap[localId];
		}
		let prefixedId = this.prefixId(localId);
		return npaUi.getComponent(prefixedId);
	}

	/*
	 * The data methods below apply to the components of the view and to its data scopes (implicit scope and
	 * grid.Form nodes). The input fields are handled through their scope, never one by one.
	 * To address a single scope, use getScope(localId) (or getScope() for the implicit one).
	 */
	setData(data){
		this.viewData = Object.assign({}, data);
		let scopes = this.allScopes();
		for(var s=0;s<scopes.length;s++){
			try{
				scopes[s].setData(data);
			}catch(e){
				console.error('apaf.View#setData error on scope ' + scopes[s].getId(), e);
			}
		}
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && !this.isScoped(comp) && typeof comp.setData==='function'){
				try{
					comp.setData(data);
				}catch(e){
					console.error('apaf.View#setData error on component ' + localId, e);
				}
			}
		}
	}

	getData(){
		let result = Object.assign({}, this.viewData);
		let scopes = this.allScopes();
		for(var s=0;s<scopes.length;s++){
			try{
				Object.assign(result, scopes[s].getData());
			}catch(e){
				console.error('apaf.View#getData error on scope ' + scopes[s].getId(), e);
			}
		}
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && !this.isScoped(comp) && typeof comp.getData==='function'){
				try{
					let compData = comp.getData();
					if(compData && typeof compData==='object'){
						Object.assign(result, compData);
					}
				}catch(e){
					console.error('apaf.View#getData error on component ' + localId, e);
				}
			}
		}
		return result;
	}

	setEditMode(editable){
		let scopes = this.allScopes();
		for(var s=0;s<scopes.length;s++){
			try{
				scopes[s].setEditMode(editable);
			}catch(e){
				console.error('apaf.View#setEditMode error on scope ' + scopes[s].getId(), e);
			}
		}
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && !this.isScoped(comp) && typeof comp.setEditMode==='function'){
				try{
					comp.setEditMode(editable);
				}catch(e){
					console.error('apaf.View#setEditMode error on component ' + localId, e);
				}
			}
		}
	}

	isValid(){
		let valid = true;
		let scopes = this.allScopes();
		for(var s=0;s<scopes.length;s++){
			try{
				if(!scopes[s].isValid()){
					valid = false;
				}
			}catch(e){
				console.error('apaf.View#isValid error on scope ' + scopes[s].getId(), e);
			}
		}
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && !this.isScoped(comp) && typeof comp.isValid==='function'){
				try{
					if(!comp.isValid()){
						valid = false;
					}
				}catch(e){
					console.error('apaf.View#isValid error on component ' + localId, e);
				}
			}
		}
		return valid;
	}

	onItemSelected(item){
		this.setData(item || {});
		for(var localId in this.componentsMap){
			let comp = this.componentsMap[localId];
			if(comp && !this.isScoped(comp) && typeof comp.onItemSelected==='function'){
				try{
					comp.onItemSelected(item);
				}catch(e){
					console.error('apaf.View#onItemSelected error on component ' + localId, e);
				}
			}
		}
	}

	destroy(){
		// 1. Destroy components in reverse creation order
		for(var i=this.componentIds.length-1;i>=0;i--){
			let compId = this.componentIds[i];
			try{
				let comp = npaUi.getComponent(compId);
				if(comp && typeof comp.destroy==='function'){
					comp.destroy();
				}
			}catch(e){
				console.error('Error destroying component ' + compId, e);
			}
			npaUi.unLoad(compId);
		}

		// 1b. Dispose the data scopes (fields are already unregistered)
		this.disposeScopes();

		// 2. Unregister scoped action handlers from npaUi
		for(var actionKey in this.actionHandlers){
			let prefixedAction = this.prefixAction(actionKey);
			if(npaUi.actionHandlers){
				delete npaUi.actionHandlers[prefixedAction];
			}
		}

		// 3. Clean up DOM
		this.parentDiv().empty();

		// 4. Reset internal state
		this.componentsMap = {};
		this.componentIds = [];
		this.actionHandlers = {};
		this.viewData = {};
	}
};

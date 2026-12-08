/*
 * apafViewWiring.js - Analysis and management of view wirings, events, and references
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Provides inspection, validation, and batch updates of event wirings, selection providers,
 * data managers, and actions within APAF view definitions (matching section 4.4 and Phase 4 of APAF_Grids_Analysis.md).
 *
 * Operates purely on JSON data and descriptors without DOM dependencies, making it testable
 * in Node.js (via require) and browser (apaf.view.wiring).
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.wiring = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){
	'use strict';

	const clone = function(obj){
		return typeof obj==='undefined' ? undefined : JSON.parse(JSON.stringify(obj));
	};

	/**
	 * Scans a view definition node tree and extracts all wiring-related entities:
	 * - selectionProviders: nodes capable of emitting selection (e.g. Datatable, SelectionList, Tree)
	 * - selectionConsumers: nodes that consume a selectionProvider (e.g. grid.Form, Form, DatatypeForm)
	 * - managers: data manager nodes (DataManager, DatatypeManager, UserDatatypeManager)
	 * - managerConsumers: nodes referencing a manager (manager property or datasource.manager)
	 * - actions: nodes defining action triggers (buttons, toolbars, apaf.Field.button)
	 * - scopes: data scopes (grid.Form) and their contained input fields
	 *
	 * @param {object} rootNode - Root node of the view definition
	 * @param {object} [registry] - Optional descriptor registry
	 * @returns {object} Wiring analysis object
	 */
	const analyzeWirings = function(rootNode, registry){
		let result = {
			providers: [],
			selectionConsumers: [],
			managers: [],
			managerConsumers: [],
			actions: [],
			scopes: []
		};

		if(!rootNode || typeof rootNode!=='object'){
			return result;
		}

		let currentScope = null;

		let walk = function(node, parentScope){
			if(!node || typeof node!=='object') return;

			let d = registry ? registry.findForNode(node) : null;
			let config = node.configuration || {};
			let nodeId = node.id || '';
			let nodeType = node.type || '';
			let nodeLabel = config.label || config.title || nodeId || nodeType;

			// Check for Scope (grid.Form)
			let thisScope = parentScope;
			if(nodeType === 'grid.Form'){
				thisScope = {
					id: nodeId,
					type: 'grid.Form',
					selectionProvider: config.selectionProvider || '',
					fields: []
				};
				result.scopes.push(thisScope);
				result.selectionConsumers.push({
					id: nodeId,
					type: 'grid.Form',
					label: nodeLabel,
					property: 'selectionProvider',
					target: 'configuration',
					currentProvider: config.selectionProvider || ''
				});
			}

			// Check for Selection Provider (has 'select' event or known table/list types)
			let emitsSelect = false;
			if(d && Array.isArray(d.events)){
				emitsSelect = d.events.some(function(e){ return e && e.name === 'select'; });
			}
			if(!emitsSelect && (nodeType === 'Datatable' || nodeType === 'SelectionList' || nodeType === 'Tree' || nodeType === 'List')){
				emitsSelect = true;
			}
			if(emitsSelect && nodeId){
				result.providers.push({
					id: nodeId,
					type: nodeType,
					label: nodeLabel
				});
			}

			// Check for Selection Consumer in other components
			if(nodeType !== 'grid.Form' && typeof config.selectionProvider !== 'undefined'){
				result.selectionConsumers.push({
					id: nodeId,
					type: nodeType,
					label: nodeLabel,
					property: 'selectionProvider',
					target: 'configuration',
					currentProvider: config.selectionProvider || ''
				});
			}

			// Check for Data Managers
			if(nodeType === 'DataManager' || nodeType === 'apaf.DatatypeManager' || nodeType === 'UserDatatypeManager'){
				result.managers.push({
					id: nodeId,
					type: nodeType,
					label: nodeLabel
				});
			}

			// Check for Data Manager Consumers
			if(config.manager && typeof config.manager === 'string'){
				result.managerConsumers.push({
					id: nodeId,
					type: nodeType,
					label: nodeLabel,
					property: 'manager',
					target: 'configuration',
					currentManager: config.manager
				});
			}else if(config.datasource && config.datasource.manager && typeof config.datasource.manager === 'string'){
				result.managerConsumers.push({
					id: nodeId,
					type: nodeType,
					label: nodeLabel,
					property: 'datasource.manager',
					target: 'configuration',
					currentManager: config.datasource.manager
				});
			}

			// Check for Actions
			if(nodeType === 'apaf.Field' && config.fieldType === 'button' && config.actionId){
				result.actions.push({
					id: nodeId,
					type: 'apaf.Field.button',
					label: config.label || nodeId,
					actionId: config.actionId,
					buttonType: config.buttonType || 'primary'
				});
			}else if(nodeType === 'Button' && config.actionId){
				result.actions.push({
					id: nodeId,
					type: 'Button',
					label: config.label || nodeId,
					actionId: config.actionId
				});
			}else if(Array.isArray(config.actions)){
				config.actions.forEach(function(act, actIdx){
					if(act && act.actionId){
						result.actions.push({
							id: nodeId,
							type: nodeType,
							label: (config.label ? config.label + ' > ' : '') + (act.label || act.actionId || ('Action #' + (actIdx + 1))),
							actionId: act.actionId,
							subIndex: actIdx
						});
					}
				});
			}else if(Array.isArray(config.buttons)){
				config.buttons.forEach(function(btn, btnIdx){
					if(btn && btn.actionId){
						result.actions.push({
							id: nodeId,
							type: nodeType,
							label: (config.label ? config.label + ' > ' : '') + (btn.label || btn.actionId || ('Button #' + (btnIdx + 1))),
							actionId: btn.actionId,
							subIndex: btnIdx
						});
					}
				});
			}

			// Check for field attached to scope
			if(nodeType === 'apaf.Field' && thisScope){
				thisScope.fields.push({
					id: nodeId,
					name: config.name || nodeId,
					fieldType: config.fieldType || 'text',
					label: config.label || config.name || nodeId
				});
			}

			// Recurse children
			if(Array.isArray(node.children)){
				node.children.forEach(function(c){ walk(c, thisScope); });
			}
			if(node.slots && typeof node.slots === 'object'){
				Object.keys(node.slots).forEach(function(k){
					if(Array.isArray(node.slots[k])){
						node.slots[k].forEach(function(c){ walk(c, thisScope); });
					}
				});
			}
		};

		walk(rootNode, null);
		return result;
	};

	/**
	 * Validates all references in the view definition and returns dangling or invalid references.
	 *
	 * @param {object} rootNode - Root node of the view definition
	 * @param {object} [registry] - Optional descriptor registry
	 * @returns {Array<object>} List of validation issues
	 */
	const validateWirings = function(rootNode, registry){
		let issues = [];
		if(!rootNode || typeof rootNode!=='object') return issues;

		let allIds = [];
		let collectIds = function(node){
			if(!node || typeof node!=='object') return;
			if(node.id && allIds.indexOf(node.id) < 0) allIds.push(node.id);
			if(Array.isArray(node.children)) node.children.forEach(collectIds);
			if(node.slots && typeof node.slots === 'object'){
				Object.keys(node.slots).forEach(function(k){
					if(Array.isArray(node.slots[k])) node.slots[k].forEach(collectIds);
				});
			}
		};
		collectIds(rootNode);

		let checkNode = function(node){
			if(!node || typeof node!=='object') return;
			let config = node.configuration || {};

			if(config.selectionProvider && typeof config.selectionProvider === 'string' && config.selectionProvider.trim().length > 0){
				if(allIds.indexOf(config.selectionProvider) < 0){
					issues.push({
						nodeId: node.id,
						type: node.type,
						property: 'selectionProvider',
						targetId: config.selectionProvider,
						message: 'Referenced selectionProvider "' + config.selectionProvider + '" does not exist in the view'
					});
				}
			}

			if(config.manager && typeof config.manager === 'string' && config.manager.trim().length > 0){
				if(allIds.indexOf(config.manager) < 0){
					issues.push({
						nodeId: node.id,
						type: node.type,
						property: 'manager',
						targetId: config.manager,
						message: 'Referenced manager "' + config.manager + '" does not exist in the view'
					});
				}
			}

			if(config.parentId && typeof config.parentId === 'string' && config.parentId.trim().length > 0){
				if(allIds.indexOf(config.parentId) < 0){
					issues.push({
						nodeId: node.id,
						type: node.type,
						property: 'parentId',
						targetId: config.parentId,
						message: 'Referenced parentId "' + config.parentId + '" does not exist in the view'
					});
				}
			}

			if(Array.isArray(node.children)) node.children.forEach(checkNode);
			if(node.slots && typeof node.slots === 'object'){
				Object.keys(node.slots).forEach(function(k){
					if(Array.isArray(node.slots[k])) node.slots[k].forEach(checkNode);
				});
			}
		};

		checkNode(rootNode);
		return issues;
	};

	/**
	 * Updates a node's wiring property in a deep-cloned tree.
	 *
	 * @param {object} rootNode - Root node of the view definition
	 * @param {Array<object>} updates - List of updates [{ nodeId, property, value }]
	 * @returns {object} Updated root node clone
	 */
	const applyWiringUpdates = function(rootNode, updates){
		let cloned = clone(rootNode);
		if(!Array.isArray(updates) || updates.length === 0){
			return cloned;
		}

		let findAndSet = function(node, targetId, propPath, val){
			if(!node || typeof node!=='object') return false;
			if(node.id === targetId){
				node.configuration = node.configuration || {};
				if(propPath.indexOf('.') >= 0){
					let parts = propPath.split('.');
					let curr = node.configuration;
					for(let i=0; i<parts.length-1; i++){
						curr[parts[i]] = curr[parts[i]] || {};
						curr = curr[parts[i]];
					}
					if(val === '' || typeof val === 'undefined'){
						delete curr[parts[parts.length-1]];
					}else{
						curr[parts[parts.length-1]] = val;
					}
				}else{
					if(val === '' || typeof val === 'undefined'){
						delete node.configuration[propPath];
					}else{
						node.configuration[propPath] = val;
					}
				}
				return true;
			}

			if(Array.isArray(node.children)){
				for(let i=0; i<node.children.length; i++){
					if(findAndSet(node.children[i], targetId, propPath, val)) return true;
				}
			}
			if(node.slots && typeof node.slots === 'object'){
				let keys = Object.keys(node.slots);
				for(let k=0; k<keys.length; k++){
					let list = node.slots[keys[k]];
					if(Array.isArray(list)){
						for(let i=0; i<list.length; i++){
							if(findAndSet(list[i], targetId, propPath, val)) return true;
						}
					}
				}
			}
			return false;
		};

		updates.forEach(function(u){
			if(u && u.nodeId && u.property){
				findAndSet(cloned, u.nodeId, u.property, u.value);
			}
		});

		return cloned;
	};

	return {
		analyzeWirings: analyzeWirings,
		validateWirings: validateWirings,
		applyWiringUpdates: applyWiringUpdates
	};
});

/*
 * apafViewGenerator.js - Generation of APAF Views from Datatypes and templates
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Implements generation of structured view definitions from Datatype definitions
 * (matching section 4.5.4, 6.3 and Phase 4 of APAF_Grids_Analysis.md).
 *
 * The module operates purely on JSON data and descriptors without DOM dependencies,
 * making it testable in Node.js as well as in the browser.
 */
(function(root, factory){
	if(typeof module==='object' && module.exports){
		module.exports = factory();
	}else{
		root.apaf = root.apaf || {};
		root.apaf.view = root.apaf.view || {};
		root.apaf.view.generator = factory();
	}
})(typeof window!=='undefined' ? window : globalThis, function(){
	'use strict';

	const DEFAULT_FULL_WIDTH_TYPES = ['textarea', 'richText', 'json', 'javascript'];

	const clone = function(obj){
		return typeof obj==='undefined' ? undefined : JSON.parse(JSON.stringify(obj));
	};

	const generateId = function(prefix, usedIds){
		prefix = prefix || 'item';
		let candidate = prefix + '1';
		let n = 1;
		while(usedIds.indexOf(candidate) >= 0){
			n++;
			candidate = prefix + n;
		}
		usedIds.push(candidate);
		return candidate;
	};

	/**
	 * Maps a datatype field type to the corresponding apaf.Field fieldType.
	 */
	const mapFieldType = function(datatypeType){
		if(!datatypeType || typeof datatypeType!=='string'){
			return 'text';
		}
		let t = datatypeType.toLowerCase();
		if(t==='text') return 'text';
		if(t==='password' || t==='passwordcheck') return 'password';
		if(t==='url') return 'url';
		if(t==='integer' || t==='number') return 'integer';
		if(t==='date') return 'date';
		if(t==='timestamp') return 'timestamp';
		if(t==='option' || t==='check') return 'check';
		if(t==='switch') return 'switch';
		if(t==='radio') return 'radio';
		if(t==='color') return 'color';
		if(t==='range') return 'range';
		if(t==='select') return 'select';
		if(t==='textarea') return 'textarea';
		if(t==='richtext') return 'richText';
		if(t==='json') return 'json';
		if(t==='javascript') return 'javascript';
		if(t==='button') return 'button';
		if(t==='array') return 'textarea';
		return 'text';
	};

	/**
	 * Sorts fields by displayIndex ascending; keeps original order for undefined or equal indices.
	 */
	const sortFields = function(fields){
		if(!Array.isArray(fields)){
			return [];
		}
		return fields.slice().sort(function(a, b){
			let idxA = typeof a.displayIndex==='number' ? a.displayIndex : 99999;
			let idxB = typeof b.displayIndex==='number' ? b.displayIndex : 99999;
			return idxA - idxB;
		});
	};

	/**
	 * Builds an apaf.Field node from a datatype field definition.
	 */
	const generateFieldNode = function(fieldDef, options, usedIds){
		options = options || {};
		usedIds = usedIds || [];
		let fieldType = mapFieldType(fieldDef.type);
		let id = generateId('field', usedIds);
		let config = {
			"fieldType": fieldType,
			"name": fieldDef.name || id,
			"label": typeof fieldDef.label==='string' ? fieldDef.label : (fieldDef.name || id),
			"labelPosition": options.labelPosition || 'top',
			"required": !!fieldDef.required
		};

		if(typeof fieldDef.placeholder==='string' && fieldDef.placeholder.length > 0){
			config.placeholder = fieldDef.placeholder;
		}
		if(typeof fieldDef.help==='string' && fieldDef.help.length > 0){
			config.help = fieldDef.help;
		}
		if(typeof fieldDef.default!=='undefined'){
			config.default = fieldDef.default;
		}else if(typeof fieldDef.defaultValue!=='undefined'){
			config.default = fieldDef.defaultValue;
		}
		if(Array.isArray(fieldDef.options) && fieldDef.options.length > 0){
			config.options = clone(fieldDef.options);
		}
		if(typeof fieldDef.min==='number'){
			config.min = fieldDef.min;
		}
		if(typeof fieldDef.max==='number'){
			config.max = fieldDef.max;
		}
		if(typeof fieldDef.step==='number'){
			config.step = fieldDef.step;
		}
		if(typeof fieldDef.height==='number' || typeof fieldDef.height==='string'){
			config.height = fieldDef.height;
		}
		if(typeof fieldDef.rows==='number'){
			config.rows = fieldDef.rows;
		}

		return {
			"id": id,
			"type": "apaf.Field",
			"version": "1.0.0",
			"configuration": config
		};
	};

	/**
	 * Builds grid.Row and grid.Cell nodes for a list of field nodes according to column layout.
	 */
	const buildRows = function(fieldNodes, options, usedIds){
		options = options || {};
		usedIds = usedIds || [];
		let columns = options.columns || 2;
		let fullWidthTypes = options.fullWidthTypes || DEFAULT_FULL_WIDTH_TYPES;
		let rows = [];

		if(columns === 1){
			fieldNodes.forEach(function(fieldNode){
				let cellId = generateId('cell', usedIds);
				let rowId = generateId('row', usedIds);
				rows.push({
					"id": rowId,
					"type": "grid.Row",
					"children": [
						{
							"id": cellId,
							"type": "grid.Cell",
							"span": 12,
							"children": [fieldNode]
						}
					]
				});
			});
		}else if(columns === 'auto' || columns === 'flow'){
			let currentRow = null;
			let currentUsed = 0;

			fieldNodes.forEach(function(fieldNode){
				let fType = fieldNode.configuration ? fieldNode.configuration.fieldType : 'text';
				let isFull = fullWidthTypes.indexOf(fType) >= 0;
				let span = isFull ? 12 : 6;

				if(currentRow === null || (currentUsed + span > 12)){
					currentRow = {
						"id": generateId('row', usedIds),
						"type": "grid.Row",
						"children": []
					};
					rows.push(currentRow);
					currentUsed = 0;
				}

				currentRow.children.push({
					"id": generateId('cell', usedIds),
					"type": "grid.Cell",
					"span": span,
					"children": [fieldNode]
				});
				currentUsed += span;
			});
		}else{
			// columns === 2 (default)
			let i = 0;
			while(i < fieldNodes.length){
				let nodeA = fieldNodes[i];
				let fTypeA = nodeA.configuration ? nodeA.configuration.fieldType : 'text';
				let isFullA = fullWidthTypes.indexOf(fTypeA) >= 0;

				let rowId = generateId('row', usedIds);

				if(isFullA){
					rows.push({
						"id": rowId,
						"type": "grid.Row",
						"children": [
							{
								"id": generateId('cell', usedIds),
								"type": "grid.Cell",
								"span": 12,
								"children": [nodeA]
							}
						]
					});
					i++;
				}else if(i + 1 < fieldNodes.length){
					let nodeB = fieldNodes[i + 1];
					let fTypeB = nodeB.configuration ? nodeB.configuration.fieldType : 'text';
					let isFullB = fullWidthTypes.indexOf(fTypeB) >= 0;

					if(isFullB){
						// First cell alone in row, then next iteration handles nodeB
						rows.push({
							"id": rowId,
							"type": "grid.Row",
							"children": [
								{
									"id": generateId('cell', usedIds),
									"type": "grid.Cell",
									"span": 6,
									"children": [nodeA]
								}
							]
						});
						i++;
					}else{
						rows.push({
							"id": rowId,
							"type": "grid.Row",
							"children": [
								{
									"id": generateId('cell', usedIds),
									"type": "grid.Cell",
									"span": 6,
									"children": [nodeA]
								},
								{
									"id": generateId('cell', usedIds),
									"type": "grid.Cell",
									"span": 6,
									"children": [nodeB]
								}
							]
						});
						i += 2;
					}
				}else{
					// Last single cell
					rows.push({
						"id": rowId,
						"type": "grid.Row",
						"children": [
							{
								"id": generateId('cell', usedIds),
								"type": "grid.Cell",
								"span": 6,
								"children": [nodeA]
							}
						]
					});
					i++;
				}
			}
		}

		return rows;
	};

	/**
	 * Generates a full view definition from a Datatype definition.
	 *
	 * datatypeDef: { name, label, fields: [...] }
	 * options:
	 *   - columns: 1 | 2 | 'auto' (default: 2)
	 *   - labelPosition: 'top' | 'left' | 'hidden' (default: 'top')
	 *   - wrapInForm: boolean (default: true)
	 *   - formId: string (default: 'scope1')
	 *   - selectionProvider: string (default: '')
	 *   - includeFields: array of string names (optional filter)
	 *   - excludeFields: array of string names (optional filter)
	 *
	 * Returns: { params: [], root: {...} }
	 */
	const generateFromDatatype = function(datatypeDef, options){
		if(!datatypeDef || typeof datatypeDef!=='object'){
			throw new Error('generateFromDatatype: a datatype definition object is required');
		}

		options = options || {};
		let usedIds = [];

		let sorted = sortFields(datatypeDef.fields || []);

		if(Array.isArray(options.includeFields) && options.includeFields.length > 0){
			sorted = sorted.filter(function(f){ return options.includeFields.indexOf(f.name) >= 0; });
		}
		if(Array.isArray(options.excludeFields) && options.excludeFields.length > 0){
			sorted = sorted.filter(function(f){ return options.excludeFields.indexOf(f.name) < 0; });
		}

		let fieldNodes = sorted.map(function(f){
			return generateFieldNode(f, options, usedIds);
		});

		let rows = buildRows(fieldNodes, options, usedIds);

		let wrapInForm = options.wrapInForm!==false;
		var rootNode;

		if(wrapInForm){
			let formId = options.formId || generateId('scope', usedIds);
			let formConfig = {};
			if(options.selectionProvider){
				formConfig.selectionProvider = options.selectionProvider;
			}
			rootNode = {
				"id": formId,
				"type": "grid.Form",
				"configuration": formConfig,
				"children": rows
			};
		}else{
			if(rows.length === 1){
				rootNode = rows[0];
			}else{
				rootNode = {
					"id": generateId('scope', usedIds),
					"type": "grid.Form",
					"children": rows
				};
			}
		}

		return {
			"params": [],
			"root": rootNode
		};
	};

	/**
	 * Collects all field names used in apaf.Field nodes within a view definition or node.
	 */
	const collectFieldNames = function(rootNode){
		let names = [];
		let walk = function(node){
			if(!node || typeof node!=='object') return;
			if(node.type==='apaf.Field' && node.configuration && typeof node.configuration.name==='string'){
				if(names.indexOf(node.configuration.name) < 0){
					names.push(node.configuration.name);
				}
			}
			if(Array.isArray(node.children)){
				node.children.forEach(walk);
			}
			if(node.slots && typeof node.slots==='object'){
				Object.keys(node.slots).forEach(function(k){
					if(Array.isArray(node.slots[k])){
						node.slots[k].forEach(walk);
					}
				});
			}
		};
		walk(rootNode);
		return names;
	};

	/**
	 * Detects which fields from a Datatype definition are missing in a view definition.
	 * Returns an array of missing field definitions from datatypeDef.fields.
	 */
	const missingFields = function(datatypeDef, viewDefinition){
		if(!datatypeDef || !Array.isArray(datatypeDef.fields)){
			return [];
		}
		let root = (viewDefinition && viewDefinition.root) ? viewDefinition.root : viewDefinition;
		let existingNames = collectFieldNames(root);
		let sorted = sortFields(datatypeDef.fields);

		return sorted.filter(function(f){
			return f && f.name && existingNames.indexOf(f.name) < 0;
		});
	};

	/**
	 * Adds missing fields from a Datatype definition to a view definition.
	 * Appends new rows to the first grid.Form found in the tree, or to the root children.
	 */
	const addMissingFields = function(datatypeDef, viewDefinition, options){
		let missing = missingFields(datatypeDef, viewDefinition);
		if(missing.length === 0){
			return {"viewDefinition": viewDefinition, "addedCount": 0};
		}

		options = options || {};
		let clonedDef = clone(viewDefinition) || {"params": [], "root": {"type": "grid.Form", "id": "scope1", "children": []}};
		let root = clonedDef.root;

		// Collect all existing ids
		let usedIds = [];
		let collectIds = function(node){
			if(!node || typeof node!=='object') return;
			if(node.id && usedIds.indexOf(node.id) < 0) usedIds.push(node.id);
			if(Array.isArray(node.children)) node.children.forEach(collectIds);
			if(node.slots && typeof node.slots==='object'){
				Object.keys(node.slots).forEach(function(k){
					if(Array.isArray(node.slots[k])) node.slots[k].forEach(collectIds);
				});
			}
		};
		collectIds(root);

		let fieldNodes = missing.map(function(f){
			return generateFieldNode(f, options, usedIds);
		});

		let newRows = buildRows(fieldNodes, options, usedIds);

		// Find the target container (prefer first grid.Form, else root)
		var targetContainer = null;
		let findContainer = function(node){
			if(!node || typeof node!=='object' || targetContainer!==null) return;
			if(node.type==='grid.Form' && Array.isArray(node.children)){
				targetContainer = node;
				return;
			}
			if(Array.isArray(node.children)){
				node.children.forEach(findContainer);
			}
		};
		findContainer(root);

		if(targetContainer===null && Array.isArray(root.children)){
			targetContainer = root;
		}

		if(targetContainer && Array.isArray(targetContainer.children)){
			newRows.forEach(function(r){ targetContainer.children.push(r); });
		}

		return {
			"viewDefinition": clonedDef,
			"addedCount": missing.length
		};
	};

	return {
		"mapFieldType": mapFieldType,
		"sortFields": sortFields,
		"generateFieldNode": generateFieldNode,
		"buildRows": buildRows,
		"generateFromDatatype": generateFromDatatype,
		"collectFieldNames": collectFieldNames,
		"missingFields": missingFields,
		"addMissingFields": addMissingFields
	};
});

/*
 * generatorTest.js - Unit tests for apafViewGenerator.js
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 */
const assert = require('assert');
const generator = require('./apafViewGenerator');

var passed = 0;
function test(name, fn){
	try{
		fn();
		passed++;
	}catch(e){
		console.error('FAIL: ' + name);
		console.error(e);
		process.exit(1);
	}
}

const sampleDatatype = {
	"id": "customer_dt_1",
	"name": "customer",
	"label": "Client",
	"fields": [
		{"name": "lastName", "label": "Nom de famille", "type": "text", "required": true, "displayIndex": 2},
		{"name": "firstName", "label": "Prénom", "type": "text", "required": false, "displayIndex": 1},
		{"name": "email", "label": "Email", "type": "text", "required": true, "displayIndex": 3},
		{"name": "birthDate", "label": "Date de naissance", "type": "date", "displayIndex": 4},
		{"name": "active", "label": "Actif", "type": "switch", "displayIndex": 5, "default": true},
		{"name": "rating", "label": "Note", "type": "range", "min": 1, "max": 5, "step": 1, "displayIndex": 6},
		{"name": "notes", "label": "Remarques", "type": "textarea", "rows": 4, "displayIndex": 7},
		{"name": "config", "label": "Configuration", "type": "json", "displayIndex": 8}
	]
};

// 1. Type mapping
test('mapFieldType correctly maps all supported types', function(){
	assert.strictEqual(generator.mapFieldType('text'), 'text');
	assert.strictEqual(generator.mapFieldType('password'), 'password');
	assert.strictEqual(generator.mapFieldType('passwordCheck'), 'password');
	assert.strictEqual(generator.mapFieldType('url'), 'url');
	assert.strictEqual(generator.mapFieldType('integer'), 'integer');
	assert.strictEqual(generator.mapFieldType('number'), 'integer');
	assert.strictEqual(generator.mapFieldType('date'), 'date');
	assert.strictEqual(generator.mapFieldType('timestamp'), 'timestamp');
	assert.strictEqual(generator.mapFieldType('option'), 'check');
	assert.strictEqual(generator.mapFieldType('check'), 'check');
	assert.strictEqual(generator.mapFieldType('switch'), 'switch');
	assert.strictEqual(generator.mapFieldType('radio'), 'radio');
	assert.strictEqual(generator.mapFieldType('color'), 'color');
	assert.strictEqual(generator.mapFieldType('range'), 'range');
	assert.strictEqual(generator.mapFieldType('select'), 'select');
	assert.strictEqual(generator.mapFieldType('textarea'), 'textarea');
	assert.strictEqual(generator.mapFieldType('richText'), 'richText');
	assert.strictEqual(generator.mapFieldType('json'), 'json');
	assert.strictEqual(generator.mapFieldType('javascript'), 'javascript');
	assert.strictEqual(generator.mapFieldType('button'), 'button');
	assert.strictEqual(generator.mapFieldType('array'), 'textarea');
	assert.strictEqual(generator.mapFieldType('unknownCustom'), 'text');
	assert.strictEqual(generator.mapFieldType(null), 'text');
});

// 2. Sorting by displayIndex
test('sortFields orders fields by displayIndex', function(){
	let sorted = generator.sortFields(sampleDatatype.fields);
	assert.strictEqual(sorted[0].name, 'firstName'); // displayIndex 1
	assert.strictEqual(sorted[1].name, 'lastName');  // displayIndex 2
	assert.strictEqual(sorted[2].name, 'email');     // displayIndex 3
	assert.strictEqual(sorted[3].name, 'birthDate'); // displayIndex 4
	assert.strictEqual(sorted[4].name, 'active');    // displayIndex 5
	assert.strictEqual(sorted[5].name, 'rating');    // displayIndex 6
	assert.strictEqual(sorted[6].name, 'notes');     // displayIndex 7
	assert.strictEqual(sorted[7].name, 'config');    // displayIndex 8
});

// 3. Field node generation
test('generateFieldNode builds apaf.Field structure with all attributes', function(){
	let usedIds = [];
	let fieldNode = generator.generateFieldNode(sampleDatatype.fields[0], {labelPosition: 'top'}, usedIds);
	assert.strictEqual(fieldNode.type, 'apaf.Field');
	assert.strictEqual(fieldNode.version, '1.0.0');
	assert.strictEqual(fieldNode.id, 'field1');
	assert.strictEqual(fieldNode.configuration.name, 'lastName');
	assert.strictEqual(fieldNode.configuration.label, 'Nom de famille');
	assert.strictEqual(fieldNode.configuration.fieldType, 'text');
	assert.strictEqual(fieldNode.configuration.labelPosition, 'top');
	assert.strictEqual(fieldNode.configuration.required, true);

	let rangeField = sampleDatatype.fields.find(function(f){ return f.name === 'rating'; });
	let rangeNode = generator.generateFieldNode(rangeField, {}, usedIds);
	assert.strictEqual(rangeNode.id, 'field2');
	assert.strictEqual(rangeNode.configuration.fieldType, 'range');
	assert.strictEqual(rangeNode.configuration.min, 1);
	assert.strictEqual(rangeNode.configuration.max, 5);
	assert.strictEqual(rangeNode.configuration.step, 1);
});

// 4. Generation with 2 columns (default)
test('generateFromDatatype 2 columns pairs fields and gives full width to textarea/json', function(){
	let viewDef = generator.generateFromDatatype(sampleDatatype, {columns: 2, formId: 'clientForm'});
	assert.strictEqual(viewDef.root.type, 'grid.Form');
	assert.strictEqual(viewDef.root.id, 'clientForm');
	let rows = viewDef.root.children;
	assert(rows.length > 0);

	// First row should have firstName (span 6) and lastName (span 6)
	assert.strictEqual(rows[0].type, 'grid.Row');
	assert.strictEqual(rows[0].children.length, 2);
	assert.strictEqual(rows[0].children[0].span, 6);
	assert.strictEqual(rows[0].children[0].children[0].configuration.name, 'firstName');
	assert.strictEqual(rows[0].children[1].span, 6);
	assert.strictEqual(rows[0].children[1].children[0].configuration.name, 'lastName');

	// Row with notes (textarea) should have 1 cell with span 12
	let notesRow = rows.find(function(r){
		return r.children.some(function(c){
			return c.children[0] && c.children[0].configuration.name === 'notes';
		});
	});
	assert(notesRow);
	assert.strictEqual(notesRow.children.length, 1);
	assert.strictEqual(notesRow.children[0].span, 12);
	assert.strictEqual(notesRow.children[0].children[0].configuration.fieldType, 'textarea');

	// Row with config (json) should have 1 cell with span 12
	let configRow = rows.find(function(r){
		return r.children.some(function(c){
			return c.children[0] && c.children[0].configuration.name === 'config';
		});
	});
	assert(configRow);
	assert.strictEqual(configRow.children.length, 1);
	assert.strictEqual(configRow.children[0].span, 12);
	assert.strictEqual(configRow.children[0].children[0].configuration.fieldType, 'json');
});

// 5. Generation with 1 column
test('generateFromDatatype 1 column creates span 12 for every field', function(){
	let viewDef = generator.generateFromDatatype(sampleDatatype, {columns: 1});
	let rows = viewDef.root.children;
	assert.strictEqual(rows.length, 8);
	rows.forEach(function(r){
		assert.strictEqual(r.children.length, 1);
		assert.strictEqual(r.children[0].span, 12);
	});
});

// 6. Filtering with includeFields and excludeFields
test('generateFromDatatype supports includeFields and excludeFields', function(){
	let filtered = generator.generateFromDatatype(sampleDatatype, {
		includeFields: ['firstName', 'lastName']
	});
	let fieldNames = generator.collectFieldNames(filtered.root);
	assert.deepStrictEqual(fieldNames, ['firstName', 'lastName']);

	let excluded = generator.generateFromDatatype(sampleDatatype, {
		excludeFields: ['notes', 'config']
	});
	let excludedNames = generator.collectFieldNames(excluded.root);
	assert.strictEqual(excludedNames.indexOf('notes'), -1);
	assert.strictEqual(excludedNames.indexOf('config'), -1);
	assert.strictEqual(excludedNames.length, 6);
});

// 7. Field collection and missing fields detection
test('collectFieldNames and missingFields accurately detect absent fields', function(){
	let partialDef = generator.generateFromDatatype(sampleDatatype, {
		includeFields: ['firstName', 'lastName', 'email']
	});

	let names = generator.collectFieldNames(partialDef.root);
	assert.deepStrictEqual(names, ['firstName', 'lastName', 'email']);

	let missing = generator.missingFields(sampleDatatype, partialDef);
	assert.strictEqual(missing.length, 5);
	let missingNames = missing.map(function(f){ return f.name; });
	assert.deepStrictEqual(missingNames, ['birthDate', 'active', 'rating', 'notes', 'config']);
});

// 8. addMissingFields appends absent fields to existing view
test('addMissingFields updates view definition with newly added fields', function(){
	let partialDef = generator.generateFromDatatype(sampleDatatype, {
		includeFields: ['firstName', 'lastName']
	});

	let result = generator.addMissingFields(sampleDatatype, partialDef, {columns: 2});
	assert.strictEqual(result.addedCount, 6);

	let allNames = generator.collectFieldNames(result.viewDefinition.root);
	assert.strictEqual(allNames.length, 8);
	assert(allNames.indexOf('birthDate') >= 0);
	assert(allNames.indexOf('notes') >= 0);

	let remainingMissing = generator.missingFields(sampleDatatype, result.viewDefinition);
	assert.strictEqual(remainingMissing.length, 0);
});

// 9. Error cases
test('generateFromDatatype handles invalid arguments gracefully', function(){
	assert.throws(function(){
		generator.generateFromDatatype(null);
	}, /a datatype definition object is required/);
});

console.log(passed + ' tests passed successfully!');

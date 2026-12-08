/*
 * wiringTest.js - Unit tests for apafViewWiring.js
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 */

const assert = require('assert');
const wiring = require('./apafViewWiring.js');

console.log('Testing apafViewWiring.js...');

let sampleTree = {
	id: 'scope1',
	type: 'grid.Form',
	configuration: {
		selectionProvider: 'customerTable'
	},
	children: [
		{
			id: 'row1',
			type: 'grid.Row',
			children: [
				{
					id: 'cell1',
					type: 'grid.Cell',
					span: 6,
					children: [
						{
							id: 'customerTable',
							type: 'Datatable',
							configuration: {
								manager: 'customerManager',
								label: 'Customer Table'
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
							id: 'fieldFirstName',
							type: 'apaf.Field',
							configuration: {
								fieldType: 'text',
								name: 'firstName',
								label: 'First Name'
							}
						},
						{
							id: 'saveBtn',
							type: 'apaf.Field',
							configuration: {
								fieldType: 'button',
								label: 'Save',
								actionId: 'saveCustomer',
								buttonType: 'primary'
							}
						}
					]
				}
			]
		},
		{
			id: 'customerManager',
			type: 'DataManager',
			configuration: {
				label: 'Customer Data Manager'
			}
		}
	]
};

// 1. Test analyzeWirings
let analysis = wiring.analyzeWirings(sampleTree);
assert(analysis.providers.length === 1, 'Expected 1 provider, got ' + analysis.providers.length);
assert(analysis.providers[0].id === 'customerTable', 'Provider id should be customerTable');
assert(analysis.selectionConsumers.length === 1, 'Expected 1 selection consumer, got ' + analysis.selectionConsumers.length);
assert(analysis.selectionConsumers[0].id === 'scope1', 'Selection consumer id should be scope1');
assert(analysis.selectionConsumers[0].currentProvider === 'customerTable', 'Current provider should be customerTable');

assert(analysis.managers.length === 1, 'Expected 1 manager, got ' + analysis.managers.length);
assert(analysis.managers[0].id === 'customerManager', 'Manager id should be customerManager');

assert(analysis.managerConsumers.length === 1, 'Expected 1 manager consumer, got ' + analysis.managerConsumers.length);
assert(analysis.managerConsumers[0].id === 'customerTable', 'Manager consumer should be customerTable');
assert(analysis.managerConsumers[0].currentManager === 'customerManager', 'Manager ref should be customerManager');

assert(analysis.actions.length === 1, 'Expected 1 action, got ' + analysis.actions.length);
assert(analysis.actions[0].actionId === 'saveCustomer', 'Action id should be saveCustomer');

assert(analysis.scopes.length === 1, 'Expected 1 scope, got ' + analysis.scopes.length);
assert(analysis.scopes[0].fields.length === 2, 'Expected 2 fields in scope, got ' + analysis.scopes[0].fields.length);

// 2. Test validateWirings with valid tree
let issues = wiring.validateWirings(sampleTree);
assert(issues.length === 0, 'Expected 0 validation issues, got ' + JSON.stringify(issues));

// 3. Test validateWirings with dangling reference
let brokenTree = JSON.parse(JSON.stringify(sampleTree));
brokenTree.configuration.selectionProvider = 'nonExistentTable';
brokenTree.children[0].children[0].children[0].configuration.manager = 'missingManager';
let brokenIssues = wiring.validateWirings(brokenTree);
assert(brokenIssues.length === 2, 'Expected 2 validation issues, got ' + brokenIssues.length);
assert(brokenIssues[0].targetId === 'nonExistentTable', 'Should detect dangling selectionProvider');
assert(brokenIssues[1].targetId === 'missingManager', 'Should detect dangling manager');

// 4. Test applyWiringUpdates
let updated = wiring.applyWiringUpdates(sampleTree, [
	{ nodeId: 'scope1', property: 'selectionProvider', value: 'otherTable' },
	{ nodeId: 'saveBtn', property: 'actionId', value: 'customSaveAction' }
]);
assert(updated.configuration.selectionProvider === 'otherTable', 'Should update selectionProvider');
assert(updated.children[0].children[1].children[1].configuration.actionId === 'customSaveAction', 'Should update actionId');

console.log('All wiring tests passed successfully!');

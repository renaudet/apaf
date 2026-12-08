/*
 * inputTest.js - Test harness for the apaf.Field component and the data scopes of apaf.View
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * The page offers a manual test bench (scenarios, setData / getData / isValid, simulated selection)
 * and a series of automated checks. Add ?autorun=1 to the URL to run the checks on load.
 */

var currentView = null;
var runSeq = 0;

const L = function(key, data){
	return npaUi.getLocalizedString('@' + key, data);
};

/* ---------- Scenarios of the manual test bench ---------- */

const FIELD_NAME = {"fieldType": "text","name": "name","label": "@apaf.page.inputTest.label.name","labelPosition": "top","required": true,"help": "@apaf.page.inputTest.help.name","placeholder": "@apaf.page.inputTest.placeholder.name"};
const FIELD_SINCE = {"fieldType": "date","name": "since","label": "@apaf.page.inputTest.label.since","labelPosition": "top"};
const FIELD_ACTIVE = {"fieldType": "check","name": "active","label": "@apaf.page.inputTest.label.active","labelPosition": "after"};

const cellOf = function(span, nodes){
	return {"type": "grid.Cell","span": span,"children": nodes};
};
const fieldNode = function(id, configuration){
	return {"id": id,"type": "apaf.Field","version": "1.0.0","configuration": configuration};
};
const withName = function(base, name){
	return Object.assign({}, base, {"name": name});
};

const SCENARIOS = {
	"free": {
		"title": "@apaf.page.inputTest.scenario.free",
		"definition": {
			"root": {"type": "grid.Row","children": [
				cellOf(6, [fieldNode('name', FIELD_NAME)]),
				cellOf(3, [fieldNode('since', FIELD_SINCE)]),
				cellOf(3, [fieldNode('active', FIELD_ACTIVE)])
			]}
		},
		"sample": function(view){
			view.setData({"name": "Alice Martin","since": "2024/05/17","active": true});
		}
	},
	"scopes": {
		"title": "@apaf.page.inputTest.scenario.scopes",
		"definition": {
			"root": {"type": "grid.Row","children": [
				cellOf(2, [{"id": "list","type": "Panel","version": "1.0.0","configuration": {"height": 60}}]),
				cellOf(5, [
					{"id": "customer","type": "grid.Form","configuration": {"selectionProvider": "list"},"children": [
						{"type": "grid.Row","children": [
							cellOf(8, [fieldNode('customerName', FIELD_NAME)]),
							cellOf(4, [fieldNode('customerSince', FIELD_SINCE)])
						]},
						{"type": "grid.Row","children": [cellOf(12, [fieldNode('customerActive', FIELD_ACTIVE)])]}
					]}
				]),
				cellOf(5, [
					{"id": "contact","type": "grid.Form","configuration": {"editable": true},"children": [
						{"type": "grid.Row","children": [
							cellOf(12, [fieldNode('contactName', withName(FIELD_NAME, 'name'))])
						]}
					]}
				])
			]}
		},
		"sample": function(view){
			view.getScope('customer').setData({"name": "Alice Martin","since": "2024/05/17","active": true});
			view.getScope('contact').setData({"name": "Bob Durand"});
		},
		"select": function(view){
			npaUi.fireEvent('select', {"source": view.prefixId('list'),"item": {"name": "Selected customer","since": "2026/01/31","active": false}});
		}
	},
	"positions": {
		"title": "@apaf.page.inputTest.scenario.positions",
		"definition": {
			"root": {"type": "grid.Row","children": [
				cellOf(6, [
					fieldNode('top', Object.assign({}, FIELD_NAME, {"name": "top","labelPosition": "top"})),
					fieldNode('left', Object.assign({}, FIELD_NAME, {"name": "left","labelPosition": "left","labelWidth": 30,"help": null})),
					fieldNode('hidden', Object.assign({}, FIELD_NAME, {"name": "hidden","labelPosition": "hidden","required": false}))
				]),
				cellOf(6, [
					fieldNode('dateLeft', Object.assign({}, FIELD_SINCE, {"name": "dateLeft","labelPosition": "left"})),
					fieldNode('checkAfter', Object.assign({}, FIELD_ACTIVE, {"name": "checkAfter"})),
					fieldNode('checkTop', Object.assign({}, FIELD_ACTIVE, {"name": "checkTop","labelPosition": "top"}))
				])
			]}
		},
		"sample": function(view){
			view.setData({"top": "top","left": "left","hidden": "hidden","dateLeft": "2026/12/01","checkAfter": true,"checkTop": false});
		}
	},
	"types": {
		"title": "@apaf.page.inputTest.scenario.types",
		"definition": {
			"root": {"type": "grid.Row","children": [
				cellOf(6, [
					fieldNode('t_text', {"fieldType": "text","name": "text","label": "text"}),
					fieldNode('t_password', {"fieldType": "password","name": "password","label": "password","minimumLength": 6}),
					fieldNode('t_passwordCheck', {"fieldType": "passwordCheck","name": "passwordCheck","label": "passwordCheck","checkField": "password"}),
					fieldNode('t_url', {"fieldType": "url","name": "url","label": "url"}),
					fieldNode('t_integer', {"fieldType": "integer","name": "integer","label": "integer","default": 33}),
					fieldNode('t_date', {"fieldType": "date","name": "date","label": "date"}),
					fieldNode('t_timestamp', {"fieldType": "timestamp","name": "timestamp","label": "timestamp"}),
					fieldNode('t_textarea', {"fieldType": "textarea","name": "textarea","label": "textarea","rows": 3})
				]),
				cellOf(6, [
					fieldNode('t_check', {"fieldType": "check","name": "check","label": "check"}),
					fieldNode('t_switch', {"fieldType": "switch","name": "switch","label": "switch"}),
					fieldNode('t_option', {"fieldType": "option","name": "option","label": "option"}),
					fieldNode('t_radio', {"fieldType": "radio","name": "radio","label": "radio","default": "female","choices": [{"label": "Male","value": "male"},{"label": "Female","value": "female"},{"label": "Other","value": "-"}]}),
					fieldNode('t_select', {"fieldType": "select","name": "select","label": "select","values": ["Bronze","Silver",{"label": "Or","value": "Gold"}]}),
					fieldNode('t_color', {"fieldType": "color","name": "color","label": "color","default": "#dae3f5"}),
					fieldNode('t_range', {"fieldType": "range","name": "range","label": "range","min": 0,"max": 100,"step": 5,"default": 50,"renderer": "@ + '%'"}),
					fieldNode('t_button', {"fieldType": "button","name": "button","label": "@apaf.page.inputTest.types.button","buttonType": "warning","actionId": "hello"})
				])
			]}
		},
		"sample": function(view){
			view.setData({"text": "abc","password": "secret1","url": "https://www.ibm.com","integer": 42,"date": "2026/12/01","timestamp": "2026/12/01 10:20:30","textarea": "line 1\nline 2","check": true,"switch": true,"option": false,"radio": "male","select": "Gold","color": "#aa0000","range": 35});
		},
		"setup": function(view){
			view.on('hello', function(event){
				logMsg('hello action received: ' + event.action);
			});
		}
	}
};

/* ---------- Log ---------- */

function logMsg(msg, isError=false){
	let ts = new Date().toLocaleTimeString();
	let color = isError ? '#ff6b6b' : '#9cdcfe';
	let line = $('<div></div>').css({"color": color,"margin-bottom": "2px"}).text('[' + ts + '] ' + msg);
	$('#testLogs').append(line);
	$('#testLogs').scrollTop($('#testLogs')[0].scrollHeight);
}

/* ---------- Manual test bench ---------- */

function destroyCurrentView(){
	if(currentView){
		logMsg('destroy(' + currentView.getId() + ')');
		currentView.destroy();
		npaUi.unLoad(currentView.getId());
		currentView = null;
	}
	$('#viewContainer').empty();
}

function renderScenario(key){
	let scenario = SCENARIOS[key];
	destroyCurrentView();
	logMsg('render: ' + npaUi.getLocalizedString(scenario.title));
	let options = {"id": 'bench' + (++runSeq)};
	apaf.view.render('viewContainer', scenario.definition, options, function(view){
		currentView = view;
		if(scenario.setup){
			scenario.setup(view);
		}
		let scopes = view.allScopes().map(function(s){ return s.getId(); });
		logMsg('rendered - scopes: ' + (scopes.length>0 ? scopes.join(', ') : '(none)'));
	});
}

function withView(action){
	if(!currentView){
		return logMsg('no view rendered', true);
	}
	action(currentView);
}

function initBench(){
	$('#pageTitle').html(L('apaf.page.inputTest.title'));
	$('#pageDescription').html(L('apaf.page.inputTest.description'));
	$('#standaloneTitle').html(L('apaf.page.inputTest.standalone.title'));
	$('#viewTitle').html(L('apaf.page.inputTest.view.title'));
	$('#logTitle').html(L('apaf.page.inputTest.log'));
	$('#runChecksBtn').html(L('apaf.page.inputTest.btn.runChecks'));
	$('#renderBtn').html(L('apaf.page.inputTest.btn.render'));
	$('#destroyBtn').html(L('apaf.page.inputTest.btn.destroy'));
	$('#setDataBtn').html(L('apaf.page.inputTest.btn.setData'));
	$('#getDataBtn').html(L('apaf.page.inputTest.btn.getData'));
	$('#isValidBtn').html(L('apaf.page.inputTest.btn.isValid'));
	$('#editOnBtn').html(L('apaf.page.inputTest.btn.editOn'));
	$('#editOffBtn').html(L('apaf.page.inputTest.btn.editOff'));
	$('#selectBtn').html(L('apaf.page.inputTest.btn.select'));
	$('#clearLogBtn').html(L('apaf.page.inputTest.btn.clearLog'));

	for(let key in SCENARIOS){
		$('#scenarioSelect').append($('<option></option>').attr('value', key).html(npaUi.getLocalizedString(SCENARIOS[key].title)));
	}
	$('#scenarioSelect').on('change', function(){ renderScenario($(this).val()); });
	$('#renderBtn').on('click', function(){ renderScenario($('#scenarioSelect').val()); });
	$('#destroyBtn').on('click', destroyCurrentView);
	$('#clearLogBtn').on('click', function(){ $('#testLogs').empty(); });
	$('#setDataBtn').on('click', function(){
		withView(function(view){
			SCENARIOS[$('#scenarioSelect').val()].sample(view);
			logMsg('setData done');
		});
	});
	$('#getDataBtn').on('click', function(){
		withView(function(view){ logMsg('getData -> ' + JSON.stringify(view.getData())); });
	});
	$('#isValidBtn').on('click', function(){
		withView(function(view){ logMsg('isValid -> ' + view.isValid()); });
	});
	$('#editOnBtn').on('click', function(){
		withView(function(view){ view.setEditMode(true); logMsg('setEditMode(true)'); });
	});
	$('#editOffBtn').on('click', function(){
		withView(function(view){ view.setEditMode(false); logMsg('setEditMode(false)'); });
	});
	$('#selectBtn').on('click', function(){
		withView(function(view){
			let select = SCENARIOS[$('#scenarioSelect').val()].select;
			if(select){
				select(view);
				logMsg('selection simulated');
			}else{
				logMsg('no selection provider in this scenario', true);
			}
		});
	});
	$('#runChecksBtn').on('click', runChecks);

	// Standalone fields: no view, no scope
	let standalone = function(divId, id, config){
		npaUi.renderSingleComponent(divId, {"id": id,"type": "apaf.Field","version": "1.0.0","configuration": config}, function(){
			npaUi.getComponent(id).on('change', function(value){
				logMsg(id + ' change -> ' + JSON.stringify(value));
			});
		});
	};
	standalone('saName', 'saNameField', FIELD_NAME);
	standalone('saSince', 'saSinceField', FIELD_SINCE);
	standalone('saActive', 'saActiveField', FIELD_ACTIVE);
}

/* ---------- Automated checks ---------- */

var checkResults = [];

function ck(name, condition, detail){
	let ok = !!condition;
	checkResults.push({"name": name,"ok": ok});
	let line = $('<div></div>').css('color', ok ? '#1a7f37' : '#cf222e');
	line.text((ok ? '[OK] ' : '[KO] ') + name + ((!ok && typeof detail!='undefined') ? ' (' + detail + ')' : ''));
	$('#checkResults').append(line);
}

function duplicateIds(){
	let seen = {};
	let dups = [];
	$('[id]').each(function(){
		if(seen[this.id]){
			dups.push(this.id);
		}
		seen[this.id] = true;
	});
	return dups;
}

function mkField(divId, config, then){
	let id = 'chk' + (++runSeq);
	$('#' + divId).empty();
	npaUi.renderSingleComponent(divId, {"id": id,"type": "apaf.Field","version": "1.0.0","configuration": config}, function(){
		then(npaUi.getComponent(id));
	});
}

function dropField(field, divId){
	if(field){
		field.destroy();
		npaUi.unLoad(field.getId());
	}
	$('#' + divId).empty();
}

function dropView(view, divId){
	if(view){
		view.destroy();
		npaUi.unLoad(view.getId());
	}
	$('#' + divId).empty();
}

function inputOf(field){
	return $('#' + field.getId() + '_input');
}

function checkSteps(){
	return [
		function(next){
			mkField('chkField1', {"fieldType": "text","name": "n","label": "Name","labelPosition": "top","required": true,"help": "Some help"}, function(f){
				ck('text: component created and rendered', f && inputOf(f).length==1);
				ck('text: label rendered with required marker', $('#' + f.getId() + '_label').text().indexOf('Name')==0 && $('#' + f.getId() + '_label .apaf-field-required').length==1);
				ck('text: help button and help panel rendered', $('#' + f.getId() + '_help').length==1);
				ck('text: initial value is empty', f.getValue()==='');
				ck('text: a required empty field is invalid', f.isValid()===false);
				ck('text: the error message is displayed', $('#' + f.getId() + '_error').text().indexOf('Name')>=0 && inputOf(f).hasClass('is-invalid'));
				f.setValue('Alice');
				ck('text: setValue / getValue', f.getValue()==='Alice' && inputOf(f).val()==='Alice');
				ck('text: setValue clears the error', $('#' + f.getId() + '_error').text()==='' && !inputOf(f).hasClass('is-invalid'));
				ck('text: a filled required field is valid', f.isValid()===true);
				let events = [];
				f.on('change', function(value, source){ events.push([value, source===f]); });
				inputOf(f).val('Bob').trigger('input');
				ck('text: the change event is raised with the value', events.length==1 && events[0][0]==='Bob' && events[0][1]);
				ck('text: used alone, the field has no scope', f.hasScope()===false);
				f.setEditable(false);
				ck('text: read-only when not editable', inputOf(f).prop('readonly')===true && f.isValid()===true);
				dropField(f, 'chkField1');
				ck('text: destroy empties the container', $('#chkField1').children().length==0);
				next();
			});
		},
		function(next){
			mkField('chkField2', {"fieldType": "date","name": "d","label": "Date","displayFormat": "DD/MM/YYYY","storageFormat": "YYYY-MM-DD"}, function(f){
				ck('date: component created', f && inputOf(f).length==1);
				f.setValue('2026-12-01');
				ck('date: the display format is applied to the input', inputOf(f).val()==='01/12/2026', inputOf(f).val());
				inputOf(f).val('25/12/2026');
				ck('date: getValue returns the storage format', f.getValue()==='2026-12-25', f.getValue());
				inputOf(f).val('not a date');
				ck('date: an invalid text is rejected', f.isValid()===false && $('#' + f.getId() + '_error').text().indexOf('DD/MM/YYYY')>=0);
				f.setValue('');
				ck('date: an empty optional date is valid and empty', f.isValid()===true && f.getValue()==='');
				let data = {};
				f.setValue('2026-01-02');
				f.assignData(data);
				ck('date: assignData writes the storage format by name', data.d==='2026-01-02', JSON.stringify(data));
				dropField(f, 'chkField2');
				next();
			});
		},
		function(next){
			mkField('chkField3', {"fieldType": "check","name": "c","label": "Active","default": true}, function(f){
				ck('check: label is displayed after the box by default', f.getLabelPosition()=='after' && $('#' + f.getId() + '_row .form-check-label').text()==='Active');
				ck('check: default value applied', f.getValue()===true);
				f.setValue(false);
				ck('check: setValue / getValue', f.getValue()===false);
				let events = [];
				f.on('change', function(value){ events.push(value); });
				inputOf(f).prop('checked', true).trigger('change');
				ck('check: the change event is raised', events.length==1 && events[0]===true);
				f.setEditable(false);
				ck('check: disabled when not editable', inputOf(f).prop('disabled')===true);
				ck('check: a read-only check box is always valid', f.isValid()===true);
				dropField(f, 'chkField3');
				next();
			});
		},
		function(next){
			mkField('chkField4', {"fieldType": "unknownType","name": "u","label": "X"}, function(f){
				ck('unsupported type: a message is displayed instead of a field', $('#chkField4').text().indexOf('unknownType')>=0);
				ck('unsupported type: no value, no exception', typeof f.getValue()==='undefined' && f.isValid()===true);
				dropField(f, 'chkField4');
				next();
			});
		},
		function(next){
			let definition = {"root": {"type": "grid.Row","children": [
				cellOf(6, [fieldNode('name', {"fieldType": "text","name": "name","label": "Name","required": true})]),
				cellOf(3, [fieldNode('since', {"fieldType": "date","name": "since","label": "Since","constraint": "@.active ? #.show() : #.hide()","constrainedBy": "active"})]),
				cellOf(3, [fieldNode('active', {"fieldType": "check","name": "active","label": "Active"})])
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkFree' + (++runSeq)}, function(view){
				let scope = view.getScope();
				ck('view: implicit scope created with the view', !!scope && Object.keys(scope.fields).length==3, scope ? Object.keys(scope.fields).join(',') : 'no scope');
				ck('view: the fields are components of the view', !!view.getComponent('name') && view.getComponent('name').hasScope());
				ck('view: field ids are prefixed with the view id', view.getComponent('name').getId().indexOf(view.getId())==0);
				view.setData({"name": "Alice","since": "2024/05/17","active": true});
				ck('view: setData reaches the fields', view.getComponent('name').getValue()==='Alice' && view.getComponent('since').getValue()==='2024/05/17' && view.getComponent('active').getValue()===true);
				let data = view.getData();
				ck('view: getData collects the fields', data.name==='Alice' && data.since==='2024/05/17' && data.active===true, JSON.stringify(data));
				inputOf(view.getComponent('name')).val('Bob').trigger('input');
				ck('view: getData reflects the edited value', view.getData().name==='Bob');
				view.setData({"name": ""});
				ck('view: isValid is false when a required field is empty', view.isValid()===false);
				view.setData({"name": "Carl"});
				ck('view: isValid is true when the data is complete', view.isValid()===true);
				view.setData({"name": "Carl","active": true});
				let since = view.getComponent('since');
				let active = view.getComponent('active');
				inputOf(active).prop('checked', false).trigger('change');
				ck('constraint: unchecking hides the dependent field', $('#' + since.getId() + '_row').css('display')==='none');
				inputOf(active).prop('checked', true).trigger('change');
				ck('constraint: checking shows the dependent field again, editable', $('#' + since.getId() + '_row').css('display')!=='none' && since.isEditable()===true);
				view.setEditMode(false);
				ck('view: setEditMode(false) makes every field read-only', inputOf(view.getComponent('name')).prop('readonly')===true && inputOf(active).prop('disabled')===true);
				ck('view: a read-only view is valid and getData keeps the data', view.isValid()===true && view.getData().name==='Carl');
				view.setEditMode(true);
				ck('view: setEditMode(true) makes the fields editable again', inputOf(view.getComponent('name')).prop('readonly')===false && inputOf(active).prop('disabled')===false);
				dropView(view, 'chkViewA');
				ck('view: destroy releases the scope', Object.keys(apaf.input.scopes).filter(function(k){ return k.indexOf(view.getId())==0; }).length==0);
				next();
			});
		},
		function(next){
			let definition = {"root": {"type": "grid.Row","children": [
				cellOf(4, [{"id": "list","type": "Panel","version": "1.0.0","configuration": {"height": 20}}]),
				cellOf(4, [{"id": "customer","type": "grid.Form","configuration": {"selectionProvider": "list"},"children": [
					{"type": "grid.Row","children": [cellOf(12, [fieldNode('customerName', {"fieldType": "text","name": "name","label": "Customer"})])]}
				]}]),
				cellOf(4, [{"id": "contact","type": "grid.Form","children": [
					{"type": "grid.Row","children": [cellOf(12, [fieldNode('contactName', {"fieldType": "text","name": "name","label": "Contact"})])]}
				]}]),
				cellOf(12, [fieldNode('free', {"fieldType": "text","name": "name","label": "Free"})])
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkScopes' + (++runSeq)}, function(view){
				let customer = view.getScope('customer');
				let contact = view.getScope('contact');
				let implicit = view.getScope();
				ck('scopes: one scope per grid.Form plus the implicit one', !!customer && !!contact && !!implicit && customer!==contact && customer!==implicit);
				ck('scopes: each field belongs to the scope that encloses it', customer.getField('name')===view.getComponent('customerName') && contact.getField('name')===view.getComponent('contactName') && Object.keys(implicit.fields).length==1);
				ck('scopes: two fields with the same name get distinct element ids', $('#' + customer.getField('name').getId() + '_input').length==1 && $('#' + contact.getField('name').getId() + '_input').length==1 && customer.getField('name').getId()!==contact.getField('name').getId());
				customer.setData({"name": "A"});
				contact.setData({"name": "B"});
				implicit.setData({"name": "C"});
				ck('scopes: setData on a scope does not reach the others', customer.getData().name==='A' && contact.getData().name==='B' && implicit.getData().name==='C');
				ck('scopes: a scope with a selection provider is read-only, the other is editable', customer.isEditMode()===false && contact.isEditMode()===true && inputOf(customer.getField('name')).prop('readonly')===true && inputOf(contact.getField('name')).prop('readonly')===false);
				let listeners = npaUi.selectionListeners[view.prefixId('list')] || [];
				ck('scopes: the scope listens to the (prefixed) selection provider', listeners.indexOf(customer)>=0);
				npaUi.fireEvent('select', {"source": view.prefixId('list'),"item": {"name": "Zed"}});
				ck('scopes: a selection feeds the scope that listens to it', customer.getField('name').getValue()==='Zed');
				ck('scopes: a selection does not feed the other scopes', contact.getField('name').getValue()==='B' && implicit.getField('name').getValue()==='C');
				npaUi.fireEvent('select', {"source": view.prefixId('list'),"item": null});
				ck('scopes: an empty selection clears the scope', customer.getField('name').getValue()==='');
				customer.setEditMode(true);
				ck('scopes: setEditMode on a single scope', inputOf(customer.getField('name')).prop('readonly')===false);
				let scopeId = customer.getId();
				dropView(view, 'chkViewA');
				ck('scopes: destroy removes the selection listener', (npaUi.selectionListeners[view.prefixId('list')] || []).length==0);
				ck('scopes: destroy releases every scope', typeof apaf.input.scopes[scopeId]=='undefined');
				next();
			});
		},
		function(next){
			let definition = {"root": {"type": "grid.Row","children": [
				cellOf(12, [{"id": "frm","type": "grid.Form","children": [
					{"type": "grid.Row","children": [cellOf(12, [fieldNode('name', {"fieldType": "text","name": "name","label": "Name"})])]}
				]}])
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkDualA' + (++runSeq)}, function(viewA){
				apaf.view.render('chkViewB', definition, {"id": 'chkDualB' + (++runSeq)}, function(viewB){
					viewA.getScope('frm').setData({"name": "from A"});
					viewB.getScope('frm').setData({"name": "from B"});
					ck('dual: two instances of the same view keep distinct data', viewA.getComponent('name').getValue()==='from A' && viewB.getComponent('name').getValue()==='from B');
					ck('dual: two instances produce no duplicate element id', duplicateIds().length==0, duplicateIds().join(','));
					dropView(viewA, 'chkViewA');
					ck('dual: destroying one instance leaves the other intact', viewB.getComponent('name').getValue()==='from B' && viewB.getScope('frm').getData().name==='from B');
					dropView(viewB, 'chkViewB');
					next();
				});
			});
		},
	].concat(typeCheckSteps(), parityCheckSteps(), [
		function(next){
			let dups = duplicateIds();
			ck('page: no duplicate element id once everything is destroyed', dups.length==0, dups.join(','));
			next();
		}
	]);
}

function runChecks(){
	checkResults = [];
	$('#checkResults').empty();
	$('#checkSummary').text('');
	let steps = checkSteps();
	let index = 0;
	let next = function(){
		if(index>=steps.length){
			let ko = checkResults.filter(function(r){ return !r.ok; }).length;
			let summary = checkResults.length + ' checks, ' + ko + ' failed';
			$('#checkSummary').text(summary).css('color', ko==0 ? '#1a7f37' : '#cf222e');
			$('body').attr('data-checks', ko==0 ? 'passed' : 'failed');
			logMsg(summary, ko>0);
			return;
		}
		let step = steps[index++];
		try{
			step(next);
		}catch(e){
			ck('step ' + index + ' raised an exception', false, e && e.message ? e.message : e);
			console.error(e);
			next();
		}
	};
	next();
}

$(document).ready(function(){
	npaUi.initialize(function(){
		// apafView.js extends NpaUiComponent: it can only be loaded once the component model is available
		$.loadScript('/apaf-view-ui/js/apafView.js', function(){
			initBench();
			logMsg('npaUi initialized');
			renderScenario('free');
			if(window.location.search.indexOf('autorun=1')>=0){
				setTimeout(runChecks, 800);
			}
		});
	});
});

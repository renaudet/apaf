/*
 * inputTypesTest.js - Automated checks of the apaf.Field types and parity checks against Form / DatatypeForm
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * Loaded by inputTest.html before inputTest.js, which provides ck(), mkField(), dropField(), dropView(),
 * inputOf(), duplicateIds(), cellOf() and fieldNode(). The steps are chained by inputTest.js (checkSteps).
 */

const errorOf = function(field){
	return $('#' + field.getId() + '_error').text();
};

const collect = function(field){
	let events = [];
	field.on('change', function(value){ events.push(value); });
	return events;
};

const DATASOURCE_URI = '/uiToolsApis/editors';
const DATASOURCE_RENDERER = {"value": {"type": "FieldItemRenderer","field": "datatype"},"label": {"type": "FieldItemRenderer","field": "id"}};

function typeCheckSteps(){
	return [
		function(next){
			mkField('chkField1', {"fieldType": "password","name": "p","label": "Password","minimumLength": 6}, function(f){
				ck('password: the characters are masked', inputOf(f).attr('type')==='password');
				f.setValue('abc');
				ck('password: a value shorter than minimumLength is rejected (the length is in the message)', f.isValid()===false && errorOf(f).indexOf('6')>=0, errorOf(f));
				f.setValue('');
				ck('password: an empty optional password is valid', f.isValid()===true);
				f.setValue('abcdef');
				ck('password: a long enough password is valid', f.isValid()===true && f.getValue()==='abcdef');
				let events = collect(f);
				inputOf(f).val('xyz').trigger('input');
				ck('password: the change event is raised', events.length==1 && events[0]==='xyz');
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "password","name": "p","label": "Password","required": true}, function(g){
					ck('password: a required empty password is rejected', g.isValid()===false && errorOf(g).indexOf('Password')>=0);
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			let definition = {"root": {"type": "grid.Form","configuration": {"id": "pwdForm"},"children": [
				{"type": "grid.Row","children": [
					cellOf(6, [fieldNode('pwd', {"fieldType": "password","name": "pwd","label": "Password","minimumLength": 6,"required": true})]),
					cellOf(6, [fieldNode('pwdChk', {"fieldType": "passwordCheck","name": "pwdChk","label": "Confirm","checkField": "pwd","required": true})])
				]}
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkPwd' + (++runSeq)}, function(view){
				let p = view.getComponent('pwd');
				let c = view.getComponent('pwdChk');
				ck('passwordCheck: the characters are masked', inputOf(c).attr('type')==='password');
				view.setData({"pwd": "secret1"});
				ck('passwordCheck: setData copies checkField value into passwordCheck', c.getValue()==='secret1');
				ck('passwordCheck: view is valid when values match', view.isValid()===true);
				let data = view.getData();
				ck('passwordCheck: assignData does not persist passwordCheck', data.pwd==='secret1' && !('pwdChk' in data));
				c.setValue('mismatch');
				ck('passwordCheck: mismatch is rejected', c.isValid()===false);
				ck('passwordCheck: view.isValid() is false on mismatch', view.isValid()===false);
				c.setValue('secret1');
				ck('passwordCheck: valid again when matching', view.isValid()===true);
				let events = collect(c);
				inputOf(c).val('xyz').trigger('input');
				ck('passwordCheck: the change event is raised', events.length==1 && events[0]==='xyz');
				dropView(view, 'chkViewA');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "url","name": "u","label": "Site"}, function(f){
				let link = $('#' + f.getId() + '_link');
				f.setValue('http://a.b/c?x=1&y=2');
				ck('url: editable, the input is shown and not the link', f.isEditable()===true && inputOf(f).css('display')!=='none' && link.css('display')==='none');
				f.setEditable(false);
				ck('url: read-only, the url is displayed as a link', link.find('a').length==1 && link.find('a').attr('href')==='http://a.b/c?x=1&y=2' && inputOf(f).css('display')==='none' && link.css('display')!=='none');
				f.setEditable(true);
				ck('url: editable again, the input is back', inputOf(f).css('display')!=='none' && link.css('display')==='none');
				f.setValue('javascript:alert(1)');
				f.setEditable(false);
				ck('url: a javascript: url is never turned into a link', link.find('a').length==0);
				f.setValue('"><img src=x>');
				f.setEditable(false);
				ck('url: the value is escaped in the link', link.find('img').length==0);
				f.setEditable(true);
				let events = collect(f);
				inputOf(f).val('http://x.y').trigger('input');
				ck('url: the change event is raised', events.length==1 && events[0]==='http://x.y');
				dropField(f, 'chkField1');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "integer","name": "n","label": "Age","default": 33,"required": true}, function(f){
				ck('integer: a number input is built', inputOf(f).attr('type')==='number');
				ck('integer: the default value is applied', f.getValue()===33);
				f.setValue(5);
				ck('integer: getValue returns a number', f.getValue()===5);
				f.setData({"n": 7});
				ck('integer: setData with an integer', f.getValue()===7);
				f.setData({"n": '8'});
				ck('integer: setData with a non integer falls back to the default', f.getValue()===33);
				f.setValue('');
				ck('integer: an empty input is null', f.getValue()===null);
				ck('integer: a required empty value is rejected', f.isValid()===false && errorOf(f).indexOf('Age')>=0);
				let data = {};
				f.assignData(data);
				ck('integer: assignData falls back to the default when the input is empty', data.n===33, JSON.stringify(data));
				f.setValue(12);
				f.assignData(data);
				ck('integer: assignData writes the integer', data.n===12);
				let events = collect(f);
				inputOf(f).val('9').trigger('input');
				ck('integer: the change event is raised with the number', events.length==1 && events[0]===9);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "integer","name": "n","label": "Age"}, function(g){
					ck('integer: without default, an empty optional value is valid', g.isValid()===true);
					let obj = {};
					g.assignData(obj);
					ck('integer: without default, assignData writes 0', obj.n===0);
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "timestamp","name": "ts","label": "Stamp","required": true,"displayFormat": "DD/MM/YYYY HH:mm","storageFormat": "YYYY-MM-DD HH:mm:ss"}, function(f){
				ck('timestamp: the required marker makes no sense and is not displayed', $('#' + f.getId() + '_label .apaf-field-required').length==0);
				f.setData({"ts": '2026-01-02 03:04:05'});
				ck('timestamp: the display format is applied', inputOf(f).text()==='02/01/2026 03:04', inputOf(f).text());
				ck('timestamp: getValue returns the storage value', f.getValue()==='2026-01-02 03:04:05');
				let data = {};
				f.assignData(data);
				ck('timestamp: assignData writes the current moment in the storage format', /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(data.ts), JSON.stringify(data));
				f.setData({});
				ck('timestamp: no value, nothing displayed', f.getValue()==='' && inputOf(f).text().trim()==='');
				ck('timestamp: always valid', f.isValid()===true);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "timestamp","name": "ts","label": "Stamp"}, function(g){
					let obj = {};
					g.assignData(obj);
					ck('timestamp: default format is YYYY/MM/DD HH:mm:ss', /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(obj.ts), JSON.stringify(obj));
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "switch","name": "s","label": "Alert"}, function(f){
				ck('switch: built as a toggle', $('#' + f.getId() + '_row .form-switch').length==1 && inputOf(f).attr('role')==='switch');
				ck('switch: the label is displayed after the toggle', f.getLabelPosition()=='after' && $('#' + f.getId() + '_row .form-check-label').text()==='Alert');
				f.setValue(true);
				ck('switch: setValue / getValue', f.getValue()===true);
				let events = collect(f);
				inputOf(f).prop('checked', false).trigger('change');
				ck('switch: the change event is raised', events.length==1 && events[0]===false);
				f.setEditable(false);
				ck('switch: disabled when read-only', inputOf(f).prop('disabled')===true);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "option","name": "o","label": "Flag","default": true}, function(g){
					ck('option: a check box, not a toggle, with its default', $('#' + g.getId() + '_row .form-switch').length==0 && inputOf(g).attr('type')==='checkbox' && g.getValue()===true);
					let obj = {};
					g.assignData(obj);
					ck('option: assignData writes a boolean', obj.o===true);
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			let config = {"fieldType": "radio","name": "g","label": "Genre","default": "female","choices": [{"label": "Male","value": "male"},{"label": "Female","value": "female"},{"label": "Quote","value": 'a"b'}]};
			mkField('chkField1', config, function(f){
				let radios = function(){ return $('#' + f.getId() + '_input input[type=radio]'); };
				ck('radio: one radio button per choice, labelled', radios().length==3 && $('#' + f.getId() + '_input label').eq(1).text()==='Female');
				ck('radio: the default choice is selected', f.getValue()==='female');
				f.setValue('male');
				ck('radio: setValue selects one choice only', f.getValue()==='male' && radios().filter(':checked').length==1);
				f.setValue('a"b');
				ck('radio: a value containing a quote is handled', f.getValue()==='a"b');
				let events = collect(f);
				radios().eq(1).prop('checked', true).trigger('change');
				ck('radio: the change event is raised with the value', events.length==1 && events[0]==='female');
				f.setValue(undefined);
				ck('radio: no selection gives undefined', typeof f.getValue()==='undefined' && radios().filter(':checked').length==0);
				ck('radio: a choice is never required', f.isValid()===true);
				let data = {};
				f.setValue('male');
				f.assignData(data);
				ck('radio: assignData writes the selected value', data.g==='male');
				f.setEditable(false);
				ck('radio: disabled when read-only', radios().filter(':disabled').length==3);
				dropField(f, 'chkField1');
				next();
			});
		},
		function(next){
			let values = ["Bronze","Silver",{"label": "Or","value": "Gold"}];
			mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","values": values}, function(f){
				let options = function(){ return inputOf(f).find('option'); };
				ck('select: placeholder + one option per value', options().length==4 && options().eq(0).val()==='');
				ck('select: the placeholder is localized', options().eq(0).text().length>0 && options().eq(0).text().indexOf('apaf.input.')<0, options().eq(0).text());
				ck('select: a {label, value} entry shows its label and keeps its value', options().eq(3).text()==='Or' && options().eq(3).val()==='Gold');
				ck('select: nothing selected gives an empty value', f.getValue()==='');
				f.setValue('Gold');
				ck('select: setValue / getValue', f.getValue()==='Gold');
				let events = collect(f);
				inputOf(f).val('Silver').trigger('change');
				ck('select: the change event is raised', events.length==1 && events[0]==='Silver');
				f.setData({});
				ck('select: setData without value goes back to the placeholder', f.getValue()==='');
				ck('select: an optional select is valid', f.isValid()===true);
				f.setEditable(false);
				ck('select: disabled when read-only', inputOf(f).prop('disabled')===true);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","required": true,"values": values}, function(g){
					ck('select: a required select has no placeholder', inputOf(g).find('option').length==3 && g.getValue()==='Bronze');
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			makeRESTCall('GET', DATASOURCE_URI, {}, function(response){
				let expected = response.data.length;
				mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","renderer": DATASOURCE_RENDERER,"datasource": {"type": "local","uri": DATASOURCE_URI,"adapter": "@.data"}}, function(f){
					let options = inputOf(f).find('option');
					ck('select: a local datasource feeds the options', expected>0 && options.length==expected+1, options.length + ' / ' + expected);
					ck('select: the renderers give the text and the tooltip', options.eq(1).text()===response.data[0].datatype && options.eq(1).attr('title')===response.data[0].id);
					f.setValue(response.data[0].datatype);
					ck('select: a datasource value can be selected', f.getValue()===response.data[0].datatype);
					dropField(f, 'chkField1');
					mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","datasource": {"type": "local","uri": '/apaf-input-ui/nothing/here'}}, function(g){
						ck('select: an unreachable datasource leaves an empty (but rendered) select', inputOf(g).length==1 && inputOf(g).find('option').length==1);
						dropField(g, 'chkField1');
						mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","datasource": {"type": "managed","manager": "noSuchManager"}}, function(h){
							ck('select: an unknown DataManager leaves an empty (but rendered) select', inputOf(h).length==1 && inputOf(h).find('option').length==1);
							dropField(h, 'chkField1');
							next();
						});
					});
				});
			}, function(error){
				ck('select: the datasource test service answers', false, JSON.stringify(error));
				next();
			});
		},
		function(next){
			npaUi.renderSingleComponent('chkManager', {"id": "chkDM","type": "DataManager","version": "1.0.0","configuration": {"query": {"type": "local","uri": DATASOURCE_URI,"adapter": "@.data"}}}, function(){
				makeRESTCall('GET', DATASOURCE_URI, {}, function(response){
					mkField('chkField1', {"fieldType": "select","name": "k","label": "Kind","renderer": DATASOURCE_RENDERER,"datasource": {"type": "managed","manager": "chkDM"}}, function(f){
						let options = inputOf(f).find('option');
						ck('select: a managed datasource (DataManager) feeds the options', options.length==response.data.length+1 && options.eq(1).text()===response.data[0].datatype, options.length + ' / ' + response.data.length);
						dropField(f, 'chkField1');
						npaUi.unLoad('chkDM');
						$('#chkManager').empty();
						next();
					});
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "color","name": "c","label": "Color","default": "#dae3f5","required": true}, function(f){
				ck('color: the default color is applied', inputOf(f).attr('type')==='color' && f.getValue()==='#dae3f5');
				ck('color: the required marker makes no sense and is not displayed', $('#' + f.getId() + '_label .apaf-field-required').length==0);
				f.setValue('#aa0000');
				ck('color: setValue / getValue', f.getValue()==='#aa0000');
				let events = collect(f);
				inputOf(f).val('#00ff00').trigger('change');
				ck('color: the change event is raised', events.length==1 && events[0]==='#00ff00');
				f.setData({"c": ''});
				ck('color: an empty value goes back to the default', f.getValue()==='#dae3f5');
				let data = {};
				f.assignData(data);
				ck('color: assignData writes the color', data.c==='#dae3f5');
				f.setEditable(false);
				ck('color: disabled when read-only', inputOf(f).prop('disabled')===true);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "color","name": "c","label": "Color"}, function(g){
					ck('color: without default the value is black', g.getValue()==='#000000');
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "range","name": "r","label": "Rank","min": 0,"max": 100,"step": 5,"default": 50,"renderer": '@ + "%"'}, function(f){
				let shown = function(){ return $('#' + f.getId() + '_value').text(); };
				ck('range: the bounds are applied', inputOf(f).attr('type')==='range' && inputOf(f).attr('min')==='0' && inputOf(f).attr('max')==='100' && inputOf(f).attr('step')==='5');
				ck('range: the default value is a number', f.getValue()===50);
				ck('range: the renderer expression formats the displayed value', shown()==='50%', shown());
				f.setValue(35);
				ck('range: setValue updates the displayed value', f.getValue()===35 && shown()==='35%');
				let events = collect(f);
				inputOf(f).val(80).trigger('input');
				ck('range: moving the slider raises the change event and updates the display', events.length==1 && events[0]===80 && shown()==='80%');
				let data = {};
				f.assignData(data);
				ck('range: assignData writes an integer', data.r===80);
				f.setData({"r": 'x'});
				ck('range: a non integer value goes back to the default', f.getValue()===50);
				f.setEditable(false);
				ck('range: disabled when read-only', inputOf(f).prop('disabled')===true);
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "range","name": "r","label": "Rank","min": 0,"max": 10,"renderer": '@.foo.bar'}, function(g){
					g.setValue(4);
					ck('range: a faulty renderer falls back to the raw value', $('#' + g.getId() + '_value').text()==='4');
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "textarea","name": "t","label": "Comment","rows": 5,"required": true}, function(f){
				ck('textarea: a text area with the configured rows', inputOf(f).is('textarea') && inputOf(f).attr('rows')==='5');
				ck('textarea: a required empty text is rejected', f.isValid()===false && errorOf(f).indexOf('Comment')>=0);
				f.setValue('line 1\nline 2');
				ck('textarea: multi-line value', f.getValue()==='line 1\nline 2' && f.isValid()===true);
				let events = collect(f);
				inputOf(f).val('x').trigger('input');
				ck('textarea: the change event is raised', events.length==1 && events[0]==='x');
				let data = {};
				f.assignData(data);
				ck('textarea: assignData writes the text', data.t==='x');
				f.setEditable(false);
				ck('textarea: disabled when read-only', inputOf(f).prop('disabled')===true && f.isValid()===true);
				dropField(f, 'chkField1');
				next();
			});
		},
		function(next){
			let actions = [];
			npaUi.registerActionHandler('chkButtonAction', {"handleEvent": function(event){ actions.push(event); }});
			mkField('chkField1', {"fieldType": "button","name": "b","label": "@apaf.page.inputTest.types.button","labelPosition": "left","buttonType": "warning","actionId": "chkButtonAction"}, function(f){
				ck('button: no separate label (the button carries its text)', $('#' + f.getId() + '_label').length==0 && inputOf(f).text().length>0 && inputOf(f).text().indexOf('apaf.page')<0, inputOf(f).text());
				ck('button: the buttonType gives the style', inputOf(f).hasClass('btn-warning') && inputOf(f).prop('disabled')===false);
				inputOf(f)[0].click();
				ck('button: a click fires the action with the action id and the button', actions.length==1 && actions[0].action==='chkButtonAction' && actions[0].field.attr('id')===inputOf(f).attr('id'));
				ck('button: no value, always valid, nothing written by assignData', typeof f.getValue()==='undefined' && f.isValid()===true);
				let data = {};
				f.assignData(data);
				ck('button: assignData adds nothing', Object.keys(data).length==0);
				f.setEditable(false);
				ck('button: disabled when read-only', inputOf(f).prop('disabled')===true);
				inputOf(f)[0].click();
				ck('button: a disabled button fires nothing', actions.length==1);
				dropField(f, 'chkField1');
				delete npaUi.actionHandlers['chkButtonAction'];
				mkField('chkField1', {"fieldType": "button","name": "b","label": "Go"}, function(g){
					inputOf(g)[0].click();
					ck('button: without actionId a click does nothing and the style defaults to primary', inputOf(g).hasClass('btn-primary'));
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			apaf.view.render('chkViewA', SCENARIOS.types.definition, {"id": 'chkAll' + (++runSeq)}, function(view){
				let fields = Object.keys(view.getScope().fields);
				ck('all types: the 16 fields of the bench scenario are rendered in one view', fields.length==16 && $('#chkViewA .apaf-field-unsupported').length==0, fields.length + ' fields');
				SCENARIOS.types.sample(view);
				let data = view.getData();
				let expected = {"text": "abc","password": "secret1","url": "https://www.ibm.com","integer": 42,"date": "2026/12/01","timestamp": "2026/12/01 10:20:30","textarea": "line 1\nline 2","check": true,"switch": true,"option": false,"radio": "male","select": "Gold","color": "#aa0000","range": 35};
				let diff = differences(expected, Object.assign({}, data, {"timestamp": expected.timestamp}));
				ck('all types: setData then getData give the same values back', diff.length==0, diff.join(' ; '));
				ck('all types: a complete record is valid', view.isValid()===true);
				ck('all types: no duplicate element id', duplicateIds().length==0, duplicateIds().join(','));
				dropView(view, 'chkViewA');
				next();
			});
		},
		function(next){
			let managerNode = {"id": "dm","type": "DataManager","version": "1.0.0","configuration": {"query": {"type": "local","uri": DATASOURCE_URI,"adapter": "@.data"}}};
			let definition = {"root": {"type": "grid.Row","children": [
				cellOf(12, [managerNode]),
				cellOf(8, [
					fieldNode('kind', {"fieldType": "select","name": "kind","label": "Kind","renderer": DATASOURCE_RENDERER,"datasource": {"type": "managed","manager": "dm"}}),
					fieldNode('n', {"fieldType": "integer","name": "n","label": "N","default": 3}),
					fieldNode('s', {"fieldType": "switch","name": "s","label": "S"})
				]),
				cellOf(4, [fieldNode('hello', {"fieldType": "button","name": "hello","label": "Hello","actionId": "hello"})])
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkTypes' + (++runSeq)}, function(view){
				let kind = view.getComponent('kind');
				ck('view: the datasource.manager of a field is prefixed like the other references', kind.getFieldConfig().datasource.manager===view.prefixId('dm'));
				ck('view: the select is fed by the manager of the view', inputOf(kind).find('option').length>1, String(inputOf(kind).find('option').length));
				let actions = [];
				view.on('hello', function(event){ actions.push(event); });
				inputOf(view.getComponent('hello'))[0].click();
				ck('view: the action of a button field is local to the view', actions.length==1 && actions[0].action===view.prefixAction('hello'), actions.length + ' action(s), ' + (actions.length>0 ? actions[0].action : '-') + ' expected ' + view.prefixAction('hello') + ', config ' + view.getComponent('hello').getFieldConfig().actionId + ', disabled ' + inputOf(view.getComponent('hello')).prop('disabled'));
				view.setData({"kind": 'icon',"n": 12,"s": true});
				let data = view.getData();
				ck('view: setData / getData across the new types (the button adds nothing)', data.kind==='icon' && data.n===12 && data.s===true && !('hello' in data), JSON.stringify(data));
				view.setEditMode(false);
				ck('view: setEditMode(false) disables the button and the select', inputOf(view.getComponent('hello')).prop('disabled')===true && inputOf(kind).prop('disabled')===true);
				ck('view: a read-only view is valid', view.isValid()===true);
				ck('view: no duplicate element id', duplicateIds().length==0, duplicateIds().join(','));
				dropView(view, 'chkViewA');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "javascript","name": "src","label": "Script","height": 120}, function(f){
				let cm = $('#' + f.getId() + '_row .CodeMirror')[0].CodeMirror;
				ck('javascript: a CodeMirror editor is built in the field', !!cm && cm.getOption('mode')==='javascript');
				ck('javascript: the height of the configuration is applied', $('#' + f.getId() + '_row .CodeMirror').height()>=116 && $('#' + f.getId() + '_row .CodeMirror').height()<=124, String($('#' + f.getId() + '_row .CodeMirror').height()));
				ck('javascript: an empty field shows the snippet placeholder', f.getValue()==='//some javascript code snippet here\n', JSON.stringify(f.getValue()));
				f.setEditable(false);
				ck('javascript: read-only when not editable', cm.getOption('readOnly')===true);
				f.setEditable(true);
				ck('javascript: editable when editable', cm.getOption('readOnly')===false);
				let events = collect(f);
				f.setValue('var a = 1;');
				ck('javascript: setValue does not raise the change event', events.length==0 && f.getValue()==='var a = 1;');
				cm.replaceRange(' // x', {"line": 0,"ch": 10});
				ck('javascript: typing raises the change event with the source', events.length==1 && events[0]==='var a = 1; // x', JSON.stringify(events));
				ck('javascript: an invalid source is not rejected', f.isValid()===true);
				let data = {};
				f.assignData(data);
				ck('javascript: assignData writes the text', data.src==='var a = 1; // x');
				f.setData({"src": "return 42;"});
				ck('javascript: setData shows the text of the data', f.getValue()==='return 42;');
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "javascript","name": "src","label": "Script","default": "// start","required": true}, function(g){
					ck('javascript: default is the initial source', g.getValue()==='// start');
					g.setValue('   \n');
					ck('javascript: a required blank source is rejected', g.isValid()===false && errorOf(g).indexOf('Script')>=0, errorOf(g));
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "richText","name": "body","label": "Body","height": 200}, function(f){
				let waitReady = function(then, tries){
					if(f.core.ready || tries>40){
						return then();
					}
					setTimeout(function(){ waitReady(then, (tries || 0) + 1); }, 100);
				};
				waitReady(function(){
					ck('richText: the RichTextEditor is built and ready', f.core.ready===true && $('#' + f.getId() + '_row iframe').length==1);
					ck('richText: the controls (toolbar) are displayed', $('#' + f.getId() + '_row .rteAction').length>0);
					ck('richText: the height of the configuration is applied', f.core.editor.height===200);
					let colorBtn = $('#' + f.core.editor.id + '_FontColorsBtn');
					let colorGrid = $('#' + f.core.editor.id + '_fontColors');
					ck('richText: the color grids are children of the body (not clipped nor shifted by the layout)', colorGrid.length==1 && colorGrid.parent().is('body') && $('#' + f.core.editor.id + '_backColors').parent().is('body'));
					colorBtn.trigger('click');
					let gridRect = colorGrid[0].getBoundingClientRect();
					let btnRect = colorBtn[0].getBoundingClientRect();
					ck('richText: the font color grid is displayed next to the button', colorGrid.css('display')!=='none' && Math.abs(gridRect.left - (btnRect.left + 20))<=2 && gridRect.width>0, JSON.stringify([gridRect.left, btnRect.left]));
					colorGrid.find('div[onclick]').first().trigger('click');
					ck('richText: choosing a color closes the grid', colorGrid.css('display')==='none');
					$('#' + f.core.editor.id + '_BackColorsBtn').trigger('click');
					ck('richText: the background color grid is displayed', $('#' + f.core.editor.id + '_backColors').css('display')!=='none');
					$('#' + f.core.editor.id + '_backColors').find('div[onclick]').first().trigger('click');
					f.setValue('<b>Hello</b>');
					ck('richText: setValue displays the HTML and getValue returns it', f.getValue()==='<b>Hello</b>', f.getValue());
					ck('richText: the editor is editable when the field is editable', f.core.editor.edoc().body.contentEditable==='true' || f.core.editor.edoc().designMode==='on');
					f.setEditable(false);
					ck('richText: read-only when not editable', f.core.editor.edoc().designMode==='off');
					f.setEditable(true);
					ck('richText: editable when editable', f.core.editor.edoc().designMode==='on');
					let data = {};
					f.assignData(data);
					ck('richText: assignData writes the HTML', data.body==='<b>Hello</b>', JSON.stringify(data));
					f.setData({"body": "<i>x</i>"});
					ck('richText: setData shows the HTML of the data', f.getValue()==='<i>x</i>');
					f.setValue('');
					ck('richText: an empty optional text is valid', f.isValid()===true);
					let gridId = f.core.editor.id + '_fontColors';
					dropField(f, 'chkField1');
					ck('richText: destroying the field removes the color grids from the body', $('#' + gridId).length==0);
					mkField('chkField1', {"fieldType": "richText","name": "body","label": "Body","required": true,"default": "<p>start</p>"}, function(g){
						let waitG = function(then, tries){
							if(g.core.ready || tries>40){
								return then();
							}
							setTimeout(function(){ waitG(then, (tries || 0) + 1); }, 100);
						};
						waitG(function(){
							ck('richText: default is the initial text', g.getValue()==='<p>start</p>', g.getValue());
							g.setValue('<p><br></p>');
							ck('richText: a required text without content is rejected', g.isValid()===false && errorOf(g).indexOf('Body')>=0, errorOf(g));
							dropField(g, 'chkField1');
							next();
						});
					});
				});
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "json","name": "doc","label": "Document"}, function(f){
				let cm = $('#' + f.getId() + '_row .CodeMirror')[0].CodeMirror;
				ck('json: the editor uses the json mode of CodeMirror', cm.getOption('mode').json===true, JSON.stringify(cm.getOption('mode')));
				ck('json: the default height is 300', $('#' + f.getId() + '_row .CodeMirror').height()>=296 && $('#' + f.getId() + '_row .CodeMirror').height()<=304, String($('#' + f.getId() + '_row .CodeMirror').height()));
				ck('json: an empty field shows an empty object', f.getValue()==='{\n}', JSON.stringify(f.getValue()));
				ck('json: the empty object is valid', f.isValid()===true);
				f.setValue('{"a": ');
				ck('json: a source that does not parse is rejected', f.isValid()===false && errorOf(f).length>0, errorOf(f));
				ck('json: the error is displayed on the editor', $('#' + f.getId() + '_input').hasClass('is-invalid'));
				f.setValue('{"a": 1}');
				ck('json: setValue clears the error and a valid source is accepted', errorOf(f)==='' && f.isValid()===true);
				let data = {};
				f.assignData(data);
				ck('json: assignData writes the text by default', data.doc==='{"a": 1}', JSON.stringify(data));
				f.setValue({"b": 2});
				ck('json: setValue formats an object', f.getValue()==='{\n  "b": 2\n}', JSON.stringify(f.getValue()));
				dropField(f, 'chkField1');
				mkField('chkField1', {"fieldType": "json","name": "doc","label": "Document","jsonData": true}, function(g){
					g.setData({"doc": {"k": [1, 2]}});
					ck('json: with jsonData an object of the data is displayed as text', JSON.parse(g.getValue()).k.length===2);
					let out = {};
					g.assignData(out);
					ck('json: with jsonData assignData writes the parsed object', typeof out.doc==='object' && out.doc.k[1]===2, JSON.stringify(out));
					dropField(g, 'chkField1');
					next();
				});
			});
		},
		function(next){
			let definition = {"root": {"type": "grid.Form","id": "codeForm","children": [
				{"type": "grid.Row","children": [
					cellOf(12, [fieldNode('doc', {"fieldType": "json","name": "doc","label": "Document","height": 100}), fieldNode('src', {"fieldType": "javascript","name": "src","label": "Script","height": 100})])
				]}
			]}};
			apaf.view.render('chkViewA', definition, {"id": 'chkCode' + (++runSeq)}, function(view){
				let doc = view.getComponent('doc');
				let src = view.getComponent('src');
				let docCm = $('#' + doc.getId() + '_row .CodeMirror')[0].CodeMirror;
				ck('view: the editors of a read-only scope are read-only, those of an editable scope are editable', docCm.getOption('readOnly')===(!view.getScope('codeForm').isEditMode()));
				view.setData({"doc": "{\"x\": 1}","src": "run();"});
				ck('view: setData fills both editors', doc.getValue()==='{"x": 1}' && src.getValue()==='run();');
				view.setEditMode(true);
				ck('view: setEditMode(true) makes the editors editable', docCm.getOption('readOnly')===false);
				doc.setValue('{');
				ck('view: an invalid json makes the view invalid', view.isValid()===false);
				doc.setValue('{"x": 2}');
				ck('view: the view is valid again', view.isValid()===true);
				let data = view.getData();
				ck('view: getData returns the two sources', data.doc==='{"x": 2}' && data.src==='run();', JSON.stringify(data));
				view.setEditMode(false);
				ck('view: setEditMode(false) makes the editors read-only again', docCm.getOption('readOnly')===true);
				ck('view: no duplicate element id', duplicateIds().length==0, duplicateIds().join(','));
				dropView(view, 'chkViewA');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "array","name": "tags","label": "Tags","rows": 4,"required": true}, function(f){
				let baseId = f.getId() + '_input';
				ck('array: select element has configured rows', $('#' + baseId + '_list').attr('size')==='4');
				ck('array: required empty array is invalid', f.isValid()===false);
				f.setValue(['one', 'two']);
				ck('array: setValue populates list and is valid', f.isValid()===true && f.getValue().length===2 && f.getValue()[0]==='one');
				ck('array: select options count matches items', $('#' + baseId + '_list option').length===2);
				
				// add item via input
				$('#' + baseId + '_edit').val('three');
				$('#' + baseId + '_gobtn').trigger('click');
				ck('array: adding item through input increases array', f.getValue().length===3 && f.getValue()[2]==='three');
				
				// move up
				$('#' + baseId + '_list').prop('selectedIndex', 2);
				$('#' + baseId + '_upbtn').trigger('click');
				ck('array: up button reorders items', f.getValue()[1]==='three' && f.getValue()[2]==='two');
				
				// delete
				$('#' + baseId + '_list').prop('selectedIndex', 1);
				$('#' + baseId + '_delbtn').trigger('click');
				ck('array: delete button removes item', f.getValue().length===2 && f.getValue()[1]==='two');
				
				let data = {};
				f.assignData(data);
				ck('array: assignData writes array to object', Array.isArray(data.tags) && data.tags.length===2);
				
				f.setEditable(false);
				ck('array: read-only disables buttons', $('#' + baseId + '_gobtn').prop('disabled')===true);
				dropField(f, 'chkField1');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "upload","name": "doc","label": "Document","allowMultiple": true,"required": true}, function(f){
				let baseId = f.getId() + '_input';
				ck('upload: file input is present with multiple attribute', $('#' + baseId + '_file').length===1 && $('#' + baseId + '_file').attr('multiple')!==undefined);
				ck('upload: required empty upload is invalid', f.isValid()===false);
				f.setValue(['file1.png', 'file2.pdf']);
				ck('upload: setValue populates file list and is valid', f.isValid()===true && f.getValue().length===2);
				ck('upload: badges are rendered for files', $('#' + baseId + '_list .badge').length===2);
				
				// remove one badge
				$('#' + baseId + '_list .apaf-file-remove').first().trigger('click');
				ck('upload: clicking remove button drops file from array', f.getValue().length===1 && f.getValue()[0]==='file2.pdf');
				
				let data = {};
				f.assignData(data);
				ck('upload: assignData writes filenames array', Array.isArray(data.doc) && data.doc[0]==='file2.pdf');
				
				$('#' + baseId + '_clear').trigger('click');
				ck('upload: clear button empties files', f.getValue().length===0);
				
				dropField(f, 'chkField1');
				next();
			});
		},
		function(next){
			mkField('chkField1', {"fieldType": "reference","name": "refSingle","label": "Reference","required": true}, function(f){
				let baseId = f.getId() + '_input';
				ck('reference: single mode displays text input and pick button', $('#' + baseId + '_display').length===1 && $('#' + baseId + '_pick').length===1);
				ck('reference: required empty reference is invalid', f.isValid()===false);
				f.setValue('ref_1001');
				ck('reference: setValue sets id and updates display', f.isValid()===true && f.getValue()==='ref_1001' && $('#' + baseId + '_display').val()==='ref_1001');
				
				let data = {};
				f.assignData(data);
				ck('reference: assignData writes reference ID string', data.refSingle==='ref_1001');
				
				$('#' + baseId + '_clear').trigger('click');
				ck('reference: clear button resets reference', f.getValue()==='');
				dropField(f, 'chkField1');
				
				// Multiple mode
				mkField('chkField1', {"fieldType": "reference","name": "refMulti","label": "References","multiple": true}, function(g){
					let multiBaseId = g.getId() + '_input';
					ck('reference: multiple mode displays badges container', $('#' + multiBaseId + '_badges').length===1);
					g.setValue(['id_a', 'id_b']);
					ck('reference: multiple setValue populates array of IDs', g.getValue().length===2 && g.getValue()[0]==='id_a');
					ck('reference: badges rendered for multiple IDs', $('#' + multiBaseId + '_badges .badge').length===2);
					
					$('#' + multiBaseId + '_badges .apaf-ref-remove').first().trigger('click');
					ck('reference: badge close removes ID', g.getValue().length===1 && g.getValue()[0]==='id_b');
					
					dropField(g, 'chkField1');
					next();
				});
			});
		}
	];
}

/* ---------- Parity with Form (form.js) and DatatypeForm (datatypeForm.js), risk R10 ---------- */

const PARITY_FIELDS = [
	{"name": "name","label": "Name","type": "text","required": true},
	{"name": "secret","label": "Secret","type": "password","minimumLength": 6},
	{"name": "checkSecret","label": "Check Secret","type": "passwordCheck","checkField": "secret"},
	{"name": "site","label": "Site","type": "url"},
	{"name": "age","label": "Age","type": "integer","default": 33},
	{"name": "since","label": "Since","type": "date"},
	{"name": "active","label": "Active","type": "check"},
	{"name": "alert","label": "Alert","type": "switch","default": true},
	{"name": "flag","label": "Flag","type": "option"},
	{"name": "genre","label": "Genre","type": "radio","choices": [{"label": "Male","value": "male"},{"label": "Female","value": "female"},{"label": "Other","value": "-"}]},
	{"name": "color","label": "Color","type": "color","default": "#dae3f5"},
	{"name": "rank","label": "Rank","type": "range","default": 50,"min": 0,"max": 100,"step": 5,"size": 9},
	{"name": "kind","label": "Kind","type": "select","values": ["Bronze","Silver",{"label": "Or","value": "Gold"}]},
	{"name": "comment","label": "Comment","type": "textarea","rows": 3}
];
const PARITY_STAMP = {"name": "stamp","label": "Stamp","type": "timestamp"};
const PARITY_SCENARIOS = [
	{"name": "empty data","data": {}},
	{"name": "required name empty, password too short","data": {"name": "","secret": "abc","checkSecret": "abc"}},
	{"name": "valid, optional password empty","data": {"name": "Bob","secret": "","checkSecret": ""}},
	{"name": "password shorter than minimumLength","data": {"name": "Bob","secret": "abc","checkSecret": "abc"}},
	{"name": "password mismatch","data": {"name": "Alice","secret": "secret1","checkSecret": "mismatch"}},
	{"name": "full data","data": {"name": "Alice","secret": "secret1","checkSecret": "secret1","site": "http://a.b","age": 42,"since": "2024/05/17","active": true,"alert": false,"flag": true,"genre": "female","color": "#aa0000","rank": 35,"kind": "Gold","comment": "l1\nl2"}}
];
const STAMP_PATTERN = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/;

function normalizeData(data){
	let out = {};
	Object.keys(data).sort().forEach(function(key){
		if(key!=='stamp' && typeof data[key]!=='undefined'){
			out[key] = data[key];
		}
	});
	return out;
}

function snapshotOf(host, data){
	host.setEditMode(true);
	host.setData(Object.assign({}, data));
	let valid = host.isValid();
	let result = host.getData();
	return {"valid": valid,"data": normalizeData(result),"stamp": result.stamp};
}

function differences(a, b){
	let keys = Object.keys(Object.assign({}, a, b));
	return keys.filter(function(key){ return JSON.stringify(a[key])!==JSON.stringify(b[key]); }).map(function(key){
		return key + ': ' + JSON.stringify(a[key]) + ' <> ' + JSON.stringify(b[key]);
	});
}

/*
 * Runs the scenarios on a real Form (type "Form") or DatatypeForm (type "apaf.DatatypeForm").
 * The original fields report an error with showError(), which needs the Notifier component: it is stubbed.
 */
function referenceSnapshots(type, fields, then){
	let id = 'chkRef' + (++runSeq);
	let configuration = {"class": "form-frame-noborder"};
	let originalShowError = window.showError;
	let originalLoadDatatype = null;
	let restore = function(){
		window.showError = originalShowError;
		if(originalLoadDatatype!=null){
			apaf.DatatypeForm.prototype.loadDatatype = originalLoadDatatype;
		}
	};
	let run = function(){
		npaUi.renderSingleComponent('chkRefForm', {"id": id,"type": type,"version": "1.0.0","configuration": configuration}, function(){
			let host = npaUi.getComponent(id);
			let results = PARITY_SCENARIOS.map(function(scenario){ return snapshotOf(host, scenario.data); });
			npaUi.unLoad(id);
			$('#chkRefForm').empty();
			restore();
			then(results);
		});
	};
	window.showError = function(){};
	if('Form'==type){
		configuration.fields = fields;
		run();
	}else{
		configuration.datatype = 'parityDatatype';
		npaUi.loadComponent(type, '1.0.0', function(){
			originalLoadDatatype = apaf.DatatypeForm.prototype.loadDatatype;
			apaf.DatatypeForm.prototype.loadDatatype = function(done){
				done({"name": "parityDatatype","fields": fields});
			};
			run();
		});
	}
}

function apafSnapshots(fields, then){
	let cells = fields.map(function(field, index){
		let configuration = Object.assign({}, field, {"fieldType": field.type});
		delete configuration.type;
		return cellOf(12, [fieldNode('f' + index, configuration)]);
	});
	apaf.view.render('chkViewA', {"root": {"type": "grid.Row","children": cells}}, {"id": 'chkPar' + (++runSeq)}, function(view){
		let results = PARITY_SCENARIOS.map(function(scenario){ return snapshotOf(view, scenario.data); });
		dropView(view, 'chkViewA');
		then(results);
	});
}

function compareSnapshots(label, reference, mine, withStamp){
	for(var i=0;i<PARITY_SCENARIOS.length;i++){
		let name = label + ' / ' + PARITY_SCENARIOS[i].name;
		let diff = differences(reference[i].data, mine[i].data);
		ck('parity ' + name + ': getData is identical', diff.length==0, diff.join(' ; '));
		ck('parity ' + name + ': isValid is identical (' + reference[i].valid + ')', reference[i].valid===mine[i].valid);
	}
	if(withStamp){
		ck('parity ' + label + ': the timestamp is written in the same format', STAMP_PATTERN.test(reference[0].stamp) && STAMP_PATTERN.test(mine[0].stamp), reference[0].stamp + ' / ' + mine[0].stamp);
	}
}

function parityCheckSteps(){
	return [
		function(next){
			referenceSnapshots('Form', PARITY_FIELDS, function(reference){
				apafSnapshots(PARITY_FIELDS, function(mine){
					compareSnapshots('Form', reference, mine, false);
					next();
				});
			});
		},
		function(next){
			let fields = PARITY_FIELDS.concat([PARITY_STAMP]);
			referenceSnapshots('apaf.DatatypeForm', fields, function(reference){
				apafSnapshots(fields, function(mine){
					compareSnapshots('DatatypeForm', reference, mine, true);
					next();
				});
			});
		}
	];
}

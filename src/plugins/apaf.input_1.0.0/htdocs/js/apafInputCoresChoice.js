/*
 * apafInputCoresChoice.js - Input cores of the APAF standalone input fields: switch, option, radio and select
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * See apafInputCores.js for the contract of an input core. Derived from CheckField2, RadioField2 and
 * SelectField2 of datatypeForm.js, which are not modified.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

/*
 * Switch and option: a check box (see CheckCore), the switch looks like a toggle.
 */
apaf.input.cores.switch = apaf.input.cores.switch || class SwitchCore extends apaf.input.cores.check {
	isSwitch(){
		return true;
	}
};

apaf.input.cores.option = apaf.input.cores.option || class OptionCore extends apaf.input.cores.check {
};

/*
 * Radio buttons: choices[{label, value}]. getValue() is undefined when nothing is selected.
 */
apaf.input.cores.radio = apaf.input.cores.radio || class RadioCore extends apaf.input.InputCore {
	requiresValue(){
		return false;
	}
	radios(){
		return this.input().find('input[type=radio]');
	}
	build(site, then){
		let config = this.config();
		let choices = Array.isArray(config.choices) ? config.choices : [];
		let html = '<div id="' + this.inputId() + '" class="apaf-field-radio" role="radiogroup">';
		for(var i=0;i<choices.length;i++){
			let choice = choices[i];
			html += '<div class="form-check">';
			html += '<input class="form-check-input" type="radio" name="' + this.inputId() + '_group" id="' + this.inputId() + '_' + i + '" value="' + apaf.input.escape(choice.value) + '" disabled>';
			html += '<label class="form-check-label" for="' + this.inputId() + '_' + i + '">' + this.field.getLocalizedString(choice.label) + '</label>';
			html += '</div>';
		}
		html += '</div>';
		site.html(html);
		let field = this.field;
		this.radios().on('change', function(){
			field.notifyChange();
		});
		then();
	}
	getValue(){
		let checked = this.radios().filter(':checked');
		return checked.length>0 ? checked.first().val() : undefined;
	}
	setValue(value){
		this.radios().prop('checked', false);
		if(typeof value=='undefined' || value==null || value===''){
			return;
		}
		this.radios().filter(function(){
			return this.value==value;
		}).prop('checked', true);
	}
	setData(parentObj){
		let value = parentObj[this.field.getName()];
		if(value){
			this.setValue(value);
		}else{
			this.setValue(this.config().default);
		}
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		this.radios().prop('disabled', !enabled);
	}
	focus(){
		this.radios().first().focus();
	}
};

/*
 * Select. The options come from "values" (strings or {label, value}) and/or from a "datasource":
 *   {"type": "local", "uri": ..., "method": ..., "payload": ..., "adapter": "@.data"}
 *   {"type": "managed", "manager": <DataManager id>, "payload": ..., "adapter": "@"}
 * The datasource records are turned into options by config.renderer.label / config.renderer.value
 * (as SelectField2 does: the option text is the "value" rendering, the "label" rendering is its tooltip).
 */
apaf.input.cores.select = apaf.input.cores.select || class SelectCore extends apaf.input.InputCore {
	adapt(adapter, name, data){
		if(!adapter){
			return data;
		}
		try{
			return (new Function(name, 'return ' + adapter.replace(/@/g, name) + ';'))(data);
		}catch(t){
			console.warn('apaf.Field ' + this.field.getId() + ': exception evaluating the datasource adapter', t);
			return [];
		}
	}
	fetchDataFromDatasource(then){
		let datasource = this.config().datasource;
		let core = this;
		let type = datasource.type || 'local';
		let payload = typeof datasource.payload!='undefined' ? datasource.payload : {};
		let fail = function(error){
			console.warn('apaf.Field ' + core.field.getId() + ': the datasource could not be read', error);
			then([]);
		};
		if('managed'==type){
			let dataManager = npaUi.getComponent(datasource.manager);
			if(typeof dataManager=='undefined' || dataManager==null){
				return fail('DataManager "' + datasource.manager + '" not found');
			}
			dataManager.query(payload).then(function(data){
				then(core.adapt(datasource.adapter, 'data', data));
			}).onError(fail);
		}else{
			makeRESTCall(datasource.method || 'GET', datasource.uri, payload, function(response){
				if(response.status==200){
					then(core.adapt(datasource.adapter, 'inputData', response));
				}else{
					fail(response);
				}
			}, fail);
		}
	}
	renderer(definition){
		if(definition && window[definition.type]){
			return new window[definition.type](definition);
		}
		return new ItemRenderer({});
	}
	appendRecords(records){
		let config = this.config();
		let renderers = config.renderer || {};
		let labelRenderer = this.renderer(renderers.label);
		let valueRenderer = this.renderer(renderers.value);
		for(var i=0;i<records.length;i++){
			let label = labelRenderer.render(records[i]);
			let value = valueRenderer.render(records[i]);
			this.input().append('<option title="' + apaf.input.escape(label) + '">' + apaf.input.escape(value) + '</option>');
		}
	}
	build(site, then){
		let config = this.config();
		let html = '<select id="' + this.inputId() + '" class="form-select" disabled>';
		if(!config.required){
			html += '<option value="">' + this.field.getLocalizedString('@apaf.input.select.placeholder') + '</option>';
		}
		let values = Array.isArray(config.values) ? config.values : [];
		for(var i=0;i<values.length;i++){
			let value = values[i];
			if(typeof value.label!='undefined'){
				html += '<option value="' + apaf.input.escape(value.value) + '">' + this.field.getLocalizedString(value.label) + '</option>';
			}else{
				html += '<option value="' + apaf.input.escape(value) + '">' + apaf.input.escape(value) + '</option>';
			}
		}
		html += '</select>';
		site.html(html);
		let field = this.field;
		this.input().on('change', function(){
			field.notifyChange();
		});
		if(typeof config.datasource!='undefined'){
			let core = this;
			this.fetchDataFromDatasource(function(records){
				core.appendRecords(Array.isArray(records) ? records : []);
				then();
			});
		}else{
			then();
		}
	}
	getValue(){
		let value = this.input().val();
		return (typeof value=='undefined' || value==null) ? '' : value;
	}
	setValue(value){
		if(typeof value=='undefined' || value==null){
			this.input().prop('selectedIndex', 0);
		}else{
			this.input().val(value);
		}
	}
	setData(parentObj){
		this.setValue(parentObj[this.field.getName()]);
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		this.input().prop('disabled', !enabled);
	}
};

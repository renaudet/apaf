/*
 * apafInputCoresValue.js - Input cores of the APAF standalone input fields: password, passwordCheck, url,
 * integer, timestamp, textarea, color, range and button
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * See apafInputCores.js for the contract of an input core. Derived from the "2" classes of datatypeForm.js
 * (PasswordField2, UrlField2, NumericField2, TimestampField2, TextAreaField2, ColorPickerField2,
 * RangeSelectorField2 and ButtonField2), which are not modified.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

/*
 * Password. Same as the text field, the characters are masked and "minimumLength" is checked.
 */
apaf.input.cores.password = apaf.input.cores.password || class PasswordCore extends apaf.input.cores.text {
	inputType(){
		return 'password';
	}
	validate(){
		let message = super.validate();
		if(message!=null){
			return message;
		}
		let minimum = this.config().minimumLength;
		let length = this.getValue().length;
		if(minimum && length>0 && length<minimum){
			return this.field.getLocalizedString('@apaf.input.error.length', [this.field.getLabelText(), minimum]);
		}
		return null;
	}
};

/*
 * PasswordCheck. Companion confirmation field for a password field.
 * Compares its value with the field referenced by "checkField" (defaults to "password").
 * Not saved in the data model (assignData does not write).
 */
apaf.input.cores.passwordCheck = apaf.input.cores.passwordCheck || class PasswordCheckCore extends apaf.input.cores.text {
	inputType(){
		return 'password';
	}
	getCheckFieldName(){
		return this.config().checkField || 'password';
	}
	getCheckValue(){
		let checkName = this.getCheckFieldName();
		let scope = this.field.getScope();
		if(scope!=null){
			let companion = scope.getField(checkName);
			if(companion!=null){
				return companion.getValue();
			}
			let data = scope.getData() || {};
			return typeof data[checkName]!='undefined' ? data[checkName] : '';
		}
		return '';
	}
	setData(parentObj){
		let checkName = this.getCheckFieldName();
		let value = parentObj[checkName];
		if(typeof value!='undefined' && value!==null){
			this.setValue(value);
		}else{
			this.setValue('');
		}
	}
	assignData(parentObj){
		// Confirmation field: not persisted in the record
	}
	validate(){
		let fieldValue = this.getValue();
		let checkedFieldValue = this.getCheckValue();
		if((this.config().required && fieldValue!=checkedFieldValue) ||
		   (checkedFieldValue.length>0 && fieldValue!=checkedFieldValue)){
			return this.field.getLocalizedString('@apaf.input.error.match');
		}
		return null;
	}
};

/*
 * Url. A read-only url is displayed as a link.
 */
apaf.input.cores.url = apaf.input.cores.url || class UrlCore extends apaf.input.cores.text {
	linkId(){
		return this.field.getId() + '_link';
	}
	build(site, then){
		super.build(site, function(){});
		site.append('<span id="' + this.linkId() + '" class="apaf-field-link" style="display: none;"></span>');
		then();
	}
	refreshLink(){
		let url = this.getValue();
		let link = $('#' + this.linkId());
		if(url.length>0 && !/^\s*(javascript|data|vbscript):/i.test(url)){
			link.html('<a href="' + apaf.input.escape(url) + '" target="_other">' + apaf.input.escape(url) + '</a>');
		}else{
			link.text(url);
		}
	}
	setValue(value){
		super.setValue(value);
		this.refreshLink();
	}
	setEnabled(enabled){
		super.setEnabled(enabled);
		if(enabled){
			$('#' + this.linkId()).hide();
			this.input().show();
		}else{
			this.refreshLink();
			this.input().hide();
			$('#' + this.linkId()).show();
		}
	}
};

/*
 * Integer. getValue() returns a number, or null when the input is empty.
 */
apaf.input.cores.integer = apaf.input.cores.integer || class IntegerCore extends apaf.input.cores.text {
	inputType(){
		return 'number';
	}
	getValue(){
		let parsed = parseInt(this.input().val(), 10);
		return isNaN(parsed) ? null : parsed;
	}
	hasDefault(){
		return typeof this.config().default!='undefined';
	}
	setData(parentObj){
		let value = parentObj[this.field.getName()];
		if(Number.isInteger(value)){
			this.setValue(value);
		}else if(this.hasDefault()){
			this.setValue(this.config().default);
		}else{
			this.setValue('');
		}
	}
	assignData(parentObj){
		let value = this.getValue();
		if(value==null){
			value = this.hasDefault() ? this.config().default : 0;
		}
		parentObj[this.field.getName()] = value;
	}
	validate(){
		if(this.getValue()==null){
			let input = this.input()[0];
			if(input && input.validity && input.validity.badInput){
				return this.field.getLocalizedString('@apaf.input.error.integer', [this.field.getLabelText()]);
			}
			if(this.config().required){
				return this.requiredMessage();
			}
		}
		return null;
	}
};

/*
 * Timestamp: a read-only display of a date and time. assignData() writes the current moment.
 */
apaf.input.cores.timestamp = apaf.input.cores.timestamp || class TimestampCore extends apaf.input.InputCore {
	static load(then){
		apaf.input.loadMoment(then);
	}
	requiresValue(){
		return false;
	}
	getDisplayFormat(){
		return this.config().displayFormat || 'YYYY/MM/DD HH:mm:ss';
	}
	getStorageFormat(){
		return this.config().storageFormat || 'YYYY/MM/DD HH:mm:ss';
	}
	build(site, then){
		site.html('<div id="' + this.inputId() + '" class="apaf-field-timestamp">&nbsp;</div>');
		this.value = '';
		then();
	}
	getValue(){
		return this.value;
	}
	setValue(value){
		if(typeof value=='undefined' || value==null || value===''){
			this.value = '';
			this.input().html('&nbsp;');
			return;
		}
		let date = moment(value, this.getStorageFormat());
		this.value = value;
		this.input().text(date.isValid() ? date.format(this.getDisplayFormat()) : '');
	}
	setData(parentObj){
		this.setValue(parentObj[this.field.getName()]);
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = moment().format(this.getStorageFormat());
	}
	focus(){
	}
};

/*
 * Text area
 */
apaf.input.cores.textarea = apaf.input.cores.textarea || class TextAreaCore extends apaf.input.cores.text {
	build(site, then){
		let config = this.config();
		let placeholder = apaf.input.plain(this.field.getLocalizedString(config.placeholder || ''));
		let html = '<textarea id="' + this.inputId() + '" class="form-control" style="' + apaf.input.escape(config.style || '') + '"';
		html += ' rows="' + (config.rows || 3) + '" placeholder="' + placeholder + '" disabled></textarea>';
		site.html(html);
		let field = this.field;
		this.input().on('input', function(){
			field.notifyChange();
		});
		then();
	}
	setEnabled(enabled){
		this.input().prop('disabled', !enabled);
	}
};

/*
 * Color
 */
apaf.input.cores.color = apaf.input.cores.color || class ColorCore extends apaf.input.InputCore {
	requiresValue(){
		return false;
	}
	defaultValue(){
		return this.config().default || '#000000';
	}
	build(site, then){
		let html = '<input type="color" id="' + this.inputId() + '" class="form-control form-control-color" value="' + apaf.input.escape(this.defaultValue()) + '" disabled>';
		site.html(html);
		let field = this.field;
		this.input().on('change', function(){
			field.notifyChange();
		});
		then();
	}
	getValue(){
		let value = this.input().val();
		return typeof value=='undefined' ? '' : value;
	}
	setValue(value){
		this.input().val(value ? value : this.defaultValue());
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

/*
 * Range. The current value is displayed next to the slider, through the optional "renderer" expression (@ = value).
 */
apaf.input.cores.range = apaf.input.cores.range || class RangeCore extends apaf.input.InputCore {
	requiresValue(){
		return false;
	}
	valueId(){
		return this.field.getId() + '_value';
	}
	defaultValue(){
		let config = this.config();
		if(typeof config.default!='undefined'){
			return config.default;
		}
		return typeof config.min=='undefined' ? 0 : config.min;
	}
	build(site, then){
		let config = this.config();
		let html = '<div class="apaf-field-range">';
		html += '<input type="range" id="' + this.inputId() + '" class="form-range form-slider"';
		html += ' min="' + (typeof config.min=='undefined' ? 0 : config.min) + '" max="' + (typeof config.max=='undefined' ? 100 : config.max) + '"';
		html += ' step="' + (typeof config.step=='undefined' ? 1 : config.step) + '" value="' + this.defaultValue() + '" disabled>';
		html += '<span id="' + this.valueId() + '" class="form-text apaf-field-range-value"></span>';
		html += '</div>';
		site.html(html);
		let core = this;
		this.input().on('input', function(){
			core.displayValue();
			core.field.notifyChange();
		});
		this.displayValue();
		then();
	}
	displayValue(){
		let fieldValue = this.input().val();
		let displayValue = fieldValue;
		let renderer = this.config().renderer;
		if(renderer){
			try{
				displayValue = (new Function('fieldValue', 'return ' + renderer.replace(/@/g, 'fieldValue') + ';'))(fieldValue);
			}catch(t){
				console.warn('apaf.Field ' + this.field.getId() + ': exception evaluating the range renderer', t);
			}
		}
		$('#' + this.valueId()).html(displayValue);
	}
	getValue(){
		return parseInt(this.input().val(), 10);
	}
	setValue(value){
		this.input().val(value);
		this.displayValue();
	}
	setData(parentObj){
		let value = parentObj[this.field.getName()];
		this.setValue(Number.isInteger(value) ? value : this.defaultValue());
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		this.input().prop('disabled', !enabled);
	}
};

/*
 * Button. It carries no value. A click fires npaUi.fireEvent(actionId, {action, field}); in a view the
 * actionId is local to the view (see apaf.View#on). Like the other fields, it is enabled in edit mode only.
 */
apaf.input.cores.button = apaf.input.cores.button || class ButtonCore extends apaf.input.InputCore {
	requiresValue(){
		return false;
	}
	labelless(){
		return true;
	}
	build(site, then){
		let config = this.config();
		let html = '<button type="button" id="' + this.inputId() + '" class="btn btn-' + (config.buttonType || 'primary') + '" disabled>';
		html += this.field.getLocalizedString(config.label || config.name || '') + '</button>';
		site.html(html);
		let core = this;
		this.input().on('click', function(){
			let actionId = core.config().actionId;
			if(actionId){
				npaUi.fireEvent(actionId, {"action": actionId,"field": core.input()});
			}
		});
		then();
	}
	getValue(){
		return undefined;
	}
	setEnabled(enabled){
		this.input().prop('disabled', !enabled);
	}
};

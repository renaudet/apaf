/*
 * apafInputCores.js - Base input core and the text, date and check cores of the APAF standalone input fields
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * An input core builds only the input element (no row, no label, no filler) into the site provided by
 * the field layout. Contract:
 *   static load(then)           loads the libraries the core depends on
 *   defaultLabelPosition()      'top' | 'left' | 'hidden' | 'after'
 *   requiresValue()             whether the "required" flag makes sense for the core
 *   supportsAfter()             whether the core builds its own label (label position "after")
 *   labelless()                 whether the core carries its own text (button): the layout shows no label
 *   build(site, then)           builds the input element (id: <field id>_input)
 *   getValue() / setValue(v)    typed value of the input
 *   setData(obj) / assignData(obj)   read the value from / write it into a data object, by field name
 *   setEnabled(b) / focus()
 *   validate()                  returns an error message, or null
 * Derived from TextField2, DateField2 and CheckField2 of datatypeForm.js (which is not modified).
 * The other types are in apafInputCoresValue.js and apafInputCoresChoice.js.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};
apaf.input.cores = apaf.input.cores || {};

/**
 * Escapes a text for use in an HTML attribute or as HTML text (no entity is expected in the text).
 */
apaf.input.escape = apaf.input.escape || function(text){
	if(typeof text=='undefined' || text==null){
		return '';
	}
	return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

apaf.input.InputCore = apaf.input.InputCore || class InputCore {
	static load(then){
		then();
	}
	constructor(field){
		this.field = field;
	}
	config(){
		return this.field.getFieldConfig();
	}
	inputId(){
		return this.field.getId() + '_input';
	}
	input(){
		return $('#' + this.inputId());
	}
	defaultLabelPosition(){
		return 'top';
	}
	requiresValue(){
		return true;
	}
	supportsAfter(){
		return false;
	}
	labelless(){
		return false;
	}
	build(site, then){
		then();
	}
	getValue(){
		return '';
	}
	setValue(value){
	}
	setData(parentObj){
	}
	assignData(parentObj){
	}
	setEnabled(enabled){
	}
	focus(){
		this.input().focus();
	}
	validate(){
		return null;
	}
	requiredMessage(){
		return this.field.getLocalizedString('@apaf.input.error.required', [this.field.getLabelText()]);
	}
};

/*
 * Text
 */
apaf.input.cores.text = apaf.input.cores.text || class TextCore extends apaf.input.InputCore {
	inputType(){
		return 'text';
	}
	build(site, then){
		let config = this.config();
		let placeholder = apaf.input.plain(this.field.getLocalizedString(config.placeholder || ''));
		let html = '<input type="' + this.inputType() + '" id="' + this.inputId() + '" class="form-control-plaintext" placeholder="' + placeholder + '" readonly>';
		site.html(html);
		let field = this.field;
		this.input().on('input', function(){
			field.notifyChange();
		});
		then();
	}
	getValue(){
		let value = this.input().val();
		return typeof value=='undefined' ? '' : value;
	}
	setValue(value){
		this.input().val((typeof value=='undefined' || value==null) ? '' : value);
	}
	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value!='undefined' && value!==null){
			this.setValue(value);
		}else if(typeof config.default!='undefined' && config.default!==null){
			this.setValue(config.default);
		}else{
			this.setValue('');
		}
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		let input = this.input();
		if(enabled){
			input.removeClass('form-control-plaintext').addClass('form-control').prop('readonly', false);
		}else{
			input.removeClass('form-control').addClass('form-control-plaintext').prop('readonly', true);
		}
	}
	validate(){
		if(this.config().required && this.getValue().length==0){
			return this.requiredMessage();
		}
		return null;
	}
};

/*
 * Date. The value exchanged with the data object uses the storage format, the input shows the display format.
 */
apaf.input.cores.date = apaf.input.cores.date || class DateCore extends apaf.input.InputCore {
	static load(then){
		apaf.input.loadDateDeps(then);
	}
	getDisplayFormat(){
		return this.config().displayFormat || 'YYYY/MM/DD';
	}
	getStorageFormat(){
		return this.config().storageFormat || 'YYYY/MM/DD';
	}
	getDatePickerFormat(){
		return this.getDisplayFormat().replace(/Y/g, 'y').replace(/M/g, 'm').replace(/D/g, 'd');
	}
	build(site, then){
		let html = '<input type="text" id="' + this.inputId() + '" class="form-control-plaintext" placeholder="' + this.getDisplayFormat() + '"';
		html += ' data-provide="datepicker" data-date-format="' + this.getDatePickerFormat() + '" data-date-enable-on-readonly="false" autocomplete="off" readonly>';
		site.html(html);
		let field = this.field;
		this.input().on('change', function(){
			field.notifyChange();
		});
		then();
	}
	getText(){
		let value = this.input().val();
		return typeof value=='undefined' ? '' : value;
	}
	getValue(){
		let text = this.getText();
		if(text.length==0){
			return '';
		}
		let date = moment(text, this.getDisplayFormat());
		return date.isValid() ? date.format(this.getStorageFormat()) : '';
	}
	setValue(value){
		if(typeof value=='undefined' || value==null || value===''){
			this.input().val('');
			return;
		}
		let date = moment(value, this.getStorageFormat());
		this.input().val(date.isValid() ? date.format(this.getDisplayFormat()) : '');
	}
	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(value){
			this.setValue(value);
		}else if(config.default){
			this.setValue(config.default);
		}else{
			this.setValue('');
		}
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		let input = this.input();
		if(enabled){
			input.removeClass('form-control-plaintext').addClass('form-control').prop('readonly', false);
		}else{
			input.removeClass('form-control').addClass('form-control-plaintext').prop('readonly', true);
		}
	}
	validate(){
		let text = this.getText();
		if(text.length==0){
			return this.config().required ? this.requiredMessage() : null;
		}
		if(!moment(text, this.getDisplayFormat()).isValid()){
			return this.field.getLocalizedString('@apaf.input.error.date', [this.field.getLabelText(), this.getDisplayFormat()]);
		}
		return null;
	}
};

/*
 * Check box. The label is displayed after the box by default. The switch and option cores derive from it.
 */
apaf.input.cores.check = apaf.input.cores.check || class CheckCore extends apaf.input.InputCore {
	isSwitch(){
		return false;
	}
	defaultLabelPosition(){
		return 'after';
	}
	requiresValue(){
		return false;
	}
	supportsAfter(){
		return true;
	}
	build(site, then){
		let config = this.config();
		let html = '<div class="form-check apaf-field-check' + (this.isSwitch() ? ' form-switch' : '') + '">';
		html += '<input type="checkbox" id="' + this.inputId() + '" class="form-check-input" value="true"' + (this.isSwitch() ? ' role="switch"' : '') + ' disabled>';
		if(this.field.getLabelPosition()=='after' && config.label){
			html += '<label class="form-check-label" for="' + this.inputId() + '">' + this.field.getLocalizedString(config.label) + '</label>';
		}
		html += '</div>';
		site.html(html);
		let field = this.field;
		this.input().on('change', function(){
			field.notifyChange();
		});
		then();
	}
	getValue(){
		return this.input().prop('checked')===true;
	}
	setValue(value){
		this.input().prop('checked', !!value);
	}
	setData(parentObj){
		let config = this.config();
		let value = parentObj[this.field.getName()];
		if(typeof value!='undefined' && value!==null){
			this.setValue(value);
		}else{
			this.setValue(!!config.default);
		}
	}
	assignData(parentObj){
		parentObj[this.field.getName()] = this.getValue();
	}
	setEnabled(enabled){
		this.input().prop('disabled', !enabled);
	}
};

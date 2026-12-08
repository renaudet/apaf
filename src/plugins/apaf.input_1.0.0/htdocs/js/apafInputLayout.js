/*
 * apafInputLayout.js - Field layout (label, help, error message) of the APAF standalone input fields
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * The layout is shared by all the field types. It knows nothing about the input element itself:
 * it only provides the "site" where the input core builds it. With the label position "after"
 * (check boxes), the label is built by the input core, next to its input element.
 * This file is idempotent: it can be loaded several times in the same page.
 */

window.apaf = window.apaf || {};
window.apaf.input = window.apaf.input || {};

apaf.input.LABEL_POSITIONS = ['left', 'top', 'hidden', 'after'];

apaf.input.FieldLayout = apaf.input.FieldLayout || class FieldLayout {
	constructor(field){
		this.field = field;
		this.baseId = field.getId();
		this.position = 'top';
	}

	id(suffix){
		return this.baseId + '_' + suffix;
	}

	/**
	 * Resolves the label position: explicit configuration, else the default of the input core.
	 * A field without label never reserves room for it.
	 */
	resolvePosition(config, core){
		if(core.labelless()){
			return 'hidden';
		}
		let position = config.labelPosition || core.defaultLabelPosition();
		if(apaf.input.LABEL_POSITIONS.indexOf(position)<0){
			position = core.defaultLabelPosition();
		}
		if(position=='after' && !core.supportsAfter()){
			position = 'top';
		}
		if(!config.label || config.label.length==0){
			position = position=='after' ? 'after' : 'hidden';
		}
		return position;
	}

	helpButton(){
		return '<button class="btn btn-sm apaf-field-help-btn" type="button" data-bs-toggle="collapse" data-bs-target="#' + this.id('help') + '"><img src="/uiTools/img/silk/information.png" title="help"></button>';
	}

	/**
	 * Builds the field frame into the parent DIV and returns the site (a jQuery element) of the input.
	 */
	render(parentDiv, core){
		let config = this.field.getFieldConfig();
		this.position = this.resolvePosition(config, core);
		let labelShown = this.position=='top' || this.position=='left';
		let html = '<div id="' + this.id('row') + '" class="apaf-field apaf-field-' + this.position + '">';
		if(labelShown){
			let labelStyle = '';
			if(this.position=='left'){
				let width = typeof config.labelWidth=='number' ? (config.labelWidth + '%') : (config.labelWidth || '30%');
				labelStyle = ' style="flex: 0 0 ' + width + ';"';
			}
			html += '<div class="apaf-field-labelbox"' + labelStyle + '>';
			html += '<label id="' + this.id('label') + '" class="apaf-field-label" for="' + this.id('input') + '">';
			html += this.field.getLocalizedString(config.label);
			if(config.required && core.requiresValue()){
				html += '&nbsp;<span class="apaf-field-required">*</span>';
			}
			html += '</label>';
			if(config.help){
				html += this.helpButton();
			}
			html += '</div>';
		}
		html += '<div class="apaf-field-body">';
		html += '<div class="apaf-field-line">';
		html += '<div id="' + this.id('site') + '" class="apaf-field-site"></div>';
		if(config.help && !labelShown){
			html += this.helpButton();
		}
		html += '</div>';
		if(config.help){
			html += '<div id="' + this.id('help') + '" class="collapse"><div class="card card-body form-help apaf-field-help">' + this.field.getLocalizedString(config.help) + '</div></div>';
		}
		html += '<div id="' + this.id('error') + '" class="apaf-field-error"></div>';
		html += '</div>';
		html += '</div>';
		parentDiv.append(html);
		return $('#' + this.id('site'));
	}

	show(){
		$('#' + this.id('row')).show();
	}

	hide(){
		$('#' + this.id('row')).hide();
	}

	showError(message){
		$('#' + this.id('error')).html(message).show();
		$('#' + this.id('input')).addClass('is-invalid');
	}

	clearError(){
		$('#' + this.id('error')).empty().hide();
		$('#' + this.id('input')).removeClass('is-invalid');
	}
};

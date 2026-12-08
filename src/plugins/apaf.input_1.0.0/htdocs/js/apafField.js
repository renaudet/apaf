/*
 * apafField.js - apaf.Field npaUi component: one standalone input field, whatever its type
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 *
 * A field is made of three parts (see apafInputCores.js, apafInputLayout.js, apafInputScope.js):
 *   - an input core, chosen by the "fieldType" property, which builds the input element;
 *   - a layout (label, help, error message), shared by all the types;
 *   - an optional data scope, which plays the role of the parent Form (data, edit mode, events).
 * Without scope the field is used alone: getValue() / setValue() and the "change" event.
 *
 * Configuration: fieldType (text | password | url | integer | date | timestamp | check | switch | option | radio |
 * select | color | range | textarea | richText | json | javascript | button), name, label, help, placeholder, default, required,
 * labelPosition (left | top | hidden | after), labelWidth, editable, mode (input | view),
 * constraint, constrainedBy, scopeId (set by apaf.View) and the properties of each type (see apafInput.html).
 */

window.apaf = window.apaf || {};

(function(){
	const SUPPORT_RESOURCES = [
		{"type": "css","uri": "/uiTools/css/form.css"},
		{"type": "css","uri": "/apaf-input-ui/css/apafInput.css"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputLayout.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCores.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresValue.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresChoice.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresCode.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresRichText.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresArray.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresUpload.js"},
		{"type": "js","uri": "/apaf-input-ui/js/apafInputCoresReference.js"}
	];
	let supportWaiters = null;
	let supportReady = false;

	/*
	 * Loads the scope, the layout and the cores, once per page.
	 * apafInputScope.js comes first: it provides the resource loader used for the others.
	 */
	const loadSupport = function(then){
		if(supportReady){
			return then();
		}
		if(supportWaiters!=null){
			supportWaiters.push(then);
			return;
		}
		supportWaiters = [then];
		let finish = function(){
			supportReady = true;
			let waiters = supportWaiters;
			supportWaiters = null;
			for(var i=0;i<waiters.length;i++){
				waiters[i]();
			}
		};
		let loadOthers = function(){
			apaf.input.load(SUPPORT_RESOURCES, finish);
		};
		if(window.apaf.input && apaf.input.Scope){
			loadOthers();
		}else{
			$.loadScript('/apaf-input-ui/js/apafInputScope.js', loadOthers);
		}
	};

	apaf.Field = class Field extends NpaUiComponent {
		scope = null;
		layout = null;
		core = null;
		built = false;
		editable = true;
		readOnlyForced = false;
		changeListeners = [];

		initialize(then){
			let field = this;
			loadSupport(function(){
				let config = field.getFieldConfig();
				let CoreClass = apaf.input.cores[config.fieldType || 'text'];
				field.readOnlyForced = config.mode==='view';
				field.editable = config.editable!==false && !field.readOnlyForced;
				if(config.scopeId){
					field.scope = apaf.input.scopes[config.scopeId] || null;
					if(field.scope==null){
						console.warn('apaf.Field ' + field.getId() + ': scope "' + config.scopeId + '" not found, the field is used alone');
					}
				}
				if(typeof CoreClass=='undefined'){
					return then();
				}
				field.layout = new apaf.input.FieldLayout(field);
				field.core = new CoreClass(field);
				CoreClass.load(then);
			});
		}

		render(then){
			if(this.built){
				return then();
			}
			let parent = this.parentDiv();
			parent.empty();
			if(this.core==null){
				let type = this.getFieldConfig().fieldType;
				parent.html('<div class="apaf-field-unsupported">' + this.getLocalizedString('@apaf.input.field.unsupported', [type]) + '</div>');
				return then();
			}
			let field = this;
			let site = this.layout.render(parent, this.core);
			this.core.build(site, function(){
				field.built = true;
				field.core.setEnabled(field.editable);
				field.core.setData({});
				if(field.scope!=null){
					field.scope.register(field);
				}
				then();
			});
		}

		/* Configuration and identity */

		getFieldConfig(){
			return this.getConfiguration() || {};
		}

		getName(){
			return this.getFieldConfig().name || this.getId();
		}

		getLabelText(){
			let label = this.getFieldConfig().label;
			if(label){
				return apaf.input.plain(this.getLocalizedString(label));
			}
			return this.getName();
		}

		getLabelPosition(){
			return this.layout!=null ? this.layout.position : 'top';
		}

		getScope(){
			return this.scope;
		}

		hasScope(){
			return this.scope!=null;
		}

		/* Value API */

		getValue(){
			return this.core!=null ? this.core.getValue() : undefined;
		}

		setValue(value){
			if(this.core!=null){
				this.core.setValue(value);
				this.layout.clearError();
			}
		}

		isEditable(){
			return this.editable;
		}

		setEditable(editable){
			this.setEditMode(editable);
		}

		focus(){
			if(this.core!=null){
				this.core.focus();
			}
		}

		show(){
			if(this.layout!=null){
				this.layout.show();
			}
			this.setEditMode(this.scope!=null ? this.scope.isEditMode() : this.getFieldConfig().editable!==false);
		}

		hide(){
			this.setEditMode(false);
			if(this.layout!=null){
				this.layout.hide();
			}
		}

		isValid(){
			if(!this.editable){
				return true;
			}
			return !this.vetoRaised();
		}

		/**
		 * Registers a listener of the "change" event: callback(value, field).
		 */
		on(eventType, callback){
			if('change'==eventType && typeof callback=='function'){
				this.changeListeners.push(callback);
			}
			return this;
		}

		notifyChange(){
			if(this.layout!=null){
				this.layout.clearError();
			}
			for(var i=0;i<this.changeListeners.length;i++){
				try{
					this.changeListeners[i](this.getValue(), this);
				}catch(e){
					console.error('apaf.Field ' + this.getId() + ': change listener error', e);
				}
			}
			if(this.scope!=null){
				this.scope.fireFormEvent({"type": "change","source": this.getName()});
			}
		}

		/* Contract of the fields of a data scope (same names as FormField / FormField2) */

		isActive(){
			return this.editable;
		}

		setEditMode(editable){
			this.editable = !!editable && !this.readOnlyForced;
			if(this.core!=null && this.built){
				this.core.setEnabled(this.editable);
			}
		}

		setData(parentObj){
			if(this.core!=null && this.built){
				this.core.setData(parentObj || {});
				this.layout.clearError();
			}
		}

		assignData(parentObj){
			if(this.core!=null && this.built){
				this.core.assignData(parentObj);
			}
		}

		val(value){
			let data = {};
			data[this.getName()] = value;
			this.setData(data);
		}

		/**
		 * Returns true when the value is rejected; the error message is displayed under the field.
		 */
		vetoRaised(){
			if(this.core==null || !this.built){
				return false;
			}
			let message = this.core.validate();
			if(message!=null){
				this.layout.showError(message);
				return true;
			}
			this.layout.clearError();
			return false;
		}

		onFormEvent(event){
			let config = this.getFieldConfig();
			if(config.constraint && config.constraint.length>0 && this.scope!=null){
				if(!config.constrainedBy ||
				   (config.constrainedBy.length>0 && config.constrainedBy==event.source) ||
				   'editionStatusChanged'==event.type){
					try{
						let virtualData = this.scope.getData();
						let toEval = config.constraint.replace(/@/g,'virtualData').replace(/#/g,'this') + ';';
						eval(toEval);
					}catch(e){
						console.error('apaf.Field(' + this.getName() + ')#onFormEvent() caught an evaluation exception', e);
					}
				}
			}
		}

		/* A field may listen to a selection provider, like a Form */
		onItemSelected(item){
			this.setData((typeof item!='undefined' && item!=null) ? item : {});
		}

		destroy(){
			if(this.scope!=null){
				this.scope.unregister(this);
			}
			if(this.core!=null && typeof this.core.destroy=='function'){
				this.core.destroy();
			}
			this.changeListeners = [];
			this.built = false;
			this.core = null;
			this.layout = null;
			this.scope = null;
		}
	};
})();

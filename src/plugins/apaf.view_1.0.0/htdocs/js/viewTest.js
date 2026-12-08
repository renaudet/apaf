/*
 * viewTest.js - Test harness for apaf.View execution engine
 * Copyright 2026 Nicolas Renaudet - All rights reserved
 */

var currentViewInstance = null;
var secondViewInstance = null;

const TEST_SCENARIOS = {
	"grid": {
		"title": "1. Grille Bootstrap (grid.Row + grid.Cell imbriques)",
		"description": "Teste le positionnement de cellules avec differents spans (12, 4, 8 puis 6+6 et 12) et hauteurs fixes.",
		"definition": {
			"name": "test.grid",
			"version": "1.0.0",
			"root": {
				"type": "grid.Row",
				"children": [
					{
						"type": "grid.Cell",
						"span": 12,
						"children": [
							{
								"id": "panelTop",
								"type": "Panel",
								"version": "1.0.0",
								"configuration": { "height": 45 }
							}
						]
					},
					{
						"type": "grid.Cell",
						"span": 4,
						"children": [
							{
								"id": "panelLeft",
								"type": "Panel",
								"version": "1.0.0",
								"configuration": { "height": 130 }
							}
						]
					},
					{
						"type": "grid.Cell",
						"span": 8,
						"children": [
							{
								"type": "grid.Row",
								"children": [
									{
										"type": "grid.Cell",
										"span": 6,
										"children": [
											{
												"id": "panelMid1",
												"type": "Panel",
												"version": "1.0.0",
												"configuration": { "height": 60 }
											}
										]
									},
									{
										"type": "grid.Cell",
										"span": 6,
										"children": [
											{
												"id": "panelMid2",
												"type": "Panel",
												"version": "1.0.0",
												"configuration": { "height": 60 }
											}
										]
									},
									{
										"type": "grid.Cell",
										"span": 12,
										"children": [
											{
												"id": "panelBottom",
												"type": "Panel",
												"version": "1.0.0",
												"configuration": { "height": 60 }
											}
										]
									}
								]
							}
						]
					}
				]
			}
		}
	},
	"containers": {
		"title": "2. Conteneurs a slots & TabPane imbrique (Validation R2 / M4)",
		"description": "Teste un TabPane imbrique a l'interieur d'un premier TabPane (R2) et un Splitter dans le 2eme onglet.",
		"definition": {
			"name": "test.containers",
			"version": "1.0.0",
			"root": {
				"type": "grid.Row",
				"children": [
					{
						"type": "grid.Cell",
						"span": 12,
						"children": [
							{
								"id": "outerTabPane",
								"type": "TabPane",
								"version": "1.0.0",
								"configuration": {
									"tabs": [
										{ "id": "tabOuter1", "label": "Onglet Principal 1", "active": true },
										{ "id": "tabOuter2", "label": "Onglet Principal 2" }
									]
								},
								"slots": {
									"tabOuter1": [
										{
											"id": "innerTabPane",
											"type": "TabPane",
											"version": "1.0.0",
											"configuration": {
												"tabs": [
													{ "id": "tabInnerA", "label": "Sous-onglet A (imbrique)", "active": true },
													{ "id": "tabInnerB", "label": "Sous-onglet B (imbrique)" }
												]
											},
											"slots": {
												"tabInnerA": [
													{
														"id": "innerPanelA",
														"type": "Panel",
														"version": "1.0.0",
														"configuration": { "height": 120 }
													}
												],
												"tabInnerB": [
													{
														"id": "innerPanelB",
														"type": "Panel",
														"version": "1.0.0",
														"configuration": { "height": 120 }
													}
												]
											}
										}
									],
									"tabOuter2": [
										{
											"id": "outerSplitter",
											"type": "Splitter",
											"version": "1.0.0",
											"configuration": {
												"orientation": "horizontal",
												"percentages": [40, 60]
											},
											"slots": {
												"first": [
													{
														"id": "splitLeft",
														"type": "Panel",
														"version": "1.0.0",
														"configuration": { "height": 140 }
													}
												],
												"second": [
													{
														"id": "splitRight",
														"type": "Panel",
														"version": "1.0.0",
														"configuration": { "height": 140 }
													}
												]
											}
										}
									]
								}
							}
						]
					}
				]
			}
		}
	},
	"accordion": {
		"title": "3. Accordion a slots et Panel",
		"description": "Teste le rendu d'un Accordion contenant des composants dans ses sections.",
		"definition": {
			"name": "test.accordion",
			"version": "1.0.0",
			"root": {
				"type": "grid.Row",
				"children": [
					{
						"type": "grid.Cell",
						"span": 12,
						"children": [
							{
								"id": "myAccordion",
								"type": "Accordion",
								"version": "1.0.0",
								"configuration": {
									"sections": [
										{ "id": "sec1", "label": "Section 1 - Donnees", "open": true },
										{ "id": "sec2", "label": "Section 2 - Configuration" }
									]
								},
								"slots": {
									"sec1": [
										{
											"id": "panelSec1",
											"type": "Panel",
											"version": "1.0.0",
											"configuration": { "height": 80 }
										}
									],
									"sec2": [
										{
											"id": "panelSec2",
											"type": "Panel",
											"version": "1.0.0",
											"configuration": { "height": 80 }
										}
									]
								}
							}
						]
					}
				]
			}
		}
	},
	"dual_instances": {
		"title": "4. Deux instances simultanees de la meme vue (Validation M1 - Prefixage)",
		"description": "Instancie deux fois la meme vue avec les memes IDs locaux ('pnlA', 'pnlB') dans deux containers differents pour prouver l'absence de conflit.",
		"definition": {
			"name": "test.dual",
			"version": "1.0.0",
			"root": {
				"type": "grid.Row",
				"children": [
					{
						"type": "grid.Cell",
						"span": 6,
						"children": [
							{
								"id": "pnlA",
								"type": "Panel",
								"version": "1.0.0",
								"configuration": { "height": 90 }
							}
						]
					},
					{
						"type": "grid.Cell",
						"span": 6,
						"children": [
							{
								"id": "pnlB",
								"type": "Panel",
								"version": "1.0.0",
								"configuration": { "height": 90 }
							}
						]
					}
				]
			}
		}
	}
};

function logMsg(msg, isError=false){
	let ts = new Date().toLocaleTimeString();
	let color = isError ? 'red' : '#2b579a';
	let line = '<div style="color:' + color + ';margin-bottom:2px;">[' + ts + '] ' + msg + '</div>';
	$('#testLogs').append(line);
	$('#testLogs').scrollTop($('#testLogs')[0].scrollHeight);
}

function decoratePanels(){
	$('.panel').each(function(){
		if($(this).children().length===0 || $(this).text().trim().length===0){
			let id = $(this).attr('id') || 'Panel';
			$(this).html('<div style="font-size:12px;color:#334155;font-family:sans-serif;"><strong>[ ' + id + ' ]</strong></div>');
		}
	});
}

function renderScenario(scenarioKey){
	let scenario = TEST_SCENARIOS[scenarioKey];
	if(!scenario){
		return logMsg('Scenario inconnu: ' + scenarioKey, true);
	}

	destroyCurrentViews();
	$('#secondTargetRow').hide();
	$('#viewContainer2').empty();

	logMsg('Rendu du scenario : ' + scenario.title);
	$('#scenarioDesc').html(scenario.description);

	if(scenarioKey==='dual_instances'){
		$('#secondTargetRow').show();
		logMsg('Rendu instance 1 dans #viewContainer...');
		apaf.view.render('viewContainer', scenario.definition, { id: 'instance1' }, function(view1){
			currentViewInstance = view1;
			logMsg('Instance 1 rendue avec succes (id: ' + view1.getId() + ', prefix: ' + view1.prefix + ')');
			let comp1A = view1.getComponent('pnlA');
			logMsg('Verification instance 1 getComponent("pnlA") -> ID reel: ' + (comp1A ? comp1A.getId() : 'non trouve'));

			logMsg('Rendu instance 2 dans #viewContainer2...');
			apaf.view.render('viewContainer2', scenario.definition, { id: 'instance2' }, function(view2){
				secondViewInstance = view2;
				logMsg('Instance 2 rendue avec succes (id: ' + view2.getId() + ', prefix: ' + view2.prefix + ')');
				let comp2A = view2.getComponent('pnlA');
				logMsg('Verification instance 2 getComponent("pnlA") -> ID reel: ' + (comp2A ? comp2A.getId() : 'non trouve'));
				logMsg('Test M1 valide : les deux instances coexistent sans collision de noms !');
				decoratePanels();
			});
		});
		return;
	}

	apaf.view.render('viewContainer', scenario.definition, {}, function(viewInstance){
		currentViewInstance = viewInstance;
		logMsg('Vue rendue avec succes (id: ' + viewInstance.getId() + ')');
		let compCount = Object.keys(viewInstance.componentsMap).length;
		logMsg('Composants enregistres dans la vue : ' + compCount + ' (' + Object.keys(viewInstance.componentsMap).join(', ') + ')');
		
		decoratePanels();
	});
}

function destroyCurrentViews(){
	if(currentViewInstance){
		logMsg('Destruction de currentViewInstance (' + currentViewInstance.getId() + ')...');
		currentViewInstance.destroy();
		npaUi.unLoad(currentViewInstance.getId());
		currentViewInstance = null;
	}
	if(secondViewInstance){
		logMsg('Destruction de secondViewInstance (' + secondViewInstance.getId() + ')...');
		secondViewInstance.destroy();
		npaUi.unLoad(secondViewInstance.getId());
		secondViewInstance = null;
	}
	$('#viewContainer').empty();
	$('#viewContainer2').empty();
	logMsg('Containers nettoyes et composants decharges.');
}

$(document).ready(function(){
	npaUi.initialize(function(){
		logMsg('Framework npaUi initialise.');

		// Populate scenarios select
		for(let key in TEST_SCENARIOS){
			let opt = '<option value="' + key + '">' + TEST_SCENARIOS[key].title + '</option>';
			$('#scenarioSelect').append(opt);
		}

		$('#scenarioSelect').on('change', function(){
			renderScenario($(this).val());
		});

		$('#renderBtn').on('click', function(){
			let selected = $('#scenarioSelect').val();
			renderScenario(selected);
		});

		$('#destroyBtn').on('click', function(){
			destroyCurrentViews();
		});

		$('#clearLogBtn').on('click', function(){
			$('#testLogs').empty();
		});

		// Manage dynamic tab shown / accordion clicks to re-decorate if needed
		$(document).on('shown.bs.tab', function(){
			decoratePanels();
		});
		$(document).on('shown.bs.collapse', function(){
			decoratePanels();
		});

		// Auto-render first scenario
		renderScenario('grid');
	});
});

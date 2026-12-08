/*
 * resizeTest.js - Node.js checks of the column resize rules (apafViewResize.js), no browser, no server
 * Run: node resizeTest.js
 */
const resize = require('./apafViewResize.js');

let checks = 0;
let failures = 0;
const ck = function(label, ok, detail){
	checks++;
	if(!ok){
		failures++;
		console.log('FAIL ' + label + (detail ? ' -> ' + detail : ''));
	}
};

/* --- spanOf / offsetOf --- */
ck('spanOf: value', resize.spanOf({"span": 6})===6);
ck('spanOf: missing is 12 (like the rendering)', resize.spanOf({})===12);
ck('spanOf: no cell is 12', resize.spanOf(null)===12);
ck('spanOf: string number', resize.spanOf({"span": "4"})===4);
ck('spanOf: invalid is 12', resize.spanOf({"span": "abc"})===12);
ck('spanOf: clamped low', resize.spanOf({"span": 0})===1);
ck('spanOf: clamped high', resize.spanOf({"span": 40})===12);
ck('offsetOf: value', resize.offsetOf({"offset": 3})===3);
ck('offsetOf: missing is 0', resize.offsetOf({})===0);
ck('offsetOf: negative is 0', resize.offsetOf({"offset": -2})===0);
ck('offsetOf: clamped at 11', resize.offsetOf({"offset": 20})===11);

/* --- maxSpan --- */
ck('maxSpan: no offset', resize.maxSpan(0)===12);
ck('maxSpan: offset 4', resize.maxSpan(4)===8);
ck('maxSpan: offset 11', resize.maxSpan(11)===1);
ck('maxSpan: invalid offset', resize.maxSpan(undefined)===12);

/* --- spanFromPointer: a row of 1200 px, 100 px per column --- */
const drag = function(startSpan, dx, extra){
	return resize.spanFromPointer(Object.assign({"startSpan": startSpan, "startX": 500, "currentX": 500 + dx, "rowWidth": 1200}, extra || {}));
};
ck('drag: no move keeps the span', drag(6, 0)===6);
ck('drag: +100 px = +1 column', drag(6, 100)===7);
ck('drag: +149 px rounds down', drag(6, 149)===7);
ck('drag: +151 px rounds up', drag(6, 151)===8);
ck('drag: -200 px = -2 columns', drag(6, -200)===4);
ck('drag: cannot go under 1', drag(3, -900)===1);
ck('drag: cannot go over 12', drag(6, 900)===12);
ck('drag: bounded by the offset', drag(4, 900, {"offset": 5})===7);
ck('drag: start span above the bound is brought back', drag(12, 0, {"offset": 4})===8);
ck('drag: unknown row width keeps the start span', resize.spanFromPointer({"startSpan": 5, "startX": 0, "currentX": 300, "rowWidth": 0})===5);
ck('drag: missing pointer keeps the start span', resize.spanFromPointer({"startSpan": 5, "rowWidth": 1200})===5);
ck('drag: no options', resize.spanFromPointer()===12);
ck('drag: the narrow row is scaled (60 px per column)', resize.spanFromPointer({"startSpan": 2, "startX": 0, "currentX": 180, "rowWidth": 720})===5);

/* --- usedColumns --- */
let u = resize.usedColumns([{"span": 6}, {"span": 6}]);
ck('used: full row', u.used===12 && u.lines===1 && u.lastLine===12);
u = resize.usedColumns([{"span": 6}, {"span": 4}]);
ck('used: partial row', u.used===10 && u.lines===1 && u.lastLine===10);
u = resize.usedColumns([{"span": 8}, {"span": 6}]);
ck('used: wraps to a second line', u.used===14 && u.lines===2 && u.lastLine===6);
u = resize.usedColumns([{"span": 4}, {"span": 4}, {"span": 4}, {"span": 12}]);
ck('used: 4+4+4+12 gives 2 lines', u.used===24 && u.lines===2 && u.lastLine===12);
u = resize.usedColumns([{"span": 4, "offset": 4}, {"span": 6}]);
ck('used: offset counts', u.used===14 && u.lines===2 && u.lastLine===6);
u = resize.usedColumns([{}]);
ck('used: a cell without span uses the row', u.used===12 && u.lines===1);
u = resize.usedColumns(undefined);
ck('used: no cells', u.used===0 && u.lines===0 && u.lastLine===0);

console.log(checks + ' checks, ' + failures + ' failures');
process.exit(failures===0 ? 0 : 1);

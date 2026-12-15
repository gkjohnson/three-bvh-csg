import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { Brush, Evaluator, TriangleSetHelper, SUBTRACTION, logTriangleDefinitions } from '../src/index.js';
import { findTriangleCases, parsePair, replayPair, serializePair } from './triangleDiagnosticsUtils.js';

// Replace these brushes to investigate another operation. The nearly coplanar
// cylinder cap exposes missing cuts at small scales with the legacy splitter.
const a = new Brush( new THREE.BoxGeometry( 0.002, 0.002, 0.002 ) );
const b = new Brush( new THREE.CylinderGeometry( 0.001, 0.001, 0.0024, 8 ) );
b.position.set( 5e-8, 0.0001, 0.0002 );
b.rotation.x = Math.PI / 2;
a.updateMatrixWorld();
b.updateMatrixWorld();

const evaluator = new Evaluator();
evaluator.attributes = [ 'position' ];
evaluator.useGroups = false;
evaluator.debug.enabled = true;
const result = evaluator.evaluate( a, b, SUBTRACTION );
const { openEdges, cases } = findTriangleCases( result, evaluator );

const canvas = document.querySelector( 'canvas' );
const renderer = new THREE.WebGLRenderer( { canvas, antialias: true, alpha: true } );
renderer.setPixelRatio( window.devicePixelRatio );
const camera = new THREE.PerspectiveCamera( 45 );
const controls = new OrbitControls( camera, canvas );
const scene = new THREE.Scene();
const source = new THREE.Mesh( result.geometry, new THREE.MeshBasicMaterial( {
	color: 0x9cadcf, transparent: true, opacity: 0.25, wireframe: true, depthWrite: false,
} ) );
const gaps = new LineSegments2( lineGeometry( openEdges ), new LineMaterial( { linewidth: 5, color: 0xff737f } ) );
const missing = new LineSegments2( new LineSegmentsGeometry(), new LineMaterial( { linewidth: 2, color: 0xffffff } ) );
const helperA = new TriangleSetHelper();
const helperB = new TriangleSetHelper();
helperA.side = helperB.side = THREE.DoubleSide;
helperA.color.set( 0x6bddff );
helperB.color.set( 0xffc669 );
missing.visible = false;
gaps.material.depthTest = missing.material.depthTest = false;
gaps.renderOrder = 1;
missing.renderOrder = 2;
scene.add( source, gaps, missing, helperA, helperB, new THREE.AmbientLight( 0xffffff, 3 ) );

const element = id => document.getElementById( id );
const pair = element( 'pair' );
const context = element( 'context' );
const splitter = element( 'splitter' );
const data = element( 'data' );
const error = element( 'error' );
const flagged = cases.filter( c => c.suspect ).length;
element( 'summary' ).textContent = `${ openEdges.length } open edges · ${ cases.length } pairs · ${ flagged } flagged`;
for ( const c of cases ) {

	pair.add( new Option( `A ${ c.ia } × B ${ c.ib }${ c.suspect ? ' · flagged' : '' }` ) );

}

let current = cases[ 0 ];
element( 'log' ).disabled = ! current;
pair.onchange = () => {

	context.disabled = false;
	show( cases[ pair.selectedIndex ] );

};

context.onchange = fit;
splitter.onchange = () => show( current, false );
element( 'log' ).onclick = () => logTriangleDefinitions( current.a, current.b );
element( 'replay' ).onclick = () => {

	try {

		const [ a, b ] = parsePair( data.value );
		if ( ! show( { a, b }, false ) ) return;
		pair.selectedIndex = - 1;
		context.checked = false;
		context.disabled = true;
		fit();

	} catch ( e ) {

		error.textContent = e.message;

	}

};

controls.addEventListener( 'change', render );
window.addEventListener( 'resize', fit );
show( current );

function show( input, reset = true ) {

	error.textContent = '';
	if ( ! input ) {

		element( 'report' ).textContent = 'No nearby pairs. Paste a pair below.';
		fit();
		return false;

	}

	const replay = replayPair( input.a, input.b, splitter.value === 'CDT' );
	if ( ! replay ) {

		error.textContent = 'The triangles do not intersect.';
		return false;

	}

	current = replay;
	element( 'log' ).disabled = false;
	const { splitA, splitB, suspect } = replay;
	helperA.setTriangles( splitA.triangles );
	helperB.setTriangles( splitB.triangles );
	missing.geometry.dispose();
	missing.geometry = lineGeometry( [ ...splitA.missing, ...splitB.missing ] );
	missing.visible = missing.geometry.instanceCount > 0;
	const describe = s => `${ s.triangles.length } face${ s.triangles.length === 1 ? '' : 's' } · ${ s.missing.length } missed · Δ ${ s.areaError.toExponential( 1 ) }`;
	element( 'report' ).textContent = [
		suspect ? 'Flagged in isolation' : 'No isolated failure detected',
		'A  ' + describe( splitA ),
		'B  ' + describe( splitB ),
	].join( '\n' );

	if ( reset ) {

		data.value = serializePair( replay );
		fit();

	} else {

		render();

	}

	return true;

}

function lineGeometry( edges ) {

	const positions = edges.flatMap( e => [ ...e.start.toArray(), ...e.end.toArray() ] );
	return new LineSegmentsGeometry().setPositions( positions );

}

function fit() {

	source.visible = gaps.visible = context.checked;
	const box = new THREE.Box3();
	if ( context.checked ) box.setFromBufferAttribute( result.geometry.attributes.position );
	if ( current ) {

		for ( const t of [ current.a, current.b ] ) box.expandByPoint( t.a ).expandByPoint( t.b ).expandByPoint( t.c );

	}

	const { clientWidth: width, clientHeight: height } = canvas;
	renderer.setSize( width, height, false );
	camera.aspect = width / height;
	const radius = box.getSize( new THREE.Vector3() ).length() / 2 || 1;
	const distance = 2.8 * radius / Math.min( camera.aspect, 1 );
	camera.near = radius * 0.001;
	camera.far = distance * 100;
	camera.updateProjectionMatrix();
	box.getCenter( controls.target );
	camera.position.set( 0.5, 0.35, - 1 ).setLength( distance ).add( controls.target );
	controls.update();
	render();

}

function render() {

	renderer.render( scene, camera );

}

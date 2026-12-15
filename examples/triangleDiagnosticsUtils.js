import { Line3, Triangle, Vector3 } from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';
import { isWaterTight, LegacyTriangleSplitter, CDTTriangleSplitter } from '../src/index.js';
import { getCoplanarIntersectionEdges, isTriangleCoplanar } from '../src/core/utils/intersectionUtils.js';

// Test the union of collinear output edges. A cut can span several triangles
// or coincide with an existing edge without increasing the triangle count.
export function coversEdge( edge, triangles, epsilon ) {

	const length = edge.distance();
	if ( length <= epsilon ) return true;

	const direction = edge.delta( new Vector3() ).normalize();
	const offset = new Vector3();
	const intervals = [];
	for ( const tri of triangles ) {

		const points = [];
		for ( const p of [ tri.a, tri.b, tri.c ] ) {

			offset.subVectors( p, edge.start );
			const t = offset.dot( direction );
			if ( offset.addScaledVector( direction, - t ).length() <= epsilon ) {

				points.push( t );

			}

		}

		if ( points.length >= 2 ) intervals.push( [ Math.min( ...points ), Math.max( ...points ) ] );

	}

	let end = 0;
	intervals.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	for ( const [ start, stop ] of intervals ) {

		if ( start > end + epsilon ) break;
		end = Math.max( end, stop );

	}

	return end >= length - epsilon;

}

// Run the two directions separately, in the same frame used by the evaluator.
export function replayPair( a, b, useCDT, epsilon = 1e-6 ) {

	const edges = [];
	const coplanar = isTriangleCoplanar( a, b ) && getCoplanarIntersectionEdges( a, b, edges ) > 2;
	if ( ! coplanar ) {

		edges.length = 0;
		const edge = new Line3();
		if ( ! new ExtendedTriangle().copy( a ).intersectsTriangle( b, edge, true ) ) return null;
		edges.push( edge );

	}

	function split( triangle, other ) {

		const splitter = useCDT ? new CDTTriangleSplitter() : new LegacyTriangleSplitter();
		splitter.initialize( triangle );
		if ( useCDT ) {

			for ( const edge of edges ) splitter.addConstraintEdge( edge );
			splitter.triangulate();

		} else {

			splitter.splitByTriangle( other, coplanar );

		}

		const { triangles } = splitter;
		const missing = edges.filter( e => ! coversEdge( e, triangles, epsilon ) );
		const area = triangles.reduce( ( sum, tri ) => sum + tri.getArea(), 0 );
		const areaError = Math.abs( area / triangle.getArea() - 1 );
		return { triangles, missing, areaError };

	}

	const splitA = split( a, b );
	const splitB = split( b, a );
	const suspect = [ splitA, splitB ].some( s => s.missing.length > 0 || ! Number.isFinite( s.areaError ) || s.areaError > 1e-6 );
	return { a, b, splitA, splitB, edges, suspect };

}

// Restrict pair tests to recorded intersections near the same open fragment.
// A nearby pair is a lead. The complete operation may involve other cutters
// or fail later when deciding which side of a surface to keep.
export function findTriangleCases( result, evaluator, epsilon = 1e-6 ) {

	if ( ! evaluator.debug.enabled ) throw new Error( 'Enable debugging before evaluating the operation.' );

	const openEdges = [];
	const cases = [];
	if ( isWaterTight( result, openEdges ) ) return { openEdges, cases };

	const set = evaluator.debug.triangleIntersectsA;
	const midpoints = openEdges.map( e => e.getCenter( new Vector3() ) );
	const closest = new Vector3();
	const near = ( tri, p ) => tri.closestPointToPoint( p, closest ).distanceTo( p ) <= epsilon;

	for ( const ia of set.getTriangleIndices() ) {

		const [ a ] = set.getTrianglesAsArray( ia );
		const points = midpoints.filter( p => near( a, p ) );
		if ( points.length === 0 ) continue;

		for ( const ib of set.getIntersectionIndices( ia ) ) {

			const [ b ] = set.getIntersectionsAsArray( ia, ib );
			if ( ! points.some( p => near( b, p ) ) ) continue;

			const pair = replayPair( a, b, evaluator.useCDTClipping, epsilon );
			if ( pair ) cases.push( { ia, ib, ...pair } );

		}

	}

	cases.sort( ( a, b ) => Number( b.suspect ) - Number( a.suspect ) );

	return { openEdges, cases };

}

export function serializePair( { a, b } ) {

	return JSON.stringify( [ a, b ].map( t => [ ...t.a.toArray(), ...t.b.toArray(), ...t.c.toArray() ] ) );

}

export function parsePair( json ) {

	const data = JSON.parse( json );
	if ( ! Array.isArray( data ) || data.length !== 2 ) throw new Error( 'Expected two triangles.' );

	return data.map( points => {

		if ( ! Array.isArray( points ) || points.length !== 9 || ! points.every( Number.isFinite ) ) {

			throw new Error( 'Each triangle needs nine finite coordinates.' );

		}

		const tri = new Triangle();
		tri.a.fromArray( points, 0 );
		tri.b.fromArray( points, 3 );
		tri.c.fromArray( points, 6 );
		const area = tri.getArea();
		if ( area === 0 || ! Number.isFinite( area ) ) throw new Error( 'Invalid triangle area.' );
		return tri;

	} );

}

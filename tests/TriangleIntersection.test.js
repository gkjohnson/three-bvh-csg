import { BufferGeometry, Triangle, Vector3 } from 'three';
import { Brush, CDTTriangleSplitter, LegacyTriangleSplitter } from '../src';
import { collectIntersectingTriangles } from '../src/core/operations/operationsUtils.js';
import { getCoplanarIntersectionEdges, isTriangleCoplanar } from '../src/core/utils/intersectionUtils.js';

const EPSILON = 1e-8;
const point = ( x, y, z = 0 ) => new Vector3( x, y, z );
const base = new Triangle( point( 0, 0 ), point( 6, 0 ), point( 0, 6 ) );

function brush( { a, b, c } ) {

	const result = new Brush( new BufferGeometry().setFromPoints( [ a, b, c ] ) );
	result.prepareGeometry();
	return result;

}

// Coincident sides can be reported by both triangles. Compare the geometric
// segments without depending on which triangle supplied them or their direction.
function expectEdges( edges, expected ) {

	expect( edges ).not.toBeNull();
	const near = ( a, b ) => a.distanceTo( b ) < EPSILON;
	const found = new Set();
	for ( const { start, end } of edges ) {

		const match = expected.find( ( [ a, b ] ) =>
			near( start, a ) && near( end, b ) || near( start, b ) && near( end, a )
		);
		expect( match, `Unexpected edge ${ start.toArray() } to ${ end.toArray() }` ).toBeDefined();
		found.add( match );

	}

	expect( found ).toEqual( new Set( expected ) );

}

describe( 'Coplanar intersection edges', () => {

	const inner = new Triangle( point( 1, 1 ), point( 3, 1 ), point( 1, 3 ) );
	const shared = new Triangle( point( 1, 0 ), point( 4, 0 ), point( 4, - 3 ) );
	const other = new Triangle( point( - 1, 4 ), point( 4, - 1 ), point( 4, 4 ) );
	const hexagon = [ point( 0, 3 ), point( 3, 0 ), point( 4, 0 ), point( 4, 2 ), point( 2, 4 ), point( 0, 4 ) ];
	const { a, b, c } = base;

	it.each( [
		[ 'identical', base.clone(), [[ a, b ], [ b, c ], [ c, a ]]],
		[ 'opposite winding', new Triangle( a, c, b ), [[ a, b ], [ b, c ], [ c, a ]]],
		[ 'separated', new Triangle( point( 4, 4 ), point( 5, 4 ), point( 4, 5 ) ), []],
		[ 'fully contained', inner, [[ inner.a, inner.b ], [ inner.b, inner.c ], [ inner.c, inner.a ]]],
		[ 'one common vertex', new Triangle( b, point( 7, 0 ), point( 6, 1 ) ), []],
		[ 'part of a shared edge', shared, [[ shared.a, shared.b ]]],
		[ 'six crossings', other, hexagon.map( ( p, i ) => [ p, hexagon[ ( i + 1 ) % hexagon.length ] ] ) ],
	] )( '%s', ( _, triangle, expected ) => {

		const edges = [];
		for ( const [ first, second ] of [[ base, triangle ], [ triangle, base ]] ) {

			expect( isTriangleCoplanar( first, second ) ).toBe( true );
			const count = getCoplanarIntersectionEdges( first, second, edges );
			expectEdges( edges.slice( 0, count ), expected );

		}

	} );

} );

// Use the same two paths as the evaluator. CDT consumes the collected
// edges, while the legacy splitter clips directly against the other face.
function splitAreas( Splitter, source, cutter, expected, side ) {

	const { aIntersections, bIntersections } = collectIntersectingTriangles( brush( source ), brush( cutter ) );
	const edges = aIntersections.getIntersectionEdges( 0 );
	expectEdges( edges, expected );
	expectEdges( bIntersections.getIntersectionEdges( 0 ), expected );

	const splitter = new Splitter();
	splitter.initialize( source );
	if ( splitter.addConstraintEdge ) {

		for ( const edge of edges ) {

			splitter.addConstraintEdge( edge );

		}

		splitter.triangulate();

	} else {

		splitter.splitByTriangle( cutter, aIntersections.coplanarSet.has( 0 ) );

	}

	// Total area alone would also pass if the cut were ignored. No piece
	// may straddle the cut, and each side must get its own expected area.
	let positive = 0;
	let negative = 0;
	const normal = source.getNormal( new Vector3() );
	for ( const tri of splitter.triangles ) {

		const vertices = [ tri.a, tri.b, tri.c ];
		const distances = vertices.map( side );
		const min = Math.min( ...distances );
		const max = Math.max( ...distances );
		expect( min >= - EPSILON || max <= EPSILON, 'Triangle crosses the cut' ).toBe( true );
		expect( tri.getNormal( new Vector3() ).dot( normal ) ).toBeCloseTo( 1, 8 );

		for ( const p of vertices ) {

			expect( source.closestPointToPoint( p, new Vector3() ).distanceTo( p ) ).toBeLessThan( EPSILON );

		}

		if ( max > EPSILON ) {

			positive += tri.getArea();

		} else {

			negative += tri.getArea();

		}

	}

	return { positive, negative };

}

it( 'does not find a cut between parallel faces on different planes', () => {

	const other = new Triangle( point( 0, 0, 1 ), point( 6, 0, 1 ), point( 0, 6, 1 ) );
	expect( isTriangleCoplanar( base, other ) ).toBe( false );

	const { aIntersections, bIntersections } = collectIntersectingTriangles( brush( base ), brush( other ) );
	expect( aIntersections.ids ).toHaveLength( 0 );
	expect( bIntersections.ids ).toHaveLength( 0 );

} );

for ( const Splitter of [ LegacyTriangleSplitter, CDTTriangleSplitter ] ) {

	describe( `${ Splitter.name }`, () => {

		const start = point( 2, 0 );
		const end = point( 2, 4 );
		const transverse = new Triangle( point( 2, - 2, - 4 ), point( 2, 18, - 4 ), point( 2, - 2, 4 ) );
		const coplanar = new Triangle( point( 2, - 2 ), point( 12, - 2 ), point( 2, 8 ) );

		it.each( [
			[ 'transverse', transverse, [[ start, end ]]],
			[ 'coplanar', coplanar, [[ start, end ], [ start, base.b ], [ end, base.b ]]],
		] )( 'cuts off the same cap with a %s face', ( _, cutter, edges ) => {

			// x > 2 leaves a right triangle with legs of length 4.
			const areas = splitAreas( Splitter, base, cutter, edges, p => p.x - 2 );
			expect( areas.positive ).toBeCloseTo( 8, 8 );
			expect( areas.negative ).toBeCloseTo( 10, 8 );

		} );

		it( 'places the cut on a vertical face offset from the origin', () => {

			const source = new Triangle( point( 3, 0, 0 ), point( 3, 6, 0 ), point( 3, 0, 6 ) );
			const cutter = new Triangle( point( 1, - 2, 2 ), point( 5, - 2, 2 ), point( 3, 10, 2 ) );
			const edges = [[ point( 3, 0, 2 ), point( 3, 4, 2 ) ]];
			const areas = splitAreas( Splitter, source, cutter, edges, p => p.z - 2 );
			expect( areas.positive ).toBeCloseTo( 8, 8 );
			expect( areas.negative ).toBeCloseTo( 10, 8 );

		} );

		it.each( [ 1, 2, 3, 4, 5 ] )( 'cuts through a vertex to x = %i on the opposite edge', x => {

			const y = 6 - x;
			const cutter = new Triangle( point( 0, 0, - 1 ), point( 2 * x, 2 * y, - 1 ), point( 0, 0, 1 ) );
			const side = p => p.x * y - p.y * x;
			const { a, b, c } = base;

			// Move the common vertex through all three input slots.
			for ( const source of [ base, new Triangle( b, c, a ), new Triangle( c, a, b ) ] ) {

				const areas = splitAreas( Splitter, source, cutter, [[ a, point( x, y ) ]], side );
				expect( areas.positive ).toBeCloseTo( 3 * y, 8 );
				expect( areas.negative ).toBeCloseTo( 3 * x, 8 );

			}

		} );

	} );

}

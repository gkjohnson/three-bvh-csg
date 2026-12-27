import { Vector3, Triangle, Plane } from 'three';
import { LegacyTriangleSplitter } from '../src';

describe( 'TriangleSplitter', () => {

	let splitter;
	beforeEach( () => {

		splitter = new LegacyTriangleSplitter();

	} );

	// issue #141
	it( 'split failure case 1', () => {

		const t1 = new Triangle(
			new Vector3( 0.41619066451535114, - 0.8521229388252674, 0.5206621331179401 ),
			new Vector3( 0.41619066451535114, - 0.7377804564390872, 0.5206621331179401 ),
			new Vector3( 0.376364833930707, - 0.7586154241556492, 0.5206621331179401 ),
		);

		const t2 = new Triangle(
			new Vector3( 0.5, - 0.7071067690849304, 0.5 ),
			new Vector3( 0.39284747838974, - 0.7071067690849304, 0.5879377722740173 ),
			new Vector3( 0.39284747838974, - 0.8314695954322815, 0.39284747838974 ),
		);

		splitter.initialize( t1 );
		splitter.splitByTriangle( t2 );
		expect( splitter.triangles ).toHaveLength( 1 );


	} );

	it.each( [ 1, - 1 ] )( 'preserves a same-side triangle when rounded intersections disagree with vertex classification (normal sign %i)', sign => {

		// These coordinates reproduce the reported undefined single vertex: the
		// signed distances place all vertices on the nonpositive side, but the
		// line intersections round to two points that are not triangle vertices.
		const triangle = new Triangle(
			new Vector3( 62874675961212.03, - 82782070152470.6, 21893068542702.695 ),
			new Vector3( 62874675961202.93, - 82782070152459, 21893068542701.566 ),
			new Vector3( 62874675961210.3, - 82782070152461.42, 21893068542695.324 ),
		);
		const plane = new Plane( new Vector3( - 0.7054799634720367, - 0.5052511026547147, 0.4970104067378152 ), - 8349991025291.246 );
		expect( [ triangle.a, triangle.b, triangle.c ].map( v => plane.distanceToPoint( v ) ) ).toEqual( [ - 0.001953125, 0, - 7.0703125 ] );
		if ( sign === - 1 ) plane.negate();

		splitter.initialize( triangle );
		splitter.splitByPlane( plane, triangle );
		expect( splitter.triangles ).toHaveLength( 1 );
		expect( splitter.triangles[ 0 ].equals( triangle ) ).toBe( true );

	} );

	it.each( [
		[ new Vector3( - 1, 0, 0 ), new Vector3( 1, 0, 0 ), new Vector3( 1, 2, 0 ), 3 ],
		[ new Vector3( 0, 0, 0 ), new Vector3( 1, 1, 0 ), new Vector3( - 1, 1, 0 ), 2 ],
		[ new Vector3( 0, 0, 0 ), new Vector3( 1, 1, 0 ), new Vector3( 1, - 1, 0 ), 1 ],
		[ new Vector3( - 5e-11, 0, 0 ), new Vector3( 1, 1, 0 ), new Vector3( 1, - 1, 0 ), 1 ],
	] )( 'preserves area and winding when splitting with plane x = 0 (case %#)', ( a, b, c, count ) => {

		const triangle = new Triangle( a, b, c );
		const plane = new Plane( new Vector3( 1, 0, 0 ), 0 );
		const normal = triangle.getNormal( new Vector3() );
		splitter.initialize( triangle );
		splitter.splitByPlane( plane, triangle );
		expect( splitter.triangles ).toHaveLength( count );
		expect( splitter.triangles.reduce( ( sum, tri ) => sum + tri.getArea(), 0 ) ).toBeCloseTo( triangle.getArea(), 10 );
		for ( const tri of splitter.triangles ) {

			expect( tri.getNormal( new Vector3() ).dot( normal ) ).toBeCloseTo( 1, 10 );

		}

		expect( splitter.triangles.some( tri => tri.equals( triangle ) ) ).toBe( count === 1 );

	} );

} );

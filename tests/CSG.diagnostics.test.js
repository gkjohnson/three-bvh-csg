import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Line3, Matrix4, Mesh, Triangle, Vector3 } from 'three';
import { Brush, Evaluator, LegacyTriangleSplitter, SUBTRACTION, isWaterTight } from '../src';
import { coversEdge, findTriangleCases, parsePair, replayPair, serializePair } from '../examples/triangleDiagnosticsUtils.js';

describe( 'CSG diagnostics', () => {

	it( 'reports the boundary of a missing face and clears previous edges', () => {

		const geometry = new BoxGeometry();
		const edges = [];
		geometry.setDrawRange( 3, 33 );
		expect( isWaterTight( new Mesh( geometry ), edges ) ).toBe( false );
		expect( edges ).toHaveLength( 3 );

		geometry.setDrawRange( 0, 36 );
		expect( isWaterTight( geometry, edges ) ).toBe( true );
		expect( edges ).toHaveLength( 0 );

	} );

	it( 'only returns the unmatched part of a partially connected edge', () => {

		const geometry = new BufferGeometry();
		geometry.setAttribute( 'position', new Float32BufferAttribute( [
			- 1, 0, 0, 1, 0, 0, 0, 1, 0,
			- 1, 0, 0, 0, - 1, 0, 0, 0, 0,
		], 3 ) );

		const edges = [];
		expect( isWaterTight( geometry, edges ) ).toBe( false );
		const seam = edges.filter( e => e.start.y === 0 && e.end.y === 0 );
		expect( seam ).toHaveLength( 1 );
		expect( seam[ 0 ].getCenter( new Vector3() ).x ).toBeCloseTo( 0.5 );
		expect( seam[ 0 ].distance() ).toBeCloseTo( 1 );

	} );

	it( 'indexes debug triangles by geometry face in the local frame of A', () => {

		const a = new Brush( new BoxGeometry() );
		const b = new Brush( new BoxGeometry() );
		a.position.set( 1, 2, 3 );
		b.position.set( 1.2, 2.3, 3.4 );
		b.rotation.x = 0.3;
		a.updateMatrixWorld();
		b.updateMatrixWorld();

		const evaluator = new Evaluator();
		evaluator.debug.enabled = true;
		evaluator.evaluate( a, b, SUBTRACTION );

		for ( const brush of [ a, b ] ) {

			const set = brush === a ? evaluator.debug.triangleIntersectsA : evaluator.debug.triangleIntersectsB;
			const matrix = new Matrix4().copy( a.matrixWorld ).invert().multiply( brush.matrixWorld );
			const { attributes, index } = brush.geometry;
			expect( set.getTriangleIndices().length ).toBeGreaterThan( 0 );
			for ( const id of set.getTriangleIndices() ) {

				const [ tri ] = set.getTrianglesAsArray( id );
				const points = [ tri.a, tri.b, tri.c ];
				for ( let i = 0; i < 3; i ++ ) {

					const p = new Vector3().fromBufferAttribute( attributes.position, index.getX( id * 3 + i ) );
					expect( points[ i ].distanceTo( p.applyMatrix4( matrix ) ) ).toBeLessThan( 1e-12 );

				}

			}

		}

	} );

} );

describe( 'Triangle replay', () => {

	const a = new Triangle( new Vector3(), new Vector3( 2, 0, 0 ), new Vector3( 0, 2, 0 ) );
	const b = new Triangle( new Vector3( 1, - 1, - 1 ), new Vector3( 1, 3, - 1 ), new Vector3( 1, 0, 1 ) );

	it( 'isolates only pairs touching the same fragment and round-trips the inputs', () => {

		const evaluator = new Evaluator();
		expect( () => findTriangleCases( new BoxGeometry(), evaluator ) ).toThrow( /Enable debugging/ );
		evaluator.debug.enabled = true;
		evaluator.debug.addIntersectingTriangles( 3, a, 7, b );
		const other = b.clone();
		for ( const point of [ other.a, other.b, other.c ] ) point.x = 0.25;
		evaluator.debug.addIntersectingTriangles( 3, a, 8, other );

		const result = new BufferGeometry().setFromPoints( [
			new Vector3( 1, 0, 0 ), new Vector3( 1, 1, 0 ), new Vector3( 0, 0, 1 ),
		] );
		const { cases } = findTriangleCases( result, evaluator );
		expect( cases ).toHaveLength( 1 );
		expect( cases[ 0 ] ).toMatchObject( { ia: 3, ib: 7, suspect: false } );
		expect( parsePair( serializePair( cases[ 0 ] ) ) ).toEqual( [ a, b ] );
		expect( findTriangleCases( new BoxGeometry(), evaluator ).cases ).toHaveLength( 0 );

	} );

	it.each( [ false, true ] )( 'checks both sides and allows point and edge contacts with CDT %s', useCDT => {

		const { splitA, splitB, suspect } = replayPair( a, b, useCDT );
		expect( splitA.triangles.length ).toBeGreaterThan( 1 );
		expect( splitB.triangles.length ).toBeGreaterThan( 1 );
		expect( suspect ).toBe( false );

		const point = new Triangle( new Vector3(), new Vector3( 0, - 1, 1 ), new Vector3( - 1, - 1, 1 ) );
		const edge = new Triangle( a.a, a.b, new Vector3( 0, 0, 1 ) );
		expect( replayPair( a, point, useCDT ).suspect ).toBe( false );
		expect( replayPair( a, edge, useCDT ).suspect ).toBe( false );
		expect( replayPair( a, a, useCDT ).suspect ).toBe( false );

	} );

	it( 'flags an omitted cut even when the unsplit triangle preserves its area', () => {

		// Simulate a missed split on A without relying on a particular splitter bug.
		const spy = vi.spyOn( LegacyTriangleSplitter.prototype, 'splitByTriangle' ).mockImplementationOnce( () => {} );
		try {

			const { splitA, splitB, suspect } = replayPair( a, b, false );
			expect( splitA.areaError ).toBe( 0 );
			expect( splitA.missing ).toHaveLength( 1 );
			expect( splitB.missing ).toHaveLength( 0 );
			expect( suspect ).toBe( true );

		} finally {

			spy.mockRestore();

		}

	} );

	it( 'detects a gap between collinear fragments regardless of order and winding', () => {

		const edge = new Line3( a.a, a.b );
		const left = new Triangle( a.a, new Vector3( 1, 0, 0 ), a.c );
		const right = new Triangle( a.b, new Vector3( 1, 0, 0 ), a.c );
		expect( coversEdge( edge, [ right, left ], 1e-6 ) ).toBe( true );
		right.b.x += 0.01;
		expect( coversEdge( edge, [ right, left ], 1e-6 ) ).toBe( false );

	} );

	it( 'rejects malformed, non-finite and degenerate inputs', () => {

		const valid = serializePair( { a, b } );
		expect( () => parsePair( '[[],[]]' ) ).toThrow();
		expect( () => parsePair( valid.replace( '2', '1e500' ) ) ).toThrow();
		expect( () => parsePair( valid.replace( '2', '0' ) ) ).toThrow();

	} );

} );
